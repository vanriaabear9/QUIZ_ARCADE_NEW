import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { setLobbyClass } from '@/components/active-class';
import { useUser } from '@/components/auth';
import { iconByName } from '@/components/classes';
import { LeaderboardRows } from '@/components/leaderboard';
import { art, PixelArt, PlayerIcon } from '@/components/pixel';
import { BackButton, Button, Card, Chip, Eyebrow, Grid, LinkText, Pixel, Row, Screen, Split, T, useWide } from '@/components/ui';
import { games, type GameId } from '@/data/mock';
import { useLiveQuery } from '@/db/live';
import { getClass, getLiveGame, getMembership, getWallet, leaderboard, quizSets } from '@/db/queries';
import { colors, radius } from '@/theme';

const gameArt: Record<GameId, { rows: readonly string[]; palette: Record<string, string>; size: number }> = {
  snake: { ...art.snake, size: 7 },
  invaders: { ...art.invader, size: 6 },
  mole: { ...art.mole, size: 7 },
  flappy: { ...art.bird, size: 7 },
  tetris: { ...art.tetris, size: 7 },
};

/** How hard each game is, shown as a badge on its card. */
const difficulty: Record<GameId, { label: string; level: 1 | 2 | 3; color: string }> = {
  mole: { label: 'EASY', level: 1, color: colors.green },
  snake: { label: 'EASY', level: 1, color: colors.green },
  flappy: { label: 'MEDIUM', level: 2, color: colors.orange },
  invaders: { label: 'MEDIUM', level: 2, color: colors.orange },
  tetris: { label: 'HARD', level: 3, color: colors.red },
};

const gameTitle = (id: string) => games.find((g) => g.id === id)?.title ?? 'Student choice';

