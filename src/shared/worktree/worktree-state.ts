// 作業ツリーの様子（既定のブランチとの差・未コミットの件数・着手中のタスク）の形。字はサーバが組み、画面は並べるだけ。

import { z } from "zod"

/** 作業ツリー1つの様子。`text` は出す項が無ければ空。 */
const worktreeStateSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("read"), path: z.string(), text: z.string() }),
  z.object({ kind: z.literal("unreadable"), path: z.string() }),
])

export type WorktreeState = Readonly<z.infer<typeof worktreeStateSchema>>

export const worktreeStatesSchema = z.array(worktreeStateSchema).readonly()
