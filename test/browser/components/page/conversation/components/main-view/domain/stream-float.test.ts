import { describe, expect, it } from "vitest"

import {
  streamFloatOf,
  type StreamFloat,
  type StreamFloatInput,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/stream-float.ts"

describe("streamFloatOf", () => {
  it.each<[string, StreamFloatInput, StreamFloat]>([
    [
      "お伺いのカードが見えていて、末尾にいる",
      { inquiryOutOfSight: false, tail: { kind: "none" } },
      { kind: "none" },
    ],
    [
      "作業中に、上へ送って読んでいる",
      { inquiryOutOfSight: false, tail: { kind: "away", unseen: 3 } },
      { kind: "tail", unseen: 3 },
    ],
    [
      "完了のあとに、最新の依頼より上を読んでいる",
      { inquiryOutOfSight: false, tail: { kind: "newest" } },
      { kind: "newest" },
    ],
    [
      "上へ送って読んでいて、お伺いのカードも外にある（待たせている用件が先）",
      { inquiryOutOfSight: true, tail: { kind: "away", unseen: 3 } },
      { kind: "inquiry" },
    ],
  ])("%s", (_label, input, expected) => {
    expect(streamFloatOf(input)).toEqual(expected)
  })
})