/** Arcade lobby for one class: its quiz sets, the games and the class top 5. */
export default function Lobby() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const classId = Number(id);
  const user = useUser();
  const wide = useWide();
  const [setId, setSetId] = useState<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      setLobbyClass(classId);
    }, [classId]),
  );

  const data = useLiveQuery(`lobby:${classId}:${user.id}`, async (db) => {
    const [cls, me, sets, live, top, wallet] = await Promise.all([
      getClass(db, classId),
      getMembership(db, classId, user.id),
      quizSets(db, classId),
      getLiveGame(db, classId),
      leaderboard(db, classId, { limit: null }),
      getWallet(db, user.id),
    ]);
    return { cls, me, sets, live, top, wallet };
  });

  if (!data) return null;
  const { cls, me, sets, live, top, wallet } = data;

  if (!cls || !me) {
    return (
      <Screen>
        <BackButton label="My classes" onPress={() => router.replace('/student')} />
        <Card style={{ gap: 10 }}>
          <T size={18} weight="bold">
            You are not in this class
          </T>
          <T color={colors.soft}>It may have been removed, or your teacher took you off the list.</T>
          <Button label="Back to my classes" onPress={() => router.replace('/student')} />
        </Card>
      </Screen>
    );
  }

  const quizSet = sets.find((s) => s.id === setId) ?? sets[0];
  const liveSet = live ? sets.find((s) => s.id === live.quiz_set_id) : undefined;
  const gameHref = (game: string, set?: number | null) => (`/games/${game}${set ? `?set=${set}` : ''}` as Href);
  const liveRoute = live ? gameHref(live.game === 'choice' ? games[0].id : live.game, live.quiz_set_id) : null;
  const ic = iconByName(me.icon);

  return (
    <Screen>
      {/* Header: logo on the left; coins, level and you on the right */}
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 10 }}>
        <Row gap={10}>
          <BackButton label="My classes" onPress={() => (router.canGoBack() ? router.back() : router.replace('/student'))} />
          <PixelArt rows={[...art.logo.rows]} palette={art.logo.palette} size={3} />
          <Pixel size={16}>QUIZ ARCADE</Pixel>
        </Row>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <View style={[pill, headPill]} accessibilityLabel={`Coins: ${wallet.coins}`}>
            <PixelArt rows={COIN} palette={{ Y: colors.yellow, H: colors.yellowHi }} size={3} />
            <T weight="bold" color={colors.yellow}>
              {wallet.coins}
            </T>
          </View>
          <View
            style={[pill, headPill, { flexDirection: 'column', alignItems: 'stretch', gap: 4 }]}
            accessibilityLabel={`Level ${wallet.level}, ${wallet.levelSize - wallet.intoLevel} coins to the next level`}>
            <Row gap={8}>
              <PixelArt rows={STAR} palette={{ C: colors.cyan }} size={3} />
              <T size={13} color={colors.soft}>
                LV
              </T>
              <T weight="bold" color={colors.cyan}>
                {wallet.level}
              </T>
            </Row>
            <View style={{ height: 4, borderRadius: 2, backgroundColor: colors.deep, overflow: 'hidden' }}>
              <View style={{ width: `${(wallet.intoLevel / wallet.levelSize) * 100}%`, height: '100%', backgroundColor: colors.cyan }} />
            </View>
          </View>
          <View style={[pill, headPill, { paddingLeft: 4, maxWidth: 220 }]} accessibilityLabel={`You: ${me.nickname}, icon ${ic.name}`}>
            <View style={avatar}>
              <PlayerIcon pat={ic.pat} color={ic.color} size={5} />
            </View>
            <T weight="bold" numberOfLines={1} style={{ flexShrink: 1 }}>
              {me.nickname}
            </T>
          </View>
        </Row>
      </Row>

      {/* Live game started by the teacher */}
      {live && liveRoute && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Play live game ${gameTitle(live.game)}`}
          onPress={() => router.push(liveRoute)}>
          <Card borderColor={colors.cyan} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Pixel size={11} color={colors.cyan}>
                LIVE NOW
              </Pixel>
              <T size={14} color={colors.soft}>
                {cls.teacher_name} started {gameTitle(live.game)}
                {liveSet ? ` · ${liveSet.title}` : ''}. Tap to play.
              </T>
            </View>
            <T size={22} color={colors.cyan}>
              ›
            </T>
          </Card>
        </Pressable>
      )}

      <Row gap={12} style={{ alignItems: 'stretch', flexWrap: 'wrap' }}>
        {/* class and teacher: a small square card */}
        <Card
          style={{ width: wide ? 220 : 150, minHeight: wide ? 220 : 150, gap: 8, justifyContent: 'center' }}
          borderColor={cls.is_open ? colors.green : colors.border}>
          <View style={iconBox}>
            <PixelArt rows={TEACHER} palette={{ H: '#5A3E2B', F: '#F2C9A0', E: colors.bg, B: colors.purple }} size={wide ? 6 : 5} />
          </View>
          <Eyebrow color={cls.is_open ? colors.green : colors.muted}>{cls.is_open ? 'Open class' : 'Class'}</Eyebrow>
          <T size={wide ? 18 : 15} weight="bold" numberOfLines={2}>
            {cls.teacher_name}
          </T>
          <T size={13} color={colors.soft} numberOfLines={2}>
            {cls.name} · {cls.section}
          </T>
        </Card>

        {/* current quiz set: takes the rest of the row */}
        <Card style={{ flex: 1, minWidth: 180, gap: 8 }}>
          <Row gap={12} style={{ alignItems: 'center' }}>
            <View style={iconBox}>
              <PixelArt rows={QUIZ} palette={{ P: colors.white, L: colors.dim, Q: colors.yellow }} size={wide ? 6 : 5} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Eyebrow>Current quiz set</Eyebrow>
              {quizSet ? (
                <T size={wide ? 24 : 19} weight="bold">
                  {quizSet.title}
                </T>
              ) : (
                <T size={16} weight="bold">
                  Sample questions
                </T>
              )}
            </View>
          </Row>
          <T size={14} color={colors.soft}>
            {quizSet
              ? `${quizSet.question_count} questions · set by ${cls.teacher_name} · every game uses this set`
              : `${cls.teacher_name} has not added a quiz set yet. You can still try the games with sample questions.`}
          </T>
          {sets.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 8 }}>
              {sets.map((s) => (
                <Chip key={s.id} label={s.title} selected={s.id === quizSet?.id} onPress={() => setSetId(s.id)} />
              ))}
            </ScrollView>
          )}
        </Card>
      </Row>

      <Split
        main={
          <>
          <Pixel size={12} color={colors.cyan}>
            PICK A GAME
          </Pixel>
          <Grid min={190}>
            {[...games]
              .sort((x, y) => difficulty[x.id].level - difficulty[y.id].level || x.title.localeCompare(y.title))
              .map((g) => {
              const a = gameArt[g.id];
              return (
                <Pressable
                  key={g.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Play ${g.title}`}
                  onPress={() => router.push(gameHref(g.id, quizSet?.id))}
                  style={({ pressed }) => [gameCard, { flex: 1, opacity: pressed ? 0.85 : 1 }]}>
                  <View style={artBox}>
                    <PixelArt rows={[...a.rows]} palette={a.palette} size={a.size} />
                  </View>
                  <Row gap={8} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <T size={16} weight="bold" style={{ flex: 1 }}>
                      {g.title}
                    </T>
                    <DifficultyBadge {...difficulty[g.id]} />
                  </Row>
                  <T size={13} color={colors.soft} style={{ flex: 1 }}>
                    {g.blurb}
                  </T>
                  <T size={13} weight="bold" color={colors.yellow}>
                    PLAY ›
                  </T>
                </Pressable>
              );
            })}
          </Grid>
          </>
        }
        side={<Card style={{ gap: 10 }}>
              <Pixel size={12}>CLASS TOP 5</Pixel>
              <T size={13} color={colors.muted}>
                {cls.is_open ? cls.name : cls.section} · best run this week
              </T>
              <LeaderboardRows all={top} limit={5} meId={user.id} />
              {top.length > 0 && (
                <LinkText
                  label="See full leaderboard"
                  onPress={() => router.push({ pathname: '/leaderboard', params: { classId: String(cls.id) } })}
                />
              )}
            </Card>}
        sideMin={300}
      />
    </Screen>
  );
}

