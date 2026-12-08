import type { SQLiteDatabase } from 'expo-sqlite';

import { notifyChange } from '@/db/live';
import type { Question } from '@/data/question-bank';
import * as R from '@/db/remote';
import { isRemote } from '@/lib/supabase';
import { hashPassword, HASH_ROUNDS, makeSalt } from '@/db/password';

export type Role = 'student' | 'teacher';
export type User = { id: number; role: Role; full_name: string; username: string };

export type ClassInfo = {
  id: number;
  teacher_id: number | null;
  teacher_name: string;
  name: string;
  subject: string;
  section: string;
  /** 0 means no limit. */
  max_students: number;
  code: string;
  accepting: boolean;
  is_open: boolean;
  student_count: number;
};

export type StudentClass = ClassInfo & { nickname: string; icon: string };
export type Member = { student_id: number; nickname: string; icon: string; joined_at: number };
/**
 * `bank` names a sample question bank (see src/data/question-bank.ts).
 * `questions` come from the questions table, in order. When a set has none it plays its bank, or the Logic sample.
 */
export type QuizSet = {
  id: number;
  class_id: number;
  title: string;
  question_count: number;
  bank: string | null;
  questions: Question[];
};
type RawQuizSet = Omit<QuizSet, 'questions'>;
type QuestionRow = {
  quiz_set_id: number;
  text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  answer: number;
  why: string;
};

/** Loads the questions of the given sets from the questions table and attaches them in order. */
async function withQuestions(db: SQLiteDatabase, sets: RawQuizSet[]): Promise<QuizSet[]> {
  if (!sets.length) return [];
  const ids = sets.map((s) => s.id);
  const rows = await db.getAllAsync<QuestionRow>(
    `SELECT quiz_set_id, text, option_a, option_b, option_c, option_d, answer, why
     FROM questions WHERE quiz_set_id IN (${ids.map(() => '?').join(', ')})
     ORDER BY quiz_set_id, position, id`,
    ...ids,
  );
  const bySet = new Map<number, Question[]>();
  for (const r of rows) {
    const list = bySet.get(r.quiz_set_id) ?? [];
    list.push({ text: r.text, options: [r.option_a, r.option_b, r.option_c, r.option_d], answer: r.answer, why: r.why });
    bySet.set(r.quiz_set_id, list);
  }
  return sets.map((s) => ({ ...s, questions: bySet.get(s.id) ?? [] }));
}
export type LiveGame = { class_id: number; game: string; quiz_set_id: number | null; started_at: number };

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; field?: string };

/* ---------- Accounts ---------- */

export const USERNAME_RULE = /^[a-z0-9_.]{3,20}$/;
export const MIN_PASSWORD = 6;

export function normalizeUsername(u: string) {
  return u.trim().toLowerCase();
}

const roleName = (r: Role) => (r === 'teacher' ? 'teacher' : 'student');

