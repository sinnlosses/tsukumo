// セッションの顔を囲む輪の塗り（CSS の `background` の値）。区切りの数がワークプランの要素の数で、塗った区切りが進み具合を示す。

import type { WorkSegmentState } from "../../../../../shared/session/work-segment.ts"
import type { RowStanding } from "./row-standing.ts"

const TONE = "var(--room-tone)"
const REST = "var(--rule-soft)"
const GAP_DEGREES = 7

export function faceRingOf(status: RowStanding, segments: readonly WorkSegmentState[]): string {
  if (status === "idle") {
    return REST
  }
  if (status === "done" || status === "done-quiet" || segments.length <= 1) {
    return TONE
  }
  const step = 360 / segments.length
  const arcs = segments.map((segment, index) => {
    const start = index * step
    const gapEnd = start + GAP_DEGREES
    return `transparent ${degrees(start)} ${degrees(gapEnd)}, ${arcColorOf(status, segment)} ${degrees(gapEnd)} ${degrees(start + step)}`
  })
  return `conic-gradient(${arcs.join(", ")})`
}

function arcColorOf(status: RowStanding, segment: WorkSegmentState): string {
  switch (segment) {
    case "done":
      return TONE
    case "current":
    case "asking":
      return status === "working" ? `color-mix(in srgb, ${TONE} 55%, ${REST})` : TONE
    case "upcoming":
      return REST
  }
}

function degrees(value: number): string {
  return `${String(Math.round(value * 100) / 100)}deg`
}
