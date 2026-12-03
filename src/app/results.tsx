import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { getLobbyClass } from '@/components/active-class';
import { useAuth } from '@/components/auth';
import { LeaderboardRows } from '@/components/leaderboard';
import { art, PixelArt } from '@/components/pixel';
import type { Mistake } from '@/components/use-quiz';
import { Button, Card, Eyebrow, Grid, LinkText, Pixel, ProgressBar, Row, Screen, Split, T, Well } from '@/components/ui';
import { games } from '@/data/mock';
import { useLiveQuery } from '@/db/live';
import { getClass, getWallet, leaderboard } from '@/db/queries';
import { colors, radius } from '@/theme';

// Small pixel icons (X = main color).
const ICON = {
  target: ['..XXX..', '.X...X.', 'X..X..X', 'X.XXX.X', 'X..X..X', '.X...X.', '..XXX..'],
  check: ['......X', '.....XX', 'X...XX.', 'XX.XX..', '.XXX...', '..X....'],
  flame: ['...X...', '..XX...', '..XXX..', '.XXXXX.', 'XXX.XXX', 'XX...XX', '.XXXXX.'],
  coin: ['.XXXXX.', 'XX...XX', 'X.XXX.X', 'X.X...X', 'X.XXX.X', 'XX...XX', '.XXXXX.'],
  star: ['...X...', '..XXX..', 'XXXXXXX', '.XXXXX.', '.XX.XX.', 'X.....X'],
  book: ['XXX.XXX', 'X.XXX.X', 'X.X.X.X', 'X.X.X.X', 'X.XXX.X', 'XXX.XXX'],
  trophy: ['XXXXXXX', 'X.XXX.X', '.XXXXX.', '..XXX..', '...X...', '..XXX..', '.XXXXX.'],
};

const GAME_ART: Record<string, { rows: readonly string[]; palette: Record<string, string>; size: number }> = {
  snake: { ...art.snake, size: 6 },
  invaders: { rows: art.invader.rows.slice(0, 5), palette: art.invader.palette, size: 6 },
  mole: { rows: art.mole.rows.slice(0, 5), palette: art.mole.palette, size: 6 },
  flappy: { ...art.bird, size: 6 },
  tetris: { ...art.tetris, size: 6 },
};

/** A headline that fits how the run went. */
function verdict(correct: number, total: number) {
  if (!total) return { text: 'GAME OVER', color: colors.yellow };
  const pct = correct / total;
  if (pct === 1) return { text: 'PERFECT RUN!', color: colors.green };
  if (pct >= 0.8) return { text: 'GREAT JOB!', color: colors.green };
  if (pct >= 0.5) return { text: 'NICE TRY!', color: colors.yellow };
  return { text: 'KEEP PRACTICING!', color: colors.orange };
}

