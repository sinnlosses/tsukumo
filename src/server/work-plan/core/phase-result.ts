// `phase_result` ツール（委譲先がフェーズの結果を返す構造化した返却）の引数の形と、`DelegateReturn` への写し方。
// 引数の正典は `docs/architecture/workflow-contract/skill-sequence.md`「スキルの契約」。

import { z } from "zod"

import type { DelegateReturn, PhasePosition } from "../../../shared/session/delegate-return.ts"
import { isBlankText } from "../../../shared/utils/blank-text.ts"

/** フェーズの結果。`finished` は済ませた、`skipped` は飛ばした、`stopped` は途中で止めた。 */
const PHASE_OUTCOMES = ["finished", "skipped", "stopped"] as const

/** 引数を読んだ形。フェーズのまとめは `finished` だけが、止めた理由は `stopped` だけが持つ（まとめを渡さなければ空の文字列）。 */
export type PhaseResult =
  | {
      readonly position: PhasePosition
      readonly outcome: "skipped"
    }
  | {
      readonly position: PhasePosition
      readonly outcome: "finished"
      readonly summary: string
    }
  | {
      readonly position: PhasePosition
      readonly outcome: "stopped"
      readonly reason: string
    }

/**
 * `phase_result` の引数の欄。ツールはこの欄に説明文を足して渡す。
 * 欄をまたぐ検査は {@link phaseResultSchema} が持つ。
 */
export const phaseResultShape = {
  step: z.string().min(1).optional(),
  phase: z.number().int().min(1).optional(),
  count: z.number().int().min(1).optional(),
  outcome: z.enum(PHASE_OUTCOMES),
  reason: z.string().optional(),
  summary: z.string().optional(),
}

/**
 * `phase_result` の引数の形の正典。
 * `phase` と `count` の片方だけがある・`phase` が `count` を超える・`stopped` に空でない `reason` が無い・`stopped` でないのに `reason` がある・`finished` でないのに `summary` がある、のどれかなら通らない。
 */
const phaseResultSchema = z.object(phaseResultShape).superRefine((value, context) => {
  const reject = (path: string): void => {
    context.addIssue({ code: "custom", message: "invalid phase result", path: [path] })
  }
  if ((value.phase === undefined) !== (value.count === undefined)) {
    reject(value.phase === undefined ? "phase" : "count")
  } else if (value.phase !== undefined && value.count !== undefined && value.phase > value.count) {
    reject("phase")
  }
  if (
    value.outcome === "stopped"
      ? value.reason === undefined || isBlankText(value.reason)
      : value.reason !== undefined
  ) {
    reject("reason")
  }
  if (value.outcome !== "finished" && value.summary !== undefined) {
    reject("summary")
  }
})

/**
 * 外来の値（ツールの引数）をフェーズの結果として読む。{@link phaseResultSchema} を通らなければ undefined。
 * handler が差し戻すかどうかと、変換がイベントにするかどうかは、この1つで決まる。
 * フェーズの位置は `step` があれば `step`（`phase` もあっても `step`）、無ければ `phase`・`count`、どちらも無ければ `unplaced`。
 */
export function parsePhaseResult(value: unknown): PhaseResult | undefined {
  const parsed = phaseResultSchema.safeParse(value)
  if (!parsed.success) {
    return undefined
  }
  const { step, phase, count, outcome, reason = "", summary = "" } = parsed.data
  const position: PhasePosition =
    step !== undefined
      ? { kind: "step", step }
      : phase !== undefined && count !== undefined
        ? { kind: "numbered", phase, count }
        : { kind: "unplaced" }
  switch (outcome) {
    case "stopped":
      return { position, outcome, reason }
    case "finished":
      return { position, outcome, summary: isBlankText(summary) ? "" : summary }
    case "skipped":
      return { position, outcome }
  }
}

/** フェーズの結果を、委譲の返却の形にする。`finished` は渡されたまとめを要約にした `phase-done`（無ければ空）。 */
export function delegateReturnOf(result: PhaseResult): DelegateReturn {
  switch (result.outcome) {
    case "finished":
      return { kind: "phase-done", position: result.position, summary: result.summary }
    case "skipped":
      return { kind: "phase-skipped", position: result.position }
    case "stopped":
      return { kind: "stopped", position: result.position, summary: result.reason }
  }
}
