import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View, useWindowDimensions } from 'react-native';

import { DButton, type Dir } from '@/components/controls';
import {
  ActionButton,
  CountdownOverlay,
  LETTERS,
  LetterChip,
  QuestionChoices,
  readSeconds,
  useCountdown,
} from '@/components/game-ui';
import { NextQuestion, useQuiz } from '@/components/use-quiz';
import {
  Button,
  Card,
  Eyebrow,
  Feedback,
  Grid,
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

/* ---------- Tetris rules ---------- */

const COLS = 12; // a little wider than classic Tetris
const ROWS = 20;
const GARBAGE = 7; // color index for junk rows
const PIECE_COLORS = [colors.cyan, colors.yellow, colors.purple, colors.green, colors.red, '#5AB0FF', colors.orange, '#5B6088'];
const SHAPES: number[][][] = [
  [[1, 1, 1, 1]], // I
  [
    [1, 1],
    [1, 1],
  ], // O
  [
    [0, 1, 0],
    [1, 1, 1],
  ], // T
  [
    [0, 1, 1],
    [1, 1, 0],
  ], // S
  [
    [1, 1, 0],
    [0, 1, 1],
  ], // Z
  [
    [1, 0, 0],
    [1, 1, 1],
  ], // J
  [
    [0, 0, 1],
    [1, 1, 1],
  ], // L
];
const LINE_POINTS = [0, 100, 300, 500, 800]; // times the level
const LINES_PER_LEVEL = 8;
/**
 * Seconds to answer each question while the blocks keep falling. It starts generous and gets
 * shorter every question: 40 s for question 1, 3 s less each time, never under 12 s.
 * Long questions always get 5 s extra.
 */
const answerSeconds = (q: { text: string; options: readonly string[] }, n: number) =>
  Math.max(12, 40 - (n - 1) * 3) + (readSeconds(q) === 5 ? 5 : 0);
/** After answering, the next question drops in on its own after this long (or press Enter). */
const AUTO_NEXT_MS = 6000;
const CONTROLS_WIDTH = 230;

type Board = (number | null)[][];
type Piece = { m: number[][]; t: number; x: number; y: number };

const emptyBoard = (): Board => Array.from({ length: ROWS }, () => Array<number | null>(COLS).fill(null));
const rotateCW = (m: number[][]) => m[0].map((_, i) => m.map((r) => r[i]).reverse());
const rotateCCW = (m: number[][]) => m[0].map((_, i) => m.map((r) => r[r.length - 1 - i]));

function collides(board: Board, m: number[][], x: number, y: number) {
  for (let r = 0; r < m.length; r++)
    for (let c = 0; c < m[r].length; c++) {
      if (!m[r][c]) continue;
      const bx = x + c;
      const by = y + r;
      if (bx < 0 || bx >= COLS || by >= ROWS) return true;
      if (by >= 0 && board[by][bx] !== null) return true;
    }
  return false;
}

/** A fair "bag" of all 7 pieces in random order, refilled when empty. */
function makeBag() {
  return [0, 1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5);
}

export default function TetrisQuiz() {
  const quiz = useQuiz();
  const { score, streak, last, answered } = quiz;
  const wide = useWide();
  const mainW = useMainWidth();
  const { height } = useWindowDimensions();

  // Cell size: the board fits the window height on laptops and the screen width on phones.
  const maxByHeight = Math.floor((wide ? height - 250 : 600) / ROWS);
  const maxByWidth = Math.floor((wide ? mainW - CONTROLS_WIDTH - 2 * 84 - 24 - 40 : mainW - 2 * 84 - 30) / COLS);
  const cell = Math.max(14, Math.min(32, maxByHeight, maxByWidth));
  const boardW = cell * COLS;
  const boardH = cell * ROWS;

  const [started, setStarted] = useState(false);
  const [over, setOver] = useState(false);
  const [paused, setPaused] = useState(false);
  const [level, setLevel] = useState(1);
  const [lines, setLines] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(20);
  const [banner, setBanner] = useState<{ text: string; color: string; id: number } | null>(null);
  const [flashRows, setFlashRows] = useState<number[]>([]);
  const [movePulse, setMovePulse] = useState<{ dir: Dir; pulse: number } | null>(null);
  const [rotatePulse, setRotatePulse] = useState(0);
  const [dropPulse, setDropPulse] = useState(0);
  const [, setFrame] = useState(0);
  const countdown = useCountdown();

  const game = useRef({
    board: emptyBoard(),
    piece: null as Piece | null,
    bag: makeBag(),
    next: 0,
    hold: null as number | null,
    canHold: true,
  });
  const quizRef = useRef(quiz);
  quizRef.current = quiz;
  const draw = () => setFrame((f) => f + 1);

  const running = started && !over && !paused && countdown.count === 0;
  const asking = running && !answered;

  function show(text: string, color: string) {
    setBanner({ text, color, id: Date.now() });
  }
  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), 1300);
    return () => clearTimeout(t);
  }, [banner]);

  function takeFromBag() {
    const g = game.current;
    if (!g.bag.length) g.bag = makeBag();
    return g.bag.pop()!;
  }

  function spawn(type?: number) {
    const g = game.current;
    const t = type ?? g.next;
    if (type === undefined) g.next = takeFromBag();
    const m = SHAPES[t].map((r) => [...r]);
    const p = { m, t, x: Math.floor((COLS - m[0].length) / 2), y: 0 };
    if (collides(g.board, p.m, p.x, p.y)) {
      g.piece = null;
      setOver(true);
      show('TOPPED OUT!', colors.red);
      return;
    }
    g.piece = p;
    g.canHold = type === undefined ? true : g.canHold;
  }

  function begin() {
    const g = game.current;
    g.board = emptyBoard();
    g.bag = makeBag();
    g.next = takeFromBag();
    g.hold = null;
    spawn();
    setStarted(true);
    setOver(false);
    countdown.start(readSeconds(quiz.question));
    draw();
  }

  /* ---------- moves ---------- */

  function move(dx: number) {
    const g = game.current;
    if (!running || !g.piece) return;
    if (!collides(g.board, g.piece.m, g.piece.x + dx, g.piece.y)) g.piece.x += dx;
    draw();
  }

  function rotate(ccw = false) {
    const g = game.current;
    setRotatePulse((p) => p + 1);
    if (!running || !g.piece) return;
    const m = ccw ? rotateCCW(g.piece.m) : rotateCW(g.piece.m);
    for (const k of [0, -1, 1, -2, 2]) {
      if (!collides(g.board, m, g.piece.x + k, g.piece.y)) {
        g.piece.m = m;
        g.piece.x += k;
        break;
      }
    }
    draw();
  }

  function softDrop() {
    const g = game.current;
    if (!running || !g.piece) return;
    if (!collides(g.board, g.piece.m, g.piece.x, g.piece.y + 1)) g.piece.y += 1;
    else lock();
    draw();
  }

  function hardDrop() {
    const g = game.current;
    setDropPulse((p) => p + 1);
    if (!running || !g.piece) return;
    let dropped = 0;
    while (!collides(g.board, g.piece.m, g.piece.x, g.piece.y + 1)) {
      g.piece.y += 1;
      dropped++;
    }
    quiz.addPoints(dropped * 2);
    lock();
    draw();
  }

  function holdPiece() {
    const g = game.current;
    if (!running || !g.piece || !g.canHold) return;
    const current = g.piece.t;
    if (g.hold === null) {
      g.hold = current;
      spawn();
    } else {
      const swap = g.hold;
      g.hold = current;
      spawn(swap);
    }
    g.canHold = false;
    draw();
  }

  /** Remove full rows, with a quick white flash first. */
  function clearFullRows() {
    const g = game.current;
    const full = g.board.map((row, i) => (row.every((v) => v !== null) ? i : -1)).filter((i) => i >= 0);
    if (!full.length) return 0;
    setFlashRows(full);
    setTimeout(() => setFlashRows([]), 160);
    g.board = [...Array.from({ length: full.length }, () => Array<number | null>(COLS).fill(null)), ...g.board.filter((_, i) => !full.includes(i))];
    return full.length;
  }

  function lock() {
    const g = game.current;
    const p = g.piece;
    if (!p) return;
    p.m.forEach((row, r) =>
      row.forEach((v, c) => {
        if (v && p.y + r >= 0) g.board[p.y + r][p.x + c] = p.t;
      }),
    );
    if (p.m.some((row, r) => row.some((v) => v && p.y + r < 0))) {
      g.piece = null;
      setOver(true);
      show('TOPPED OUT!', colors.red);
      return;
    }
    const n = clearFullRows();
    if (n) {
      quiz.addPoints(LINE_POINTS[n] * level);
      setLines((l) => {
        const total = l + n;
        setLevel(1 + Math.floor(total / LINES_PER_LEVEL));
        return total;
      });
      if (n === 4) show('TETRIS!', colors.cyan);
      else if (n >= 2) show(`${n} LINES!`, colors.yellow);
    }
    spawn();
  }

  /* ---------- quiz effects on the board ---------- */

  /** Right answer: the 2 bottom rows vanish. */
  function rewardRows() {
    const g = game.current;
    setFlashRows([ROWS - 2, ROWS - 1]);
    setTimeout(() => setFlashRows([]), 200);
    g.board = [Array<number | null>(COLS).fill(null), Array<number | null>(COLS).fill(null), ...g.board.slice(0, ROWS - 2)];
    show('2 ROWS CLEARED!', colors.green);
    draw();
  }

  /** Wrong answer or out of time: 2 junk rows push the whole stack up, and the game speeds up. */
  function punishRows() {
    const g = game.current;
    const hole = Math.floor(Math.random() * COLS);
    const junk = () => Array.from({ length: COLS }, (_, c) => (c === hole ? null : GARBAGE));
    const toppedOut = g.board.slice(0, 2).some((row) => row.some((v) => v !== null));
    g.board = [...g.board.slice(2), junk(), junk()];
    if (g.piece && collides(g.board, g.piece.m, g.piece.x, g.piece.y)) g.piece.y = Math.max(-1, g.piece.y - 2);
    setLevel((l) => l + 1);
    show('+2 JUNK ROWS · FASTER!', colors.red);
    if (toppedOut) {
      g.piece = null;
      setOver(true);
      show('TOPPED OUT!', colors.red);
    }
    draw();
  }

  function answer(i: number) {
    if (!asking) return;
    const o = quiz.options[i];
    if (!o) return;
    if (quiz.pick(o)) rewardRows();
    else punishRows();
  }

  /* ---------- timers ---------- */

  // Gravity: pieces fall on their own, faster every level.
  useEffect(() => {
    if (!running) return;
    // Starts slow and speeds up with every question, and again with every level.
    const ms = Math.max(90, 1000 - (quiz.n - 1) * 45 - (level - 1) * 60);
    const id = setInterval(() => softDropRef.current(), ms);
    return () => clearInterval(id);
  }, [running, level, quiz.n]);

  // A new question: start its answer timer and announce it.
  useEffect(() => {
    if (!quiz.ready) return;
    setSecondsLeft(answerSeconds(quiz.question, quiz.n));
    if (started) show('NEW QUESTION!', colors.yellow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quiz.n, quiz.ready]);

  // Answer timer keeps running while you play. Running out counts as wrong.
  useEffect(() => {
    if (!asking) return;
    const id = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [asking]);

  useEffect(() => {
    if (secondsLeft === 0 && asking) {
      quiz.timeout('Time up!');
      punishRows();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft]);

  // After answering, the next question drops in by itself (Enter brings it sooner).
  useEffect(() => {
    if (!answered || quiz.isLast || over || !started) return;
    const t = setTimeout(() => quizRef.current.next(), AUTO_NEXT_MS);
    return () => clearTimeout(t);
  }, [answered, quiz.isLast, quiz.n, over, started]);

  /* ---------- keyboard ---------- */

  const softDropRef = useRef(softDrop);
  softDropRef.current = softDrop;
  const keysRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keysRef.current = (e: KeyboardEvent) => {
    const k = e.key;
    const map: Record<string, () => void> = {
      ArrowLeft: () => press('left'),
      a: () => press('left'),
      ArrowRight: () => press('right'),
      d: () => press('right'),
      ArrowDown: () => press('down'),
      s: () => press('down'),
      ArrowUp: () => rotate(),
      x: () => rotate(),
      w: () => rotate(),
      z: () => rotate(true),
      ' ': () => (started ? hardDrop() : begin()),
      c: () => holdPiece(),
      Shift: () => holdPiece(),
      p: () => started && !over && setPaused((v) => !v),
      '1': () => answer(0),
      '2': () => answer(1),
      '3': () => answer(2),
      '4': () => answer(3),
    };
    const fn = map[k] ?? map[k.toLowerCase()];
    if (fn) {
      e.preventDefault();
      fn();
    }
  };
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => keysRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function press(d: Dir) {
    setMovePulse((p) => ({ dir: d, pulse: (p?.pulse ?? 0) + 1 }));
    if (d === 'left') move(-1);
    else if (d === 'right') move(1);
    else if (d === 'down') softDrop();
  }

  if (!quiz.ready) return null;
  const g = game.current;

  // What to draw: the board, the falling piece and its ghost (where it will land).
  const cells: { c: number | null; ghost: boolean }[][] = g.board.map((row) => row.map((c) => ({ c, ghost: false })));
  if (g.piece && running) {
    let gy = g.piece.y;
    while (!collides(g.board, g.piece.m, g.piece.x, gy + 1)) gy++;
    g.piece.m.forEach((row, r) =>
      row.forEach((v, c) => {
        const y = gy + r;
        if (v && y >= 0 && cells[y][g.piece!.x + c].c === null) cells[y][g.piece!.x + c] = { c: g.piece!.t, ghost: true };
      }),
    );
  }
  if (g.piece) {
    g.piece.m.forEach((row, r) =>
      row.forEach((v, c) => {
        const y = g.piece!.y + r;
        if (v && y >= 0) cells[y][g.piece!.x + c] = { c: g.piece!.t, ghost: false };
      }),
    );
  }
  const stackTop = g.board.findIndex((row) => row.some((v) => v !== null));
  const danger = stackTop !== -1 && stackTop < 6;
  const timeColor = secondsLeft <= 5 ? colors.red : colors.yellow;

  return (
    <Screen>
      <TopBar
        title="TETRIS QUIZ"
        color={colors.purple}
        backLabel="Back to arcade"
        right={
          <Row>
            <MiniStat label="Level" value={level} color={colors.orange} />
            <MiniStat label="Score" value={score} />
          </Row>
        }
      />
      <QuestionChoices quiz={quiz} keyHints onPick={answer} />

      <Split
        main={
          <View
            style={{
              flexDirection: wide ? 'row' : 'column',
              alignItems: wide ? 'flex-start' : 'center',
              justifyContent: 'center',
              gap: wide ? 20 : 14,
            }}>
            <Row gap={12} style={{ alignItems: 'flex-start' }}>
              {/* next and hold pieces, on the left like classic Tetris */}
              <View style={{ width: 84, gap: 10 }}>
                <MiniPiece label="NEXT" type={started ? g.next : null} />
                <MiniPiece label="HOLD · C" type={g.hold} dim={!g.canHold} />
              </View>

              {/* the board */}
              <View
                style={{
                  width: boardW + 4,
                  height: boardH + 4,
                  borderWidth: 2,
                  borderColor: danger ? colors.red : colors.purple,
                  borderRadius: radius.md,
                  backgroundColor: '#05060F',
                  overflow: 'hidden',
                }}>
                {cells.map((row, y) => (
                  <View key={y} style={{ flexDirection: 'row' }}>
                    {row.map((cl, x) => (
                      <View
                        key={x}
                        style={{
                          width: cell,
                          height: cell,
                          padding: 1,
                        }}>
                        <View
                          style={{
                            flex: 1,
                            borderRadius: 3,
                            backgroundColor: flashRows.includes(y)
                              ? colors.white
                              : cl.c === null
                                ? '#11142A'
                                : cl.ghost
                                  ? 'transparent'
                                  : PIECE_COLORS[cl.c],
                            borderWidth: cl.ghost ? 1 : 0,
                            borderColor: cl.ghost ? 'rgba(244,244,248,0.4)' : undefined,
                            borderBottomWidth: cl.c !== null && !cl.ghost ? 3 : cl.ghost ? 1 : 0,
                            borderRightWidth: cl.c !== null && !cl.ghost ? 3 : cl.ghost ? 1 : 0,
                            borderBottomColor: cl.c !== null && !cl.ghost ? 'rgba(0,0,0,0.3)' : undefined,
                            borderRightColor: cl.c !== null && !cl.ghost ? 'rgba(0,0,0,0.3)' : undefined,
                          }}
                        />
                      </View>
                    ))}
                  </View>
                ))}

                {/* answer timer on the board */}
                {started && !over && !answered && (
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      top: 6,
                      left: boardW / 2 - 60,
                      width: 124,
                      paddingVertical: 5,
                      paddingHorizontal: 10,
                      gap: 4,
                      borderRadius: radius.pill,
                      backgroundColor: 'rgba(14,16,34,0.6)',
                      alignItems: 'center',
                    }}>
                    <Row gap={6}>
                      <T size={10} weight="bold" color={colors.muted}>
                        ANSWER
                      </T>
                      <Pixel size={12} color={timeColor}>
                        0:{String(secondsLeft).padStart(2, '0')}
                      </Pixel>
                    </Row>
                    <View style={{ alignSelf: 'stretch' }}>
                      <ProgressBar value={secondsLeft / answerSeconds(quiz.question, quiz.n)} color={timeColor} height={5} />
                    </View>
                  </View>
                )}

                {/* big pop up messages: TETRIS!, 2 ROWS CLEARED!, NEW QUESTION!... */}
                {banner && (
                  <View
                    key={banner.id}
                    pointerEvents="none"
                    style={{ position: 'absolute', left: 0, right: 0, top: boardH * 0.38, alignItems: 'center' }}>
                    <View style={{ backgroundColor: 'rgba(5,6,15,0.85)', paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.md, borderWidth: 2, borderColor: banner.color }}>
                      <Pixel size={Math.max(9, Math.min(13, cell * 0.5))} color={banner.color} style={{ textAlign: 'center' }}>
                        {banner.text}
                      </Pixel>
                    </View>
                  </View>
                )}

                <CountdownOverlay count={started && !over ? countdown.count : 0} verb="stack" />

                {(paused || !started || over) && countdown.count === 0 && (
                  <View style={overlay}>
                    <Pixel size={14} color={over ? colors.red : colors.purple}>
                      {over ? 'GAME OVER' : paused ? 'PAUSED' : 'READY?'}
                    </Pixel>
                    <T size={13} color={colors.soft} style={{ textAlign: 'center' }}>
                      {over
                        ? 'The blocks reached the top.'
                        : paused
                          ? 'Press P or Resume.'
                          : 'Stack blocks AND answer the questions while they fall. Right: 2 rows vanish. Wrong: 2 junk rows push up.'}
                    </T>
                    {over ? (
                      <Button label="See results" onPress={() => quiz.showResults('Tetris Quiz')} />
                    ) : paused ? (
                      <Button label="Resume" onPress={() => setPaused(false)} />
                    ) : (
                      <Button label="Start" onPress={begin} />
                    )}
                  </View>
                )}
              </View>

              {/* stats and buttons on the right of the board */}
              <View style={{ width: 84, gap: 10 }}>
                <Card style={{ padding: 10, gap: 4 }}>
                  <Eyebrow>Lines</Eyebrow>
                  <Pixel size={14} color={colors.cyan}>
                    {lines}
                  </Pixel>
                </Card>
                <Card style={{ padding: 10, gap: 4 }}>
                  <Eyebrow>Level</Eyebrow>
                  <Pixel size={14} color={colors.orange}>
                    {level}
                  </Pixel>
                </Card>
                <SideKey label="HOLD" keyLabel="C" onPress={holdPiece} />
                <SideKey label={paused ? 'PLAY' : 'PAUSE'} keyLabel="P" onPress={() => started && !over && setPaused((v) => !v)} />
              </View>
            </Row>

            {/* controls: answer buttons, moving, rotate, drop */}
            <View style={{ width: wide ? CONTROLS_WIDTH : '100%', alignItems: 'stretch', gap: 12 }}>

              {/* answer squares: the letter, and the key that picks it */}
              <Row gap={8} style={{ justifyContent: 'center' }}>
                {quiz.options.map((o, i) => {
                  const right = answered && o.ok;
                  const wrongPick = answered && quiz.picked === o.id && !o.ok;
                  return (
                    <Pressable
                      key={o.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Answer ${LETTERS[i]}: ${o.label}. Key ${i + 1}`}
                      disabled={!asking}
                      onPress={() => answer(i)}
                      style={({ pressed }) => ({
                        width: 50,
                        height: 58,
                        borderRadius: radius.md,
                        borderWidth: 2,
                        borderBottomWidth: pressed ? 2 : 4,
                        borderColor: right ? colors.green : wrongPick ? colors.red : colors.border,
                        backgroundColor: pressed ? colors.cardRaised : colors.card,
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                        opacity: !asking && !right && !wrongPick ? 0.6 : 1,
                      })}>
                      <LetterChip i={i} size={24} />
                      <Pixel size={8} color={colors.muted}>
                        {i + 1}
                      </Pixel>
                    </Pressable>
                  );
                })}
              </Row>

              <Row gap={8} style={{ justifyContent: 'center' }}>
                <DButton dir="left" onPress={press} active={movePulse} accent={colors.purple} />
                <DButton dir="down" onPress={press} active={movePulse} accent={colors.purple} />
                <DButton dir="right" onPress={press} active={movePulse} accent={colors.purple} />
              </Row>
              <Row gap={8}>
                <View style={{ flex: 1 }}>
                  <ActionButton label="TURN" keyLabel="↑ / X" onPress={() => rotate()} pulse={rotatePulse} accent={colors.purple} />
                </View>
                <View style={{ flex: 1 }}>
                  <ActionButton label="DROP" keyLabel="SPACE" onPress={hardDrop} pulse={dropPulse} accent={colors.yellow} />
                </View>
              </Row>
              <Feedback text={last?.text ?? null} ok={last?.ok ?? null} />
              {answered && !over && <NextQuestion quiz={quiz} game="Tetris Quiz" />}
              {answered && !quiz.isLast && !over && (
                <T size={12} color={colors.muted} style={{ textAlign: 'center' }}>
                  Next question drops in by itself in a few seconds.
                </T>
              )}
            </View>
          </View>
        }
        side={
          <>
            <StatCard label="Score" value={String(score)} />
            <StatCard label="Lines" value={String(lines)} color={colors.cyan} />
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
                <Eyebrow>Rules · hardest game</Eyebrow>
                <T size={14} color={colors.soft}>
                  The blocks never stop. Answer each question before its timer ends while you keep stacking. Right answer:
                  your 2 bottom rows vanish. Wrong or too slow: 2 junk rows push your stack up and everything speeds up.
                  Clearing lines yourself scores points and raises the level. Reach the top and it is game over.
                </T>
              </Card>
            </Grid.Full>
            <Grid.Full>
              <Button label="End run and see results" variant="secondary" onPress={() => quiz.showResults('Tetris Quiz')} />
            </Grid.Full>
          </>
        }
      />
      <Hint>Keys: ← → move · ↓ soft drop · ↑ or X turn · Z turn back · Space drop · C hold · 1 to 4 answer · P pause.</Hint>
    </Screen>
  );
}

/** Small square button for the column beside the board, with its key printed on it. */
function SideKey({ label, keyLabel, onPress }: { label: string; keyLabel: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} (${keyLabel} key)`}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 58,
        borderRadius: radius.md,
        borderWidth: 2,
        borderBottomWidth: pressed ? 2 : 4,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.cardRaised : colors.card,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
      })}>
      <Pixel size={9} color={colors.text}>
        {label}
      </Pixel>
      <View style={{ paddingHorizontal: 6, borderRadius: 4, backgroundColor: colors.deep }}>
        <Pixel size={8} color={colors.muted}>
          {keyLabel}
        </Pixel>
      </View>
    </Pressable>
  );
}

/** Small preview box for the next and held piece. */
function MiniPiece({ label, type, dim }: { label: string; type: number | null; dim?: boolean }) {
  const s = 14;
  return (
    <Card style={{ padding: 10, gap: 8, alignItems: 'center', opacity: dim ? 0.5 : 1 }}>
      <Eyebrow>{label}</Eyebrow>
      <View style={{ height: s * 2 + 2, justifyContent: 'center' }}>
        {type !== null &&
          SHAPES[type].map((row, r) => (
            <View key={r} style={{ flexDirection: 'row' }}>
              {row.map((v, c) => (
                <View key={c} style={{ width: s, height: s, padding: 1 }}>
                  {v ? <View style={{ flex: 1, borderRadius: 2, backgroundColor: PIECE_COLORS[type] }} /> : null}
                </View>
              ))}
            </View>
          ))}
      </View>
    </Card>
  );
}

const overlay = {
  position: 'absolute' as const,
  inset: 0,
  backgroundColor: 'rgba(5,6,15,0.85)',
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  padding: 16,
  gap: 12,
  zIndex: 30,
};
