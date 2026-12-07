// 見直しと提案の実行の使い捨ての `query()`。会話のセッションとは別の子プロセスで、走りきったら終わる。
// 依頼文・セリフ・結果の本文は会話の内容に当たるので、ここではログにもファイルにも書かない（足跡は数と種類の語だけ）。

import { query, type Options } from "@anthropic-ai/claude-agent-sdk"

import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import {
  abortControllerFor,
  recordedMessages,
  type ThrowawayQueryWatch,
} from "../../../adapter/sdk-throwaway-query.ts"
import { readUsageDiagnosis } from "../../../session-driver/adapter/sdk/sdk-plan-usage.ts"
import {
  type ReadUsageDiagnosis,
  UNAVAILABLE_USAGE_DIAGNOSIS,
  type UsageDiagnosisReading,
  type UsageDiagnosisWindow,
} from "../../../session-driver/core/usage-diagnosis.ts"
import type {
  UsageProposalQueryRequest,
  UsageReviewQueryRequest,
} from "../../core/review/usage-review-runner.ts"
import type { UsageReviewIntake } from "../../core/review/usage-review-tool.ts"
import { usageProposalQueryOptions, usageReviewQueryOptions } from "./sdk-usage-review-option.ts"

/** 足跡を残す先（種類は見直し・提案の実行の側で決める）。 */
type UsageReviewQueryWatch = Pick<ThrowawayQueryWatch, "record" | "now">

/**
 * 見直しを1回走らせる。走りきったら resolve し、起こせない・失敗・中断なら reject する。
 * フェーズと結果は `intake` が、セリフは `speak` の handler が `onEvent` へ流す。
 */
export async function queryUsageReview(
  request: UsageReviewQueryRequest,
  intake: UsageReviewIntake,
  onEvent: (event: SessionEvent) => void,
  signal: AbortSignal,
  watch: UsageReviewQueryWatch,
): Promise<void> {
  const slot = createDiagnosisSlot(USAGE_DIAGNOSIS_TIMEOUT_MS)
  await drain(
    usageReviewQueryOptions(request, intake, onEvent, slot.read),
    request.prompt,
    signal,
    { kind: "usage-review", ...watch },
    slot.attach,
  )
}

/**
 * 提案1件を実行する。走りきったら resolve し、起こせない・失敗・中断なら reject する。
 * `mountWorkflowPlugin` は取り込んだワークフローのプラグインを載せるか（会話と同じ判定。`task` のときだけ使う）。
 */
export async function queryUsageProposal(
  request: UsageProposalQueryRequest,
  onEvent: (event: SessionEvent) => void,
  signal: AbortSignal,
  mountWorkflowPlugin: boolean,
  watch: UsageReviewQueryWatch,
): Promise<void> {
  await drain(
    usageProposalQueryOptions(request, onEvent, mountWorkflowPlugin),
    request.prompt,
    signal,
    { kind: "usage-proposal", ...watch },
  )
}

/** `query()` を起こして `result` まで読み切る。成功で終わらなければ reject する。 */
async function drain(
  options: Options,
  prompt: string,
  signal: AbortSignal,
  watch: ThrowawayQueryWatch,
  attachDiagnosis?: AttachDiagnosisReader,
): Promise<void> {
  const abortController = abortControllerFor(signal)
  const messages = query({ prompt, options: { ...options, abortController } })
  attachDiagnosis?.((window) => readUsageDiagnosis(messages, window))
  for await (const message of recordedMessages(messages, watch, signal)) {
    if (message.type === "result") {
      if (message.subtype === "success") {
        return
      }
      throw new Error(`見直しの問い合わせが通らなかった（${message.subtype}）`)
    }
  }
  throw new Error("見直しの問い合わせの result が届かなかった")
}

/** 診断を待つ長さ。実測は2秒前後（transcript が増えると伸びる）。 */
const USAGE_DIAGNOSIS_TIMEOUT_MS = 10_000

type DiagnosisReader = (window: UsageDiagnosisWindow) => Promise<UsageDiagnosisReading>

type AttachDiagnosisReader = (reader: DiagnosisReader) => void

/**
 * 見直し1回ぶんの診断の入れ物。
 * `attach` で問い合わせの `query()` が束ねられ、`read` が最初に呼ばれたときに1回だけ走査させる（同じ見直しの中で2回走査させない）。
 * 束ねる前・時間切れ・失敗は「取れない」で、見直しは止めない。
 * `days` が1なら直近24時間の窓、それ以外は直近7日の窓を読む。
 */
function createDiagnosisSlot(timeoutMs: number): {
  readonly attach: AttachDiagnosisReader
  readonly read: ReadUsageDiagnosis
} {
  const state: { reader?: DiagnosisReader; reading?: Promise<UsageDiagnosisReading> } = {}
  return {
    attach: (next) => {
      state.reader = next
    },
    read: (days) => {
      state.reading ??=
        state.reader === undefined
          ? Promise.resolve(UNAVAILABLE_USAGE_DIAGNOSIS)
          : withTimeout(state.reader(days === 1 ? "day" : "week"), timeoutMs)
      return state.reading
    },
  }
}

function withTimeout(
  reading: Promise<UsageDiagnosisReading>,
  timeoutMs: number,
): Promise<UsageDiagnosisReading> {
  const { promise, resolve } = Promise.withResolvers<UsageDiagnosisReading>()
  const timer = setTimeout(() => resolve(UNAVAILABLE_USAGE_DIAGNOSIS), timeoutMs)
  void reading
    .catch(() => UNAVAILABLE_USAGE_DIAGNOSIS)
    .then(resolve)
    .finally(() => clearTimeout(timer))
  return promise
}
