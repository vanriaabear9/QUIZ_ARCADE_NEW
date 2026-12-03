// The Supabase versions of the database functions in queries.ts.
// queries.ts validates input, then calls these when Supabase is set up (see src/lib/supabase.ts).
// Every write calls notifyChange() so this device updates at once; other devices update through
// Supabase Realtime (see startRealtime below).
import type { Question } from '@/data/question-bank';
import { notifyChange } from '@/db/live';
import type {
  ClassActivity,
  ClassInfo,
  LiveGame,
  Member,
  QuizSet,
  RecentRun,
  Role,
  StudentClass,
  User,
} from '@/db/queries';
import { supabase } from '@/lib/supabase';

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; field?: string };

function sb() {
  if (!supabase) throw new Error('Supabase is not set up.');
  return supabase;
}

function check<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

/* ---------- live updates from other devices ---------- */

let started = false;
/** Listen for changes made on any device and refresh every screen that shows that data. */
export function startRealtime() {
  if (started || !supabase) return;
  started = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const bump = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(notifyChange, 120);
  };
  const ch = supabase.channel('quiz-arcade-changes');
  for (const table of ['classes', 'members', 'quiz_sets', 'live_games', 'scores']) {
    ch.on('postgres_changes', { event: '*', schema: 'public', table }, bump);
  }
  ch.subscribe();
}

/* ---------- accounts ---------- */

// Supabase Auth logs in with an email, so each username gets a made up one behind the scenes.
const emailFor = (username: string) => `${username}@quizarcade.app`;

type ProfileRow = { id: number; role: Role; full_name: string; username: string };
const toUser = (p: ProfileRow): User => ({ id: p.id, role: p.role, full_name: p.full_name, username: p.username });

async function profileFor(authId: string) {
  const { data } = await sb().from('profiles').select('id, role, full_name, username').eq('auth_id', authId).maybeSingle();
  return data as ProfileRow | null;
}

export async function signUp(f: { role: Role; fullName: string; username: string; password: string }): Promise<Result<{ user: User }>> {
  const taken = await sb().from('profiles').select('id').eq('username', f.username).maybeSingle();
  if (taken.data) return { ok: false, field: 'username', error: 'That username is already taken. Try another one.' };

  const { data, error } = await sb().auth.signUp({ email: emailFor(f.username), password: f.password });
  if (error) {
    if (/registered|exists/i.test(error.message)) return { ok: false, field: 'username', error: 'That username is already taken. Try another one.' };
    return { ok: false, error: error.message };
  }
  if (!data.session) {
    return { ok: false, error: 'Account made, but Supabase wants an email confirmation. Turn off "Confirm email" in Supabase (see SETUP.md).' };
  }
  const { data: p, error: pErr } = await sb()
    .from('profiles')
    .insert({ role: f.role, full_name: f.fullName, username: f.username })
    .select('id, role, full_name, username')
    .single();
  if (pErr || !p) return { ok: false, error: pErr?.message ?? 'Could not save your profile.' };
  notifyChange();
  return { ok: true, user: toUser(p as ProfileRow) };
}

export async function logIn(f: { role: Role; username: string; password: string }): Promise<Result<{ user: User }>> {
  const { data, error } = await sb().auth.signInWithPassword({ email: emailFor(f.username), password: f.password });
  if (error || !data.user) return { ok: false, field: 'password', error: 'Wrong username or password. Try again.' };
  const p = await profileFor(data.user.id);
  if (!p) {
    await sb().auth.signOut();
    return { ok: false, field: 'username', error: 'No account uses that username. Check it or sign up.' };
  }
  if (p.role !== f.role) {
    await sb().auth.signOut();
    return { ok: false, field: 'role', error: `This is a ${p.role} account. Log in on the ${p.role} side instead.` };
  }
  return { ok: true, user: toUser(p) };
}

export async function getSessionUser(): Promise<User | null> {
  const { data } = await sb().auth.getSession();
  if (!data.session) return null;
  const p = await profileFor(data.session.user.id);
  return p ? toUser(p) : null;
}

export async function logOut() {
  await sb().auth.signOut();
}

/* ---------- classes ---------- */

const CLASS_COLS = 'id, teacher_id, owner_name, name, subject, section, max_students, code, accepting, is_open, created_at, teacher:profiles!classes_teacher_id_fkey(full_name), members(count)';

type ClassRow = {
  id: number;
  teacher_id: number | null;
  owner_name: string | null;
  name: string;
  subject: string;
  section: string;
  max_students: number;
  code: string;
  accepting: boolean;
  is_open: boolean;
  teacher: { full_name: string } | { full_name: string }[] | null;
  members: { count: number }[] | null;
};

function toClass(r: ClassRow): ClassInfo {
  const t = Array.isArray(r.teacher) ? r.teacher[0] : r.teacher;
  return {
    id: r.id,
    teacher_id: r.teacher_id,
    teacher_name: t?.full_name ?? r.owner_name ?? '',
    name: r.name,
    subject: r.subject,
    section: r.section,
    max_students: r.max_students,
    code: r.code,
    accepting: r.accepting,
    is_open: r.is_open,
    student_count: r.members?.[0]?.count ?? 0,
  };
}

