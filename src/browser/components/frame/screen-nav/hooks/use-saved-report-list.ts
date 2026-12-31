// セッション1件が保存した最終レポートの一覧を、手続き `reportArchive.list` で取りに行く。

import { useQuery } from "@tanstack/react-query"

import type { ArchivedReportHead } from "../../../../../shared/session/report-archive.ts"
import { rpc } from "../../../../stores/rpc.ts"

export type SavedReportListView =
  | { readonly kind: "loading" }
  | { readonly kind: "unreadable" }
  /** 新しい順。 */
  | { readonly kind: "listed"; readonly reports: readonly ArchivedReportHead[] }

export function useSavedReportList(sessionKey: string): SavedReportListView {
  const listing = useQuery({
    ...rpc.reportArchive.list.queryOptions({ retry: false }),
    staleTime: 0,
  })
  if (listing.isPending) {
    return { kind: "loading" }
  }
  if (listing.data?.kind !== "listed") {
    return { kind: "unreadable" }
  }
  return {
    kind: "listed",
    reports: listing.data.rows
      .filter((row) => row.kind === "readable")
      .filter((row) => row.sessionId === sessionKey),
  }
}
