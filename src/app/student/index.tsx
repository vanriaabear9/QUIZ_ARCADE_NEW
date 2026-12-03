import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useAuth, useUser } from '@/components/auth';
import { iconByName } from '@/components/classes';
import { LevelTag } from '@/components/leaderboard';
import { art, PixelArt, PlayerIcon } from '@/components/pixel';
import { Button, Card, Eyebrow, Grid, Hint, Pixel, ProgressBar, Row, Screen, Split, T, Well } from '@/components/ui';
import { games } from '@/data/mock';
import { useLiveQuery } from '@/db/live';
import { getOpenClass, getWallet, quizSets, recentRuns, studentClasses, studentTotals } from '@/db/queries';
import { colors, radius } from '@/theme';

// Small pixel icons (X = main color).
const ICON = {
  coin: ['.XXXXX.', 'XX...XX', 'X.XXX.X', 'X.X...X', 'X.XXX.X', 'XX...XX', '.XXXXX.'],
  star: ['...X...', '..XXX..', 'XXXXXXX', '.XXXXX.', '.XX.XX.', 'X.....X'],
  target: ['..XXX..', '.X...X.', 'X..X..X', 'X.XXX.X', 'X..X..X', '.X...X.', '..XXX..'],
  check: ['......X', '.....XX', 'X...XX.', 'XX.XX..', '.XXX...', '..X....'],
  plus: ['...X...', '...X...', '...X...', 'XXXXXXX', '...X...', '...X...', '...X...'],
  clock: ['..XXX..', '.X.X.X.', 'X..X..X', 'X..XX.X', 'X.....X', '.X...X.', '..XXX..'],
  door: ['XXXXX', 'X...X', 'X...X', 'X..XX', 'X...X', 'X...X', 'XXXXX'],
};

const GAME_ART: Record<string, { rows: readonly string[]; palette: Record<string, string> }> = {
  snake: art.snake,
  invaders: { rows: art.invader.rows.slice(0, 5), palette: art.invader.palette },
  mole: { rows: art.mole.rows.slice(0, 5), palette: art.mole.palette },
  flappy: art.bird,
  tetris: art.tetris,
};
const gameId = (title: string) => games.find((g) => g.title === title)?.id ?? 'snake';

