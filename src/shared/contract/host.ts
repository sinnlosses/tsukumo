// ホスト（ターミナル環境）へ頼むコマンドの契約。

import { z } from "zod"

import { commandBase } from "../command.ts"
import { MAX_REPOSITORY_PATH_LENGTH } from "../repository/repository-file-list.ts"

const NOTICE_EVENTS = ["awaiting-answer", "failed", "done", "stopped"] as const

/** タブの知らせを上げる理由の語（知らせの事象）。 */
export type NoticeEvent = (typeof NOTICE_EVENTS)[number]

const noticeViewInput = z.object({
  notice: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("raise"), event: z.enum(NOTICE_EVENTS) }),
    z.object({ kind: z.literal("clear") }),
  ]),
})

export type NoticeViewInput = z.infer<typeof noticeViewInput>

export const hostContract = {
  /**
   * レポートに書かれたパス（inline code・フェンスのファイル名・相対リンクの3か所）をホストで開く（cmux はファイルのプレビューのタブ、browser は OS の既定のアプリ）。
   * `path` は cwd 相対で、git 管理下の一覧にあるものだけを渡す。
   * サーバ側でも同じ一覧と照合してからホストのコマンドを呼ぶ（任意の文字列を外部コマンドへ渡さない）。
   * 行番号は運ばない（ホストに口が無い。表示の `:12` は残るが、開くのは裸のパスだけ）。
   */
  openFile: commandBase.input(
    z.object({ path: z.string().min(1).max(MAX_REPOSITORY_PATH_LENGTH) }),
  ),
  /**
   * 会話の画面のタブにタブの知らせを上げる・外す。ページが隠れているあいだに事象へ変わったら上げ、表に戻ったら外す。
   * 運ぶのは事象の語か clear だけ。文面はサーバが固定の語と作業ツリー名で組むので、ページから会話の中身が紛れ込む欄を持たない。
   */
  noticeView: commandBase.input(noticeViewInput),
}
