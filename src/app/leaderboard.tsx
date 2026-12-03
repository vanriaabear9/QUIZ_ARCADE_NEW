import { useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { getLobbyClass } from '@/components/active-class';
import { useAuth } from '@/components/auth';
import { iconByName } from '@/components/classes';
import { LeaderboardRows, LevelTag, MEDAL } from '@/components/leaderboard';
import { art, PixelArt, PlayerIcon } from '@/components/pixel';
import { Card, Eyebrow, Grid, Hint, Pixel, ProgressBar, Row, Screen, Split, T, TopBar, useWide, Well } from '@/components/ui';
import { games } from '@/data/mock';
import { useLiveQuery } from '@/db/live';
import { getClass, getWallet, leaderboard, type LeaderRow } from '@/db/queries';
import { colors, radius } from '@/theme';

// Small pixel icons (X = main color).
const CALENDAR = ['XXXXXXX', 'X.X.X.X', 'XXXXXXX', 'X.....X', 'X.XX..X', 'X.....X', 'XXXXXXX'];
const HOURGLASS = ['XXXXXXX', '.X...X.', '..X.X..', '...X...', '..X.X..', '.X...X.', 'XXXXXXX'];
const JOYPAD = ['..X....', '..X....', 'XXXXXXX', 'X.....X', 'X.B.B.X', 'X.....X', 'XXXXXXX'];
const TROPHY = ['XXXXXXX', 'X.XXX.X', '.XXXXX.', '..XXX..', '...X...', '..XXX..', '.XXXXX.'];
const PEOPLE = ['.XX..XX', '.XX..XX', '.......', 'XXXXXXX', 'XXXXXXX'];
const STAR = ['...X...', '..XXX..', 'XXXXXXX', '.XXXXX.', '.XX.XX.', 'X.....X'];

const GAME_ART: Record<string, { rows: readonly string[]; palette: Record<string, string>; size: number }> = {
  snake: { ...art.snake, size: 3 },
  invaders: { rows: art.invader.rows.slice(0, 5), palette: art.invader.palette, size: 3 },
  mole: { rows: art.mole.rows.slice(0, 5), palette: art.mole.palette, size: 3 },
  flappy: { ...art.bird, size: 3 },
  tetris: { ...art.tetris, size: 3 },
};

const PERIODS = [
  { id: 'week', label: 'This week', icon: CALENDAR },
  { id: 'all', label: 'All time', icon: HOURGLASS },
] as const;

const gameName = (title: string) => title.replace(' Quiz', '');

/** Full class leaderboard: top 3 podium, everyone else below, filters for time and game. */
export default function Leaderboard() {
  const params = useLocalSearchParams<{ classId?: string; game?: string }>();
  const classId = Number(params.classId) || getLobbyClass() || 0;
  const { user } = useAuth();
  const wide = useWide();
  const [period, setPeriod] = useState<'week' | 'all'>('week');
  const [game, setGame] = useState<string | null>(params.game ?? null);

  const data = useLiveQuery(`leaderboard-page:${classId}:${period}:${game}:${user?.id ?? 0}`, async (db) => {
    const [cls, rows, wallet] = await Promise.all([
      getClass(db, classId),
      leaderboard(db, classId, { since: period === 'all' ? 'all' : undefined, game: game ?? undefined, limit: null }),
      user?.role === 'student' ? getWallet(db, user.id) : Promise.resolve(null),
    ]);
    return { cls, rows, wallet };
  });

  const rows = data?.rows ?? [];
  const me = rows.find((r) => r.student_id === user?.id);
  const top = rows.slice(0, 3);
  const rest = rows.slice(3);

  return (
    <Screen>
      <TopBar
        title="LEADERBOARD"
        color={colors.yellow}
        backLabel="Back"
        right={
          data?.cls ? (
            <T size={13} color={colors.muted} numberOfLines={1}>
              {data.cls.name}
            </T>
          ) : undefined
        }
      />

      {/* filters: time on the left, game on the right */}
      <Card style={{ gap: 12, padding: 14 }}>
        <Row gap={16} style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <View style={{ gap: 8, width: wide ? 300 : '100%' }}>
            <Eyebrow>Time</Eyebrow>
            <Grid min={130} gap={8}>
              {PERIODS.map((p) => (
                <FilterTile
                  key={p.id}
                  label={p.label}
                  selected={period === p.id}
                  accent={colors.yellow}
                  onPress={() => setPeriod(p.id)}
                  icon={<PixelArt rows={p.icon} palette={{ X: period === p.id ? colors.yellow : colors.muted }} size={3} />}
                />
              ))}
            </Grid>
          </View>
          <View style={{ gap: 8, flex: 1, minWidth: 260 }}>
            <Eyebrow>Game</Eyebrow>
            <Grid min={104} gap={8} maxCols={6}>
              <FilterTile
                label="All games"
                selected={game === null}
                accent={colors.cyan}
                onPress={() => setGame(null)}
                icon={<PixelArt rows={JOYPAD} palette={{ X: game === null ? colors.cyan : colors.muted, B: colors.red }} size={3} />}
              />
              {games.map((g) => {
                const a = GAME_ART[g.id];
                return (
                  <FilterTile
                    key={g.id}
                    label={gameName(g.title)}
                    selected={game === g.title}
                    accent={colors.cyan}
                    onPress={() => setGame(g.title)}
                    icon={<PixelArt rows={[...a.rows]} palette={a.palette} size={a.size} />}
                  />
                );
              })}
            </Grid>
          </View>
        </Row>
        <T size={12} color={colors.muted}>
          Ranked by each student&apos;s best single run{game ? ` in ${gameName(game)}` : ''}, {period === 'week' ? 'in the last 7 days' : 'of all time'}.
        </T>
      </Card>

      <Split
        sideWidth={320}
        sideMin={300}
        main={
          <>
            {data && rows.length === 0 ? (
              <Card>
                <T color={colors.soft} style={{ textAlign: 'center' }}>
                  No scores yet{game ? ` in ${gameName(game)}` : ''}{period === 'week' ? ' this week' : ''}. Finish a game to get on the board!
                </T>
              </Card>
            ) : (
              <>
                <Podium top={top} meId={user?.id} big={wide} />
                {rest.length > 0 && (
                  <Card style={{ gap: 10 }}>
                    <Row gap={8}>
                      <PixelArt rows={PEOPLE} palette={{ X: colors.muted }} size={3} />
                      <Eyebrow>Everyone else</Eyebrow>
                    </Row>
                    <LeaderboardRows all={rest} meId={user?.id} showCoins />
                  </Card>
                )}
              </>
            )}
          </>
        }
        side={
          user?.role === 'student' ? (
            <>
              <YourRank me={me} total={rows.length} />
              {data?.wallet && (
                <Card style={{ gap: 8, padding: 14 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Row gap={8}>
                      <PixelArt rows={STAR} palette={{ X: colors.cyan }} size={3} />
                      <Eyebrow>Your level</Eyebrow>
                    </Row>
                    <LevelTag level={data.wallet.level} />
                  </Row>
                  <ProgressBar value={data.wallet.intoLevel / data.wallet.levelSize} color={colors.cyan} />
                  <T size={13} color={colors.soft}>
                    {data.wallet.coins} coins · {data.wallet.levelSize - data.wallet.intoLevel} to LV {data.wallet.level + 1}
                  </T>
                </Card>
              )}
              <Hint>Coins and level count every run from all your classes. Rank only counts this class.</Hint>
            </>
          ) : null
        }
      />
    </Screen>
  );
}

/** One filter choice: icon on top, label under it, lit border when picked. */
function FilterTile({
  label,
  icon,
  selected,
  accent,
  onPress,
}: {
  label: string;
  icon: ReactNode;
  selected: boolean;
  accent: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 72,
        borderRadius: radius.md,
        borderWidth: 2,
        borderBottomWidth: selected ? 2 : 4,
        borderColor: selected ? accent : colors.border,
        backgroundColor: selected ? `${accent}22` : pressed ? colors.cardRaised : colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingVertical: 8,
        paddingHorizontal: 6,
      })}>
      <View style={{ height: 24, justifyContent: 'center' }}>{icon}</View>
      <T size={13} weight={selected ? 'bold' : 'medium'} color={selected ? colors.text : colors.soft} numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  );
}