export default function Results() {
  const p = useLocalSearchParams<{
    game?: string;
    score?: string;
    correct?: string;
    total?: string;
    answered?: string;
    streak?: string;
    set?: string;
    classId?: string;
    coins?: string;
    levelBefore?: string;
    mistakes?: string;
  }>();
  const game = p.game ?? 'Snake Quiz';
  const score = Number(p.score ?? 0);
  const correct = Number(p.correct ?? 0);
  const total = Number(p.total ?? 0);
  const answered = Number(p.answered ?? total);
  const coins = Number(p.coins ?? 0);
  const mistakes: Mistake[] = (() => {
    try {
      return JSON.parse(p.mistakes ?? '[]');
    } catch {
      return [];
    }
  })();

  const [tab, setTab] = useState<'This game' | 'All games'>('This game');
  const { user } = useAuth();
  // The class comes from the quiz set the game was played with, else the last lobby opened.
  const cid = Number(p.classId) || getLobbyClass() || 0;
  const board = useLiveQuery(`results-board:${cid}:${tab}:${game}`, async (db) => {
    if (!cid) return null;
    const [cls, rows] = await Promise.all([
      getClass(db, cid),
      leaderboard(db, cid, { game: tab === 'This game' ? game : undefined, limit: null }),
    ]);
    return { cls, rows };
  });
  const wallet = useLiveQuery(`wallet:${user?.id ?? 0}`, (db) =>
    user?.role === 'student' ? getWallet(db, user.id) : Promise.resolve(null),
  );
  const leveledUp = !!wallet && p.levelBefore !== undefined && wallet.level > Number(p.levelBefore);

  const gameId = games.find((g) => g.title === game)?.id ?? 'snake';
  const ga = GAME_ART[gameId];
  const v = verdict(correct, total);
  const skipped = Math.max(0, total - answered);

  return (
    <Screen>
      {/* headline */}
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap' }} borderColor={v.color}>
        <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: colors.deep }}>
          <PixelArt rows={[...ga.rows]} palette={ga.palette} size={ga.size} />
        </View>
        <View style={{ flex: 1, minWidth: 200, gap: 6 }}>
          <Pixel size={22} color={v.color}>
            {v.text}
          </Pixel>
          <T color={colors.soft}>
            {game} · {p.set ?? 'Sample questions'}
          </T>
          {skipped > 0 && (
            <T size={13} color={colors.muted}>
              Run ended with {skipped} question{skipped === 1 ? '' : 's'} left.
            </T>
          )}
        </View>
      </Card>

      {/* the four numbers */}
      <Grid min={170}>
        <ResultStat icon={ICON.target} color={colors.yellow} label="Final score" value={String(score)} />
        <ResultStat
          icon={ICON.check}
          color={colors.green}
          label="Accuracy"
          value={`${correct} / ${total}`}
          note={total ? `${Math.round((correct / total) * 100)}% correct` : undefined}
        />
        <ResultStat icon={ICON.flame} color={colors.orange} label="Best streak" value={`x${p.streak ?? 0}`} note="right in a row" />
        <ResultStat
          icon={ICON.coin}
          color={colors.yellow}
          label="Coins earned"
          value={`+${coins}`}
          note={wallet ? `${wallet.coins} total` : undefined}
        />
      </Grid>

      {/* level */}
      {wallet && (
        <Card borderColor={leveledUp ? colors.yellow : colors.border} style={{ gap: 10 }}>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 6 }}>
            <Row gap={10}>
              <PixelArt rows={ICON.star} palette={{ X: leveledUp ? colors.yellow : colors.cyan }} size={4} />
              <Pixel size={leveledUp ? 14 : 12} color={leveledUp ? colors.yellow : colors.cyan}>
                {leveledUp ? `LEVEL UP! YOU ARE LV ${wallet.level}` : `LEVEL ${wallet.level}`}
              </Pixel>
            </Row>
            <T size={13} color={colors.soft}>
              {wallet.levelSize - wallet.intoLevel} coins to LV {wallet.level + 1}
            </T>
          </Row>
          <ProgressBar value={wallet.intoLevel / wallet.levelSize} color={leveledUp ? colors.yellow : colors.cyan} />
          {coins === 0 && p.score !== undefined && (
            <T size={13} color={colors.muted}>
              Coins are only saved for runs from a class quiz set.
            </T>
          )}
        </Card>
      )}

      <Split
        sideWidth={360}
        sideMin={300}
        main={
          <Card style={{ gap: 12 }}>
            <SectionTitle icon={ICON.book} color={colors.purple} title="Review your answers" right={`${mistakes.length} missed`} />
            {mistakes.length === 0 ? (
              <Well style={{ alignItems: 'center', gap: 6, paddingVertical: 18 }}>
                <PixelArt rows={ICON.check} palette={{ X: colors.green }} size={5} />
                <T weight="bold" color={colors.green}>
                  {answered > 0 ? 'No mistakes. Every answer was right!' : 'No answers yet.'}
                </T>
              </Well>
            ) : (
              <Grid min={300} minCols={1} gap={10}>
                {mistakes.map((m, i) => (
                  <Well key={i} style={{ gap: 6, flex: 1 }}>
                    <T weight="bold">{m.q}</T>
                    <Row gap={8} style={{ flexWrap: 'wrap' }}>
                      <AnswerTag ok={false} text={m.yours} />
                      <AnswerTag ok text={m.right} />
                    </Row>
                    <T size={13} color={colors.soft}>
                      {m.why}
                    </T>
                  </Well>
                ))}
              </Grid>
            )}
          </Card>
        }
        side={
          <Card style={{ gap: 12 }}>
            <SectionTitle icon={ICON.trophy} color={colors.yellow} title="Class leaderboard" />
            {board?.cls && (
              <T size={13} color={colors.muted} style={{ marginTop: -6 }}>
                {board.cls.name} · best run this week
              </T>
            )}
            <Grid min={120} gap={8}>
              {(['This game', 'All games'] as const).map((t) => (
                <Pressable
                  key={t}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: t === tab }}
                  onPress={() => setTab(t)}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    borderRadius: radius.md,
                    borderWidth: 2,
                    borderColor: t === tab ? colors.cyan : colors.border,
                    backgroundColor: t === tab ? 'rgba(61,220,255,0.13)' : colors.bg,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <T size={14} weight={t === tab ? 'bold' : 'medium'} color={t === tab ? colors.text : colors.soft}>
                    {t}
                  </T>
                </Pressable>
              ))}
            </Grid>
            {board === null ? (
              <T size={14} color={colors.muted}>
                Play from a class lobby to see your class leaderboard.
              </T>
            ) : (
              <LeaderboardRows
                all={board?.rows}
                limit={5}
                meId={user?.id}
                empty={tab === 'This game' ? `No ${game} scores this week yet.` : undefined}
              />
            )}
            {cid > 0 && (
              <LinkText
                label="Open full leaderboard ›"
                onPress={() =>
                  router.push({ pathname: '/leaderboard', params: { classId: String(cid), ...(tab === 'This game' ? { game } : {}) } })
                }
              />
            )}
          </Card>
        }
      />

      <Grid min={180} gap={10}>
        <Button label="↻  Play again" onPress={() => router.back()} />
        <Button label="⌂  Back to arcade" variant="secondary" onPress={backToArcade} />
      </Grid>
    </Screen>
  );
}

