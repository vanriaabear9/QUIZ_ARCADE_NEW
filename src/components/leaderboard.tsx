import { View } from 'react-native';

import { iconByName } from '@/components/classes';
import { PlayerIcon } from '@/components/pixel';
import { Pixel, T, Well } from '@/components/ui';
import type { LeaderRow } from '@/db/queries';
import { colors, radius } from '@/theme';

/** Gold, silver and bronze for the top 3. */
export const MEDAL = ['#FFD23F', '#C9CCE4', '#E0955A'];

/** "LV 3" in a small cyan pill. */
export function LevelTag({ level }: { level: number }) {
  return (
    <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.sm, backgroundColor: 'rgba(61,220,255,0.15)' }}>
      <Pixel size={7} color={colors.cyan}>
        LV {level}
      </Pixel>
    </View>
  );
}

/**
 * Ranked rows. The signed-in student's row is outlined in yellow.
 * Pass `all` (the full ranking) and `limit`: if you are ranked below the limit, your row is pinned
 * under a "..." so you always see where you stand.
 */
export function LeaderboardRows({
  rows,
  all,
  limit,
  meId,
  empty = 'No scores yet this week. Finish a game to get on the board!',
  showCoins = false,
}: {
  rows?: LeaderRow[] | undefined;
  all?: LeaderRow[] | undefined;
  limit?: number;
  meId?: number;
  empty?: string;
  showCoins?: boolean;
}) {
  const list = all ?? rows;
  if (!list) return null;
  if (list.length === 0) {
    return (
      <Well>
        <T size={14} color={colors.muted} style={{ textAlign: 'center' }}>
          {empty}
        </T>
      </Well>
    );
  }
  const shown = limit ? list.slice(0, limit) : list;
  const me = list.find((r) => r.student_id === meId);
  const pinMe = me && !shown.includes(me);

  return (
    <View style={{ gap: 8 }}>
      {shown.map((r) => (
        <LeaderRowView key={r.student_id} r={r} me={r.student_id === meId} showCoins={showCoins} />
      ))}
      {pinMe && (
        <>
          <T size={14} color={colors.muted} style={{ textAlign: 'center', lineHeight: 10 }}>
            ···
          </T>
          <LeaderRowView r={me} me showCoins={showCoins} />
        </>
      )}
    </View>
  );
}

export function LeaderRowView({ r, me, showCoins }: { r: LeaderRow; me: boolean; showCoins?: boolean }) {
  const ic = iconByName(r.icon);
  const medal = r.rank <= 3 ? MEDAL[r.rank - 1] : null;
  return (
    <Well
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 10,
        borderWidth: 2,
        borderColor: me ? colors.yellow : 'transparent',
      }}>
      <Pixel size={11} color={medal ?? colors.cyan} style={{ width: 26 }}>
        {r.rank}
      </Pixel>
      <PlayerIcon pat={ic.pat} color={ic.color} size={4} />
      <View style={{ flex: 1, gap: 3 }}>
        <T numberOfLines={1} weight={me ? 'bold' : 'regular'}>
          {r.nickname}
          {me ? ' (you)' : ''}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <LevelTag level={r.level} />
          {showCoins && (
            <T size={12} color={colors.muted}>
              {r.coins} coins
            </T>
          )}
        </View>
      </View>
      <T weight="bold" color={colors.yellow}>
        {r.score}
      </T>
    </Well>
  );
}
