import { useEffect, useRef, useState } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';

import { DPad, type Dir } from '@/components/controls';

import { NextQuestion, useQuiz, type Option } from '@/components/use-quiz';
import {
  Button,
  Card,
  Eyebrow,
  Feedback,
  Grid,
  Hearts,
  Hint,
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

const GRID = 14;
const QUESTION_SECONDS = 20;
/** Width of the column beside the board that holds the D-pad and the Next question button. */
const CONTROLS_WIDTH = 230;
const START_LIVES = 3;
/** Seconds to read each question before the snake starts moving: 3 normally, 5 for long ones. */
const READ_SHORT = 3;
const READ_LONG = 5;
/** A question counts as long when its text plus its four choices pass this many characters. */
const LONG_QUESTION = 70;

function readSeconds(q: { text: string; options: readonly string[] }) {
  return q.text.length + q.options.join('').length > LONG_QUESTION ? READ_LONG : READ_SHORT;
}
const LETTERS = ['A', 'B', 'C', 'D'];
const FOOD_COLORS = [colors.orange, colors.cyan, colors.purple, colors.yellow];

type Cell = [number, number];
type Food = { id: string; at: Cell; letter: string; color: string };

const STEP: Record<Dir, Cell> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPPOSITE: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const startBody = (): Cell[] => [
  [4, 7],
  [3, 7],
  [2, 7],
];

const same = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1];

/** Put one food per answer on free cells, away from the snake's head and from each other. */
function placeFood(options: Option[], body: Cell[]): Food[] {
  const foods: Food[] = [];
  const head = body[0];
  options.forEach((o, i) => {
    let at: Cell = [0, 0];
    for (let tries = 0; tries < 300; tries++) {
      at = [1 + Math.floor(Math.random() * (GRID - 2)), 1 + Math.floor(Math.random() * (GRID - 2))];
      const nearHead = Math.abs(at[0] - head[0]) + Math.abs(at[1] - head[1]) < 4;
      const onSnake = body.some((b) => same(b, at));
      const nearFood = foods.some((f) => Math.abs(f.at[0] - at[0]) + Math.abs(f.at[1] - at[1]) < 3);
      if (!nearHead && !onSnake && !nearFood) break;
    }
    foods.push({ id: o.id, at, letter: LETTERS[i], color: FOOD_COLORS[i] });
  });
  return foods;
}