export async function signUp(
  db: SQLiteDatabase,
  f: { role: Role; fullName: string; username: string; password: string; confirm: string },
): Promise<Result<{ user: User }>> {
  const fullName = f.fullName.trim().replace(/\s+/g, ' ');
  const username = normalizeUsername(f.username);
  if (fullName.length < 2) return { ok: false, field: 'fullName', error: 'Enter your full name.' };
  if (!USERNAME_RULE.test(username))
    return { ok: false, field: 'username', error: 'Username must be 3 to 20 letters, numbers, dots or underscores.' };
  if (f.password.length < MIN_PASSWORD)
    return { ok: false, field: 'password', error: `Password must be at least ${MIN_PASSWORD} characters.` };
  if (f.password !== f.confirm) return { ok: false, field: 'confirm', error: 'Passwords do not match.' };
  if (isRemote) return R.signUp({ role: f.role, fullName, username, password: f.password });

  const existing = await db.getFirstAsync<{ id: number }>('SELECT id FROM users WHERE username = ?', username);
  if (existing) return { ok: false, field: 'username', error: 'That username is already taken. Try another one.' };

  const salt = makeSalt();
  const hash = await hashPassword(f.password, salt);
  const r = await db.runAsync(
    `INSERT INTO users (role, full_name, username, password_hash, salt, hash_rounds, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    f.role, fullName, username, hash, salt, HASH_ROUNDS, Date.now(),
  );
  const user: User = { id: r.lastInsertRowId, role: f.role, full_name: fullName, username };
  await saveSession(db, user.id);
  return { ok: true, user };
}

export async function logIn(
  db: SQLiteDatabase,
  f: { role: Role; username: string; password: string },
): Promise<Result<{ user: User }>> {
  const username = normalizeUsername(f.username);
  if (!username) return { ok: false, field: 'username', error: 'Enter your username.' };
  if (!f.password) return { ok: false, field: 'password', error: 'Enter your password.' };
  if (isRemote) return R.logIn({ role: f.role, username, password: f.password });

  const row = await db.getFirstAsync<User & { password_hash: string; salt: string; hash_rounds: number }>(
    'SELECT * FROM users WHERE username = ?',
    username,
  );
  if (!row) return { ok: false, field: 'username', error: 'No account uses that username. Check it or sign up.' };

  const hash = await hashPassword(f.password, row.salt, row.hash_rounds);
  if (hash !== row.password_hash) return { ok: false, field: 'password', error: 'Wrong password. Try again.' };

  // Only say which side the account belongs to once the password is right.
  if (row.role !== f.role) {
    return {
      ok: false,
      field: 'role',
      error: `This is a ${roleName(row.role)} account. Log in on the ${roleName(row.role)} side instead.`,
    };
  }

  const user: User = { id: row.id, role: row.role, full_name: row.full_name, username: row.username };
  await saveSession(db, user.id);
  return { ok: true, user };
}

async function saveSession(db: SQLiteDatabase, userId: number) {
  await db.runAsync('INSERT OR REPLACE INTO session (id, user_id) VALUES (1, ?)', userId);
}

export async function getSessionUser(db: SQLiteDatabase) {
  if (isRemote) return R.getSessionUser();
  return db.getFirstAsync<User>(
    `SELECT u.id, u.role, u.full_name, u.username FROM session s JOIN users u ON u.id = s.user_id WHERE s.id = 1`,
  );
}

export async function logOut(db: SQLiteDatabase) {
  if (isRemote) return R.logOut();
  await db.runAsync('DELETE FROM session');
}

/* ---------- Classes ---------- */

// No 0/O or 1/I so codes are easy to read off a projector.
export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;

export function makeCode(random = Math.random) {
  return Array.from({ length: CODE_LENGTH }, () => CODE_CHARS[Math.floor(random() * CODE_CHARS.length)]).join('');
}

const CLASS_SELECT = `
  SELECT c.id, c.teacher_id, c.name, c.subject, c.section, c.max_students, c.code, c.accepting, c.is_open,
    COALESCE(u.full_name, c.owner_name, '') AS teacher_name,
    (SELECT COUNT(*) FROM members m WHERE m.class_id = c.id) AS student_count
  FROM classes c LEFT JOIN users u ON u.id = c.teacher_id`;

type RawClass = Omit<ClassInfo, 'accepting' | 'is_open'> & { accepting: number; is_open: number };
/** SQLite stores booleans as 0/1. */
function toClass<T extends RawClass>(r: T): Omit<T, 'accepting' | 'is_open'> & { accepting: boolean; is_open: boolean } {
  return { ...r, accepting: !!r.accepting, is_open: !!r.is_open };
}

export async function getClass(db: SQLiteDatabase, id: number) {
  if (isRemote) return R.getClass(id);
  const r = await db.getFirstAsync<RawClass>(`${CLASS_SELECT} WHERE c.id = ?`, id);
  return r ? toClass(r) : null;
}

export async function getOpenClass(db: SQLiteDatabase) {
  if (isRemote) return R.getOpenClass();
  const r = await db.getFirstAsync<RawClass>(`${CLASS_SELECT} WHERE c.is_open = 1 ORDER BY c.id LIMIT 1`);
  return r ? toClass(r) : null;
}

export async function teacherClasses(db: SQLiteDatabase, teacherId: number) {
  if (isRemote) return R.teacherClasses(teacherId);
  const rows = await db.getAllAsync<RawClass>(`${CLASS_SELECT} WHERE c.teacher_id = ? ORDER BY c.created_at DESC`, teacherId);
  return rows.map(toClass);
}

export async function studentClasses(db: SQLiteDatabase, studentId: number): Promise<StudentClass[]> {
  if (isRemote) return R.studentClasses(studentId);
  const rows = await db.getAllAsync<RawClass & { nickname: string; icon: string }>(
    `SELECT x.*, me.nickname, me.icon FROM (${CLASS_SELECT}) x
     JOIN members me ON me.class_id = x.id AND me.student_id = ?
     ORDER BY me.joined_at DESC`,
    studentId,
  );
  return rows.map(toClass);
}

export async function createClass(
  db: SQLiteDatabase,
  teacherId: number,
  f: { name: string; subject: string; section: string; maxStudents: string },
): Promise<Result<{ id: number; code: string }>> {
  const name = f.name.trim();
  const subject = f.subject.trim();
  const section = f.section.trim();
  const max = Number(f.maxStudents);
  if (name.length < 2) return { ok: false, field: 'name', error: 'Give the class a name.' };
  if (!subject) return { ok: false, field: 'subject', error: 'Enter the subject.' };
  if (!section) return { ok: false, field: 'section', error: 'Enter the section, e.g. BSCPE 1-G.' };
  if (!Number.isInteger(max) || max < 1 || max > 500)
    return { ok: false, field: 'maxStudents', error: 'Max students must be a number from 1 to 500.' };
  if (isRemote) return R.createClass(teacherId, { name, subject, section, max }, makeCode);

  let code = makeCode();
  while (await db.getFirstAsync('SELECT 1 FROM classes WHERE code = ?', code)) code = makeCode();

  const r = await db.runAsync(
    `INSERT INTO classes (teacher_id, name, subject, section, max_students, code, accepting, is_open, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?)`,
    teacherId, name, subject, section, max, code, Date.now(),
  );
  notifyChange();
  return { ok: true, id: r.lastInsertRowId, code };
}

export async function setAccepting(db: SQLiteDatabase, classId: number, accepting: boolean) {
  if (isRemote) return R.setAccepting(classId, accepting);
  await db.runAsync('UPDATE classes SET accepting = ? WHERE id = ?', accepting ? 1 : 0, classId);
  notifyChange();
}

/* ---------- Members ---------- */

export async function classMembers(db: SQLiteDatabase, classId: number) {
  if (isRemote) return R.classMembers(classId);
  return db.getAllAsync<Member>(
    'SELECT student_id, nickname, icon, joined_at FROM members WHERE class_id = ? ORDER BY joined_at',
    classId,
  );
}

export async function getMembership(db: SQLiteDatabase, classId: number, studentId: number) {
  if (isRemote) return R.getMembership(classId, studentId);
  return db.getFirstAsync<Member>(
    'SELECT student_id, nickname, icon, joined_at FROM members WHERE class_id = ? AND student_id = ?',
    classId, studentId,
  );
}

function isFull(c: ClassInfo) {
  return c.max_students > 0 && c.student_count >= c.max_students;
}

/** Step 1 of joining: is this code a class the student can join right now? */
export async function checkCode(
  db: SQLiteDatabase,
  rawCode: string,
  studentId: number,
): Promise<Result<{ cls: ClassInfo }> & { alreadyIn?: number }> {
  const code = rawCode.trim().toUpperCase();
  const found = isRemote ? await R.getClassByCode(code) : await db.getFirstAsync<RawClass>(`${CLASS_SELECT} WHERE c.code = ?`, code);
  if (!found) return { ok: false, error: 'No class uses that code. Check it with your teacher.' };
  const cls = isRemote ? (found as ClassInfo) : toClass(found as RawClass);
  if (await getMembership(db, cls.id, studentId))
    return { ok: false, error: `You are already in ${cls.name}.`, alreadyIn: cls.id };
  if (!cls.accepting) return { ok: false, error: `${cls.name} is not accepting new students right now.` };
  if (isFull(cls)) return { ok: false, error: `${cls.name} is full (${cls.max_students} students).` };
  return { ok: true, cls };
}

export async function joinClass(
  db: SQLiteDatabase,
  f: { classId: number; studentId: number; nickname: string; icon: string },
): Promise<Result> {
  const nickname = f.nickname.trim().replace(/\s+/g, ' ');
  const cls = await getClass(db, f.classId);
  if (!cls) return { ok: false, error: 'That class no longer exists.' };
  if (await getMembership(db, cls.id, f.studentId)) return { ok: true };
  if (!cls.accepting) return { ok: false, error: `${cls.name} stopped accepting new students.` };
  if (isFull(cls)) return { ok: false, error: `${cls.name} is full.` };
  if (nickname.length < 2) return { ok: false, field: 'nickname', error: 'Nickname needs at least 2 characters.' };
  if (isRemote) return R.joinClass({ classId: cls.id, nickname, icon: f.icon });
  if (await db.getFirstAsync('SELECT 1 FROM members WHERE class_id = ? AND nickname = ?', cls.id, nickname))
    return { ok: false, field: 'nickname', error: 'Someone in this class already uses that nickname.' };
  if (await db.getFirstAsync('SELECT 1 FROM members WHERE class_id = ? AND icon = ?', cls.id, f.icon))
    return { ok: false, field: 'icon', error: 'That icon was just taken. Pick another one.' };

  await db.runAsync(
    'INSERT INTO members (class_id, student_id, nickname, icon, joined_at) VALUES (?, ?, ?, ?, ?)',
    cls.id, f.studentId, nickname, f.icon, Date.now(),
  );
  notifyChange();
  return { ok: true };
}

export async function removeMember(db: SQLiteDatabase, classId: number, studentId: number) {
  if (isRemote) return R.removeMember(classId, studentId);
  await db.runAsync('DELETE FROM members WHERE class_id = ? AND student_id = ?', classId, studentId);
  notifyChange();
}

/* ---------- Quiz sets and live games ---------- */

export async function quizSets(db: SQLiteDatabase, classId: number): Promise<QuizSet[]> {
  if (isRemote) return R.quizSets(classId);
  const rows = await db.getAllAsync<RawQuizSet>(
    'SELECT id, class_id, title, question_count, bank FROM quiz_sets WHERE class_id = ? ORDER BY created_at, id',
    classId,
  );
  return withQuestions(db, rows);
}

export async function getQuizSet(db: SQLiteDatabase, id: number): Promise<QuizSet | null> {
  if (isRemote) return R.getQuizSet(id);
  const r = await db.getFirstAsync<RawQuizSet>(
    'SELECT id, class_id, title, question_count, bank FROM quiz_sets WHERE id = ?',
    id,
  );
  return r ? (await withQuestions(db, [r]))[0] : null;
}

/** A new, empty quiz set. The teacher adds questions in the question editor. */
export async function addQuizSet(db: SQLiteDatabase, classId: number, title: string): Promise<Result<{ id: number }>> {
  const t = title.trim();
  if (t.length < 2) return { ok: false, field: 'title', error: 'Give the quiz set a title.' };
  if (t.length > 40) return { ok: false, field: 'title', error: 'Keep the title under 40 characters.' };
  if (isRemote) return R.addQuizSet(classId, t);
  const r = await db.runAsync(
    'INSERT INTO quiz_sets (class_id, title, question_count, created_at) VALUES (?, ?, 0, ?)',
    classId, t, Date.now(),
  );
  notifyChange();
  return { ok: true, id: r.lastInsertRowId };
}

/** Checks one question before it is saved. Returns an error message, or null when it is fine. */
export function checkQuestion(q: Question): string | null {
  if (q.text.trim().length < 5) return 'Write the question (at least 5 characters).';
  if (q.options.some((o) => !o.trim())) return 'Fill in all four answers.';
  const lower = q.options.map((o) => o.trim().toLowerCase());
  if (new Set(lower).size < 4) return 'The four answers must all be different.';
  if (q.answer < 0 || q.answer > 3) return 'Mark which answer is correct.';
  return null;
}

/** Saves the whole list of a set's questions (after adding, editing, deleting or moving one). */
export async function saveQuestions(db: SQLiteDatabase, setId: number, questions: Question[]) {
  const clean = questions.map((q) => ({
    text: q.text.trim(),
    options: q.options.map((o) => o.trim()) as Question['options'],
    answer: q.answer,
    why: q.why.trim(),
  }));
  if (isRemote) return R.saveQuestions(setId, clean);
  // Replace the set's rows in one transaction, so a half saved list never shows up.
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM questions WHERE quiz_set_id = ?', setId);
    for (const [i, q] of clean.entries()) {
      await db.runAsync(
        `INSERT INTO questions (quiz_set_id, position, text, option_a, option_b, option_c, option_d, answer, why)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        setId, i, q.text, q.options[0], q.options[1], q.options[2], q.options[3], q.answer, q.why,
      );
    }
    await db.runAsync('UPDATE quiz_sets SET question_count = ? WHERE id = ?', clean.length, setId);
  });
  notifyChange();
}

