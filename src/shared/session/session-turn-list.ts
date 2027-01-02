// 大きな画面で選んだセッション1件の、依頼の1行目と結論の1文の並び（ADR 0198 論点 10）。
// transcript から読む会話の文面なので、127.0.0.1 のビューへ出すだけで、ログ・ファイル・外部へは出さない。依頼の全文は入れない。

import { z } from "zod"

/** 依頼の1行目・結論の1文の、それぞれの字数の上限（切った印の … を含む）。 */
export const MAX_SESSION_TURN_TEXT_LENGTH = 120

/** やり取りの題（`report` の `turnTitle`）の字数の上限。超えた分は切る。 */
export const MAX_TURN_TITLE_LENGTH = 20

/** 並びに載せるやり取りの数の上限（新しいほう）。 */
export const MAX_SESSION_TURN_COUNT = 100

export type SessionTurnSummary = {
  /** 依頼の、空でない最初の行。文面の無い依頼（添付だけ）は空の文字列。 */
  readonly request: string
  /** そのやり取りで最後に通った `report` の結論の1文目。`report` が無ければ undefined。 */
  readonly conclusion?: string
  /** そのやり取りで最後に通った `report` の `turnTitle`。`report` が無いか欄が無ければ undefined。 */
  readonly turnTitle?: string
  /** そのやり取りで最後に通った `report` の呼び出しの ID。`report` が無ければ undefined。 */
  readonly reportToolUseId?: string
}

export type SessionTurnList =
  | {
      readonly kind: "known"
      /** 古い順で、新しい {@link MAX_SESSION_TURN_COUNT} 件まで。 */
      readonly turns: readonly SessionTurnSummary[]
      /** `turns` より前にあって省いたやり取りの数。 */
      readonly omittedCount: number
    }
  /** 読めなかった・休止中・一覧に無いIDを頼まれた。 */
  | { readonly kind: "unavailable" }

export const sessionTurnListSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("known"),
    turns: z
      .array(
        z
          .object({
            request: z.string(),
            conclusion: z.string().optional(),
            turnTitle: z.string().optional(),
            reportToolUseId: z.string().optional(),
          })
          .transform((turn): SessionTurnSummary => ({
            request: turn.request,
            conclusion: turn.conclusion,
            turnTitle: turn.turnTitle,
            reportToolUseId: turn.reportToolUseId,
          })),
      )
      .readonly(),
    omittedCount: z.number().int().nonnegative(),
  }),
  z.object({ kind: z.literal("unavailable") }),
])

export const UNAVAILABLE_SESSION_TURN_LIST = {
  kind: "unavailable",
} as const satisfies SessionTurnList
