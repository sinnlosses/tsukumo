// 作業ツリーの様子（`worktree-states` の口の応答）の形と、行に出す字の選び方。
// 字はハブのサーバが作り、ページは並べるだけ。

import { z } from "zod"

/** 作業ツリー1つの様子。コマンドが1つでも失敗・時間切れなら `unreadable`。 */
const hubWorktreeStateReadingSchema = z.discriminatedUnion("kind", [
  z.object({ path: z.string(), kind: z.literal("ok"), text: z.string() }),
  z.object({ path: z.string(), kind: z.literal("unreadable") }),
])

export const hubWorktreeStatesSchema = z.object({ states: z.array(hubWorktreeStateReadingSchema) })

export type HubWorktreeStateReading = z.infer<typeof hubWorktreeStateReadingSchema>

/** 最後の読みが落ちたら `unreadable`。 */
export type HubWorktreeStates =
  | { readonly kind: "loading" }
  | { readonly kind: "unreadable" }
  | { readonly kind: "read"; readonly readings: readonly HubWorktreeStateReading[] }

const UNREADABLE_TEXT = "読めない"

/** 行に出す字。空なら出さない。 */
export function worktreeStateText(states: HubWorktreeStates, path: string): string {
  switch (states.kind) {
    case "loading":
      return ""
    case "unreadable":
      return UNREADABLE_TEXT
    case "read": {
      const reading = states.readings.find((entry) => entry.path === path)
      if (reading === undefined) {
        return ""
      }
      return reading.kind === "ok" ? reading.text : UNREADABLE_TEXT
    }
  }
}
