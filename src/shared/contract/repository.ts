// 作業ディレクトリの git リポジトリを読む手続きの契約。
// 運ぶのはリポジトリ相対のパスと作業ディレクトリの名前と、git 管理下のファイルの中身（`FileExcerpt`）、
// 受付から来た課題の依頼の文（`IntakeRequest`）だけ。
// ファイルを丸ごと運ぶのは、`MAX_WHOLE_FILE_LINES` 行以下のファイルだけ。

import { oc } from "@orpc/contract"
import { z } from "zod"

import {
  codeBlockStartRequestSchema,
  codeBlockStartSchema,
} from "../repository/code-block-start.ts"
import { fileExcerptRequestSchema, fileExcerptSchema } from "../repository/file-excerpt.ts"
import { intakeRequestSchema } from "../repository/intake-request.ts"

export const repositoryContract = {
  /**
   * git 管理下のファイルのパスと、件数の上限で落とした件数（`RepositoryFileList`）。
   * git 管理下でない・`git` が無いときはパスが空（候補が出ないだけ）。
   */
  listFiles: oc.output(
    z.object({
      paths: z.array(z.string()).readonly(),
      omittedCount: z.number(),
    }),
  ),
  /**
   * 押せるパスの浮きに出す、ファイルの全文か、指した行の前後の抜き書きか、全行数（`FileExcerpt`）。
   * 読むのは git 管理下の一覧にあるパスだけで、読めないときは `unavailable`（失敗のエラーにはしない）。
   */
  fileExcerpt: oc.input(fileExcerptRequestSchema).output(fileExcerptSchema),
  /**
   * `Code` の塊の頭の行が、git 管理下のファイルの何行目か（行番号の列の始まり）。
   * 決められないとき（管理下でない・読めない・一致が1か所に決まらない・`diff`・省略の行がある）は `unknown`。
   */
  codeBlockStart: oc.input(codeBlockStartRequestSchema).output(codeBlockStartSchema),
  /** 課題の metadata `intake_request`。無い・読めないときは `none`（失敗のエラーにはしない）。 */
  intakeRequest: oc.input(z.object({ taskId: z.string().min(1) })).output(intakeRequestSchema),
  /** 作業ディレクトリの名前（末尾のディレクトリ名）。 */
  projectName: oc.output(z.string()),
  /** 設定の保存先（`state.json`）の表示用のパス。利用者のホームの下なら `~` で縮めてある。 */
  stateFilePath: oc.output(z.string()),
  /** タスク一覧を今すぐ1回読み直し、読み終えてから返る。一覧そのものは `tasks-changed` で届く。 */
  refreshTasks: oc.output(z.void()),
}