function timeAgo(ms: number) {
  const m = Math.floor((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export default function StudentHome() {
  const user = useUser();
  const { logOut } = useAuth();
  const data = useLiveQuery(`student-home:${user.id}`, async (db) => {
    const mine = await studentClasses(db, user.id);
    const open = await getOpenClass(db);
    const [openSets, wallet, runs, totals, setCounts] = await Promise.all([
      open ? quizSets(db, open.id) : Promise.resolve([]),
      getWallet(db, user.id),
      recentRuns(db, user.id, 5),
      studentTotals(db, user.id),
      Promise.all(mine.map((c) => quizSets(db, c.id).then((s) => s.length))),
    ]);
    return { mine, open, openSets, wallet, runs, totals, setCounts };
  });

  if (!data) return null;
  const { mine, open, openSets, wallet, runs, totals, setCounts } = data;
  const inOpen = !!open && mine.some((c) => c.id === open.id);
  const firstName = user.full_name.split(' ')[0];
  const me = mine[0] ? iconByName(mine[0].icon) : null;
  const accuracy = totals.total ? Math.round((totals.correct / totals.total) * 100) : 0;

  return (
    <Screen>
      {/* header: logo, then coins, level and log out on the right */}
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 10 }}>
        <Row gap={10}>
          <PixelArt rows={[...art.logo.rows]} palette={art.logo.palette} size={3} />
          <Pixel size={16}>QUIZ ARCADE</Pixel>
        </Row>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <HeadPill>
            <PixelArt rows={ICON.coin} palette={{ X: colors.yellow }} size={2} />
            <T weight="bold" color={colors.yellow}>
              {wallet.coins}
            </T>
          </HeadPill>
          <HeadPill>
            <PixelArt rows={ICON.star} palette={{ X: colors.cyan }} size={2} />
            <T size={13} color={colors.soft}>
              LV
            </T>
            <T weight="bold" color={colors.cyan}>
              {wallet.level}
            </T>
          </HeadPill>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Log out"
            onPress={async () => {
              await logOut();
              router.replace('/');
            }}
            style={({ pressed }) => [headPill, { backgroundColor: pressed ? colors.cardRaised : colors.card }]}>
            <PixelArt rows={ICON.door} palette={{ X: colors.muted }} size={2} />
            <T weight="bold">Log out</T>
          </Pressable>
        </Row>
      </Row>

      {/* welcome */}
      <Card style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 18 }} borderColor={colors.yellow}>
        <View style={{ padding: 14, borderRadius: radius.lg, backgroundColor: colors.deep }}>
          {me ? <PlayerIcon pat={me.pat} color={me.color} size={9} /> : <PixelArt rows={[...art.logo.rows]} palette={art.logo.palette} size={5} />}
        </View>
        <View style={{ flex: 1, minWidth: 220, gap: 8 }}>
          <T size={14} color={colors.soft}>
            {greeting()},
          </T>
          <Pixel size={20} color={colors.yellow}>
            {firstName.toUpperCase()}!
          </Pixel>
          <T size={13} color={colors.muted}>
            @{user.username} · {mine.length} class{mine.length === 1 ? '' : 'es'}
          </T>
          <View style={{ gap: 6, maxWidth: 420 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <LevelTag level={wallet.level} />
              <T size={12} color={colors.muted}>
                {wallet.levelSize - wallet.intoLevel} coins to LV {wallet.level + 1}
              </T>
            </Row>
            <ProgressBar value={wallet.intoLevel / wallet.levelSize} color={colors.cyan} height={10} />
          </View>
        </View>
      </Card>

      {/* totals */}
      <Grid min={150}>
        <MiniStat icon={ICON.coin} color={colors.yellow} label="Coins" value={String(wallet.coins)} />
        <MiniStat icon={ICON.target} color={colors.orange} label="Best score" value={String(totals.best)} />
        <MiniStat icon={ICON.check} color={colors.green} label="Accuracy" value={totals.total ? `${accuracy}%` : '–'} />
        <MiniStat icon={ICON.clock} color={colors.purple} label="Games played" value={String(totals.runs)} />
      </Grid>

      <Split
        sideWidth={340}
        sideMin={300}
        main={
          <>
            <Pixel size={14}>MY CLASSES</Pixel>
            <Grid min={250}>
              {mine.map((c, i) => {
                const ic = iconByName(c.icon);
                return (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${c.name}`}
                    onPress={() => router.push({ pathname: '/student/class/[id]', params: { id: String(c.id) } })}
                    style={({ pressed }) => [
                      classCard,
                      { borderColor: c.is_open ? colors.green : colors.border, opacity: pressed ? 0.85 : 1 },
                    ]}>
                    <Row gap={12}>
                      <View style={{ padding: 8, borderRadius: radius.md, backgroundColor: colors.deep }}>
                        <PlayerIcon pat={ic.pat} color={ic.color} size={5} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Eyebrow color={c.is_open ? colors.green : colors.muted}>{c.is_open ? 'Open class' : c.section}</Eyebrow>
                        <T size={17} weight="bold" numberOfLines={1}>
                          {c.name}
                        </T>
                        <T size={13} color={colors.soft} numberOfLines={1}>
                          {c.subject} · {c.teacher_name}
                        </T>
                      </View>
                    </Row>
                    <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 6 }}>
                      <Row gap={6}>
                        <Tag text={`${setCounts[i]} quiz set${setCounts[i] === 1 ? '' : 's'}`} color={colors.cyan} />
                        <Tag text={`${c.student_count} player${c.student_count === 1 ? '' : 's'}`} color={colors.purple} />
                      </Row>
                      <T size={13} color={colors.muted}>
                        as{' '}
                        <T size={13} weight="bold" color={colors.yellow}>
                          {c.nickname}
                        </T>
                      </T>
                    </Row>
                    <View style={playBar}>
                      <Pixel size={10} color={colors.bg}>
                        PLAY ›
                      </Pixel>
                    </View>
                  </Pressable>
                );
              })}

              {/* join another class */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Join a class with a code"
                onPress={() => router.push('/student/join')}
                style={({ pressed }) => [
                  classCard,
                  {
                    borderStyle: 'dashed',
                    borderColor: colors.yellow,
                    backgroundColor: pressed ? colors.cardRaised : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: 180,
                  },
                ]}>
                <View style={{ padding: 10, borderRadius: radius.md, backgroundColor: 'rgba(255,210,63,0.12)' }}>
                  <PixelArt rows={ICON.plus} palette={{ X: colors.yellow }} size={4} />
                </View>
                <T size={16} weight="bold" color={colors.yellow}>
                  Join a class
                </T>
                <T size={13} color={colors.muted} style={{ textAlign: 'center' }}>
                  Enter the 6 character code from your teacher.
                </T>
              </Pressable>
            </Grid>

            {open && !inOpen && (
              <Card borderColor={colors.green} style={{ gap: 12 }}>
                <Row gap={12}>
                  <PixelArt rows={[...art.snake.rows]} palette={art.snake.palette} size={4} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Eyebrow color={colors.green}>Open class · no code needed</Eyebrow>
                    <T size={18} weight="bold">
                      {open.name}
                    </T>
                  </View>
                </Row>
                <T size={14} color={colors.soft}>
                  {openSets.length} ready made quiz sets: {openSets.map((s) => s.title).join(', ')}.
                </T>
                <Button
                  label="Join for fun"
                  variant="outline"
                  onPress={() => router.push({ pathname: '/student/join', params: { classId: String(open.id) } })}
                />
              </Card>
            )}
          </>
        }
        side={
          <Card style={{ gap: 12 }}>
            <Row gap={10}>
              <PixelArt rows={ICON.clock} palette={{ X: colors.purple }} size={3} />
              <T size={18} weight="bold">
                Recent games
              </T>
            </Row>
            {runs.length === 0 ? (
              <Well style={{ alignItems: 'center', gap: 6, paddingVertical: 16 }}>
                <PixelArt rows={[...art.invader.rows.slice(0, 5)]} palette={art.invader.palette} size={4} />
                <T size={14} color={colors.muted} style={{ textAlign: 'center' }}>
                  No games yet. Open a class and play your first one!
                </T>
              </Well>
            ) : (
              runs.map((r) => {
                const a = GAME_ART[gameId(r.game)];
                return (
                  <Pressable
                    key={r.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${r.game} in ${r.class_name}, ${r.score} points`}
                    onPress={() => router.push({ pathname: '/student/class/[id]', params: { id: String(r.class_id) } })}>
                    <Well style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
                      <View style={{ width: 44, alignItems: 'center' }}>
                        <PixelArt rows={[...a.rows]} palette={a.palette} size={3} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <T size={14} weight="bold" numberOfLines={1}>
                          {r.game.replace(' Quiz', '')}
                        </T>
                        <T size={12} color={colors.muted} numberOfLines={1}>
                          {r.correct}/{r.total} right · {timeAgo(r.created_at)}
                        </T>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 2 }}>
                        <T weight="bold" color={colors.yellow}>
                          {r.score}
                        </T>
                        <T size={11} color={colors.orange}>
                          +{r.coins} coins
                        </T>
                      </View>
                    </Well>
                  </Pressable>
                );
              })
            )}
          </Card>
        }
      />

      <Hint>Join once per class. Every quiz and game your teacher adds to that class shows up inside it.</Hint>
    </Screen>
  );
}