export async function getClass(id: number) {
  const r = check(await sb().from('classes').select(CLASS_COLS).eq('id', id).maybeSingle());
  return r ? toClass(r as unknown as ClassRow) : null;
}

export async function getClassByCode(code: string) {
  const r = check(await sb().from('classes').select(CLASS_COLS).eq('code', code).maybeSingle());
  return r ? toClass(r as unknown as ClassRow) : null;
}

export async function getOpenClass() {
  const r = check(await sb().from('classes').select(CLASS_COLS).eq('is_open', true).order('id').limit(1).maybeSingle());
  return r ? toClass(r as unknown as ClassRow) : null;
}

export async function teacherClasses(teacherId: number) {
  const rows = check(await sb().from('classes').select(CLASS_COLS).eq('teacher_id', teacherId).order('created_at', { ascending: false }));
  return (rows as unknown as ClassRow[]).map(toClass);
}

export async function studentClasses(studentId: number): Promise<StudentClass[]> {
  const rows = check(
    await sb()
      .from('members')
      .select(`nickname, icon, joined_at, class:classes(${CLASS_COLS})`)
      .eq('student_id', studentId)
      .order('joined_at', { ascending: false }),
  ) as unknown as { nickname: string; icon: string; class: ClassRow | ClassRow[] }[];
  return rows
    .map((r) => ({ c: Array.isArray(r.class) ? r.class[0] : r.class, r }))
    .filter((x) => x.c)
    .map(({ c, r }) => ({ ...toClass(c), nickname: r.nickname, icon: r.icon }));
}

export async function createClass(
  teacherId: number,
  f: { name: string; subject: string; section: string; max: number },
  makeCode: () => string,
): Promise<Result<{ id: number; code: string }>> {
  for (let tries = 0; tries < 6; tries++) {
    const code = makeCode();
    const { data, error } = await sb()
      .from('classes')
      .insert({ teacher_id: teacherId, name: f.name, subject: f.subject, section: f.section, max_students: f.max, code })
      .select('id')
      .single();
    if (!error && data) {
      notifyChange();
      return { ok: true, id: (data as { id: number }).id, code };
    }
    if (error && error.code !== '23505') return { ok: false, error: error.message };
  }
  return { ok: false, error: 'Could not make a unique class code. Try again.' };
}

export async function setAccepting(classId: number, accepting: boolean) {
  check(await sb().from('classes').update({ accepting }).eq('id', classId));
  notifyChange();
}

/* ---------- members ---------- */

export async function classMembers(classId: number) {
  const rows = check(
    await sb().from('members').select('student_id, nickname, icon, joined_at').eq('class_id', classId).order('joined_at'),
  );
  return rows as Member[];
}

export async function getMembership(classId: number, studentId: number) {
  const r = check(
    await sb().from('members').select('student_id, nickname, icon, joined_at').eq('class_id', classId).eq('student_id', studentId).maybeSingle(),
  );
  return (r as Member | null) ?? null;
}

export async function joinClass(f: { classId: number; nickname: string; icon: string }): Promise<Result> {
  const { data, error } = await sb().rpc('join_class', { p_class: f.classId, p_nickname: f.nickname, p_icon: f.icon });
  if (error) return { ok: false, error: error.message };
  const msg = data as string | null;
  if (msg) {
    const m = /^(icon|nickname):(.*)$/.exec(msg);
    return m ? { ok: false, field: m[1], error: m[2] } : { ok: false, error: msg };
  }
  notifyChange();
  return { ok: true };
}

export async function removeMember(classId: number, studentId: number) {
  check(await sb().from('members').delete().eq('class_id', classId).eq('student_id', studentId));
  notifyChange();
}

/* ---------- quiz sets ---------- */

const SET_COLS = 'id, class_id, title, question_count, bank, questions';

export async function quizSets(classId: number) {
  const rows = check(await sb().from('quiz_sets').select(SET_COLS).eq('class_id', classId).order('created_at').order('id'));
  return (rows as QuizSet[]).map((s) => ({ ...s, questions: s.questions ?? [] }));
}

export async function getQuizSet(id: number) {
  const r = check(await sb().from('quiz_sets').select(SET_COLS).eq('id', id).maybeSingle()) as QuizSet | null;
  return r ? { ...r, questions: r.questions ?? [] } : null;
}

export async function addQuizSet(classId: number, title: string): Promise<Result<{ id: number }>> {
  const { data, error } = await sb().from('quiz_sets').insert({ class_id: classId, title, question_count: 0, questions: [] }).select('id').single();
  if (error || !data) return { ok: false, error: error?.message ?? 'Could not add the quiz set.' };
  notifyChange();
  return { ok: true, id: (data as { id: number }).id };
}

export async function saveQuestions(setId: number, questions: Question[]) {
  check(await sb().from('quiz_sets').update({ questions, question_count: questions.length }).eq('id', setId));
  notifyChange();
}

export async function renameQuizSet(setId: number, title: string) {
  check(await sb().from('quiz_sets').update({ title }).eq('id', setId));
  notifyChange();
}

