// 自分をあとで起こす会話のターンの終わりに、会話を更新しなかったこと（`loop-renewal-skipped`）の足跡の形。
// 時刻と理由の語だけを持つ。依頼の文面も予約の文面も持たない。

import { z } from "zod"

const LOOP_RENEWAL_SKIP_REASONS = [
  "chat",
  "busy",
  "not-finished",
  "no-self-wakeup",
  "user-spoke",
] as const

/**
 * 会話を更新しなかった理由の語。
 *
 * - `chat`: 雑談モード
 * - `busy`: ターンが失敗で終わった・答え待ち・拒否への答え待ち・バックグラウンドタスクのどれかがある
 * - `not-finished`: このターンが `task.outcome` の `finished` の `report` で閉じていない（利用者が中断したターンも含む）
 * - `no-self-wakeup`: 自分の依頼文で起こす予約が残っていない
 * - `user-spoke`: ループの依頼のあとに利用者が発言した・依頼に添付がある
 */
export type LoopRenewalSkipReason = (typeof LOOP_RENEWAL_SKIP_REASONS)[number]

export const loopRenewalSkippedFootprintSchema = z.object({
  flow: z.literal("loop-renewal-skipped"),
  /** 判定した時刻（エポックミリ秒）。 */
  at: z.number(),
  reason: z.enum(LOOP_RENEWAL_SKIP_REASONS),
})

/** 会話を1回更新しなかったこと。 */
export type LoopRenewalSkippedFootprint = Readonly<
  z.infer<typeof loopRenewalSkippedFootprintSchema>
>
