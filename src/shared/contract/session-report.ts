// 保存した最終レポートの、セッションごとの索引の手続きの契約。
// 出力はサーバでは検証しない（`type` は型だけを運ぶ）。

import { oc, type } from "@orpc/contract"

import type { SessionReportListing } from "../session/session-report-index.ts"

export const sessionReportContract = {
  /** 索引を読む。呼ぶたびにセッションの一覧も読み直し、替わったら `sessions-changed` を流す。 */
  list: oc.output(type<SessionReportListing>()),
}
