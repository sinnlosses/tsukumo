import { describe, expect, it } from "vitest"

import { attentionJumpsOf } from "../../../../../../src/browser/components/frame/session-sidebar/domain/attention.ts"
import { fakeSessionOverview, shownProgress } from "../../../../../fixture/session-overview.ts"
import { checkedSessionSlot } from "../../../../../fixture/session-slot.ts"
import { completedOverview, permissionOverview } from "../../../../session-sidebar-harness.tsx"

const failedOverview = (slot: number) =>
  fakeSessionOverview(slot, { status: "failed", progress: shownProgress() })

describe("attentionJumpsOf", () => {
  it("答え待ち・失敗・完了の順に、件数と、画面の並びで次の行き先を出す", () => {
    const overviews = [
      completedOverview(5, 100),
      failedOverview(4),
      permissionOverview(1),
      failedOverview(3),
      permissionOverview(2),
    ]

    expect(attentionJumpsOf(overviews, {}, checkedSessionSlot(3))).toEqual([
      { standing: "awaiting-answer", count: 2, target: { slot: 2, arrival: "inquiry" } },
      { standing: "failed", count: 2, target: { slot: 4, arrival: "composer" } },
      { standing: "done", count: 1, target: { slot: 5, arrival: "composer" } },
    ])
  })

  it("0件の種類は出さず、見終わった完了と進みの無い完了は数えない", () => {
    const overviews = [
      completedOverview(1, 100),
      completedOverview(2, 200),
      fakeSessionOverview(3, { status: "done" }),
      fakeSessionOverview(4, { status: "working" }),
    ]

    expect(attentionJumpsOf(overviews, { 1: 100 })).toEqual([
      { standing: "done", count: 1, target: { slot: 2, arrival: "composer" } },
    ])
    expect(attentionJumpsOf(overviews, { 1: 100, 2: 200 })).toEqual([])
  })
})
