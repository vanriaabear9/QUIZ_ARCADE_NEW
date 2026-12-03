import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View, useWindowDimensions } from 'react-native';

import {
  CHOICE_COLORS,
  CountdownOverlay,
  LETTERS,
  LetterChip,
  QuestionChoices,
  readSeconds,
  useCountdown,
} from '@/components/game-ui';
import { art, PixelArt } from '@/components/pixel';
import { NextQuestion, useQuiz } from '@/components/use-quiz';
import {
  Button,
  Card,
  Eyebrow,
  Feedback,
  Grid,
  Hearts,
  Hint,
  MiniStat,
  Pixel,
  ProgressBar,
  Row,
  Screen,
  Split,
  StatCard,
  T,
  TopBar,
  useMainWidth,
  useWide,
} from '@/components/ui';
import { colors, radius } from '@/theme';

const QUESTION_SECONDS = 15;
const START_LIVES = 3;
const CONTROLS_WIDTH = 230;
/** Keyboard key for each hole, laid out like a number pad: top row 7 8 9, middle 4 5 6, bottom 1 2 3. */
const HOLE_KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3'];
const MOLE_ROWS = art.mole.rows.slice(0, 5);

type Mole = { id: string; letter: number; born: number; until: number };
type Whack = { hole: number; at: number; ok: boolean };

