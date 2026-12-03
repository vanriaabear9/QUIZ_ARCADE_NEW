import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View, useWindowDimensions } from 'react-native';

import {
  ActionButton,
  CHOICE_COLORS,
  CountdownOverlay,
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

// Stepped bands fake the sky gradient from the design, and fit the pixel look.
const sky = ['#28388A', '#2F449A', '#3A52A8', '#4561B6', '#5070C3', '#5B7ECF'];
const GROUND = 44;
const PIPE_W = 54;
const BAR = 10; // thickness of the pipe pieces between gaps
const BIRD_PX = 4; // pixel size of the bird art (10 x 5 pixels)
const BIRD_W = 10 * BIRD_PX;
const BIRD_H = 5 * BIRD_PX;
const GRAVITY = 1050; // px per second²
const FLAP = -330; // px per second, upward kick (about 50 px per flap)
const MAX_FALL = 420;
const START_LIVES = 3;
/** Width of the column beside the board that holds the Flap button and Next question. */
const CONTROLS_WIDTH = 230;

type Gap = { id: string; letter: number; top: number };

export default function FlappyQuiz() {
  const quiz = useQuiz();
  const { score, streak, last } = quiz;
  const wide = useWide();
  const mainW = useMainWidth();
  const { height } = useWindowDimensions();

  // Board size: fits beside the controls on laptops and inside the window height.
  const W = Math.round(Math.max(280, Math.min(wide ? mainW - CONTROLS_WIDTH - 24 : mainW - 4, 760)));
  const H = Math.round(Math.max(420, Math.min(wide ? height - 280 : 480, 520)));
  const playH = H - GROUND;
  // Thin pipe pieces and tall gaps: 4 gaps share almost the whole sky.
  const bar = BAR;
  const gapH = (playH - 5 * bar) / 4;
  const birdX = Math.round(W * 0.22);

  const [started, setStarted] = useState(false);
  const [lives, setLives] = useState(START_LIVES);
  const [pipes, setPipes] = useState(0);
  const [crash, setCrash] = useState<string | null>(null);
  const [flapPulse, setFlapPulse] = useState(0);
  /** True once the bird has finished flying through (or bonking on) the pipe. Then Next question shows. */
  const [cleared, setCleared] = useState(false);
  const [, setFrame] = useState(0);
  const countdown = useCountdown();

  const game = useRef({
    y: 0,
    vy: 0,
    pipeX: 0,
    waiting: true, // bird hovers until the first flap
    gaps: [] as Gap[],
    invulnUntil: 0,
    /**
     * flying: the player steers.
     * passing: the answer is in, the bird glides through its gap on its own.
     * bonk: the bird hit the pipe and tumbles down.
     */
    phase: 'flying' as 'flying' | 'passing' | 'bonk',
    /** The gap the bird went through and whether it was right, to light it up. */
    result: null as { gapId: string; ok: boolean } | null,
    phaseUntil: 0,
  });
  const quizRef = useRef(quiz);
  quizRef.current = quiz;
  const livesRef = useRef(lives);
  livesRef.current = lives;

  const gameOver = lives <= 0 && cleared;
  const running = started && !cleared && countdown.count === 0;
  const steering = running && game.current.phase === 'flying';

  // Each question: the gaps get shuffled, the pipe starts off screen and the bird goes back to the middle.
  function setUpQuestion() {
    const order = [...quiz.options].sort(() => Math.random() - 0.5);
    const g = game.current;
    g.gaps = order.map((o, i) => ({
      id: o.id,
      letter: quiz.options.findIndex((x) => x.id === o.id),
      top: bar + i * (gapH + bar),
    }));
    g.pipeX = W + 20;
    g.y = playH / 2 - BIRD_H / 2;
    g.vy = 0;
    g.waiting = true;
    g.phase = 'flying';
    g.result = null;
    setCleared(false);
    setFrame((f) => f + 1);
  }

  useEffect(() => {
    if (!quiz.ready) return;
    setUpQuestion();
    if (quiz.n > 1) countdown.start(readSeconds(quiz.question));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz.ready, quiz.n, W, H]);

  function begin() {
    setStarted(true);
    countdown.start(readSeconds(quiz.question));
  }

  function flap() {
    setFlapPulse((p) => p + 1);
    if (!started && lives > 0) return begin();
    if (!steering) return;
    const g = game.current;
    g.waiting = false;
    g.vy = FLAP;
  }

  function loseLife(reason: string) {
    setLives((l) => l - 1);
    setCrash(reason);
  }

  // Game loop: gravity, the moving pipe, deciding the answer, then the fly-through.
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let lastT = 0;
    const speed = 95 + quiz.n * 6; // px per second, a bit faster each question

    const tick = (t: number) => {
      const dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0;
      lastT = t;
      const g = game.current;
      const q = quizRef.current;

      if (g.phase === 'passing') {
        // Glide to the middle of the chosen gap and keep going until the pipe is behind the bird.
        const gap = g.gaps.find((gp) => gp.id === g.result?.gapId);
        if (gap) g.y += (gap.top + gapH / 2 - BIRD_H / 2 - g.y) * Math.min(1, dt * 10);
        g.vy = 0;
        g.pipeX -= speed * 1.3 * dt;
        if (g.pipeX + PIPE_W < birdX - 30) setCleared(true);
      } else if (g.phase === 'bonk') {
        // Bounce off the pipe and fall to the ground.
        g.vy = Math.min(MAX_FALL * 1.5, g.vy + GRAVITY * dt);
        g.y = Math.min(playH - BIRD_H, g.y + g.vy * dt);
        if (t > g.phaseUntil && g.y >= playH - BIRD_H) setCleared(true);
      } else if (g.waiting) {
        g.y = playH / 2 - BIRD_H / 2 + Math.sin(t / 250) * 6;
      } else {
        g.vy = Math.min(MAX_FALL, g.vy + GRAVITY * dt);
        g.y += g.vy * dt;
        if (g.y < 0) {
          g.y = 0;
          g.vy = 0;
        }
        g.pipeX -= speed * dt;

        // hit the ground: lose a life, the bird resets and waits for a flap
        if (g.y + BIRD_H >= playH) {
          loseLife('Crash! Flap to fly again.');
          g.y = playH / 2 - BIRD_H / 2;
          g.vy = 0;
          g.waiting = true;
          g.invulnUntil = performance.now() + 800;
          if (livesRef.current <= 1) setCleared(true); // that was the last life
        }

        // The answer is decided the moment the bird's beak reaches the pipe:
        // whichever gap the middle of the bird lines up with is the answer it picked.
        const reached = birdX + BIRD_W >= g.pipeX;
        if (reached && !q.answered && performance.now() > g.invulnUntil) {
          const mid = g.y + BIRD_H / 2;
          const inGap = g.gaps.find((gp) => mid >= gp.top - 4 && mid <= gp.top + gapH + 4);
          if (!inGap) {
            q.timeout('Bonk! You hit the pipe.');
            loseLife('Bonk! You hit the pipe.');
            g.phase = 'bonk';
            g.vy = -180;
            g.phaseUntil = t + 600;
          } else {
            const option = q.options.find((o) => o.id === inGap.id)!;
            const ok = q.pick(option);
            if (ok) setPipes((p) => p + 1);
            else setLives((l) => l - 1);
            g.phase = 'passing';
            g.result = { gapId: inGap.id, ok };
          }
        }
      }
      setFrame((f) => f + 1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, quiz.n, W, H]);

  // Space, up arrow or W to flap when playing in a browser.
  const flapRef = useRef(flap);
  flapRef.current = flap;
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        flapRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!quiz.ready) return null;
  const g = game.current;
  const pipeTop = (i: number) => (i === 0 ? 0 : g.gaps[i - 1].top + gapH);

  return (
    <Screen>
      <TopBar
        title="FLAPPY QUIZ"
        color={colors.cyan}
        backLabel="Back to arcade"
        right={
          <Row>
            <MiniStat label="Pipes" value={pipes} color={colors.cyan} />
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
            <Pressable
              accessibilityLabel="Flap"
              onPressIn={flap}
              style={{ width: W + 4, height: H + 4, borderWidth: 2, borderColor: colors.cyan, borderRadius: radius.lg, overflow: 'hidden' }}>
              {sky.map((c, i) => (
                <View
                  key={c}
                  style={{ position: 'absolute', left: 0, right: 0, top: (i * playH) / sky.length, height: playH / sky.length + 1, backgroundColor: c }}
                />
              ))}
              <View style={[cloud, { left: 30, top: 40 }]} />
              <View style={[cloud, { right: 90, top: 90, width: 60 }]} />

              {/* pipe: one gap per answer, a letter chip shows which answer each gap is */}
              {g.gaps.length > 0 &&
                [...g.gaps, null].map((gp, i) => {
                  const top = pipeTop(i);
                  const bottom = gp ? gp.top : playH;
                  return (
                    <View
                      key={`seg${i}`}
                      style={{
                        position: 'absolute',
                        left: g.pipeX,
                        top,
                        width: PIPE_W,
                        height: Math.max(0, bottom - top),
                        backgroundColor: colors.green,
                        borderWidth: 3,
                        borderColor: '#2E9E5B',
                      }}
                    />
                  );
                })}

              {/* the gaps: colored sections of the same pole, each with its answer letter */}
              {g.gaps.map((gp) => {
                const c = CHOICE_COLORS[gp.letter];
                return (
                  <View
                    key={gp.id}
                    style={{
                      position: 'absolute',
                      left: g.pipeX,
                      top: gp.top,
                      width: PIPE_W,
                      height: gapH,
                      backgroundColor: `${c}55`,
                      borderLeftWidth: 3,
                      borderRightWidth: 3,
                      borderColor: c,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <LetterChip i={gp.letter} size={30} />
                  </View>
                );
              })}

              {g.result &&
                g.gaps
                  .filter((gp) => gp.id === g.result!.gapId)
                  .map((gp) => (
                    <View
                      key={`hit-${gp.id}`}
                      style={{
                        position: 'absolute',
                        left: g.pipeX - 6,
                        top: gp.top,
                        width: PIPE_W + 12,
                        height: gapH,
                        borderRadius: 8,
                        borderWidth: 3,
                        borderColor: g.result!.ok ? colors.green : colors.red,
                        backgroundColor: 'transparent',
                      }}
                    />
                  ))}

              {/* bird */}
              <View style={{ position: 'absolute', left: birdX, top: g.y, transform: [{ rotate: `${Math.max(-25, Math.min(40, g.vy / 12))}deg` }] }}>
                <PixelArt rows={[...art.bird.rows]} palette={art.bird.palette} size={BIRD_PX} />
              </View>
              {steering && g.waiting && (
                <View style={{ position: 'absolute', left: birdX + BIRD_W + 8, top: g.y - 2, backgroundColor: colors.white, borderRadius: 6, paddingHorizontal: 6 }}>
                  <T size={12} weight="bold" color={colors.bg}>
                    tap to flap
                  </T>
                </View>
              )}

              {/* ground */}
              <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: GROUND, backgroundColor: colors.brown, borderTopWidth: 6, borderColor: colors.green }} />

              <CountdownOverlay count={started && !gameOver && !cleared ? countdown.count : 0} verb="flap" />

              {(!started || gameOver) && (
                <View style={overlay}>
                  <Pixel size={14} color={gameOver ? colors.red : colors.cyan}>
                    {gameOver ? 'GAME OVER' : 'READY?'}
                  </Pixel>
                  <T size={14} color={colors.soft} style={{ textAlign: 'center' }}>
                    {gameOver
                      ? 'You ran out of lives.'
                      : 'Fly through the gap with the letter of the right answer. Tap, press Space, or hit FLAP.'}
                  </T>
                  {gameOver ? (
                    <Button label="See results" onPress={() => quiz.showResults('Flappy Quiz')} />
                  ) : (
                    <Button label="Start" onPress={begin} />
                  )}
                </View>
              )}
            </Pressable>

            <View style={{ width: wide ? CONTROLS_WIDTH : '100%', alignItems: 'stretch', gap: 12 }}>
              <ActionButton label="FLAP" keyLabel="SPACE" onPress={flap} pulse={flapPulse} accent={colors.cyan} />
              <T size={12} color={colors.muted} style={{ textAlign: 'center' }}>
                Keys: Space, ↑ or W
              </T>
              <Feedback text={crash && !last ? crash : (last?.text ?? null)} ok={last?.ok ?? (crash ? false : null)} />
              {cleared && !gameOver && lives > 0 && (
                <NextQuestion
                  quiz={quiz}
                  game="Flappy Quiz"
                  onNext={() => {
                    setCrash(null);
                  }}
                />
              )}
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
                <ProgressBar value={quiz.correct / quiz.total} color={colors.cyan} />
                <T size={13} color={colors.soft}>
                  {quiz.correct} of {quiz.total} correct · streak x{streak}
                </T>
              </Card>
            </Grid.Full>
            <Grid.Full>
              <Card style={{ gap: 6, padding: 14 }}>
                <Eyebrow>Rules</Eyebrow>
                <T size={14} color={colors.soft}>
                  Each pipe has one gap per answer. Fly through the right one to score. A wrong gap, hitting the pipe, or
                  the ground costs a life. The pipes get faster every question.
                </T>
              </Card>
            </Grid.Full>
            <Grid.Full>
              <Button label="End run and see results" variant="secondary" onPress={() => quiz.showResults('Flappy Quiz')} />
            </Grid.Full>
          </>
        }
      />
      <Hint>Tap the sky, press Space, or hit FLAP. Each colored part of the pipe is an answer you can fly through.</Hint>
    </Screen>
  );
}

const cloud = {
  position: 'absolute' as const,
  width: 72,
  height: 26,
  borderRadius: 13,
  backgroundColor: 'rgba(232,236,255,0.7)',
};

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
