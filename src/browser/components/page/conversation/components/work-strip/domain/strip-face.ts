// 進み具合のプログレスバーの2段に何を出すかを、状態と開き先から導く。

import type { RemainingEstimate } from "../../../../../../../shared/session/remaining-estimate.ts"
import type { WorkStripPosition } from "../../../../../../../shared/session/work-segment.ts"
import type { WorkStripMark } from "../../../../../../../shared/session/work-strip-mark.ts"
import type {
  WorkStripResult,
  WorkStripStatus,
} from "../../../../../../../shared/session/work-strip-status.ts"
import type { Doing } from "./now-step-statement.ts"

/**
 * `tabs` が `none` なら上段は `headline`・下段は `detail`、`lanes` なら上段はレーンの口・下段は `headline` と `detail`。
 * 出さない字は空。
 */
export type StripFace = {
  readonly tabs: { readonly kind: "none" } | { readonly kind: "lanes" }
  readonly headline: {
    readonly text: string
    readonly shortText: string
    readonly mark: WorkStripMark
    readonly tone: "ink" | "warn"
  }
  readonly detail:
    | { readonly kind: "none" }
    | { readonly kind: "now"; readonly statement: Doing }
    | {
        readonly kind: "word"
        readonly text: string
        readonly tone: WorkStripStatus["statementTone"]
      }
  readonly position: string
  readonly estimate: RemainingEstimate
  readonly elapsed: string
}

export type StripFaceSource = {
  readonly strip: {
    readonly result: WorkStripResult
    readonly mark: WorkStripMark
    readonly headLabel: string
    readonly shortHeadLabel: string
    readonly statement: string
    readonly statementTone: WorkStripStatus["statementTone"]
    readonly estimate: RemainingEstimate
    readonly lanePick: { readonly kind: "none" | "lanes" }
    readonly steps: { readonly elapsedLabel: string }
  }
  readonly now: { readonly kind: "none" } | { readonly kind: "shown"; readonly statement: Doing }
  readonly position: WorkStripPosition
  /** `sheet` は狭い画面の頭。一文と目安を出さない。 */
  readonly opener: "popover" | "sheet"
}

const NONE = { kind: "none" } as const

export function stripFaceOf(source: StripFaceSource): StripFace {
  const { strip, now, position, opener } = source
  const lanes = strip.lanePick.kind === "lanes"
  const sheet = opener === "sheet"
  return {
    tabs: lanes ? { kind: "lanes" } : NONE,
    headline: {
      text: strip.headLabel,
      shortText: strip.shortHeadLabel,
      mark: strip.mark,
      tone: strip.result === "awaiting-answer" ? "warn" : "ink",
    },
    detail: sheet ? NONE : detailOf(strip, now),
    position: position.kind === "shown" ? position.text : "",
    estimate: sheet ? NONE : strip.estimate,
    elapsed: sheet ? sheetElapsedOf(strip, lanes) : strip.steps.elapsedLabel,
  }
}

function detailOf(
  strip: StripFaceSource["strip"],
  now: StripFaceSource["now"],
): StripFace["detail"] {
  if (now.kind === "shown") {
    return { kind: "now", statement: now.statement }
  }
  return strip.statement === ""
    ? NONE
    : { kind: "word", text: strip.statement, tone: strip.statementTone }
}

/** 狭い頭の経過の場所。レーンのある依頼は出さず、答え待ちは経過の代わりに件数を出す。 */
function sheetElapsedOf(strip: StripFaceSource["strip"], lanes: boolean): string {
  if (lanes) {
    return ""
  }
  return strip.result === "awaiting-answer" ? strip.statement : strip.steps.elapsedLabel
}
