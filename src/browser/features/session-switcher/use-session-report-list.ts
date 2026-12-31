// 保存した最終レポートのセッションごとの索引を、手続き `sessionReport.list` で取りに行く。
//
// 聞くのは切り替え画面を開いているあいだだけで、開くたびに取り直す（`staleTime: 0`）。取り直すあいだは前の応答を返す。
// サーバはこの手続きの中でセッションの一覧も読み直すので、窓へ戻るたびには呼ばない（`refetchOnWindowFocus: false`）。

import { useQuery } from "@tanstack/react-query"

import type { SessionReportSummary } from "../../../shared/session/session-report-index.ts"
import { rpc } from "../../stores/rpc.ts"

/** 届く前・読めなかったときは空。 */
export function useSessionReports(open: boolean): readonly SessionReportSummary[] {
  const { data } = useQuery(
    rpc.sessionReport.list.queryOptions({
      enabled: open,
      staleTime: 0,
      retry: false,
      refetchOnWindowFocus: false,
    }),
  )
  return data?.kind === "listed" ? data.reports : []
}
