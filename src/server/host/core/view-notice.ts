// タブの知らせの文面を組んでホストへ渡す。文面は事象ごとの固定の語と作業ツリー名だけで、会話の中身を載せない。

import type { NoticeEvent, NoticeViewInput } from "../../../shared/contract/host.ts"
import type { Host, ViewNotice } from "./host.ts"

const VIEW_NOTICE_WORDING = {
  "awaiting-answer": { title: "答え待ち", urgent: true },
  failed: { title: "失敗", urgent: true },
  done: { title: "完了", urgent: false },
  stopped: { title: "止めた", urgent: false },
} as const satisfies Record<NoticeEvent, { readonly title: string; readonly urgent: boolean }>

/**
 * ページから届いた知らせを、`target` のビューのタブへ出す。出せたら真。
 * `noticeView` を持たないホストでは何も呼ばずに真を返す（ページはホストを知らずに常に送るので、断らない）。
 */
export async function sendViewNotice(
  host: Host,
  target: { readonly url: string; readonly worktree: string },
  notice: NoticeViewInput["notice"],
): Promise<boolean> {
  if (host.noticeView === undefined) {
    return true
  }
  const result = await host.noticeView(target.url, wordViewNotice(notice, target.worktree))
  return result.kind === "ok"
}

function wordViewNotice(notice: NoticeViewInput["notice"], worktree: string): ViewNotice {
  if (notice.kind === "clear") {
    return { kind: "clear" }
  }
  const wording = VIEW_NOTICE_WORDING[notice.event]
  return { kind: "raise", title: wording.title, subtitle: worktree, urgent: wording.urgent }
}
