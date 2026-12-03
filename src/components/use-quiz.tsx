import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/components/auth';
import { Button, Card, T } from '@/components/ui';
import { questionsFor, SAMPLE_SUBJECT } from '@/data/question-bank';
import { useLiveQuery } from '@/db/live';
import { coinsForRun, getQuizSet, getWallet, recordScore } from '@/db/queries';
import { colors } from '@/theme';

export type Option = { id: string; label: string; ok: boolean };
export type Mistake = { q: string; yours: string; right: string; why: string };

const IDS = ['a', 'b', 'c', 'd'];
const PRAISE = ['Correct!', 'Nice one!', 'Great!'];

/**
 * Runs a quiz set inside a game: one question at a time, locked after the first answer,
 * then "Next question" until the last one. The set comes from the `?set=<quiz set id>` route param.
 */
export function useQuiz(points = 100) {
  const db = useSQLiteContext();
  const { user } = useAuth();
  const { set } = useLocalSearchParams<{ set?: string }>();
  const setId = Number(set) || 0;
  const quizSet = useLiveQuery(`quiz-set:${setId}`, (db) => (setId ? getQuizSet(db, setId) : Promise.resolve(null)));

  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [last, setLast] = useState<{ text: string; ok: boolean } | null>(null);
  /** Every question missed this run, for the review on the results screen. */
  const [mistakes, setMistakes] = useState<Mistake[]>([]);

  // The teacher's own questions when the set has some, otherwise its sample bank.
  const questions = quizSet?.questions?.length ? quizSet.questions : questionsFor(quizSet?.bank);
  const title = quizSet?.title ?? `${SAMPLE_SUBJECT} sample`;
  const total = questions.length;
  const q = questions[Math.min(index, total - 1)];
  const options: Option[] = q.options.map((label, i) => ({ id: IDS[i], label, ok: i === q.answer }));
  const answered = picked !== null;
  const isLast = index >= total - 1;

  /** Answer the current question. Only the first answer counts. Returns whether it was right. */
  function pick(o: Option) {
    if (answered) return false;
    setPicked(o.id);
    if (o.ok) {
      const next = streak + 1;
      setStreak(next);
      setBestStreak((b) => Math.max(b, next));
      setCorrect((c) => c + 1);
      setScore((s) => s + points * next);
      setLast({ text: `${PRAISE[next % PRAISE.length]} ${o.label} is right`, ok: true });
    } else {
      setStreak(0);
      setLast({ text: `Not ${o.label}. Answer: ${q.options[q.answer]}`, ok: false });
      setMistakes((m) => [...m, { q: q.text, yours: o.label, right: q.options[q.answer], why: q.why }]);
    }
    return o.ok;
  }

  /** Extra points from the game itself (like clearing lines in Tetris), on top of answer points. */
  function addPoints(n: number) {
    if (n > 0) setScore((s) => s + n);
  }

  /** The player ran out of time (or crashed) before answering. Counts as wrong and locks the question. */
  function timeout(reason = 'Time up!') {
    if (answered) return;
    setPicked('timeout');
    setStreak(0);
    setLast({ text: `${reason} Answer: ${q.options[q.answer]}`, ok: false });
    setMistakes((m) => [...m, { q: q.text, yours: `No answer (${reason.replace(/[!.]$/, '').toLowerCase()})`, right: q.options[q.answer], why: q.why }]);
  }

  function next() {
    if (isLast) return;
    setIndex((i) => i + 1);
    setPicked(null);
    setLast(null);
  }

  async function showResults(game: string) {
    // Runs from a class quiz set count toward that class leaderboard, and earn coins.
    const coins = coinsForRun(score, correct);
    let saved = false;
    let levelBefore = 0;
    if (quizSet && user?.role === 'student' && score > 0) {
      try {
        levelBefore = (await getWallet(db, user.id)).level;
        saved = await recordScore(db, { quizSetId: quizSet.id, studentId: user.id, game, score, correct, total, coins });
      } catch {
        // A failed save should not block the results screen.
      }
    }
    router.push({
      pathname: '/results',
      params: {
        game,
        score: String(score),
        correct: String(correct),
        total: String(total),
        streak: String(bestStreak),
        set: title,
        coins: saved ? String(coins) : '0',
        answered: String(picked !== null ? index + 1 : index),
        mistakes: JSON.stringify(mistakes),
        ...(saved ? { levelBefore: String(levelBefore) } : {}),
        ...(quizSet ? { classId: String(quizSet.class_id) } : {}),
      },
    });
  }

  return {
    /** False until the quiz set loads from the database. */
    ready: !setId || quizSet !== undefined,
    title,
    question: q,
    options,
    /** 1-based question number. */
    n: index + 1,
    total,
    picked,
    /** Same shape the games used before: the set of picked option ids. */
    used: new Set(picked ? [picked] : []),
    answered,
    isLast,
    score,
    streak,
    correct,
    last,
    pick,
    timeout,
    addPoints,
    next,
    showResults,
  };
}

export type Quiz = ReturnType<typeof useQuiz>;

/**
 * Shown once a question is answered: the explanation and "Next question" (or "See results" on the last one).
 * On a computer, pressing Enter does the same as the button.
 */
export function NextQuestion({ quiz, game, onNext }: { quiz: Quiz; game: string; onNext?: () => void }) {
  const visible = quiz.answered;
  const used = useRef(false);

  function go() {
    if (used.current) return; // Enter and a click at the same time should only move on once
    used.current = true;
    if (quiz.isLast) {
      quiz.showResults(game);
    } else {
      quiz.next();
      onNext?.();
    }
  }
  const goRef = useRef(go);
  goRef.current = go;

  useEffect(() => {
    if (!visible) return;
    used.current = false;
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.repeat) {
        e.preventDefault();
        goRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible]);

  if (!visible) return null;
  const enter = Platform.OS === 'web' ? '  ⏎ Enter' : '';
  return (
    <Card borderColor={quiz.last?.ok ? colors.green : colors.red} style={{ gap: 12, padding: 14 }}>
      <T size={14} color={colors.soft}>
        {quiz.question.why}
      </T>
      <Button label={`${quiz.isLast ? 'See results' : 'Next question'}${enter}`} onPress={go} />
    </Card>
  );
}
