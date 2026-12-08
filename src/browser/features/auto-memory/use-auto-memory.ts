// 自動の記憶の写しを引く口。記憶の概要と記憶の面が同じ問い合わせを共有する。
// 付いているあいだだけ引き、ターンが終わるたびに引き直す（鍵に `finishedTurnCount` を足す）。
// 引き直すあいだは前の写しを出し続ける。

import { keepPreviousData, useQuery } from "@tanstack/react-query"

import type { AutoMemoryReport } from "../../../shared/auto-memory/auto-memory.ts"
import { rpc } from "../../stores/rpc.ts"
import { useSession } from "../../stores/session.ts"
import type { AutoMemoryPending } from "./domain/auto-memory-overview.ts"

/** 届く前・取れなかったときは `pending`。 */
export function useAutoMemory(): AutoMemoryReport | AutoMemoryPending {
  const finishedTurnCount = useSession((session) => session.state.finishedTurnCount)
  const { data } = useQuery({
    queryKey: [...rpc.autoMemory.read.queryKey(), finishedTurnCount],
    queryFn: ({ signal }) => rpc.autoMemory.read.call(undefined, { signal }),
    staleTime: 0,
    retry: false,
    placeholderData: keepPreviousData,
  })
  return data ?? { kind: "pending" }
}