/** 2nd, 1st, 3rd on steps of different heights. */
function Podium({ top, meId, big }: { top: LeaderRow[]; meId?: number; big: boolean }) {
  // order on screen: 2nd on the left, 1st in the middle, 3rd on the right
  const order = [top[1], top[0], top[2]];
  const heights = big ? [120, 160, 90] : [80, 110, 60];
  return (
    <Card style={{ paddingTop: 22, paddingBottom: 0, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: big ? 14 : 8 }}>
        {order.map((r, i) => {
          const place = i === 1 ? 1 : i === 0 ? 2 : 3;
          const color = MEDAL[place - 1];
          if (!r) return <View key={place} style={{ flex: 1 }} />;
          const ic = iconByName(r.icon);
          const me = r.student_id === meId;
          return (
            <View key={place} style={{ flex: 1, alignItems: 'center', gap: 6, maxWidth: 200 }}>
              {place === 1 && <Crown />}
              <View
                style={{
                  padding: big ? 10 : 7,
                  borderRadius: radius.md,
                  backgroundColor: colors.deep,
                  borderWidth: 3,
                  borderColor: me ? colors.yellow : color,
                }}>
                <PlayerIcon pat={ic.pat} color={ic.color} size={big ? (place === 1 ? 8 : 6) : place === 1 ? 6 : 5} />
              </View>
              <T weight="bold" numberOfLines={1} size={big ? 15 : 13} style={{ textAlign: 'center' }}>
                {r.nickname}
                {me ? ' (you)' : ''}
              </T>
              <LevelTag level={r.level} />
              <Pixel size={big ? 12 : 10} color={colors.yellow}>
                {r.score}
              </Pixel>
              {/* the step */}
              <View
                style={{
                  alignSelf: 'stretch',
                  height: heights[i],
                  marginTop: 4,
                  borderTopLeftRadius: radius.md,
                  borderTopRightRadius: radius.md,
                  backgroundColor: `${color}33`,
                  borderWidth: 2,
                  borderBottomWidth: 0,
                  borderColor: color,
                  alignItems: 'center',
                  paddingTop: 10,
                }}>
                <Pixel size={big ? 22 : 16} color={color}>
                  {place}
                </Pixel>
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

function Crown() {
  const rows = ['Y.Y.Y', 'YYYYY', 'YYYYY'];
  return (
    <View style={{ gap: 0 }}>
      {rows.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row' }}>
          {[...row].map((ch, c) => (
            <View key={c} style={{ width: 5, height: 5, backgroundColor: ch === 'Y' ? colors.yellow : 'transparent' }} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** Your own rank, always visible, even when you are not in the top. */
function YourRank({ me, total }: { me?: LeaderRow; total: number }) {
  return (
    <Card borderColor={colors.yellow} style={{ gap: 8, padding: 14 }}>
      <Row gap={8}>
        <PixelArt rows={TROPHY} palette={{ X: colors.yellow }} size={3} />
        <Eyebrow color={colors.yellow}>Your rank</Eyebrow>
      </Row>
      {me ? (
        <>
          <Row gap={10}>
            <Pixel size={26} color={me.rank <= 3 ? MEDAL[me.rank - 1] : colors.yellow}>
              #{me.rank}
            </Pixel>
            <T size={13} color={colors.soft}>
              of {total} player{total === 1 ? '' : 's'}
            </T>
          </Row>
          <Well style={{ gap: 2, padding: 10 }}>
            <T size={12} color={colors.muted}>
              Best run
            </T>
            <T weight="bold">
              {me.score} points · {gameName(me.game)}
            </T>
          </Well>
        </>
      ) : (
        <T size={14} color={colors.soft}>
          Not ranked yet. Finish a game in this class to get on the board.
        </T>
      )}
    </Card>
  );
}
