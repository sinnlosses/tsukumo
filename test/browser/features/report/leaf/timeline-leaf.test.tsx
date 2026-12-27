import { cleanup } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import type { z } from "zod"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { timelineBlockSchema } from "../../../../../src/shared/report/timeline-block.ts"
import { newLeafHtml } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

const NO_UNCERTAIN = { until: "", label: "" }

const NO_AFTER: string[] = []

const NO_TONE = "none" as const

const ROWS = [
  {
    name: "架空の受付",
    start: "14:00",
    end: "14:12",
    extra: [],
    uncertain: NO_UNCERTAIN,
    after: NO_AFTER,
    lane: "",
    tone: NO_TONE,
  },
  {
    name: "架空の実装",
    start: "14:12",
    end: "14:30",
    extra: ["14:40", "14:50"],
    uncertain: NO_UNCERTAIN,
    after: NO_AFTER,
    lane: "架空の役A",
    tone: NO_TONE,
  },
  {
    name: "架空の確認",
    start: "14:30",
    end: "",
    extra: [],
    uncertain: NO_UNCERTAIN,
    after: NO_AFTER,
    lane: "架空の役B",
    tone: NO_TONE,
  },
  {
    name: "架空の検証",
    start: "14:50",
    end: "15:00",
    extra: [],
    uncertain: NO_UNCERTAIN,
    after: NO_AFTER,
    lane: "架空の役B",
    tone: NO_TONE,
  },
]

const EVENTS = [{ at: "14:35", label: "架空の割り込み" }]

type TimelineRow = z.infer<typeof timelineBlockSchema>["rows"][number]

function pair(rows: TimelineRow[], events: typeof EVENTS, emphasis: string[] = []) {
  const fields = { title: "架空の時間", rows, events, emphasis }
  return {
    block: { kind: "timeline", ...fields, fold: "", aside: "" } as const,
    part: { id: "tl", component: "Timeline", ...fields, fold: "", aside: "" } as const,
  }
}

function legendsOf(html: string): readonly Element[] {
  const page = new DOMParser().parseFromString(html, "text/html")
  return Array.from(page.querySelectorAll("[data-figure-legend]"))
}

describe("Timeline の部品", () => {
  it("帯の位置と幅は % の style で出る", () => {
    const { block, part } = pair(ROWS, EVENTS)

    expect(newLeafHtml(block, part)).toMatch(/margin-left: [\d.]+%/)
    expect(newLeafHtml(block, part)).toMatch(/width: [\d.]+%/)
  })

  it("出来事のラベルは、時刻・名前の順に描く", () => {
    const { block, part } = pair(ROWS, EVENTS)

    expect(newLeafHtml(block, part)).toMatch(
      /report-timeline-event-label[^>]*><time[^>]*report-timeline-event-time[^>]*>14:35<\/time> 架空の割り込み</,
    )
  })

  it("待つ行ごとに矢印の svg を1つ描き、止まりうる区間の一言を棒の下に出す", () => {
    const rows = [
      ...ROWS,
      {
        name: "架空の公開",
        start: "15:00",
        end: "15:10",
        extra: [],
        uncertain: { until: "15:20", label: "架空の承認待ち" },
        after: ["架空の実装", "架空の検証"],
        lane: "架空の役B",
        tone: NO_TONE,
      },
    ]
    const { block, part } = pair(rows, EVENTS)
    const html = newLeafHtml(block, part)

    expect(html.match(/<svg[^>]*report-timeline-arrow"/g)).toHaveLength(2)
    expect(html).toMatch(/report-timeline-uncertain-label[^>]*>架空の承認待ち</)
  })

  it("区間の行には所要の字を出し、一点の行には出さない", () => {
    const { block, part } = pair(ROWS, EVENTS)
    const html = newLeafHtml(block, part)

    expect(html.match(/report-timeline-duration/g)).toHaveLength(3)
    expect(html).toMatch(/report-timeline-duration[^>]*>12分</)
    expect(html).toMatch(/report-timeline-duration[^>]*>38分</)
  })

  it("状態の語を書いた行の帯はその語の class で塗り、差し色を付けず、凡例に見本と語を出す", () => {
    const rows = ROWS.map((row): TimelineRow =>
      row.name === "架空の検証" ? { ...row, tone: "ng" } : row,
    )
    const { block, part } = pair(rows, EVENTS, ["架空の検証"])
    const html = newLeafHtml(block, part)

    expect(html).toMatch(/class="[^"]*report-timeline-bar-ng"[^>]*title="14:50–15:00"/)
    expect(html).not.toContain("report-timeline-bar-emphasis")
    expect(
      legendsOf(html).flatMap((legend) => Array.from(legend.children, (item) => item.textContent)),
    ).toEqual(["注目の行", "異常", "延びた分", "一点", "出来事"])
    expect(html).toContain("report-timeline-legend-swatch-ng")
  })

  it("凡例は時間の図の直後に1つだけ置く", () => {
    const { block, part } = pair(ROWS, EVENTS)
    const legends = legendsOf(newLeafHtml(block, part))

    expect(legends).toHaveLength(1)
    expect(legends[0]?.previousElementSibling?.matches(".report-timeline")).toBe(true)
  })

  it("状態の語を書かない行は、今の帯の class のまま", () => {
    const { block, part } = pair(ROWS, EVENTS)
    const html = newLeafHtml(block, part)

    expect(html).not.toMatch(/report-timeline-bar-(ok|warn|ng)/)
    expect(html).not.toMatch(/report-timeline-legend-swatch-(ok|warn|ng)/)
  })

  it("待たれる行の終わりから待つ行の始まりまでを、待ちの区間として幅の style つきで出す", () => {
    const rows = [
      ...ROWS,
      {
        name: "架空の公開",
        start: "15:20",
        end: "15:30",
        extra: [],
        uncertain: NO_UNCERTAIN,
        after: ["架空の検証"],
        lane: "架空の役B",
        tone: NO_TONE,
      },
    ]
    const { block, part } = pair(rows, EVENTS)
    const html = newLeafHtml(block, part)

    expect(html).toMatch(/report-timeline-wait" style="width: [\d.]+%;"/)
    expect(html).toContain("待ち 20分")
  })
})
