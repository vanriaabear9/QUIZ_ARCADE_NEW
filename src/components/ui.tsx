import { router } from 'expo-router';
import { Children, Fragment, isValidElement, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { art, PixelArt } from '@/components/pixel';
import { colors, fonts, radius, space } from '@/theme';

/* ---------- Layout ---------- */

/** Screens wider than this get the laptop layout from the prototype: side panels next to the main content. */
export const WIDE_BREAKPOINT = 860;
const MAX_WIDTH = { wide: 1200, narrow: 720 } as const;

export function useWide() {
  return useWindowDimensions().width >= WIDE_BREAKPOINT;
}

/** Width the main column gets inside a <Split>, so game boards can size themselves to it. */
export function useMainWidth(sideWidth = SIDE_WIDTH) {
  const { width } = useWindowDimensions();
  const content = Math.min(width, MAX_WIDTH.wide) - space.gutter * 2;
  return width >= WIDE_BREAKPOINT ? content - sideWidth - SPLIT_GAP : content;
}

export function Screen({
  children,
  scroll = true,
  width = 'wide',
}: {
  children: ReactNode;
  scroll?: boolean;
  /** 'wide' for dashboards and games (1200 px max), 'narrow' for forms like login and join (720 px max). */
  width?: 'wide' | 'narrow';
}) {
  const box = [styles.content, { maxWidth: MAX_WIDTH[width] }];
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView contentContainerStyle={box} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[box, { flex: 1 }]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const SIDE_WIDTH = 300;
const SPLIT_GAP = 20;

/**
 * Main content with a side panel, like the prototype (game board left, score and rules right).
 * On narrow screens the side panel drops below the main content, laid out as a 2 column grid.
 */
export function Split({
  main,
  side,
  sideWidth = SIDE_WIDTH,
  sideMin = 150,
  sideMinCols = 2,
}: {
  main: ReactNode;
  side: ReactNode;
  sideWidth?: number;
  /** Smallest width of a side card when the side panel turns into a grid on phones. */
  sideMin?: number;
  /** Fewest columns of that grid. Use 1 for side cards too busy to sit two across on a phone. */
  sideMinCols?: number;
}) {
  const wide = useWide();
  if (!side) return <View style={{ gap: 16 }}>{main}</View>;
  if (!wide) {
    return (
      <View style={{ gap: 16 }}>
        {main}
        <Grid min={sideMin} minCols={sideMinCols}>{side}</Grid>
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: SPLIT_GAP }}>
      <View style={{ flex: 1, minWidth: 0, gap: 16 }}>{main}</View>
      <View style={{ width: sideWidth, gap: 14 }}>{side}</View>
    </View>
  );
}

/**
 * Cards in equal columns that wrap. Fits as many columns as `min` allows, never fewer than `minCols`.
 * Wrap a child in <Grid.Full> to make it span the whole row.
 */
export function Grid({
  children,
  min = 160,
  minCols = 2,
  maxCols = 6,
  gap = space.gap,
  style,
}: {
  children: ReactNode;
  min?: number;
  minCols?: number;
  maxCols?: number;
  gap?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const [w, setW] = useState(0);
  const items = flatten(children);
  const fit = w ? Math.floor((w + gap) / (min + gap)) : minCols;
  const cols = Math.max(1, Math.min(items.length || 1, Math.max(minCols, Math.min(maxCols, fit))));
  const itemW = w ? (w - gap * (cols - 1)) / cols : undefined;
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ flexDirection: 'row', flexWrap: 'wrap', gap, alignItems: 'stretch' }, style]}>
      {items.map((child, i) => {
        const full = (child as { type?: unknown }).type === GridFull;
        return (
          <View key={i} style={{ width: full ? '100%' : (itemW ?? `${Math.floor(100 / cols) - 3}%`) }}>
            {child}
          </View>
        );
      })}
    </View>
  );
}

/** Children with fragments opened up, so <>a b</> counts as two grid items. */
function flatten(nodes: ReactNode): ReactNode[] {
  return Children.toArray(nodes).flatMap((c) =>
    isValidElement<{ children?: ReactNode }>(c) && c.type === Fragment ? flatten(c.props.children) : [c],
  );
}