/** Difficulty label with 1 to 3 bars, like a signal meter. */
function DifficultyBadge({ label, level, color }: { label: string; level: 1 | 2 | 3; color: string }) {
  return (
    <View
      accessibilityLabel={`Difficulty: ${label.toLowerCase()}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: radius.pill,
        borderWidth: 2,
        borderColor: color,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
        {[1, 2, 3].map((b) => (
          <View key={b} style={{ width: 4, height: 4 + b * 3, borderRadius: 1, backgroundColor: b <= level ? color : colors.dim }} />
        ))}
      </View>
      <Pixel size={7} color={color}>
        {label}
      </Pixel>
    </View>
  );
}

// Pixel icons for the teacher card and the quiz set card.
const TEACHER = ['.HHHH.', 'HFFFFH', '.FEFE.', '.FFFF.', '..FF..', 'BBBBBB', 'BBBBBB'];
const QUIZ = ['PPPPP.', 'PQQQPP', 'PPPQPP', 'PPQQPP', 'PPPPPP', 'PPQPPP', 'PPPPPP'];

const iconBox = {
  alignSelf: 'flex-start' as const,
  padding: 8,
  borderRadius: radius.md,
  backgroundColor: colors.deep,
};

// Small pixel icons for the header.
const COIN = ['.YYY.', 'YHYYY', 'YHYYY', 'YHYYY', '.YYY.'];
const STAR = ['..C..', 'CCCCC', '.CCC.', '.C.C.', 'C...C'];

const headPill = { flexDirection: 'row' as const, gap: 8, paddingVertical: 6, minHeight: 44 };

const pill = {
  backgroundColor: colors.card,
  borderWidth: 2,
  borderColor: colors.border,
  borderRadius: radius.md,
  paddingVertical: 10,
  paddingHorizontal: 12,
  alignItems: 'center' as const,
};

const avatar = {
  width: 34,
  height: 34,
  borderRadius: radius.sm,
  backgroundColor: colors.deep,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
};

const gameCard = {
  backgroundColor: colors.card,
  borderWidth: 2,
  borderColor: colors.border,
  borderRadius: radius.lg,
  padding: 12,
  gap: 8,
};

const artBox = {
  height: 96,
  backgroundColor: colors.deep,
  borderRadius: radius.md,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
};