export async function renameQuizSet(db: SQLiteDatabase, setId: number, title: string): Promise<Result> {
  const t = title.trim();
  if (t.length < 2) return { ok: false, field: 'title', error: 'Give the quiz set a title.' };
  if (isRemote) {
    await R.renameQuizSet(setId, t.slice(0, 40));
    return { ok: true };
  }
  await db.runAsync('UPDATE quiz_sets SET title = ? WHERE id = ?', t.slice(0, 40), setId);
  notifyChange();
  return { ok: true };
}

export async function deleteQuizSet(db: SQLiteDatabase, setId: number) {
  if (isRemote) return R.deleteQuizSet(setId);
  await db.runAsync('DELETE FROM quiz_sets WHERE id = ?', setId);
  notifyChange();
}

/* ---------- Scores and leaderboards ---------- */

export type LeaderRow = {
  student_id: number;
  nickname: string;
  icon: string;
  /** Best single run score in the chosen time and game. */
  score: number;
  /** The game that best run was played in. */
  game: string;
  rank: number;
  /** The student's coins from every class, and the level they add up to. */
  coins: number;
  level: number;
};

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Saves a finished run. Only counts for students who are in the quiz set's class. */
export async function recordScore(
  db: SQLiteDatabase,
  f: { quizSetId: number; studentId: number; game: string; score: number; correct: number; total: number; coins: number },
) {
  const set = await getQuizSet(db, f.quizSetId);
  if (!set || !(await getMembership(db, set.class_id, f.studentId))) return false;
  if (isRemote) return R.recordScore({ ...f, classId: set.class_id });
  await db.runAsync(
    `INSERT INTO scores (class_id, student_id, quiz_set_id, game, score, correct, total, coins, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    set.class_id, f.studentId, set.id, f.game, f.score, f.correct, f.total, f.coins, Date.now(),
  );
  notifyChange();
  return true;
}

export type RecentRun = {
  id: number;
  class_id: number;
  class_name: string;
  game: string;
  score: number;
  correct: number;
  total: number;
  coins: number;
  created_at: number;
};

/** A student's latest finished runs from every class, newest first. */
export async function recentRuns(db: SQLiteDatabase, studentId: number, limit = 5) {
  if (isRemote) return R.recentRuns(studentId, limit);
  return db.getAllAsync<RecentRun>(
    `SELECT s.id, s.class_id, c.name AS class_name, s.game, s.score, s.correct, s.total, s.coins, s.created_at
     FROM scores s JOIN classes c ON c.id = s.class_id
     WHERE s.student_id = ?
     ORDER BY s.created_at DESC
     LIMIT ?`,
    studentId, limit,
  );
}

/** Best score and number of runs, from every class. */
export async function studentTotals(db: SQLiteDatabase, studentId: number) {
  if (isRemote) {
    const rows = await R.studentScores(studentId);
    return {
      runs: rows.length,
      best: rows.reduce((m, r) => Math.max(m, r.score), 0),
      correct: rows.reduce((n, r) => n + r.correct, 0),
      total: rows.reduce((n, r) => n + r.total, 0),
    };
  }
  const r = await db.getFirstAsync<{ runs: number; best: number | null; correct: number | null; total: number | null }>(
    'SELECT COUNT(*) AS runs, MAX(score) AS best, SUM(correct) AS correct, SUM(total) AS total FROM scores WHERE student_id = ?',
    studentId,
  );
  return { runs: r?.runs ?? 0, best: r?.best ?? 0, correct: r?.correct ?? 0, total: r?.total ?? 0 };
}

export type ClassActivity = {
  id: number;
  class_id: number;
  class_name: string;
  nickname: string;
  icon: string;
  game: string;
  score: number;
  correct: number;
  total: number;
  created_at: number;
};

/** The latest runs students finished in a teacher's classes, newest first. */
export async function teacherActivity(db: SQLiteDatabase, teacherId: number, limit = 6) {
  if (isRemote) return R.teacherActivity(teacherId, limit);
  return db.getAllAsync<ClassActivity>(
    `SELECT s.id, s.class_id, c.name AS class_name, m.nickname, m.icon, s.game, s.score, s.correct, s.total, s.created_at
     FROM scores s
     JOIN classes c ON c.id = s.class_id
     JOIN members m ON m.class_id = s.class_id AND m.student_id = s.student_id
     WHERE c.teacher_id = ?
     ORDER BY s.created_at DESC
     LIMIT ?`,
    teacherId, limit,
  );
}

/** Counts for the teacher home page: quiz sets, and games played this week in their classes. */
export async function teacherTotals(db: SQLiteDatabase, teacherId: number) {
  if (isRemote) return R.teacherTotals(teacherId, Date.now() - WEEK_MS);
  const sets = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM quiz_sets q JOIN classes c ON c.id = q.class_id WHERE c.teacher_id = ?',
    teacherId,
  );
  const week = await db.getFirstAsync<{ n: number; correct: number | null; total: number | null }>(
    `SELECT COUNT(*) AS n, SUM(s.correct) AS correct, SUM(s.total) AS total
     FROM scores s JOIN classes c ON c.id = s.class_id
     WHERE c.teacher_id = ? AND s.created_at >= ?`,
    teacherId, Date.now() - WEEK_MS,
  );
  return {
    sets: sets?.n ?? 0,
    runsThisWeek: week?.n ?? 0,
    accuracyThisWeek: week?.total ? Math.round(((week.correct ?? 0) / week.total) * 100) : null,
  };
}

/* ---------- Coins and level ---------- */

/** Coins for one run: 10 per correct answer, plus 1 for every 100 points. */
export function coinsForRun(score: number, correct: number) {
  return correct * 10 + Math.floor(score / 100);
}

/**
 * Total coins needed to reach `level`. Each level costs 100 more than the last:
 * level 2 at 100 coins, level 3 at 300, level 4 at 600, level 5 at 1000...
 */
export function coinsForLevel(level: number) {
  return 50 * level * (level - 1);
}

export function levelForCoins(coins: number) {
  let level = 1;
  while (coinsForLevel(level + 1) <= coins) level++;
  return level;
}

export type Wallet = {
  coins: number;
  level: number;
  /** Coins earned inside the current level, and how many that level needs. */
  intoLevel: number;
  levelSize: number;
};

/** A student's coins from every class, and the level those coins add up to. */
export async function getWallet(db: SQLiteDatabase, studentId: number): Promise<Wallet> {
  const coins = isRemote
    ? ((await R.coinsFor([studentId])).get(studentId) ?? 0)
    : ((await db.getFirstAsync<{ coins: number | null }>('SELECT SUM(coins) AS coins FROM scores WHERE student_id = ?', studentId))?.coins ?? 0);
  const level = levelForCoins(coins);
  return {
    coins,
    level,
    intoLevel: coins - coinsForLevel(level),
    levelSize: coinsForLevel(level + 1) - coinsForLevel(level),
  };
}

/**
 * Each student's best single run in the class since `since`, highest first.
 * Pass `game` to rank one game only. Students who left the class drop off the board.
 */
export async function leaderboard(
  db: SQLiteDatabase,
  classId: number,
  opts: { since?: number | 'all'; game?: string; limit?: number | null } = {},
): Promise<LeaderRow[]> {
  const since = opts.since === 'all' ? 0 : (opts.since ?? Date.now() - WEEK_MS);
  const limit = opts.limit === null ? -1 : (opts.limit ?? 5); // -1 means no limit in SQLite
  if (isRemote) {
    // Same ranking as the SQL below, worked out here from the class's runs.
    const { runs, members } = await R.classRuns(classId, since, opts.game);
    const best = new Map<number, { score: number; game: string; at: number }>();
    for (const r of runs) {
      const b = best.get(r.student_id);
      if (!b || r.score > b.score || (r.score === b.score && r.created_at < b.at)) best.set(r.student_id, { score: r.score, game: r.game, at: r.created_at });
    }
    const first = new Map<number, number>();
    for (const r of runs) first.set(r.student_id, Math.min(first.get(r.student_id) ?? Infinity, r.created_at));
    const rows = members
      .filter((m) => best.has(m.student_id))
      .map((m) => ({ m, b: best.get(m.student_id)! }))
      .sort((a, b) => b.b.score - a.b.score || first.get(a.m.student_id)! - first.get(b.m.student_id)!);
    const cut = limit < 0 ? rows : rows.slice(0, limit);
    const coins = await R.coinsFor(cut.map((x) => x.m.student_id));
    return cut.map(({ m, b }, i) => {
      const c = coins.get(m.student_id) ?? 0;
      return { student_id: m.student_id, nickname: m.nickname, icon: m.icon, score: b.score, game: b.game, rank: i + 1, coins: c, level: levelForCoins(c) };
    });
  }
  const g = opts.game ?? null;
  const rows = await db.getAllAsync<Omit<LeaderRow, 'rank' | 'level'>>(
    `SELECT m.student_id, m.nickname, m.icon, MAX(s.score) AS score,
       (SELECT b.game FROM scores b
         WHERE b.class_id = s.class_id AND b.student_id = m.student_id AND b.created_at >= ? AND (? IS NULL OR b.game = ?)
         ORDER BY b.score DESC, b.created_at ASC LIMIT 1) AS game,
       (SELECT COALESCE(SUM(c.coins), 0) FROM scores c WHERE c.student_id = m.student_id) AS coins
     FROM scores s
     JOIN members m ON m.class_id = s.class_id AND m.student_id = s.student_id
     WHERE s.class_id = ? AND s.created_at >= ? AND (? IS NULL OR s.game = ?)
     GROUP BY m.student_id
     ORDER BY score DESC, MIN(s.created_at) ASC
     LIMIT ?`,
    since, g, g, classId, since, g, g, limit,
  );
  return rows.map((r, i) => ({ ...r, rank: i + 1, level: levelForCoins(r.coins) }));
}

export async function getLiveGame(db: SQLiteDatabase, classId: number) {
  if (isRemote) return R.getLiveGame(classId);
  return db.getFirstAsync<LiveGame>('SELECT * FROM live_games WHERE class_id = ?', classId);
}

export async function startLiveGame(db: SQLiteDatabase, classId: number, game: string, quizSetId: number | null) {
  if (isRemote) return R.startLiveGame(classId, game, quizSetId);
  await db.runAsync(
    'INSERT OR REPLACE INTO live_games (class_id, game, quiz_set_id, started_at) VALUES (?, ?, ?, ?)',
    classId, game, quizSetId, Date.now(),
  );
  notifyChange();
}

export async function endLiveGame(db: SQLiteDatabase, classId: number) {
  if (isRemote) return R.endLiveGame(classId);
  await db.runAsync('DELETE FROM live_games WHERE class_id = ?', classId);
  notifyChange();
}
