import { describe, expect, it } from "vitest"

import {
  type HeadNotice,
  headNoticeOf,
  type HeadNoticeInput,
  streamFloatOf,
  type StreamFloat,
  type StreamFloatInput,
} from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/head-notice.ts"
import type { TailReturn } from "../../../../../../../../src/browser/components/page/conversation/components/main-view/domain/tail-return.ts"

const REPORT = {
  kind: "report",
  exchange: 1,
  arrived: true,
} as const satisfies HeadNoticeInput["content"]

const NO_PHASE = { kind: "none" } as const

describe("headNoticeOf", () => {
  it.each<[string, HeadNoticeInput, HeadNotice]>([
    [
      "最新のレポートを出したあと続きのターンが始まった",
      { content: REPORT, moment: "work", viewingPast: false, phase: NO_PHASE },
      { kind: "none" },
    ],
    [
      "レポートを出しているあいだに答え待ちが来た",
      { content: REPORT, moment: "ask", viewingPast: false, phase: NO_PHASE },
      { kind: "notice", text: "お伺いが届いた", action: "to-inquiry" },
    ],
    [
      "最新のレポートを出していて閉じている",
      { content: REPORT, moment: "deliver", viewingPast: false, phase: NO_PHASE },
      { kind: "none" },
    ],
    [
      "過去を見ていて、最新がワークプランの2番目のフェーズで作業中",
      {
        content: REPORT,
        moment: "work",
        viewingPast: true,
        phase: {
          kind: "phase",
          indexes: [1],
          count: 3,
          name: "架空のフェーズ",
          range: { kind: "none" },
        },
      },
      { kind: "notice", text: "作業中 2/3", action: "to-newest" },
    ],
    [
      "過去を見ていて、最新がワークプラン無しで作業中",
      { content: REPORT, moment: "work", viewingPast: true, phase: NO_PHASE },
      { kind: "notice", text: "作業中", action: "to-newest" },
    ],
    [
      "過去を見ていて、最新が失敗で終わった",
      { content: REPORT, moment: "stumble", viewingPast: true, phase: NO_PHASE },
      { kind: "notice", text: "失敗で終わった", action: "to-newest" },
    ],
    [
      "過去を見ていて、最新が渡し終わっている",
      { content: REPORT, moment: "deliver", viewingPast: true, phase: NO_PHASE },
      { kind: "none" },
    ],
  ])("%s", (_label, input, expected) => {
    expect(headNoticeOf(input)).toEqual(expected)
  })
})

describe("streamFloatOf", () => {
  const NO_TAIL = { kind: "none" } as const satisfies TailReturn
  const AWAY_TAIL = { kind: "away", unseen: 3 } as const satisfies TailReturn

  it.each<[string, StreamFloatInput, StreamFloat]>([
    [
      "最新を見ていて、お伺いのカードが見える範囲の外にある",
      { viewingPast: false, inquiryOutOfSight: true, tail: NO_TAIL },
      { kind: "inquiry" },
    ],
    [
      "最新を見ていて、お伺いのカードが見えている",
      { viewingPast: false, inquiryOutOfSight: false, tail: NO_TAIL },
      { kind: "none" },
    ],
    [
      "過去を見ているあいだは、お伺いが外にあっても出さない（札の頭の知らせの行が伝える）",
      { viewingPast: true, inquiryOutOfSight: true, tail: NO_TAIL },
      { kind: "none" },
    ],
    [
      "最新を見ていて、上へ送って読んでいる（新しい行の件数つきの「末尾へ」）",
      { viewingPast: false, inquiryOutOfSight: false, tail: AWAY_TAIL },
      { kind: "tail", unseen: 3 },
    ],
    [
      "上へ送って読んでいて、お伺いのカードも外にある（待たせている用件が先）",
      { viewingPast: false, inquiryOutOfSight: true, tail: AWAY_TAIL },
      { kind: "inquiry" },
    ],
    [
      "過去を見ているあいだは、上へ送って読んでいても「末尾へ」を出さない",
      { viewingPast: true, inquiryOutOfSight: false, tail: AWAY_TAIL },
      { kind: "none" },
    ],
  ])("%s", (_label, input, expected) => {
    expect(streamFloatOf(input)).toEqual(expected)
  })
})