function HeadPill({ children }: { children: ReactNode }) {
  return <View style={headPill}>{children}</View>;
}

function MiniStat({ icon, color, label, value }: { icon: string[]; color: string; label: string; value: string }) {
  return (
    <Card style={{ flex: 1, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ padding: 8, borderRadius: radius.md, backgroundColor: colors.deep }}>
        <PixelArt rows={icon} palette={{ X: color }} size={3} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Eyebrow>{label}</Eyebrow>
        <Pixel size={15} color={color} numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Pixel>
      </View>
    </Card>
  );
}

function Tag({ text, color }: { text: string; color: string }) {
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1.5, borderColor: color }}>
      <T size={12} weight="bold" color={color}>
        {text}
      </T>
    </View>
  );
}

const headPill = {
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  gap: 8,
  minHeight: 44,
  paddingHorizontal: 12,
  borderRadius: radius.md,
  borderWidth: 2,
  borderColor: colors.border,
  backgroundColor: colors.card,
};

const classCard = {
  flex: 1,
  gap: 12,
  padding: 16,
  borderRadius: radius.xl,
  borderWidth: 2,
  backgroundColor: colors.card,
};

const playBar = {
  alignSelf: 'flex-start' as const,
  paddingHorizontal: 14,
  paddingVertical: 8,
  borderRadius: radius.md,
  backgroundColor: colors.yellow,
};
