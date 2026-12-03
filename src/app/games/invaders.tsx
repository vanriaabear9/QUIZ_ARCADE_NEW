import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View, useWindowDimensions } from 'react-native';

import { DButton, type Dir } from '@/components/controls';
import {
  ActionButton,
  CHOICE_COLORS,
  CountdownOverlay,
  LetterChip,
  QuestionChoices,
  readSeconds,
  useCountdown,
} from '@/components/game-ui';
import { PixelArt } from '@/components/pixel';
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

const ALIEN_ROWS = ['..X.....X..', '..XXXXXXX..', '.XX.XXX.XX.', 'XXXXXXXXXXX', 'X.XXXXXXX.X'];
const ALIEN_PX = 5;
const ALIEN_W = 11 * ALIEN_PX;
const ALIEN_H = 5 * ALIEN_PX;
const SHIP_W = 52;
const SHIP_H = 26;
const BULLET_SPEED = 520; // px per second
const SHIP_SPEED = 300; // px per second
const STEP_DOWN = 22; // how far the aliens drop each time they reach an edge
const START_LIVES = 3;
const CONTROLS_WIDTH = 230;

type Alien = { id: string; letter: number; x: number; y: number; alive: boolean };
type Boom = { x: number; y: number; ok: boolean; until: number };

const stars = Array.from({ length: 40 }, (_, i) => ({
  x: (i * 73) % 100,
  y: (i * 37) % 100,
  s: i % 5 === 0 ? 3 : 2,
}));

