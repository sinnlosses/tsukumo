// 日記帳の目次に並べる「この日の名前」の取得（日付→名前）。
// 手続き `achievement.diaryIndex` は日記を日数ぶん開くので、暦のように定期には取り直さない。
// 日記帳を開いたときに取り、日記が書き上がったときは `achievement.key()` の無効化が覆う。

import { useQuery } from "@tanstack/react-query"

import type { DateKey } from "../../../../../shared/diary/date-key.ts"
import { rpc } from "../../../../stores/rpc.ts"

const NO_NAMES: ReadonlyMap<DateKey, string> = new Map()

/** 名前の無い日は入れない。まだ届かない間・落ちた応答は空の写像（目次の行は日付と曜日のまま）。 */
export function useDiaryIndex(open: boolean): ReadonlyMap<DateKey, string> {
  const query = useQuery(
    rpc.achievement.diaryIndex.queryOptions({
      enabled: open,
      staleTime: 0,
      gcTime: Infinity,
      retry: false,
    }),
  )

  if (query.data === undefined) {
    return NO_NAMES
  }
  return new Map(
    query.data.flatMap((entry) =>
      entry.dayName === undefined ? [] : [[entry.date, entry.dayName] as const],
    ),
  )
}
