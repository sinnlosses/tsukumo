// 休止から1回起こしたこと（`hibernation`）の足跡の形。
// 時刻と ms だけを持ち、依頼の文面は持たない。
// 複数の tsukumo が同じ日付のファイルへ書くので、行を突き合わせずに読めるよう、1回の起こしの ms を1行に収める。

import { z } from "zod"

export const hibernationFootprintSchema = z.object({
  flow: z.literal("hibernation"),
  /** 起こした時刻（エポックミリ秒）。休止に入った時刻は `at − hibernatedMs`。 */
  at: z.number(),
  /** 休止していた ms。 */
  hibernatedMs: z.number(),
  /** 起こしてから最初の `session-info` までの ms。届く前に測り終えたら無い。 */
  sessionInfoMs: z.number().optional(),
  /** 起こしてから最初のモデルの出力までの ms。届く前に測り終えたら無い。 */
  firstOutputMs: z.number().optional(),
})

/** 休止から1回起こしたこと。 */
export type HibernationFootprint = Readonly<z.infer<typeof hibernationFootprintSchema>>
