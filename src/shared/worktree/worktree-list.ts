// リポジトリと作業ツリーの一覧の形。セッションの状態は写さない（正は `SessionOverview`）。

import { z } from "zod"

import { sessionSlotSchema } from "../session/session-slot.ts"
import { worktreeCreationSchema } from "./worktree-creation.ts"

/** tw が管理する作業ツリーの印。`LEFTOVER` は着手の記録が無く解放待ち。 */
const worktreeLaneSchema = z.object({
  task: z.string(),
  state: z.enum(["ACTIVE", "LEFTOVER"]),
})

export type WorktreeLane = Readonly<z.infer<typeof worktreeLaneSchema>>

const repositoryWorktreeSchema = z.object({
  path: z.string(),
  /** detached HEAD では無い。 */
  branch: z.string().optional(),
  lane: worktreeLaneSchema.optional(),
  /** 消す頼みを受けるか。偽の行には消す操作を出さない。 */
  removable: z.boolean(),
})

export type RepositoryWorktree = Readonly<z.infer<typeof repositoryWorktreeSchema>>

const worktreeRepositorySchema = z.object({
  name: z.string(),
  /** 本体のチェックアウトのパス。 */
  path: z.string(),
  /** `git worktree list` の順。レーンは起点の作業ツリーの直後へ移してある。 */
  worktrees: z.array(repositoryWorktreeSchema).readonly(),
  /** 偽なら、どれがレーンの作業ツリーか分からない。 */
  lanesReadable: z.boolean(),
  /** 作っている最中か、作るのに失敗した作業ツリー。`git worktree add` のあとは `worktrees` にも同じパスがある。 */
  creations: z.array(worktreeCreationSchema).readonly(),
})

export type WorktreeRepository = Readonly<z.infer<typeof worktreeRepositorySchema>>

/** 番号の件の cwd を含む作業ツリー。git の外なら `worktree` が無い。 */
const sessionPlacementSchema = z.object({
  slot: sessionSlotSchema,
  worktree: z.string().optional(),
})

export const worktreeListSchema = z.object({
  /** 利用者のホーム。画面がパスを `~` で縮めるのに使う。 */
  home: z.string(),
  /** 一覧に加えたプロジェクト。加えた順で、外して加え直したものは末尾。 */
  repositories: z.array(worktreeRepositorySchema).readonly(),
  placements: z.array(sessionPlacementSchema).readonly(),
})

export type WorktreeList = Readonly<z.infer<typeof worktreeListSchema>>
