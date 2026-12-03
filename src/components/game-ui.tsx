import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';

import type { Quiz } from '@/components/use-quiz';
import { Card, Eyebrow, Grid, Pixel, T } from '@/components/ui';
import { colors, fonts, radius } from '@/theme';

/** Letters and colors that tie each answer to its object in the game (food, gap, alien...). */
export const LETTERS = ['A', 'B', 'C', 'D'];
export const CHOICE_COLORS = [colors.orange, colors.cyan, colors.purple, colors.yellow];

/* ---------- reading countdown ---------- */

const READ_SHORT = 3;
const READ_LONG = 5;
/** A question counts as long when its text plus its four choices pass this many characters. */
const LONG_QUESTION = 70;

/** Seconds to read a question before the game moves: 3 normally, 5 for long ones. */
export function readSeconds(q: { text: string; options: readonly string[] }) {
  return q.text.length + q.options.join('').length > LONG_QUESTION ? READ_LONG : READ_SHORT;
}

/** A 3 or 5 second countdown. `start()` begins it; `count` is 0 when it is not running. */
export function useCountdown() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (count <= 0) return;
    const t = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [count]);
  return { count, start: (seconds: number) => setCount(seconds) };
}

/** Dark overlay with the big countdown number. Put it inside the game board. */
export function CountdownOverlay({ count, verb = 'play' }: { count: number; verb?: string }) {
  if (count <= 0) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        inset: 0,
        backgroundColor: 'rgba(5,6,15,0.7)',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        zIndex: 20,
      }}>
      <T size={14} weight="bold" color={colors.soft}>
        Read the question
      </T>
      <Pixel size={56} color={colors.yellow}>
        {count}
      </Pixel>
      <T size={13} color={colors.muted}>
        Get ready to {verb}
      </T>
    </View>
  );
}

/* ---------- question with its A to D choices ---------- */

/**
 * The question and its four choices in one card. After answering, the right one turns green and a wrong pick red.
 * Pass `keyHints` to show which key answers each choice (1 to 4).
 */
export function QuestionChoices({
  quiz,
  keyHints,
  onPick,
}: {
  quiz: Quiz;
  keyHints?: boolean;
  /** Makes the choices tappable (for games where you answer directly, like Tetris). */
  onPick?: (i: number) => void;
}) {
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Eyebrow>{`${quiz.title} · Question ${quiz.n} of ${quiz.total}`}</Eyebrow>
        <T size={18} weight="bold">
          {quiz.question.text}
        </T>
      </View>
      <Grid min={150} gap={8}>
        {quiz.options.map((o, i) => {
          const right = quiz.answered && o.ok;
          const wrongPick = quiz.answered && quiz.picked === o.id && !o.ok;
          return (
            <Pressable
              key={o.id}
              disabled={!onPick || quiz.answered}
              accessibilityRole={onPick ? 'button' : undefined}
              accessibilityLabel={`${LETTERS[i]}: ${o.label}${keyHints ? `, key ${i + 1}` : ''}`}
              onPress={() => onPick?.(i)}
              style={({ pressed }) => ({
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: radius.md,
                backgroundColor: pressed ? colors.cardRaised : colors.bg,
                borderWidth: 2,
                borderBottomWidth: onPick && !quiz.answered ? (pressed ? 2 : 4) : 2,
                borderColor: right ? colors.green : wrongPick ? colors.red : colors.border,
              })}>
              <LetterChip i={i} />
              <T size={15} weight="bold" style={{ flex: 1 }}>
                {o.label}
              </T>
              {keyHints && <KeyCap label={String(i + 1)} />}
            </Pressable>
          );
        })}
      </Grid>
    </Card>
  );
}

/** A small keyboard key, to show which key does something. */
export function KeyCap({ label }: { label: string }) {
  return (
    <View
      style={{
        minWidth: 26,
        height: 26,
        paddingHorizontal: 6,
        borderRadius: 6,
        borderWidth: 2,
        borderBottomWidth: 4,
        borderColor: colors.muted,
        backgroundColor: colors.card,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Pixel size={9} color={colors.text}>
        {label}
      </Pixel>
    </View>
  );
}

export function LetterChip({ i, size = 26 }: { i: number; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 6,
        backgroundColor: CHOICE_COLORS[i],
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Pixel size={Math.round(size * 0.38)} color={colors.bg}>
        {LETTERS[i]}
      </Pixel>
    </View>
  );
}

/* ---------- big arcade action button (Flap, Fire, Rotate...) ---------- */

/**
 * A big arcade button with its keyboard key printed on it. It bounces and lights up every time
 * the action happens, whether from a tap, the keyboard or the board (change `pulse` to replay).
 */
export function ActionButton({
  label,
  keyLabel,
  onPress,
  pulse,
  accent = colors.yellow,
}: {
  label: string;
  keyLabel: string;
  onPress: () => void;
  pulse: number;
  accent?: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!pulse) return;
    scale.setValue(0.85);
    glow.setValue(1);
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 4, tension: 160, useNativeDriver: false }),
      Animated.timing(glow, { toValue: 0, duration: 350, useNativeDriver: false }),
    ]).start();
  }, [pulse, scale, glow]);

  const bg = glow.interpolate({ inputRange: [0, 1], outputRange: [colors.card, accent] });
  const lit = glow.interpolate({ inputRange: [0, 1], outputRange: [colors.text, colors.bg] });

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} (${keyLabel} key)`} onPressIn={onPress}>
      {({ pressed }) => (
        <Animated.View
          style={{
            height: 96,
            borderRadius: 48,
            borderWidth: 3,
            borderBottomWidth: pressed ? 3 : 8,
            borderColor: accent,
            backgroundColor: pressed ? accent : bg,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            transform: [{ scale: pressed ? 0.92 : scale }],
          }}>
          <Animated.Text style={{ fontFamily: fonts.pixel, fontSize: 16, color: pressed ? colors.bg : lit }}>
            {label}
          </Animated.Text>
          <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, backgroundColor: 'rgba(14,16,34,0.35)' }}>
            <Pixel size={8} color={pressed ? colors.bg : colors.muted}>
              {keyLabel}
            </Pixel>
          </View>
        </Animated.View>
      )}
    </Pressable>
  );
}