function GridFull({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
Grid.Full = GridFull;

export function Row({ children, gap = space.gap, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Card({
  children,
  style,
  borderColor = colors.border,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  borderColor?: string;
}) {
  return <View style={[styles.card, { borderColor }, style]}>{children}</View>;
}

/** Darker inset panel, used inside cards. */
export function Well({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.well, style]}>{children}</View>;
}

/* ---------- Text ---------- */

type Weight = 'regular' | 'medium' | 'bold';
const weightFont: Record<Weight, string> = { regular: fonts.body, medium: fonts.medium, bold: fonts.bold };

export function T({
  size = 15,
  weight = 'regular',
  color = colors.text,
  style,
  ...rest
}: TextProps & { size?: number; weight?: Weight; color?: string; style?: StyleProp<TextStyle> }) {
  return (
    <Text
      {...rest}
      style={[{ fontFamily: weightFont[weight], fontSize: size, color, lineHeight: Math.round(size * 1.4) }, style]}
    />
  );
}

/** Retro pixel font, for titles and big numbers. */
export function Pixel({
  children,
  size = 14,
  color = colors.yellow,
  style,
  ...rest
}: TextProps & { size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  return (
    <Text
      {...rest}
      style={[{ fontFamily: fonts.pixel, fontSize: size, color, lineHeight: Math.round(size * 1.5) }, style]}>
      {children}
    </Text>
  );
}

/** Small uppercase label like "CURRENT QUIZ SET". */
export function Eyebrow({ children, color = colors.muted }: { children: ReactNode; color?: string }) {
  return (
    <T size={12} color={color} style={{ letterSpacing: 2, textTransform: 'uppercase' }}>
      {children}
    </T>
  );
}

/* ---------- Controls ---------- */

type ButtonVariant = 'primary' | 'secondary' | 'outline';

export function Button({
  label,
  onPress,
  variant = 'primary',
  style,
  disabled,
}: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  const v = {
    primary: { bg: colors.yellow, border: colors.yellow, text: colors.bg },
    secondary: { bg: colors.card, border: colors.border, text: colors.text },
    outline: { bg: 'transparent', border: colors.yellow, text: colors.yellow },
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: v.bg, borderColor: v.border, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}>
      <T weight="bold" color={v.text}>
        {label}
      </T>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  accent = colors.yellow,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  accent?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.chip,
        { borderColor: selected ? accent : colors.border, backgroundColor: selected ? accent : colors.bg },
      ]}>
      <T weight={selected ? 'bold' : 'medium'} color={selected ? colors.bg : colors.text}>
        {label}
      </T>
    </Pressable>
  );
}

export function LinkText({ label, onPress, color = colors.yellow }: { label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={10}>
      <T color={color} weight="medium">
        {label}
      </T>
    </Pressable>
  );
}

/* ---------- Game chrome ---------- */

export function TopBar({
  title,
  color,
  backLabel = 'Back',
  onBack,
  right,
}: {
  title: string;
  color: string;
  backLabel?: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  return (
    <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 8 }}>
      <Row gap={12} style={{ flexShrink: 1 }}>
        <BackButton label={backLabel} onPress={onBack} />
        <Pixel size={16} color={color} style={{ flexShrink: 1 }}>
          {title}
        </Pixel>
      </Row>
      {right}
    </Row>
  );
}

const ARROW = ['...X...', '..XX...', '.XXXXXX', 'XXXXXXX', '.XXXXXX', '..XX...', '...X...'];

/**
 * Square back button with a pixel arrow. Screen readers hear where it goes ("Back to My classes").
 * Without `onPress` it goes back, or to the start page if there is nothing to go back to.
 */
export function BackButton({ label = 'Back', onPress }: { label?: string; onPress?: () => void }) {
  const go = onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label.toLowerCase().startsWith('back') ? label : `Back to ${label}`}
      onPress={go}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: radius.md,
        borderWidth: 2,
        borderBottomWidth: pressed ? 2 : 4,
        borderColor: pressed ? colors.yellow : colors.border,
        backgroundColor: pressed ? colors.cardRaised : colors.card,
        alignItems: 'center',
        justifyContent: 'center',
      })}>
      <PixelArt rows={ARROW} palette={{ X: colors.yellow }} size={3} />
    </Pressable>
  );
}

export function QuestionCard({ eyebrow, text, right }: { eyebrow: string; text: string; right?: ReactNode }) {
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Eyebrow>{eyebrow}</Eyebrow>
        <T size={18} weight="bold">
          {text}
        </T>
      </View>
      {right}
    </Card>
  );
}

export function StatCard({
  label,
  value,
  color = colors.yellow,
  note,
  children,
  style,
}: {
  label: string;
  value?: string;
  color?: string;
  note?: string;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Card style={[{ flex: 1, padding: 14, gap: 6 }, style]}>
      <Eyebrow>{label}</Eyebrow>
      {value !== undefined && (
        <Pixel size={16} color={color} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Pixel>
      )}
      {children}
      {note && (
        <T size={13} color={colors.soft}>
          {note}
        </T>
      )}
    </Card>
  );
}

/** Inline stat for the top bar, e.g. "Score 300". */
export function MiniStat({ label, value, color = colors.yellow }: { label: string; value: string | number; color?: string }) {
  return (
    <T size={14}>
      {label}{' '}
      <T size={14} weight="bold" color={color}>
        {String(value)}
      </T>
    </T>
  );
}

