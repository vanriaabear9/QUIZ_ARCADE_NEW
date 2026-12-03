import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useAuth, useUser } from '@/components/auth';
import { iconByName } from '@/components/classes';
import { art, PixelArt, PlayerIcon } from '@/components/pixel';
import { Card, CodeTiles, Eyebrow, Grid, Hint, Pixel, ProgressBar, Row, Screen, Split, T, Well } from '@/components/ui';
import { games } from '@/data/mock';
import { useLiveQuery } from '@/db/live';
import { quizSets, teacherActivity, teacherClasses, teacherTotals } from '@/db/queries';
import { colors, radius } from '@/theme';

// Small pixel icons (X = main color).
const ICON = {
  board: ['XXXXXXX', 'X.....X', 'X.XXX.X', 'X.....X', 'XXXXXXX', '...X...', '..XXX..'],
  people: ['.XX..XX', '.XX..XX', '.......', 'XXXXXXX', 'XXXXXXX'],
  paper: ['XXXXX.', 'X...XX', 'X.XX.X', 'X....X', 'X.XX.X', 'X....X', 'XXXXXX'],
  joypad: ['..X....', '..X....', 'XXXXXXX', 'X.....X', 'X.X.X.X', 'X.....X', 'XXXXXXX'],
  plus: ['...X...', '...X...', '...X...', 'XXXXXXX', '...X...', '...X...', '...X...'],
  clock: ['..XXX..', '.X.X.X.', 'X..X..X', 'X..XX.X', 'X.....X', '.X...X.', '..XXX..'],
  check: ['......X', '.....XX', 'X...XX.', 'XX.XX..', '.XXX...', '..X....'],
  door: ['XXXXX', 'X...X', 'X...X', 'X..XX', 'X...X', 'X...X', 'XXXXX'],
};
const TEACHER = ['.HHHH.', 'HFFFFH', '.FEFE.', '.FFFF.', '..FF..', 'BBBBBB', 'BBBBBB'];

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

