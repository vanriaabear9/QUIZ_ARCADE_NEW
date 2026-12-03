-- Quiz Arcade database for Supabase.
-- Paste this whole file into Supabase > SQL Editor > New query, then press Run.
-- Safe to run again: it only creates what is missing and replaces the functions and policies.

-- ---------- tables ----------

create table if not exists public.profiles (
  id          bigint generated always as identity primary key,
  auth_id     uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  role        text not null check (role in ('student', 'teacher')),
  full_name   text not null check (char_length(full_name) between 2 and 60),
  username    text not null unique check (username ~ '^[a-z0-9_.]{3,20}$'),
  created_at  bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.classes (
  id            bigint generated always as identity primary key,
  teacher_id    bigint references public.profiles(id) on delete cascade,
  owner_name    text,
  name          text not null,
  subject       text not null,
  section       text not null,
  max_students  int not null default 0,
  code          text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  accepting     boolean not null default true,
  is_open       boolean not null default false,
  created_at    bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.members (
  class_id    bigint not null references public.classes(id) on delete cascade,
  student_id  bigint not null references public.profiles(id) on delete cascade,
  nickname    text not null check (char_length(nickname) between 2 and 16),
  icon        text not null,
  joined_at   bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (class_id, student_id),
  constraint members_unique_icon unique (class_id, icon)
);
create unique index if not exists members_unique_nick on public.members (class_id, lower(nickname));

create table if not exists public.quiz_sets (
  id              bigint generated always as identity primary key,
  class_id        bigint not null references public.classes(id) on delete cascade,
  title           text not null,
  question_count  int not null default 0,
  bank            text,
  questions       jsonb not null default '[]'::jsonb,
  created_at      bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.live_games (
  class_id     bigint primary key references public.classes(id) on delete cascade,
  game         text not null,
  quiz_set_id  bigint references public.quiz_sets(id) on delete set null,
  started_at   bigint not null default (extract(epoch from now()) * 1000)::bigint
);

create table if not exists public.scores (
  id           bigint generated always as identity primary key,
  class_id     bigint not null references public.classes(id) on delete cascade,
  student_id   bigint not null references public.profiles(id) on delete cascade,
  quiz_set_id  bigint references public.quiz_sets(id) on delete set null,
  game         text not null,
  score        int not null check (score >= 0),
  correct      int not null check (correct >= 0),
  total        int not null check (total >= 0),
  coins        int not null default 0 check (coins >= 0),
  created_at   bigint not null default (extract(epoch from now()) * 1000)::bigint
);
create index if not exists scores_by_class on public.scores (class_id, created_at);
create index if not exists scores_by_student on public.scores (student_id, created_at);

-- ---------- helpers ----------

-- The profile id of whoever is signed in (null if nobody).
create or replace function public.my_profile_id()
returns bigint language sql stable security definer set search_path = public as $$
  select id from public.profiles where auth_id = auth.uid()
$$;

create or replace function public.is_class_teacher(p_class bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes where id = p_class and teacher_id = public.my_profile_id())
$$;

-- Joining checks everything in one step, so two students can't grab the same nickname or icon.
create or replace function public.join_class(p_class bigint, p_nickname text, p_icon text)
returns text language plpgsql security definer set search_path = public as $$
declare
  c public.classes;
  me bigint := public.my_profile_id();
  n int;
  cname text;
begin
  if me is null then return 'Log in first.'; end if;
  if (select role from public.profiles where id = me) <> 'student' then return 'Only students can join classes.'; end if;
  select * into c from public.classes where id = p_class for update;
  if not found then return 'That class no longer exists.'; end if;
  if exists (select 1 from public.members where class_id = c.id and student_id = me) then return null; end if;
  if not c.accepting then return c.name || ' stopped accepting new students.'; end if;
  select count(*) into n from public.members where class_id = c.id;
  if c.max_students > 0 and n >= c.max_students then return c.name || ' is full.'; end if;
  begin
    insert into public.members (class_id, student_id, nickname, icon) values (c.id, me, trim(p_nickname), p_icon);
  exception when unique_violation then
    get stacked diagnostics cname = constraint_name;
    if cname = 'members_unique_icon' then return 'icon:That icon was just taken. Pick another one.'; end if;
    return 'nickname:Someone in this class already uses that nickname.';
  end;
  return null; -- null means joined
end $$;

grant execute on function public.my_profile_id() to authenticated;
grant execute on function public.is_class_teacher(bigint) to authenticated;
grant execute on function public.join_class(bigint, text, text) to authenticated;

-- ---------- row level security ----------
-- Signed in users can read everything (class pages, leaderboards). Writes are limited to the owner.

alter table public.profiles   enable row level security;
alter table public.classes    enable row level security;
alter table public.members    enable row level security;
alter table public.quiz_sets  enable row level security;
alter table public.live_games enable row level security;
alter table public.scores     enable row level security;

do $$
declare t text;
begin
  foreach t in array array['profiles','classes','members','quiz_sets','live_games','scores'] loop
    execute format('drop policy if exists "read" on public.%I', t);
    execute format('create policy "read" on public.%I for select to authenticated using (true)', t);
  end loop;
end $$;

-- Sign up checks if a username is free before the account exists, so profiles are readable when logged out too.
drop policy if exists "read names" on public.profiles;
create policy "read names" on public.profiles for select to anon using (true);

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for insert to authenticated with check (auth_id = auth.uid());

drop policy if exists "teacher writes classes" on public.classes;
create policy "teacher writes classes" on public.classes for all to authenticated
  using (teacher_id = public.my_profile_id())
  with check (teacher_id = public.my_profile_id()
              and (select role from public.profiles where id = public.my_profile_id()) = 'teacher');

drop policy if exists "leave or remove" on public.members;
create policy "leave or remove" on public.members for delete to authenticated
  using (student_id = public.my_profile_id() or public.is_class_teacher(class_id));

drop policy if exists "teacher writes sets" on public.quiz_sets;
create policy "teacher writes sets" on public.quiz_sets for all to authenticated
  using (public.is_class_teacher(class_id)) with check (public.is_class_teacher(class_id));

drop policy if exists "teacher runs live games" on public.live_games;
create policy "teacher runs live games" on public.live_games for all to authenticated
  using (public.is_class_teacher(class_id)) with check (public.is_class_teacher(class_id));

drop policy if exists "students save own runs" on public.scores;
create policy "students save own runs" on public.scores for insert to authenticated
  with check (student_id = public.my_profile_id()
              and exists (select 1 from public.members m where m.class_id = scores.class_id and m.student_id = scores.student_id));

-- ---------- live updates ----------

do $$
declare t text;
begin
  foreach t in array array['classes','members','quiz_sets','live_games','scores'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------- the open "Teacher Van" class, with one sample set per subject ----------

insert into public.classes (teacher_id, owner_name, name, subject, section, max_students, code, accepting, is_open)
select null, 'Teacher Van', 'Teacher Van', 'Just for fun', 'Open class', 0, 'VANFUN', true, true
where not exists (select 1 from public.classes where code = 'VANFUN');

insert into public.quiz_sets (class_id, title, question_count, bank)
select c.id, s.title, 10, s.bank
from public.classes c
cross join (values ('Logic Gates Basics', 'Logic', 1), ('Math Warm-up', 'Math', 2), ('Science Facts', 'Science', 3),
                   ('Programming Basics', 'Programming', 4), ('English Grammar', 'English', 5)) as s(title, bank, ord)
where c.code = 'VANFUN' and not exists (select 1 from public.quiz_sets q where q.class_id = c.id)
order by s.ord;
