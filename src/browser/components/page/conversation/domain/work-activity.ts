// いま何をしているかの1行(走っている手順・再試行・バックグラウンドタスク)。狭い画面のいまの行の1行目が読む。
// 答え待ちは中身を持たない(狭い画面では答え待ちのカードが言う)。どの源を言うかは `pickWorkSource` が選ぶ。

import { summarizeToolInput } from "../../../../../shared/session-driver/tool-summary.ts"
import { recordTimeAt } from "../../../../../shared/session/session-record.ts"
import { formatElapsed } from "../../../../../shared/utils/elapsed-time.ts"
import type { TurnStep } from "../../../../domain/turn-step.ts"
import { apiRetryNotice } from "./api-error-label.ts"
import {
  type PickedWorkSource,
  pickWorkSource,
  type WorkActivitySource,
} from "./work-source-pick.ts"

const BACKGROUND_THINKING = "バックグラウンドで · 考えている"

/** 再試行の知らせ。 */
type WorkRetry =
  | { readonly kind: "none" }
  | { readonly kind: "retrying"; readonly label: string; readonly detail: string }

const NO_RETRY = { kind: "none" } satisfies WorkRetry

export type WorkActivity = { readonly kind: "asking" } | WorkActivityLine

/** 1行。`kind` は出どころ、`mono` は等幅で組むか（ツールの要約）。 */
export type WorkActivityLine = {
  readonly kind: "drafting" | "running" | "background" | "thinking"
  readonly text: string
  readonly mono: boolean
  readonly retry: WorkRetry
}

/** 並走は文を持たず下の源を言い、再試行は下の源の行に `retry` を添える。 */
export function workActivityOf(source: WorkActivitySource): WorkActivity {
  const picked = pickWorkSource(source)
  return picked.kind === "asking" ? { kind: "asking" } : lineOf(picked, source)
}

function lineOf(
  picked: Exclude<PickedWorkSource, { readonly kind: "asking" }>,
  base: Pick<WorkActivitySource, "now" | "cwd">,
): WorkActivityLine {
  const { now, cwd } = base
  switch (picked.kind) {
    case "retrying":
      return {
        ...lineOf(picked.beneath, base),
        retry: { kind: "retrying", ...apiRetryNotice(picked.trouble) },
      }
    case "parallel":
      return lineOf(picked.beneath, base)
    case "drafting":
      return { kind: "drafting", text: "レポートを書いています", mono: false, retry: NO_RETRY }
    case "running":
      return {
        kind: "running",
        text: [toolLine(picked.step.name, picked.step.input, cwd), secondsSince(picked.step, now)]
          .filter((part) => part !== "")
          .join(" · "),
        mono: true,
        retry: NO_RETRY,
      }
    case "background-agent":
    case "background-thinking":
      return { kind: "background", text: BACKGROUND_THINKING, mono: false, retry: NO_RETRY }
    case "background-step": {
      const { step } = picked
      const seconds = formatElapsed(Math.max(0, Math.floor((now - step.startedAt) / 1000)))
      return {
        kind: "background",
        text: `バックグラウンドで · ${toolLine(step.name, step.input, step.cwd)} · ${seconds}`,
        mono: true,
        retry: NO_RETRY,
      }
    }
    case "background-summary":
      return {
        kind: "background",
        text: `バックグラウンドで ${picked.label}`,
        mono: false,
        retry: NO_RETRY,
      }
    case "thinking":
      return {
        kind: "thinking",
        text: picked.cleared ? "会話を片付けている" : "考えている",
        mono: false,
        retry: NO_RETRY,
      }
    default:
      return picked satisfies never
  }
}

function toolLine(name: string, input: unknown, cwd?: string): string {
  const summary = summarizeToolInput(name, input, "drop", cwd)
  return summary === "" ? name : `${name}  ${summary}`
}

/** 手順が始まってからの秒（「12秒」）。始まった時刻が分からなければ空。 */
function secondsSince(step: TurnStep, now: number): string {
  const startedAt = recordTimeAt(step.startedAt)
  return startedAt === undefined
    ? ""
    : formatElapsed(Math.max(0, Math.floor((now - startedAt) / 1000)))
}