export function Hearts({ left, total }: { left: number; total: number }) {
  return (
    <Row gap={6}>
      {Array.from({ length: total }, (_, i) => (
        <PixelArt key={i} rows={[...art.heart.rows]} palette={{ X: i < left ? colors.red : colors.dim }} size={3} />
      ))}
    </Row>
  );
}

export function ProgressBar({ value, color = colors.green, height = 12 }: { value: number; color?: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View style={{ height, borderRadius: radius.pill, backgroundColor: colors.deep, overflow: 'hidden' }}>
      <View style={{ width: `${pct * 100}%`, height: '100%', borderRadius: radius.pill, backgroundColor: color }} />
    </View>
  );
}

export function Feedback({ text, ok }: { text: string | null; ok: boolean | null }) {
  if (!text) return null;
  return (
    <View
      style={{
        alignSelf: 'center',
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: radius.md,
        backgroundColor: colors.card,
        borderWidth: 2,
        borderColor: ok ? colors.green : colors.red,
      }}>
      <T weight="bold" color={ok ? colors.green : colors.red}>
        {text}
      </T>
    </View>
  );
}

/* ---------- Forms and class chrome ---------- */

export const inputStyle = {
  backgroundColor: colors.bg,
  borderWidth: 2,
  borderColor: colors.border,
  borderRadius: radius.md,
  paddingHorizontal: 14,
  height: 52,
  color: colors.text,
  fontFamily: fonts.medium,
  fontSize: 16,
} as const;

export function Field({
  label,
  error,
  note,
  style,
  ...input
}: TextInputProps & { label: string; error?: boolean; note?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <T size={13} color={colors.soft}>
        {label}
      </T>
      <TextInput
        placeholderTextColor={colors.dim}
        autoCorrect={false}
        {...input}
        style={[inputStyle, error && { borderColor: colors.red }, style]}
      />
      {note && (
        <T size={12} color={colors.muted}>
          {note}
        </T>
      )}
    </View>
  );
}

export function ErrorBox({ text }: { text: string | null | undefined }) {
  if (!text) return null;
  return (
    <View
      accessibilityRole="alert"
      style={{ borderWidth: 2, borderColor: colors.red, borderRadius: radius.md, backgroundColor: colors.bg, padding: 12 }}>
      <T size={14} weight="medium" color={colors.redSoft}>
        {text}
      </T>
    </View>
  );
}

/** "Code — Profile — Joined" style progress line. */
export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <Row gap={8} style={{ paddingTop: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
      {steps.map((s, i) => (
        <Row key={s} gap={8}>
          {i > 0 && <View style={{ width: 16, height: 1, backgroundColor: colors.dim }} />}
          <T size={13} weight={i === current ? 'bold' : 'regular'} color={i === current ? colors.yellow : colors.muted}>
            {s}
          </T>
        </Row>
      ))}
    </Row>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <T style={{ flex: 1 }}>{label}</T>
      <Switch
        value={value}
        onValueChange={onChange}
        accessibilityLabel={label}
        trackColor={{ true: colors.yellow, false: colors.border }}
        thumbColor={colors.text}
      />
    </Row>
  );
}

/** A class code drawn as one yellow tile per character. */
export function CodeTiles({ code, size = 'lg' }: { code: string; size?: 'lg' | 'sm' }) {
  const lg = size === 'lg';
  return (
    <View
      accessible
      accessibilityLabel={`Class code ${code.split('').join(' ')}`}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: lg ? 6 : 4 },
        lg && { justifyContent: 'center', alignSelf: 'stretch' },
      ]}>
      {code.split('').map((ch, i) => (
        <View
          key={i}
          style={{
            // Tiles shrink to fit a narrow card instead of spilling out of it.
            flexShrink: 1,
            flexBasis: lg ? 44 : 22,
            maxWidth: lg ? 44 : 22,
            aspectRatio: lg ? 44 / 56 : 22 / 28,
            borderRadius: lg ? radius.md : 6,
            borderWidth: 2,
            borderColor: colors.yellow,
            backgroundColor: colors.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Pixel size={lg ? 20 : 10}>{ch}</Pixel>
        </View>
      ))}
    </View>
  );
}

/** Logo + "QUIZ ARCADE" header row used on the class screens. */
export function BrandHeader({ right }: { right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Row gap={10}>
        <PixelArt rows={[...art.logo.rows]} palette={art.logo.palette} size={3} />
        <Pixel size={16}>QUIZ ARCADE</Pixel>
      </Row>
      {right}
    </Row>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <T size={13} color={colors.muted}>
      {children}
    </T>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.gutter, gap: 16, paddingBottom: 40, width: '100%', alignSelf: 'center' },
  card: {
    backgroundColor: colors.card,
    borderWidth: 2,
    borderRadius: radius.xl,
    padding: 18,
  },
  well: { backgroundColor: colors.bg, borderRadius: radius.md, padding: 14 },
  button: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: radius.md,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
