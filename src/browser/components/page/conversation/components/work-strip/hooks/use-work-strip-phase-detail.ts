// 進み具合のプログレスバーの下線の区間を押すと重なって出る、フェーズの詳細のロジック。
// どの区間の詳細が開いているかは store が持つので、ここは今のやり取りで開いている区間の中身を組み、押した区間を面の口に覚えて、その下へ置く位置を測る。

import { type RefObject, useRef, useState } from "react"

import { turnCountedUntil } from "../../../../../../../shared/session/turn-elapsed.ts"
import {
  type DelegatedRange,
  type LatestWorkPlan,
  NO_DELEGATED_RANGE,
  phaseCount,
} from "../../../../../../../shared/session/work-plan.ts"
import {
  WHOLE_SEGMENT_KEY,
  type WorkStripSegment,
} from "../../../../../../../shared/session/work-segment.ts"
import { currentWorkStepGroups } from "../../../../../../features/current-work/current-work-step.ts"
import { useNowWhile } from "../../../../../../stores/clock.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { phaseRecapsOf } from "../../../domain/phase-recap.ts"
import { useWorkStripSteps } from "../../../stores/work-strip-step-list.ts"
import { type PhaseDetail, phaseDetailOf } from "../domain/phase-detail.ts"
import { phaseRowSlotOf, stepsPhaseRowsOf } from "../domain/steps-phase-row.ts"
import { type ShownPlan, useWorkStripSource } from "./use-work-strip-source.ts"

/** 詳細の面の幅の上限（CSS の `inline-size` と同じ値）。 */
const POP_WIDTH = 340

/** 面を帯の左右の端・ビューポートの端から離す幅。 */
const POP_EDGE_GAP = 8

/** 面を帯の下端から離す幅。 */
const POP_BELOW_GAP = 8

/** 面の左上（ビューポートの座標）と幅。 */
type PopPlace = { readonly left: number; readonly top: number; readonly width: number }

type OpenPopup = {
  readonly kind: "open"
  readonly segmentKey: string
  readonly detail: PhaseDetail
}

export type WorkStripPhasePopup = { readonly kind: "closed" } | OpenPopup

export type WorkStripPhaseDetail = {
  /** 最後に押した区間。面はこの口に結ぶ。 */
  readonly anchorRef: RefObject<HTMLElement | null>
  /** 区間を押したとき。押した区間を口に覚え、その下へ置く位置を測って、詳細を開閉する。 */
  readonly onSegmentPress: (segmentKey: string, button: HTMLElement) => void
  readonly popup: WorkStripPhasePopup
  readonly place: PopPlace
  readonly onClose: () => void
}

const CLOSED = { kind: "closed" } as const satisfies WorkStripPhasePopup

const START_PLACE = { left: 0, top: 0, width: POP_WIDTH } as const satisfies PopPlace

export function useWorkStripPhaseDetail(): WorkStripPhaseDetail {
  const source = useWorkStripSource()
  const opened = useWorkStripSteps((state) => state.opened)
  const toggle = useWorkStripSteps((state) => state.toggle)
  const togglePhase = useWorkStripSteps((state) => state.togglePhase)
  const closePhase = useWorkStripSteps((state) => state.closePhase)
  const anchorRef = useRef<HTMLElement>(null)
  const [place, setPlace] = useState<PopPlace>(START_PLACE)
  const cwd = useSession((session) => session.state.cwd)
  const now = useNowWhile(source.counting)
  const popup: WorkStripPhasePopup =
    source.kind === "shown" && opened.kind === "phase" && opened.exchange === source.exchange
      ? popupOf({
          shownPlan: source.shownPlan,
          segments: source.segments,
          segmentKey: opened.segmentKey,
          countedUntil: turnCountedUntil(source.turn, source.backgroundTasks.length, now),
          ...(cwd === undefined ? {} : { cwd }),
        })
      : CLOSED

  const onSegmentPress = (segmentKey: string, button: HTMLElement): void => {
    if (source.kind === "hidden") {
      return
    }
    if (segmentKey === WHOLE_SEGMENT_KEY) {
      toggle(source.exchange)
      return
    }
    const strip = button.closest("section")
    if (strip !== null) {
      setPlace(placeOf(strip.getBoundingClientRect(), button))
    }
    anchorRef.current = button
    togglePhase(source.exchange, segmentKey)
  }

  return { anchorRef, onSegmentPress, popup, place, onClose: closePhase }
}

/**
 * 押した区間の中央に面の中央を合わせ、帯の左右の端とビューポートの端から `POP_EDGE_GAP` の内に収める。上は帯の下端から `POP_BELOW_GAP`。
 * 面の幅は `min(POP_WIDTH, 帯の幅)`。
 */
function placeOf(strip: DOMRect, button: HTMLElement): PopPlace {
  const at = button.getBoundingClientRect()
  const width = Math.min(POP_WIDTH, strip.width)
  const wanted = at.left + at.width / 2 - width / 2
  const low = Math.max(strip.left, POP_EDGE_GAP)
  const high = Math.min(strip.right, window.innerWidth - POP_EDGE_GAP) - width
  const left = Math.min(Math.max(wanted, low), Math.max(high, low))
  return { left, top: strip.bottom + POP_BELOW_GAP, width }
}

function popupOf(input: {
  readonly shownPlan: ShownPlan
  readonly segments: readonly WorkStripSegment[]
  readonly segmentKey: string
  readonly countedUntil: number
  readonly cwd?: string
}): WorkStripPhasePopup {
  const { shownPlan, segments, segmentKey } = input
  const { plan } = shownPlan
  const index = segments.findIndex((candidate) => candidate.key === segmentKey)
  const segment = segments[index]
  if (segment === undefined) {
    return CLOSED
  }
  const recaps = phaseRecapsOf(shownPlan.trail, { kind: "stamped", at: input.countedUntil })
  const { rows } = stepsPhaseRowsOf(
    segments.map((each) => phaseRowSlotOf(each, recaps)),
    currentWorkStepGroups(shownPlan.steps, input.cwd),
  )
  return {
    kind: "open",
    segmentKey,
    detail: phaseDetailOf({
      segment,
      index,
      count: segments.length,
      previousState: segments[index - 1]?.state ?? "none",
      delegatedRange: delegatedRangeOf(plan),
      phaseTotal: plan.kind === "planned" ? phaseCount(plan.phases) : 0,
      recaps,
      rows,
    }),
  }
}

function delegatedRangeOf(plan: LatestWorkPlan): DelegatedRange {
  return plan.kind === "planned" ? plan.delegatedRange : NO_DELEGATED_RANGE
}