export default function MoleQuiz() {
  const quiz = useQuiz();
  const { score, streak, last } = quiz;
  const wide = useWide();
  const mainW = useMainWidth();
  const { height } = useWindowDimensions();

  const W = Math.round(Math.max(300, Math.min(wide ? mainW - CONTROLS_WIDTH - 24 : mainW - 4, 640)));
  const H = Math.round(Math.max(360, Math.min(wide ? height - 280 : W * 1.05, W * 1.05, 560)));
  const holeH = (H - 68) / 3;

  const [started, setStarted] = useState(false);
  const [lives, setLives] = useState(START_LIVES);
  const [seconds, setSeconds] = useState(QUESTION_SECONDS);
  const [combo, setCombo] = useState(0);
  const [cleared, setCleared] = useState(false);
  const [, setFrame] = useState(0);
  const countdown = useCountdown();

  const game = useRef({
    up: {} as Record<number, Mole>, // hole index -> mole showing there
    whack: null as Whack | null,
    shown: {} as Record<string, number>, // how many times each answer has popped up this question
    nextSpawn: 0,
    doneAt: 0,
  });
  const quizRef = useRef(quiz);
  quizRef.current = quiz;

  const gameOver = lives <= 0 && cleared;
  const running = started && !cleared && countdown.count === 0;
  const playing = running && !quiz.answered;

  function setUpQuestion() {
    const g = game.current;
    g.up = {};
    g.whack = null;
    g.shown = {};
    g.nextSpawn = 0;
    g.doneAt = 0;
    setSeconds(QUESTION_SECONDS);
    setCleared(false);
    setFrame((f) => f + 1);
  }

  useEffect(() => {
    if (!quiz.ready) return;
    setUpQuestion();
    if (quiz.n > 1) countdown.start(readSeconds(quiz.question));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz.ready, quiz.n]);

  function begin() {
    setStarted(true);
    countdown.start(readSeconds(quiz.question));
  }

  function whack(hole: number) {
    if (!started && lives > 0) return begin();
    if (!playing) return;
    const g = game.current;
    const now = performance.now();
    const mole = g.up[hole];
    if (!mole || now > mole.until) {
      g.whack = { hole, at: now, ok: false }; // swing at an empty hole: just the hammer
      return;
    }
    const option = quiz.options.find((o) => o.id === mole.id)!;
    const ok = quiz.pick(option);
    g.whack = { hole, at: now, ok };
    if (ok) setCombo((c) => c + 1);
    else {
      setCombo(0);
      setLives((l) => l - 1);
    }
    // the hit mole stays down; show the right one popping up so players learn it
    delete g.up[hole];
    if (!ok) {
      const right = quiz.options.findIndex((o) => o.ok);
      const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((h) => h !== hole && !g.up[h]);
      g.up = {};
      const spot = free[Math.floor(Math.random() * free.length)] ?? 4;
      g.up[spot] = { id: quiz.options[right].id, letter: right, born: now, until: now + 5000 };
    }
    g.doneAt = now + 1100;
  }

  // Game loop: moles pop up in random holes, stay a moment, then duck back down.
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const upTime = Math.max(800, 1700 - quiz.n * 80); // ms a mole stays up, shorter every question
    const atOnce = quiz.n > 5 ? 3 : 2; // moles up at the same time

    const tick = () => {
      const now = performance.now();
      const g = game.current;
      const q = quizRef.current;

      if (q.answered) {
        if (g.doneAt && now > g.doneAt) setCleared(true);
      } else {
        for (const h of Object.keys(g.up)) if (now > g.up[Number(h)].until + 200) delete g.up[Number(h)];
        const upIds = new Set(Object.values(g.up).map((m) => m.id));
        if (Object.keys(g.up).length < atOnce && now > g.nextSpawn) {
          // pick the answer that has shown the least, so every choice gets a fair chance
          const waiting = q.options.filter((o) => !upIds.has(o.id));
          waiting.sort((a, b) => (g.shown[a.id] ?? 0) - (g.shown[b.id] ?? 0) || Math.random() - 0.5);
          const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((h) => !g.up[h] && g.whack?.hole !== h);
          const o = waiting[0];
          if (o && free.length) {
            const hole = free[Math.floor(Math.random() * free.length)];
            g.up[hole] = { id: o.id, letter: q.options.indexOf(o), born: now, until: now + upTime };
            g.shown[o.id] = (g.shown[o.id] ?? 0) + 1;
            g.nextSpawn = now + 250 + Math.random() * 350;
          }
        }
      }
      setFrame((f) => f + 1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, quiz.n]);

  // Question timer: running out counts as a wrong answer and costs a life.
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [playing]);

  useEffect(() => {
    if (seconds === 0 && playing) {
      quiz.timeout('Time up!');
      setCombo(0);
      setLives((l) => l - 1);
      game.current.doneAt = performance.now() + 900;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds]);

  // Keys 1 to 9 whack the matching hole.
  const whackRef = useRef(whack);
  whackRef.current = whack;
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const i = HOLE_KEYS.indexOf(e.key);
      if (i >= 0 && !e.repeat) {
        e.preventDefault();
        whackRef.current(i);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!quiz.ready) return null;
  const g = game.current;
  const now = typeof performance !== 'undefined' ? performance.now() : 0;

  return (
    <Screen>
      <TopBar
        title="WHACK A MOLE QUIZ"
        color={colors.orange}
        backLabel="Back to arcade"
        right={
          <Row>
            <MiniStat label="Combo" value={`x${combo}`} color={colors.orange} />
            <MiniStat label="Score" value={score} />
          </Row>
        }
      />
      <QuestionChoices quiz={quiz} />

      <Split
        main={
          <View
            style={{
              flexDirection: wide ? 'row' : 'column',
              alignItems: wide ? 'flex-start' : 'center',
              justifyContent: 'center',
              gap: wide ? 24 : 14,
            }}>
            <View
              style={{
                width: W + 4,
                height: H + 4,
                borderWidth: 2,
                borderColor: colors.orange,
                borderRadius: radius.lg,
                backgroundColor: '#2F6B3A',
                overflow: 'hidden',
                padding: 14,
                paddingTop: 50,
                flexDirection: 'row',
                flexWrap: 'wrap',
              }}>
              {HOLE_KEYS.map((key, hole) => {
                const mole = g.up[hole];
                const age = mole ? now - mole.born : 0;
                const left = mole ? mole.until - now : 0;
                // pop up quickly, then sink back down at the end of its time
                const rise = mole ? Math.min(1, age / 140) * Math.min(1, Math.max(0, left + 200) / 200) : 0;
                const hit = g.whack?.hole === hole ? g.whack : null;
                const swing = hit ? Math.min(1, (now - hit.at) / 110) : 1;
                const showHit = hit && now - hit.at < 700;
                return (
                  <Pressable
                    key={hole}
                    accessibilityRole="button"
                    accessibilityLabel={mole ? `Hole ${key}: mole with answer ${LETTERS[mole.letter]}` : `Hole ${key}: empty`}
                    onPressIn={() => whack(hole)}
                    style={{ width: '33.33%', height: holeH, alignItems: 'center', justifyContent: 'flex-end' }}>
                    {/* the mole holding its answer sign */}
                    <View style={{ height: holeH - 26, width: '100%', overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' }}>
                      {mole && (
                        <View style={{ alignItems: 'center', transform: [{ translateY: (1 - rise) * (holeH - 20) }] }}>
                          <View
                            style={{
                              marginBottom: 2,
                              borderRadius: 6,
                              borderWidth: 2,
                              borderColor: colors.bg,
                              backgroundColor: CHOICE_COLORS[mole.letter],
                            }}>
                            <LetterChip i={mole.letter} size={28} />
                          </View>
                          <PixelArt rows={[...MOLE_ROWS]} palette={art.mole.palette} size={6} />
                        </View>
                      )}
                    </View>

                    {/* hole */}
                    <View
                      style={{
                        width: '82%',
                        height: 26,
                        borderRadius: 40,
                        backgroundColor: '#1C130C',
                        borderTopWidth: 4,
                        borderColor: '#4A3524',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <Pixel size={8} color={colors.muted}>
                        {key}
                      </Pixel>
                    </View>

                    {/* hammer swing and BONK */}
                    {showHit && (
                      <View pointerEvents="none" style={{ position: 'absolute', top: 6, alignItems: 'center' }}>
                        <View style={{ transform: [{ rotate: `${-50 + swing * 50}deg` }], alignItems: 'center' }}>
                          <View style={{ width: 46, height: 22, borderRadius: 4, backgroundColor: '#8A5E3D', borderWidth: 2, borderColor: colors.bg }} />
                          <View style={{ width: 8, height: 34, backgroundColor: '#C9A27A', borderWidth: 2, borderColor: colors.bg, marginTop: -2 }} />
                        </View>
                        {quiz.answered && (
                          <Pixel size={11} color={hit.ok ? colors.green : colors.red} style={{ marginTop: 4 }}>
                            {hit.ok ? 'BONK!' : 'OOPS'}
                          </Pixel>
                        )}
                      </View>
                    )}
                  </Pressable>
                );
              })}

              {/* time left, on the board */}
              {started && !gameOver && (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: 8,
                    alignSelf: 'center',
                    left: (W + 4) / 2 - 80,
                    width: 160,
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    gap: 5,
                    borderRadius: radius.pill,
                    backgroundColor: 'rgba(14,16,34,0.55)',
                    alignItems: 'center',
                    zIndex: 10,
                  }}>
                  <Row gap={8}>
                    <T size={11} weight="bold" color={colors.muted}>
                      TIME
                    </T>
                    <Pixel size={14} color={seconds <= 5 ? colors.red : colors.yellow}>
                      0:{String(seconds).padStart(2, '0')}
                    </Pixel>
                  </Row>
                  <View style={{ alignSelf: 'stretch' }}>
                    <ProgressBar value={seconds / QUESTION_SECONDS} color={seconds <= 5 ? colors.red : colors.orange} height={6} />
                  </View>
                </View>
              )}

              <CountdownOverlay count={started && !gameOver && !cleared ? countdown.count : 0} verb="whack" />

              {(!started || gameOver) && (
                <View style={overlay}>
                  <Pixel size={14} color={gameOver ? colors.red : colors.orange}>
                    {gameOver ? 'GAME OVER' : 'READY?'}
                  </Pixel>
                  <T size={14} color={colors.soft} style={{ textAlign: 'center' }}>
                    {gameOver
                      ? 'You ran out of lives.'
                      : 'Moles pop up holding answer letters. Whack the one with the right answer before time runs out.'}
                  </T>
                  {gameOver ? (
                    <Button label="See results" onPress={() => quiz.showResults('Whack a Mole Quiz')} />
                  ) : (
                    <Button label="Start" onPress={begin} />
                  )}
                </View>
              )}
            </View>

            <View style={{ width: wide ? CONTROLS_WIDTH : '100%', alignItems: 'stretch', gap: 12 }}>
              <View style={{ alignSelf: 'center', gap: 4 }}>
                {[0, 1, 2].map((r) => (
                  <Row key={r} gap={4}>
                    {[0, 1, 2].map((c) => {
                      const k = r * 3 + c;
                      const lit = g.whack?.hole === k && now - g.whack.at < 250;
                      return (
                        <View
                          key={c}
                          style={{
                            width: 34,
                            height: 30,
                            borderRadius: 6,
                            borderWidth: 2,
                            borderBottomWidth: lit ? 2 : 4,
                            borderColor: lit ? colors.orange : colors.border,
                            backgroundColor: lit ? colors.orange : colors.card,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}>
                          <Pixel size={9} color={lit ? colors.bg : colors.muted}>
                            {HOLE_KEYS[k]}
                          </Pixel>
                        </View>
                      );
                    })}
                  </Row>
                ))}
              </View>
              <T size={12} color={colors.muted} style={{ textAlign: 'center' }}>
                Click or tap a mole, or press the key shown in its hole.
              </T>
              <Feedback text={last?.text ?? null} ok={last?.ok ?? null} />
              {cleared && lives > 0 && <NextQuestion quiz={quiz} game="Whack a Mole Quiz" />}
            </View>
          </View>
        }
        side={
          <>
            <StatCard label="Score" value={String(score)} />
            <StatCard label="Lives" note={`${Math.max(0, lives)} of ${START_LIVES} left`}>
              <Hearts left={Math.max(0, lives)} total={START_LIVES} />
            </StatCard>
            <Grid.Full>
              <Card style={{ gap: 8, padding: 14 }}>
                <Eyebrow>Progress</Eyebrow>
                <ProgressBar value={quiz.correct / quiz.total} color={colors.orange} />
                <T size={13} color={colors.soft}>
                  {quiz.correct} of {quiz.total} correct · streak x{streak}
                </T>
              </Card>
            </Grid.Full>
            <Grid.Full>
              <Card style={{ gap: 6, padding: 14 }}>
                <Eyebrow>Rules</Eyebrow>
                <T size={14} color={colors.soft}>
                  Moles pop up and hide again, each holding an answer letter. Whack the right one before the timer ends.
                  A wrong mole or running out of time costs a life. Moles get quicker every question.
                </T>
              </Card>
            </Grid.Full>
            <Grid.Full>
              <Button label="End run and see results" variant="secondary" onPress={() => quiz.showResults('Whack a Mole Quiz')} />
            </Grid.Full>
          </>
        }
      />
      <Hint>Each hole has a number key laid out like a number pad: 7 8 9 on top, 4 5 6 in the middle, 1 2 3 at the bottom.</Hint>
    </Screen>
  );
}

const overlay = {
  position: 'absolute' as const,
  inset: 0,
  backgroundColor: 'rgba(5,6,15,0.82)',
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  padding: 20,
  gap: 12,
  zIndex: 30,
};