export default function TeacherHome() {
  const user = useUser();
  const { logOut } = useAuth();
  const data = useLiveQuery(`teacher-home:${user.id}`, async (db) => {
    const classes = await teacherClasses(db, user.id);
    const [setCounts, activity, totals] = await Promise.all([
      Promise.all(classes.map((c) => quizSets(db, c.id).then((s) => s.length))),
      teacherActivity(db, user.id, 6),
      teacherTotals(db, user.id),
    ]);
    return { classes, setCounts, activity, totals };
  });

  if (!data) return null;
  const { classes, setCounts, activity, totals } = data;
  const students = classes.reduce((n, c) => n + c.student_count, 0);

  // Getting started checklist
  const steps = [
    { label: 'Create a class', done: classes.length > 0 },
    { label: 'Share the code so students join', done: students > 0 },
    { label: 'Add a quiz set', done: totals.sets > 0 },
    { label: 'Students play a game', done: activity.length > 0 },
  ];
  const stepsDone = steps.filter((s) => s.done).length;

  return (
    <Screen>
      {/* header */}
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 10 }}>
        <Row gap={10}>
          <PixelArt rows={[...art.logo.rows]} palette={art.logo.palette} size={3} />
          <Pixel size={16}>QUIZ ARCADE</Pixel>
          <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, backgroundColor: 'rgba(192,132,252,0.18)' }}>
            <Pixel size={8} color={colors.purple}>
              TEACHER
            </Pixel>
          </View>
        </Row>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {classes.length > 0 && (
            <HeadButton icon={ICON.joypad} color={colors.cyan} label="Host a game" onPress={() => router.push('/teacher/host')} />
          )}
          <HeadButton
            icon={ICON.door}
            color={colors.muted}
            label="Log out"
            onPress={async () => {
              await logOut();
              router.replace('/');
            }}
          />
        </Row>
      </Row>

      {/* welcome */}
      <Card style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 18 }} borderColor={colors.purple}>
        <View style={{ padding: 14, borderRadius: radius.lg, backgroundColor: colors.deep }}>
          <PixelArt rows={TEACHER} palette={{ H: '#5A3E2B', F: '#F2C9A0', E: colors.bg, B: colors.purple }} size={9} />
        </View>
        <View style={{ flex: 1, minWidth: 220, gap: 6 }}>
          <T size={14} color={colors.soft}>
            {greeting()},
          </T>
          <Pixel size={20} color={colors.purple}>
            {user.full_name.toUpperCase()}
          </Pixel>
          <T size={13} color={colors.muted}>
            @{user.username} · Teacher
          </T>
          <T size={14} color={colors.soft}>
            {classes.length === 0
              ? 'Create your first class to get a code your students can join.'
              : totals.runsThisWeek > 0
                ? `Your students finished ${totals.runsThisWeek} game${totals.runsThisWeek === 1 ? '' : 's'} this week.`
                : 'No games played this week yet. Host one to get your class going!'}
          </T>
        </View>
      </Card>

      {/* totals */}
      <Grid min={150}>
        <Stat icon={ICON.board} color={colors.yellow} label="Classes" value={String(classes.length)} />
        <Stat icon={ICON.people} color={colors.green} label="Students" value={String(students)} />
        <Stat icon={ICON.paper} color={colors.cyan} label="Quiz sets" value={String(totals.sets)} />
        <Stat
          icon={ICON.joypad}
          color={colors.orange}
          label="Games this week"
          value={String(totals.runsThisWeek)}
          note={totals.accuracyThisWeek !== null ? `${totals.accuracyThisWeek}% correct` : undefined}
        />
      </Grid>

      <Split
        sideWidth={340}
        sideMin={300}
        main={
          <>
            <Pixel size={14}>MY CLASSES</Pixel>
            <Grid min={270}>
              {classes.map((c, i) => {
                const full = c.max_students ? c.student_count / c.max_students : 0;
                return (
                  <Pressable
                    key={c.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${c.name}, code ${c.code}, ${c.student_count} students`}
                    onPress={() => router.push({ pathname: '/teacher/class/[id]', params: { id: String(c.id) } })}
                    style={({ pressed }) => [classCard, { opacity: pressed ? 0.85 : 1 }]}>
                    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Eyebrow>{c.section}</Eyebrow>
                        <T size={17} weight="bold" numberOfLines={1}>
                          {c.name}
                        </T>
                        <T size={13} color={colors.soft} numberOfLines={1}>
                          {c.subject}
                        </T>
                      </View>
                      <Status open={c.accepting} />
                    </Row>
                    <CodeTiles code={c.code} size="sm" />
                    <View style={{ gap: 6 }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <T size={12} color={colors.muted}>
                          Students
                        </T>
                        <T size={12} weight="bold" color={colors.green}>
                          {c.student_count} / {c.max_students}
                        </T>
                      </Row>
                      <ProgressBar value={full} color={colors.green} height={8} />
                    </View>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Tag text={`${setCounts[i]} quiz set${setCounts[i] === 1 ? '' : 's'}`} color={colors.cyan} />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Host a game for ${c.name}`}
                        onPress={() => router.push({ pathname: '/teacher/host', params: { classId: String(c.id) } })}
                        style={({ pressed }) => [hostBtn, { opacity: pressed ? 0.85 : 1 }]}>
                        <PixelArt rows={ICON.joypad} palette={{ X: colors.bg }} size={2} />
                        <Pixel size={9} color={colors.bg}>
                          HOST
                        </Pixel>
                      </Pressable>
                    </Row>
                  </Pressable>
                );
              })}

              {/* new class */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Create a class"
                onPress={() => router.push('/teacher/create')}
                style={({ pressed }) => [
                  classCard,
                  {
                    borderStyle: 'dashed',
                    borderColor: colors.yellow,
                    backgroundColor: pressed ? colors.cardRaised : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: 200,
                  },
                ]}>
                <View style={{ padding: 10, borderRadius: radius.md, backgroundColor: 'rgba(255,210,63,0.12)' }}>
                  <PixelArt rows={ICON.plus} palette={{ X: colors.yellow }} size={4} />
                </View>
                <T size={16} weight="bold" color={colors.yellow}>
                  Create class
                </T>
                <T size={13} color={colors.muted} style={{ textAlign: 'center' }}>
                  One code per class. Students keep it for the whole term.
                </T>
              </Pressable>
            </Grid>
          </>
        }
        side={
          <>
            {stepsDone < steps.length && (
              <Card style={{ gap: 10 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T size={18} weight="bold">
                    Getting started
                  </T>
                  <T size={13} color={colors.muted}>
                    {stepsDone} of {steps.length}
                  </T>
                </Row>
                <ProgressBar value={stepsDone / steps.length} color={colors.purple} height={8} />
                {steps.map((s, i) => (
                  <Row key={s.label} gap={10}>
                    <View
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 13,
                        borderWidth: 2,
                        borderColor: s.done ? colors.green : colors.border,
                        backgroundColor: s.done ? 'rgba(74,222,128,0.15)' : 'transparent',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      {s.done ? (
                        <PixelArt rows={ICON.check} palette={{ X: colors.green }} size={2} />
                      ) : (
                        <T size={12} weight="bold" color={colors.muted}>
                          {i + 1}
                        </T>
                      )}
                    </View>
                    <T size={14} color={s.done ? colors.muted : colors.text} style={{ flex: 1, textDecorationLine: s.done ? 'line-through' : 'none' }}>
                      {s.label}
                    </T>
                  </Row>
                ))}
              </Card>
            )}

            <Card style={{ gap: 12 }}>
              <Row gap={10}>
                <PixelArt rows={ICON.clock} palette={{ X: colors.orange }} size={3} />
                <T size={18} weight="bold">
                  Recent activity
                </T>
              </Row>
              {activity.length === 0 ? (
                <Well style={{ alignItems: 'center', gap: 6, paddingVertical: 16 }}>
                  <PixelArt rows={[...art.invader.rows.slice(0, 5)]} palette={art.invader.palette} size={4} />
                  <T size={14} color={colors.muted} style={{ textAlign: 'center' }}>
                    When students finish games in your classes, they show up here.
                  </T>
                </Well>
              ) : (
                activity.map((a) => {
                  const ic = iconByName(a.icon);
                  const g = GAME_ART[gameId(a.game)];
                  return (
                    <Well key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
                      <PlayerIcon pat={ic.pat} color={ic.color} size={4} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <T size={14} weight="bold" numberOfLines={1}>
                          {a.nickname}
                        </T>
                        <T size={12} color={colors.muted} numberOfLines={1}>
                          {a.correct}/{a.total} right · {a.class_name} · {timeAgo(a.created_at)}
                        </T>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <PixelArt rows={[...g.rows]} palette={g.palette} size={2} />
                        <T size={13} weight="bold" color={colors.yellow}>
                          {a.score}
                        </T>
                      </View>
                    </Well>
                  );
                })
              )}
            </Card>
          </>
        }
      />

      <Hint>One code per class, not per quiz. Students keep it for the whole term.</Hint>
    </Screen>
  );
}

function HeadButton({ icon, color, label, onPress }: { icon: string[]; color: string; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        minHeight: 44,
        paddingHorizontal: 12,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.cardRaised : colors.card,
      })}>
      <PixelArt rows={icon} palette={{ X: color }} size={2} />
      <T weight="bold">{label}</T>
    </Pressable>
  );
}

function Stat({ icon, color, label, value, note }: { icon: string[]; color: string; label: string; value: string; note?: ReactNode }) {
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
        {note && (
          <T size={11} color={colors.muted}>
            {note}
          </T>
        )}
      </View>
    </Card>
  );
}

function Status({ open }: { open: boolean }) {
  const c = open ? colors.green : colors.red;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1.5, borderColor: c }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c }} />
      <T size={11} weight="bold" color={c}>
        {open ? 'Open' : 'Closed'}
      </T>
    </View>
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

const classCard = {
  flex: 1,
  gap: 12,
  padding: 16,
  borderRadius: radius.xl,
  borderWidth: 2,
  borderColor: colors.border,
  backgroundColor: colors.card,
};

const hostBtn = {
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  gap: 6,
  minHeight: 36,
  paddingHorizontal: 12,
  borderRadius: radius.md,
  backgroundColor: colors.cyan,
};