/** A number on the results screen, with a pixel icon. */
function ResultStat({
  icon,
  color,
  label,
  value,
  note,
}: {
  icon: readonly string[];
  color: string;
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <Card style={{ flex: 1, padding: 14, gap: 8 }}>
      <Row gap={8}>
        <View style={{ padding: 6, borderRadius: radius.sm, backgroundColor: colors.deep }}>
          <PixelArt rows={[...icon]} palette={{ X: color }} size={3} />
        </View>
        <Eyebrow>{label}</Eyebrow>
      </Row>
      <Pixel size={20} color={color} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Pixel>
      {note && (
        <T size={12} color={colors.muted}>
          {note}
        </T>
      )}
    </Card>
  );
}

function SectionTitle({ icon, color, title, right }: { icon: readonly string[]; color: string; title: string; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Row gap={10}>
        <PixelArt rows={[...icon]} palette={{ X: color }} size={3} />
        <T size={18} weight="bold">
          {title}
        </T>
      </Row>
      {typeof right === 'string' ? (
        <T size={13} color={colors.muted}>
          {right}
        </T>
      ) : (
        right
      )}
    </Row>
  );
}

/** "Your answer" in red or "Correct" in green, as a small tag. */
function AnswerTag({ ok, text }: { ok: boolean; text: string }) {
  const c = ok ? colors.green : colors.red;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.sm, borderWidth: 2, borderColor: c }}>
      <T size={12} weight="bold" color={c}>
        {ok ? '✓' : '✗'}
      </T>
      <T size={13} color={c}>
        {ok ? 'Correct: ' : 'You: '}
        <T size={13} weight="bold" color={c}>
          {text}
        </T>
      </T>
    </View>
  );
}

function backToArcade() {
  const id = getLobbyClass();
  if (id === null) router.dismissTo('/');
  else router.dismissTo({ pathname: '/student/class/[id]', params: { id: String(id) } });
}
