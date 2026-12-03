# Quiz Arcade

A retro arcade quiz app for class: students answer the teacher's quiz set inside mini games
(Snake, Space Invaders, Whack a Mole, Flappy, Tetris). Built with Expo SDK 58 (React Native 0.88)
and Expo Router, runs in **Expo Go**.

## Run it

```bash
npm install
npx expo start
```

Scan the QR code with the Expo Go app (Android) or the Camera app (iOS).

## Status

The app runs in one of two modes:

- **Local mode** (no `.env` keys): accounts, classes, quiz sets, live games and scores are saved in an
  on-device SQLite database (`expo-sqlite`). Passwords are salted and hashed (`expo-crypto`). Everything
  lives on one phone or browser.
- **Supabase mode** (keys in `.env`): the same data lives in Supabase, so a teacher and students on
  different phones share classes, codes, live games and leaderboards. Screens update live through
  Supabase Realtime. Logins use Supabase Auth.

### Turning on Supabase

1. Make a free project at supabase.com.
2. **SQL Editor > New query**: paste all of `supabase/schema.sql` and press **Run**. It creates the tables,
   the security rules, live updates and the open Teacher Van class (code `VANFUN`).
3. **Authentication > Sign In / Providers > Email**: turn **off** "Confirm email". Usernames are turned
   into made up emails behind the scenes, so there is no inbox to confirm.
4. Copy `.env.example` to `.env` and paste the **Project URL** and the **publishable** key
   (Project Settings > API Keys). Never use the secret / service_role key.
5. Restart Expo with `npx expo start -c`.

Accounts made in local mode stay on that device; make new accounts once Supabase is on.

Teachers write their own questions in the question editor (type them, import CSV, or start from a
subject's sample questions). A set with no questions yet plays its sample bank.

All five games are real, playable arcade games. Each question's four answers are tied to colored
A to D letters inside the game, and every game has a reading countdown, lives, a side panel with
score and progress, keyboard keys printed on every on screen button, and Enter for Next question.

| Game | Difficulty | How you answer |
|---|---|---|
| Snake | Easy | Steer into the food with the right letter. Walls, your tail and a 20 s timer cost lives. |
| Whack a Mole | Easy | Moles pop up holding letters. Whack the right one (number pad keys 7 8 9 / 4 5 6 / 1 2 3). |
| Flappy | Medium | Fly through the colored gap with the right letter. The bird flies through before the next question. |
| Space Invaders | Medium | Shoot the alien carrying the right letter before the wave lands. |
| Tetris | Hard | Blocks never stop. Answer with keys 1 to 4 while stacking: right clears 2 rows, wrong adds 2 junk rows. |

Finished runs earn coins (10 per correct answer plus 1 per 100 points) that add up to a level.
Results show your real mistakes, and the full class leaderboard (`/leaderboard`) has a top 3 podium
and filters for this week or all time and for each game.

The sample questions (10 each for Logic, Math, Science, Programming and English) live in
`src/data/question-bank.ts`.

Every class has one 6 character code that students enter once. The ready-made open class
**Teacher Van** (code `VANFUN`) is open to every student and has one quiz set per subject.

## Screens

| Route | Screen |
|---|---|
| `/` | Landing: I'm a student / I'm a teacher |
| `/login?role=student\|teacher` | Log in and sign up |
| `/student` | Student: my classes, join a class, Teacher Van "Join for fun" |
| `/student/join` | Join flow (code, profile, joined) |
| `/student/class/[id]` | Arcade lobby for one class |
| `/games/snake` `/games/invaders` `/games/mole` `/games/flappy` `/games/tetris` | Game screens |
| `/results` | Results: score, coins, level, mistakes review, class top 5 |
| `/leaderboard?classId=` | Full class leaderboard with podium and filters |
| `/teacher` | Teacher: my classes |
| `/teacher/create` | Create class |
| `/teacher/class/[id]` | Class page: code, students, accept switch, quiz sets |
| `/teacher/host` | Host a game for a class |
| `/teacher/questions?setId=` | Question editor: write, edit, reorder, delete, CSV import, sample questions |

## Layout

- `src/app/` routes (every file is a screen)
- `src/db/` SQLite schema and seed data, queries (local), `remote.ts` (Supabase), password hashing, live query hook
- `src/lib/supabase.ts` Supabase client; `supabase/schema.sql` the Supabase database setup
- `src/components/use-quiz.tsx` runs a quiz set inside a game (answer, Next question, mistakes, coins, results)
- `src/components/game-ui.tsx` shared game pieces: question with A to D choices, reading countdown, arcade buttons
- `src/components/controls.tsx` arcade D-pad with key labels and press animation
- `src/components/auth.tsx` logged-in user context; `role-stack.tsx` guards the student and teacher routes
- `src/components/ui.tsx` shared building blocks (cards, buttons, chips, fields, steps, code tiles)
- `src/components/pixel.tsx` pixel art drawn with Views (logo, game art, player icons)
- `src/theme.ts` colors and fonts (Press Start 2P + Space Grotesk)
- `src/data/question-bank.ts` sample questions per subject
- `src/data/mock.ts` games, player icons and placeholders

## Checks

```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
```
