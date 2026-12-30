// 作業ツリーの手続きの契約。サーバに1つの答えで、どのセッションを描いていても同じ。
// 運ぶのは作業ツリーのパス・ブランチの名前・タスクの ID・コマンドの失敗の理由の1行で、ファイルの中身は入らない。

import { oc } from "@orpc/contract"
import { z } from "zod"

import {
  addProjectReplySchema,
  chooseProjectFolderReplySchema,
  projectRequestSchema,
  recentProjectsSchema,
  removeProjectReplySchema,
} from "../worktree/project.ts"
import {
  createWorktreeReplySchema,
  createWorktreeRequestSchema,
  creationChoicesSchema,
} from "../worktree/worktree-creation.ts"
import { worktreeListSchema } from "../worktree/worktree-list.ts"
import {
  inspectWorktreeReplySchema,
  removeWorktreeReplySchema,
  removeWorktreeRequestSchema,
} from "../worktree/worktree-removal.ts"
import { worktreeStatesSchema } from "../worktree/worktree-state.ts"

export const worktreeContract = {
  /** 一覧に加えたプロジェクトの作業ツリーと、番号ごとの作業ツリー。読めないリポジトリは作業ツリーが空になる。 */
  list: oc.output(worktreeListSchema),
  /** git のリポジトリを一覧に加える。セッションは始めない。 */
  addProject: oc.input(projectRequestSchema).output(addProjectReplySchema),
  /** プロジェクトを一覧から外す。セッションがあれば断り、リポジトリのファイルと作業ツリーは変えない。 */
  removeProject: oc.input(projectRequestSchema).output(removeProjectReplySchema),
  /** サーバの Mac の画面にフォルダを選ぶダイアログを出し、閉じるまで待つ。一覧は変えない。 */
  chooseProjectFolder: oc.output(chooseProjectFolderReplySchema),
  /** 前に一覧から外したプロジェクト。 */
  recentProjects: oc.output(recentProjectsSchema),
  /** 一覧にある作業ツリーごとの様子。レーンの作業ツリーは入らない。 */
  states: oc.output(worktreeStatesSchema),
  /** 常駐のサーバのチェックアウトの HEAD が、起動したコミットより先へ進んだか。開発用のインスタンスではいつも false。 */
  hasNewVersion: oc.output(z.boolean()),
  /** 作業ツリーを作る欄の既定と選択肢。 */
  creationChoices: oc.output(creationChoicesSchema),
  /**
   * 作業ツリーを作り、`startSession` なら新規のセッションを1件加える。受けたら作り終わるのを待たずに置き場を返す。
   * 途中の段と失敗の理由は `list` の `creations` に載る。
   */
  create: oc.input(createWorktreeRequestSchema).output(createWorktreeReplySchema),
  /** 作るのに失敗した記録を消す。作業ツリーが残っていれば、一覧に普通の作業ツリーとして出る。 */
  dismissCreation: oc.input(z.object({ place: z.string() })).output(z.void()),
  /** 作業ツリーを消す前に、開いているセッションと失われるものを検査する。 */
  inspect: oc.input(z.object({ path: z.string() })).output(inspectWorktreeReplySchema),
  /**
   * 作業ツリーを消す。検査し直した結果が `seen` と違えば、何も閉じずに新しい検査を返す。
   * 中のセッションを閉じ、未コミットの変更をもう一度検査してから消す。
   */
  remove: oc.input(removeWorktreeRequestSchema).output(removeWorktreeReplySchema),
}