export async function deleteQuizSet(setId: number) {
  check(await sb().from('quiz_sets').delete().eq('id', setId));
  notifyChange();
}

/* ---------- scores ---------- */

export async function recordScore(f: {
  classId: number;
  quizSetId: number;
  studentId: number;
  game: string;
  score: number;
  correct: number;
  total: number;
  coins: number;
}) {
  const { error } = await sb().from('scores').insert({
    class_id: f.classId,
    quiz_set_id: f.quizSetId,
    student_id: f.studentId,
    game: f.game,
    score: f.score,
    correct: f.correct,
    total: f.total,
    coins: f.coins,
  });
  if (error) return false;
  notifyChange();
  return true;
}

type ScoreRow = { id: number; class_id: number; student_id: number; game: string; score: number; correct: number; total: number; coins: number; created_at: number };
const SCORE_COLS = 'id, class_id, student_id, game, score, correct, total, coins, created_at';

export async function recentRuns(studentId: number, limit: number): Promise<RecentRun[]> {
  const rows = check(
    await sb().from('scores').select(`${SCORE_COLS}, class:classes(name)`).eq('student_id', studentId).order('created_at', { ascending: false }).limit(limit),
  ) as unknown as (ScoreRow & { class: { name: string } | { name: string }[] | null })[];
  return rows.map((r) => {
    const c = Array.isArray(r.class) ? r.class[0] : r.class;
    return { ...r, class_name: c?.name ?? '' };
  });
}

export async function studentScores(studentId: number) {
  return check(await sb().from('scores').select('score, correct, total, coins').eq('student_id', studentId)) as {
    score: number;
    correct: number;
    total: number;
    coins: number;
  }[];
}

/** Coins per student, from every class. */
export async function coinsFor(studentIds: number[]) {
  const out = new Map<number, number>();
  if (!studentIds.length) return out;
  const rows = check(await sb().from('scores').select('student_id, coins').in('student_id', studentIds)) as { student_id: number; coins: number }[];
  for (const r of rows) out.set(r.student_id, (out.get(r.student_id) ?? 0) + r.coins);
  return out;
}

/** Every run in a class since `since` (and in one game, if given), with the player's nickname and icon. */
export async function classRuns(classId: number, since: number, game?: string) {
  let q = sb().from('scores').select(SCORE_COLS).eq('class_id', classId).gte('created_at', since);
  if (game) q = q.eq('game', game);
  const runs = check(await q) as ScoreRow[];
  const members = await classMembers(classId);
  return { runs, members };
}

export async function teacherActivity(teacherId: number, limit: number): Promise<ClassActivity[]> {
  const classes = await teacherClasses(teacherId);
  if (!classes.length) return [];
  const ids = classes.map((c) => c.id);
  const runs = check(await sb().from('scores').select(SCORE_COLS).in('class_id', ids).order('created_at', { ascending: false }).limit(limit)) as ScoreRow[];
  const members = check(await sb().from('members').select('class_id, student_id, nickname, icon').in('class_id', ids)) as {
    class_id: number;
    student_id: number;
    nickname: string;
    icon: string;
  }[];
  return runs
    .map((r) => {
      const m = members.find((x) => x.class_id === r.class_id && x.student_id === r.student_id);
      if (!m) return null;
      return {
        id: r.id,
        class_id: r.class_id,
        class_name: classes.find((c) => c.id === r.class_id)?.name ?? '',
        nickname: m.nickname,
        icon: m.icon,
        game: r.game,
        score: r.score,
        correct: r.correct,
        total: r.total,
        created_at: r.created_at,
      };
    })
    .filter((x): x is ClassActivity => !!x);
}

export async function teacherTotals(teacherId: number, since: number) {
  const classes = await teacherClasses(teacherId);
  const ids = classes.map((c) => c.id);
  if (!ids.length) return { sets: 0, runsThisWeek: 0, accuracyThisWeek: null as number | null };
  const sets = await sb().from('quiz_sets').select('id', { count: 'exact', head: true }).in('class_id', ids);
  const week = check(await sb().from('scores').select('correct, total').in('class_id', ids).gte('created_at', since)) as { correct: number; total: number }[];
  const total = week.reduce((n, r) => n + r.total, 0);
  const correct = week.reduce((n, r) => n + r.correct, 0);
  return { sets: sets.count ?? 0, runsThisWeek: week.length, accuracyThisWeek: total ? Math.round((correct / total) * 100) : null };
}

/* ---------- live games ---------- */

export async function getLiveGame(classId: number) {
  const r = check(await sb().from('live_games').select('class_id, game, quiz_set_id, started_at').eq('class_id', classId).maybeSingle());
  return (r as LiveGame | null) ?? null;
}

export async function startLiveGame(classId: number, game: string, quizSetId: number | null) {
  check(await sb().from('live_games').upsert({ class_id: classId, game, quiz_set_id: quizSetId, started_at: Date.now() }));
  notifyChange();
}

export async function endLiveGame(classId: number) {
  check(await sb().from('live_games').delete().eq('class_id', classId));
  notifyChange();
}