export default function SnakeQuiz() {
  const wide = useWide();
  const mainW = useMainWidth();
  const { height } = useWindowDimensions();
  // On laptops the D-pad sits beside the board, and the board shrinks to fit the window height
  // so the whole game is visible without scrolling.
  const board = Math.round(
    Math.max(220, Math.min(wide ? mainW - CONTROLS_WIDTH - 24 : mainW - 4, wide ? height - 300 : 560, 560)),
  );
  const cell = board / GRID;
  const quiz = useQuiz();
  const { options, answered, score, streak, last } = quiz;

  const [started, setStarted] = useState(false);
  const [lives, setLives] = useState(START_LIVES);
  const [seconds, setSeconds] = useState(QUESTION_SECONDS);
  const [, setFrame] = useState(0);
  const [crash, setCrash] = useState<string | null>(null);
  const [pressed, setPressed] = useState<{ dir: Dir; pulse: number } | null>(null);

  // Game state lives in a ref so the timer loop always sees the latest values.
  const game = useRef({
    body: startBody(),
    dir: 'right' as Dir,
    nextDir: 'right' as Dir,
    grow: 0,
    foods: [] as Food[],
    frozenUntil: 0,
  });
  const quizRef = useRef(quiz);
  quizRef.current = quiz;
  const livesRef = useRef(lives);
  livesRef.current = lives;

  const gameOver = lives <= 0;
  // Countdown before the snake moves, so players can read the question first (0 = not counting).
  const [countdown, setCountdown] = useState(0);
  const running = started && !answered && !gameOver && countdown === 0;

  function begin() {
    setStarted(true);
    setCountdown(readSeconds(quiz.question));
  }

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);


  // New food every time a new question shows up.
  useEffect(() => {
    if (!quiz.ready) return;
    game.current.foods = placeFood(quiz.options, game.current.body);
    setFrame((f) => f + 1);
    // Every new question after the first gets its own reading countdown.
    if (quiz.n > 1) setCountdown(readSeconds(quiz.question));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz.ready, quiz.n]);

  function loseLife(reason: string) {
    setLives((l) => l - 1);
    setCrash(reason);
    const g = game.current;
    g.body = startBody();
    g.dir = 'right';
    g.nextDir = 'right';
    g.grow = 0;
    g.frozenUntil = Date.now() + 900;
  }

  // The snake moves one cell every tick. It speeds up a little with each question.
  useEffect(() => {
    if (!running) return;
    const speed = Math.max(140, 260 - quiz.n * 10);
    const id = setInterval(() => {
      const g = game.current;
      if (Date.now() < g.frozenUntil) return;
      setCrash(null);
      g.dir = g.nextDir;
      const [dx, dy] = STEP[g.dir];
      const head: Cell = [g.body[0][0] + dx, g.body[0][1] + dy];

      if (head[0] < 0 || head[1] < 0 || head[0] >= GRID || head[1] >= GRID) {
        loseLife('Ouch! You hit the wall.');
        setFrame((f) => f + 1);
        return;
      }
      if (g.body.some((b) => same(b, head))) {
        loseLife('Ouch! You bit your tail.');
        setFrame((f) => f + 1);
        return;
      }

      g.body = [head, ...g.body];
      const food = g.foods.find((f) => same(f.at, head));
      if (food) {
        const q = quizRef.current;
        const option = q.options.find((o) => o.id === food.id)!;
        const ok = q.pick(option);
        g.foods = g.foods.filter((f) => f.id !== food.id);
        if (ok) g.grow += 3;
        else {
          g.body = g.body.slice(0, Math.max(3, g.body.length - 2));
          setLives((l) => l - 1);
        }
      }
      if (g.grow > 0) g.grow -= 1;
      else g.body.pop();
      setFrame((f) => f + 1);
    }, speed);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, quiz.n]);

  // Question timer: running out counts as a wrong answer and costs a life.
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (seconds === 0 && running) {
      quiz.timeout('Time up!');
      setLives((l) => l - 1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds]);

  function turn(d: Dir) {
    setPressed((p) => ({ dir: d, pulse: (p?.pulse ?? 0) + 1 }));
    const g = game.current;
    if (d === OPPOSITE[g.dir]) return; // can't turn straight back into yourself
    g.nextDir = d;
    if (!started && !gameOver) begin();
  }

  // Arrow keys / WASD when playing in a browser.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const keys: Record<string, Dir> = {
      ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right',
    };
    const onKey = (e: KeyboardEvent) => {
      const d = keys[e.key];
      if (d) {
        e.preventDefault();
        turn(d);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, gameOver]);

  // Swipe on the board to steer.
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (e: { nativeEvent: { pageX: number; pageY: number } }) => {
      touchStart.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
    },
    onResponderRelease: (e: { nativeEvent: { pageX: number; pageY: number } }) => {
      const s = touchStart.current;
      touchStart.current = null;
      if (!s) return;
      const dx = e.nativeEvent.pageX - s.x;
      const dy = e.nativeEvent.pageY - s.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
      turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    },
  };

  if (!quiz.ready) return null;
  const g = game.current;

  return (
    <Screen>
      <TopBar
        title="SNAKE QUIZ"
        color={colors.green}
        backLabel="Back to arcade"
        right={<Pixel size={14} color={seconds <= 5 ? colors.red : colors.text}>0:{String(seconds).padStart(2, '0')}</Pixel>}
      />
      {/* question with its choices; the letter and color match the food on the board */}
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 4 }}>
          <Eyebrow>{`${quiz.title} · Question ${quiz.n} of ${quiz.total}`}</Eyebrow>
          <T size={18} weight="bold">
            {quiz.question.text}
          </T>
        </View>
        <Grid min={150} gap={8}>
          {options.map((o, i) => {
            const right = answered && o.ok;
            const wrongPick = answered && quiz.picked === o.id && !o.ok;
            return (
              <View
                key={o.id}
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  borderRadius: radius.md,
                  backgroundColor: colors.bg,
                  borderWidth: 2,
                  borderColor: right ? colors.green : wrongPick ? colors.red : colors.border,
                }}>
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 6,
                    backgroundColor: FOOD_COLORS[i],
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Pixel size={10} color={colors.bg}>
                    {LETTERS[i]}
                  </Pixel>
                </View>
                <T size={15} weight="bold" style={{ flex: 1 }}>
                  {o.label}
                </T>
              </View>
            );
          })}
        </Grid>
      </Card>

      <Split
        main={
          <>

          <View
            style={{
              flexDirection: wide ? 'row' : 'column',
              alignItems: wide ? 'flex-start' : 'center',
              justifyContent: 'center',
              gap: wide ? 24 : 14,
            }}>
          <View
            {...swipe}
            style={{
              width: board + 4,
              height: board + 4,
              alignSelf: 'center',
              borderWidth: 2,
              borderColor: colors.green,
              borderRadius: radius.lg,
              backgroundColor: colors.deep,
              overflow: 'hidden',
            }}>
            {/* grid lines */}
            {Array.from({ length: GRID - 1 }, (_, i) => (
              <View key={`v${i}`} pointerEvents="none" style={{ position: 'absolute', left: (i + 1) * cell, top: 0, bottom: 0, width: 1, backgroundColor: '#141733' }} />
            ))}
            {Array.from({ length: GRID - 1 }, (_, i) => (
              <View key={`h${i}`} pointerEvents="none" style={{ position: 'absolute', top: (i + 1) * cell, left: 0, right: 0, height: 1, backgroundColor: '#141733' }} />
            ))}

            {/* food, one per answer */}
            {!answered &&
              g.foods.map((f) => (
                <View
                  key={f.id}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: f.at[0] * cell + 1,
                    top: f.at[1] * cell + 1,
                    width: cell - 2,
                    height: cell - 2,
                    borderRadius: 6,
                    backgroundColor: f.color,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Pixel size={Math.max(8, cell * 0.4)} color={colors.bg}>
                    {f.letter}
                  </Pixel>
                </View>
              ))}

            {/* snake */}
            {g.body.map(([x, y], i) => (
              <View
                key={i}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: x * cell + 1,
                  top: y * cell + 1,
                  width: cell - 2,
                  height: cell - 2,
                  backgroundColor: i === 0 ? colors.greenSoft : colors.green,
                  borderRadius: i === 0 ? 6 : 3,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                {i === 0 && (
                  <T size={cell * 0.45} color={colors.bg} weight="bold">
                    ••
                  </T>
                )}
              </View>
            ))}

            {/* reading countdown */}
            {started && !gameOver && !answered && countdown > 0 && (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  inset: 0,
                  backgroundColor: 'rgba(5,6,15,0.7)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 14,
                }}>
                <T size={14} weight="bold" color={colors.soft}>
                  Read the question
                </T>
                <Pixel size={56} color={colors.yellow}>
                  {countdown}
                </Pixel>
                <T size={13} color={colors.muted}>
                  Get ready to steer
                </T>
              </View>
            )}

            {/* start / game over overlay */}
            {(!started || gameOver) && (
              <View
                style={{
                  position: 'absolute',
                  inset: 0,
                  backgroundColor: 'rgba(5,6,15,0.82)',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 20,
                  gap: 12,
                }}>
                <Pixel size={14} color={gameOver ? colors.red : colors.green}>
                  {gameOver ? 'GAME OVER' : 'READY?'}
                </Pixel>
                <T size={14} color={colors.soft} style={{ textAlign: 'center' }}>
                  {gameOver
                    ? 'You ran out of lives.'
                    : 'Eat the food with the letter of the right answer. Swipe, use the arrows, or press an arrow key to start.'}
                </T>
                {gameOver ? (
                  <Button label="See results" onPress={() => quiz.showResults('Snake Quiz')} />
                ) : (
                  <Button label="Start" onPress={begin} />
                )}
              </View>
            )}
          </View>
            <View style={{ width: wide ? CONTROLS_WIDTH : '100%', alignItems: 'stretch', gap: 12 }}>
              <DPad onPress={turn} active={pressed} accent={colors.green} />
              <Feedback text={crash ?? last?.text ?? null} ok={crash ? false : last?.ok ?? null} />
              {!gameOver && (
                <NextQuestion
                  quiz={quiz}
                  game="Snake Quiz"
                  onNext={() => {
                    setSeconds(QUESTION_SECONDS);
                    setCrash(null);
                  }}
                />
              )}
            </View>
          </View>

          <Hint>Swipe on the board, tap the D-pad, or use the arrow keys / W A S D on a computer.</Hint>
          </>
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
              <ProgressBar value={quiz.correct / quiz.total} />
              <T size={13} color={colors.soft}>
                {quiz.correct} of {quiz.total} correct · streak x{streak}
              </T>
            </Card>
          </Grid.Full>
          <Grid.Full>
            <Card style={{ gap: 6, padding: 14 }}>
              <Eyebrow>Rules</Eyebrow>
              <T size={14} color={colors.soft}>
                Right answer: grow and gain points. Wrong food, running out of time, a wall or your own tail: lose a life.
                The snake gets faster every question.
              </T>
            </Card>
          </Grid.Full>
          <Grid.Full>
            <Button label="End run and see results" variant="secondary" onPress={() => quiz.showResults('Snake Quiz')} />
          </Grid.Full>
          </>
        }
      />
    </Screen>
  );
}