export default function InvadersQuiz() {
  const quiz = useQuiz();
  const { score, streak, last } = quiz;
  const wide = useWide();
  const mainW = useMainWidth();
  const { height } = useWindowDimensions();

  const W = Math.round(Math.max(300, Math.min(wide ? mainW - CONTROLS_WIDTH - 24 : mainW - 4, 760)));
  const H = Math.round(Math.max(400, Math.min(wide ? height - 280 : 460, 520)));
  const shipY = H - SHIP_H - 14;
  const baseY = shipY - 46; // aliens landing here means they got through

  const [started, setStarted] = useState(false);
  const [lives, setLives] = useState(START_LIVES);
  const [crash, setCrash] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);
  const [firePulse, setFirePulse] = useState(0);
  const [moving, setMoving] = useState<{ dir: Dir; pulse: number } | null>(null);
  const [, setFrame] = useState(0);
  const countdown = useCountdown();

  const game = useRef({
    aliens: [] as Alien[],
    dirX: 1,
    shipX: 0,
    bullet: null as { x: number; y: number } | null,
    held: { left: false, right: false },
    boom: null as Boom | null,
    phase: 'playing' as 'playing' | 'done',
    doneAt: 0,
  });
  const quizRef = useRef(quiz);
  quizRef.current = quiz;

  const gameOver = lives <= 0 && cleared;
  const running = started && !cleared && countdown.count === 0;
  const playing = running && game.current.phase === 'playing';

  function setUpWave() {
    const g = game.current;
    const n = quiz.options.length;
    const gap = Math.min(170, (W - 60) / n);
    const startX = W / 2 - ((n - 1) * gap) / 2;
    const order = [...quiz.options].sort(() => Math.random() - 0.5);
    g.aliens = order.map((o, i) => ({
      id: o.id,
      letter: quiz.options.findIndex((x) => x.id === o.id),
      x: startX + i * gap,
      y: 54,
      alive: true,
    }));
    g.dirX = 1;
    g.bullet = null;
    g.boom = null;
    g.phase = 'playing';
    if (!g.shipX) g.shipX = W / 2;
    g.shipX = Math.min(W - SHIP_W / 2, Math.max(SHIP_W / 2, g.shipX));
    setCleared(false);
    setFrame((f) => f + 1);
  }

  useEffect(() => {
    if (!quiz.ready) return;
    setUpWave();
    if (quiz.n > 1) countdown.start(readSeconds(quiz.question));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz.ready, quiz.n, W, H]);

  function begin() {
    setStarted(true);
    countdown.start(readSeconds(quiz.question));
  }

  function fire() {
    setFirePulse((p) => p + 1);
    if (!started && lives > 0) return begin();
    if (!playing) return;
    const g = game.current;
    if (!g.bullet) g.bullet = { x: g.shipX, y: shipY - 6 };
  }

  function hold(d: Dir, on: boolean) {
    if (d !== 'left' && d !== 'right') return;
    game.current.held[d] = on;
    if (on) setMoving((m) => ({ dir: d, pulse: (m?.pulse ?? 0) + 1 }));
  }

  // Game loop: ship, bullet, aliens marching side to side and down.
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let lastT = 0;
    const alienSpeed = 40 + quiz.n * 7; // px per second sideways, faster every wave

    const tick = (t: number) => {
      const dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0;
      lastT = t;
      const g = game.current;
      const q = quizRef.current;

      if (g.phase === 'done') {
        // Let the explosion play, then show Next question.
        if (t > g.doneAt) setCleared(true);
      } else {
        // ship
        if (g.held.left) g.shipX -= SHIP_SPEED * dt;
        if (g.held.right) g.shipX += SHIP_SPEED * dt;
        g.shipX = Math.min(W - SHIP_W / 2, Math.max(SHIP_W / 2, g.shipX));

        // aliens march; at an edge they all drop down and turn around
        const live = g.aliens.filter((a) => a.alive);
        let edge = false;
        for (const a of live) {
          a.x += g.dirX * alienSpeed * dt;
          if (a.x < ALIEN_W / 2 + 8 || a.x > W - ALIEN_W / 2 - 8) edge = true;
        }
        if (edge) {
          g.dirX *= -1;
          for (const a of live) a.y += STEP_DOWN;
        }

        // aliens reached the base: too slow
        if (live.some((a) => a.y + ALIEN_H > baseY)) {
          q.timeout('Too slow! The aliens landed.');
          setLives((l) => l - 1);
          setCrash('Too slow! The aliens landed.');
          g.phase = 'done';
          g.doneAt = t + 900;
        }

        // bullet
        if (g.bullet) {
          g.bullet.y -= BULLET_SPEED * dt;
          if (g.bullet.y < 0) g.bullet = null;
          else {
            const b = g.bullet;
            const hit = live.find((a) => Math.abs(a.x - b.x) < ALIEN_W / 2 + 4 && b.y < a.y + ALIEN_H + 22 && b.y > a.y - 6);
            if (hit && !q.answered) {
              hit.alive = false;
              g.bullet = null;
              const option = q.options.find((o) => o.id === hit.id)!;
              const ok = q.pick(option);
              if (!ok) setLives((l) => l - 1);
              g.boom = { x: hit.x, y: hit.y + ALIEN_H / 2, ok, until: t + 900 };
              g.phase = 'done';
              g.doneAt = t + 1000;
            }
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

  // Keyboard: hold arrows / A D to move, Space / W / up arrow to shoot.
  const fireRef = useRef(fire);
  fireRef.current = fire;
  const holdRef = useRef(hold);
  holdRef.current = hold;
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const moveKey = (k: string): Dir | null =>
      k === 'ArrowLeft' || k === 'a' || k === 'A' ? 'left' : k === 'ArrowRight' || k === 'd' || k === 'D' ? 'right' : null;
    const down = (e: KeyboardEvent) => {
      const d = moveKey(e.key);
      if (d) {
        e.preventDefault();
        if (!e.repeat) holdRef.current(d, true);
      } else if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        if (!e.repeat) fireRef.current();
      }
    };
    const up = (e: KeyboardEvent) => {
      const d = moveKey(e.key);
      if (d) holdRef.current(d, false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  if (!quiz.ready) return null;
  const g = game.current;
  const now = typeof performance !== 'undefined' ? performance.now() : 0;
  const rightId = quiz.options.find((o) => o.ok)?.id;

  return (
    <Screen>
      <TopBar
        title="SPACE INVADERS QUIZ"
        color={colors.purple}
        backLabel="Back to arcade"
        right={
          <Row>
            <MiniStat label="Wave" value={quiz.n} color={colors.cyan} />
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
              accessibilityLabel="Move the ship here and shoot"
              onPressIn={(e) => {
                if (!playing) return;
                g.shipX = Math.min(W - SHIP_W / 2, Math.max(SHIP_W / 2, e.nativeEvent.locationX));
                fire();
              }}
              style={{
                width: W + 4,
                height: H + 4,
                borderWidth: 2,
                borderColor: colors.purple,
                borderRadius: radius.lg,
                backgroundColor: '#05060F',
                overflow: 'hidden',
              }}>
              {stars.map((s, i) => (
                <View
                  key={i}
                  pointerEvents="none"
                  style={{ position: 'absolute', left: `${s.x}%`, top: `${s.y}%`, width: s.s, height: s.s, backgroundColor: colors.muted }}
                />
              ))}

              {/* aliens, each carrying an answer letter */}
              {g.aliens
                .filter((a) => a.alive)
                .map((a) => {
                  const reveal = cleared || g.phase === 'done';
                  const c = reveal && a.id === rightId ? colors.green : CHOICE_COLORS[a.letter];
                  return (
                    <View
                      key={a.id}
                      pointerEvents="none"
                      style={{ position: 'absolute', left: a.x - ALIEN_W / 2, top: a.y, alignItems: 'center', gap: 4 }}>
                      <PixelArt rows={ALIEN_ROWS} palette={{ X: c }} size={ALIEN_PX} />
                      <LetterChip i={a.letter} size={24} />
                    </View>
                  );
                })}

              {/* explosion where the bullet hit */}
              {g.boom && now < g.boom.until && (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: g.boom.x - 34,
                    top: g.boom.y - 34,
                    width: 68,
                    height: 68,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  {Array.from({ length: 8 }, (_, i) => {
                    const ang = (i / 8) * Math.PI * 2;
                    const r = 10 + (1 - (g.boom!.until - now) / 900) * 22;
                    return (
                      <View
                        key={i}
                        style={{
                          position: 'absolute',
                          left: 34 + Math.cos(ang) * r - 4,
                          top: 34 + Math.sin(ang) * r - 4,
                          width: 8,
                          height: 8,
                          backgroundColor: g.boom!.ok ? colors.green : colors.red,
                        }}
                      />
                    );
                  })}
                  <Pixel size={11} color={g.boom.ok ? colors.green : colors.red}>
                    {g.boom.ok ? 'HIT!' : 'MISS'}
                  </Pixel>
                </View>
              )}

              {/* base line and shields */}
              <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: baseY, height: 2, backgroundColor: colors.border }} />
              {[0.2, 0.5, 0.8].map((f) => (
                <View
                  key={f}
                  pointerEvents="none"
                  style={{ position: 'absolute', left: W * f - 40, top: baseY + 14, width: 80, height: 14, borderRadius: 4, backgroundColor: 'rgba(74,222,128,0.7)' }}
                />
              ))}

              {/* bullet */}
              {g.bullet && (
                <View
                  pointerEvents="none"
                  style={{ position: 'absolute', left: g.bullet.x - 2, top: g.bullet.y - 14, width: 4, height: 14, backgroundColor: colors.yellow }}
                />
              )}

              {/* ship */}
              <View pointerEvents="none" style={{ position: 'absolute', left: g.shipX - SHIP_W / 2, top: shipY, width: SHIP_W, height: SHIP_H }}>
                <View style={{ position: 'absolute', left: SHIP_W / 2 - 4, top: 0, width: 8, height: 10, backgroundColor: colors.cyan }} />
                <View style={{ position: 'absolute', left: SHIP_W / 2 - 16, top: 8, width: 32, height: 8, backgroundColor: colors.cyan }} />
                <View style={{ position: 'absolute', left: 0, top: 14, width: SHIP_W, height: 12, backgroundColor: colors.cyan }} />
              </View>

              <CountdownOverlay count={started && !gameOver && !cleared ? countdown.count : 0} verb="shoot" />

              {(!started || gameOver) && (
                <View style={overlay}>
                  <Pixel size={14} color={gameOver ? colors.red : colors.purple}>
                    {gameOver ? 'GAME OVER' : 'READY?'}
                  </Pixel>
                  <T size={14} color={colors.soft} style={{ textAlign: 'center' }}>
                    {gameOver
                      ? 'You ran out of lives.'
                      : 'Each alien carries an answer letter. Shoot the right one before they land.'}
                  </T>
                  {gameOver ? (
                    <Button label="See results" onPress={() => quiz.showResults('Space Invaders Quiz')} />
                  ) : (
                    <Button label="Start" onPress={begin} />
                  )}
                </View>
              )}
            </Pressable>

            <View style={{ width: wide ? CONTROLS_WIDTH : '100%', alignItems: 'stretch', gap: 12 }}>
              <Row gap={10} style={{ justifyContent: 'center' }}>
                <DButton dir="left" onPress={(d) => hold(d, true)} onRelease={(d) => hold(d, false)} active={moving} accent={colors.purple} />
                <DButton dir="right" onPress={(d) => hold(d, true)} onRelease={(d) => hold(d, false)} active={moving} accent={colors.purple} />
              </Row>
              <ActionButton label="FIRE" keyLabel="SPACE" onPress={fire} pulse={firePulse} accent={colors.yellow} />
              <T size={12} color={colors.muted} style={{ textAlign: 'center' }}>
                Hold ◀ ▶ or A / D to move. Space, ↑ or W to shoot.
              </T>
              <Feedback text={last?.text ?? crash} ok={last?.ok ?? (crash ? false : null)} />
              {cleared && lives > 0 && (
                <NextQuestion quiz={quiz} game="Space Invaders Quiz" onNext={() => setCrash(null)} />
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
                <ProgressBar value={quiz.correct / quiz.total} color={colors.purple} />
                <T size={13} color={colors.soft}>
                  {quiz.correct} of {quiz.total} correct · streak x{streak}
                </T>
              </Card>
            </Grid.Full>
            <Grid.Full>
              <Card style={{ gap: 6, padding: 14 }}>
                <Eyebrow>Rules</Eyebrow>
                <T size={14} color={colors.soft}>
                  Each alien carries an answer. Shoot the right one to clear the wave. Shooting a wrong alien, or letting
                  them reach the line above your shields, costs a life. Every wave marches faster.
                </T>
              </Card>
            </Grid.Full>
            <Grid.Full>
              <Button label="End run and see results" variant="secondary" onPress={() => quiz.showResults('Space Invaders Quiz')} />
            </Grid.Full>
          </>
        }
      />
      <Hint>On a phone, tap anywhere on the board to move the ship there and shoot.</Hint>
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
