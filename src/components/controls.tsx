import { useEffect, useRef } from 'react';
import { Animated, Pressable, View } from 'react-native';

import { Pixel, T } from '@/components/ui';
import { colors, radius } from '@/theme';

export type Dir = 'up' | 'down' | 'left' | 'right';

const ARROW: Record<Dir, string> = { up: '▲', down: '▼', left: '◀', right: '▶' };
const KEY: Record<Dir, string> = { up: 'W', down: 'S', left: 'A', right: 'D' };
const NAME: Record<Dir, string> = { up: 'Up', down: 'Down', left: 'Left', right: 'Right' };

const BTN = 58;
const GAP = 6;
/** Total width of the D-pad, so screens can leave room for it beside a game board. */
export const DPAD_WIDTH = BTN * 3 + GAP * 2;

/**
 * Arcade style D-pad. Each button shows its arrow and its keyboard key, and bounces and lights up
 * whenever that direction is used: by tapping it, by the keyboard, or by a swipe (pass `active`).
 */
export function DPad({
  onPress,
  active,
  accent = colors.green,
  label = 'MOVE',
}: {
  onPress: (d: Dir) => void;
  /** The direction just used. Change it (even to the same value via `pulse`) to replay the press animation. */
  active: { dir: Dir; pulse: number } | null;
  accent?: string;
  label?: string;
}) {
  const cell = (d: Dir | null) =>
    d ? <DButton dir={d} onPress={onPress} active={active} accent={accent} /> : <View style={{ width: BTN, height: BTN }} />;
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <View style={{ gap: GAP }}>
        <View style={{ flexDirection: 'row', gap: GAP }}>
          {cell(null)}
          {cell('up')}
          {cell(null)}
        </View>
        <View style={{ flexDirection: 'row', gap: GAP }}>
          {cell('left')}
          <View
            style={{
              width: BTN,
              height: BTN,
              borderRadius: BTN / 2,
              backgroundColor: colors.deep,
              borderWidth: 2,
              borderColor: colors.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Pixel size={8} color={colors.muted}>
              {label}
            </Pixel>
          </View>
          {cell('right')}
        </View>
        <View style={{ flexDirection: 'row', gap: GAP }}>
          {cell(null)}
          {cell('down')}
          {cell(null)}
        </View>
      </View>
      <T size={12} color={colors.muted} style={{ textAlign: 'center' }}>
        Keys: arrows or W A S D
      </T>
    </View>
  );
}

/** One arcade direction button. `onRelease` lets games move while it is held down. */
export function DButton({
  dir,
  onPress,
  onRelease,
  active,
  accent,
}: {
  dir: Dir;
  onPress: (d: Dir) => void;
  onRelease?: (d: Dir) => void;
  active: { dir: Dir; pulse: number } | null;
  accent: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const lit = active?.dir === dir;

  // Bounce and light up every time this direction is used.
  useEffect(() => {
    if (!lit) return;
    scale.setValue(0.82);
    glow.setValue(1);
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 4, tension: 160, useNativeDriver: false }),
      Animated.timing(glow, { toValue: 0, duration: 350, useNativeDriver: false }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.pulse]);

  const bg = glow.interpolate({ inputRange: [0, 1], outputRange: [colors.card, accent] });
  const border = glow.interpolate({ inputRange: [0, 1], outputRange: [colors.border, accent] });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${NAME[dir]} (${KEY[dir]} key)`}
      onPressIn={() => onPress(dir)}
      onPressOut={() => onRelease?.(dir)}
      hitSlop={4}>
      {({ pressed }) => (
        <Animated.View
          style={{
            width: BTN,
            height: BTN,
            borderRadius: radius.md,
            borderWidth: 2,
            borderColor: border,
            backgroundColor: bg,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
            transform: [{ scale: pressed ? 0.88 : scale }],
            // a little "3D" bottom edge, like an arcade button
            borderBottomWidth: pressed ? 2 : 5,
          }}>
          <T size={18} weight="bold" color={lit || pressed ? colors.bg : colors.text}>
            {ARROW[dir]}
          </T>
          <View
            style={{
              paddingHorizontal: 5,
              borderRadius: 4,
              backgroundColor: lit || pressed ? 'rgba(14,16,34,0.25)' : colors.deep,
            }}>
            <Pixel size={7} color={lit || pressed ? colors.bg : colors.muted}>
              {KEY[dir]}
            </Pixel>
          </View>
        </Animated.View>
      )}
    </Pressable>
  );
}
