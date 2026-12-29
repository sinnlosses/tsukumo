import { describe, expect, it } from "vitest"
import { z } from "zod"

import type { ReportDraft } from "../../../../../src/server/report/core/rules/draft.ts"
import {
  reportRejectionText,
  reportViolations,
} from "../../../../../src/server/report/core/rules/report-violation.ts"
import { a2uiReportComponentSchema } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import type { ReportGenre } from "../../../../../src/shared/report/report-task.ts"
import { reportInput } from "../../../../fixture/a2ui-report.ts"
import { type ReportDraftInput, reportDraft } from "../../../../fixture/report-event.ts"

const taskOf = (genre: ReportGenre | "unspecified"): ReportDraft["task"] => ({
  kind: "task",
  id: "T-1",
  name: "架空の作業",
  outcome: "finished",
  genre,
})

const missesOf = (overrides: ReportDraftInput) =>
  reportViolations(reportDraft(overrides)).filter((violation) => violation.kind === "template-miss")

describe("依頼の型の雛形", () => {
  it("結論に数が 3 つあるのに数の帯が無い診断は key-figures として数える", () => {
    expect(
      missesOf({ conclusion: "架空の 3 件が 2 層で 5 分遅い", task: taskOf("diagnosis") }),
    ).toEqual([{ kind: "template-miss", count: 1, misses: ["key-figures"] }])
  })

  it("インラインコードの中の数と、桁区切り・小数は 1 つとして数える", () => {
    expect(
      missesOf({ conclusion: "`a1` と `b2` が 1,234 件で 1.5 倍", task: taskOf("diagnosis") }),
    ).toEqual([])
  })

  it("数の帯があれば key-figures は数えない", () => {
    expect(
      missesOf({
        conclusion: "架空の 3 件が 2 層で 5 分遅い",
        keyFigures: [
          {
            value: "3",
            label: "件",
            before: "",
            total: "",
            series: [],
            better: "",
            target: "",
            targetGap: "",
            change: "",
          },
          {
            value: "2",
            label: "層",
            before: "",
            total: "",
            series: [],
            better: "",
            target: "",
            targetGap: "",
            change: "",
          },
          {
            value: "5",
            label: "分",
            before: "",
            total: "",
            series: [],
            better: "",
            target: "",
            targetGap: "",
            change: "",
          },
        ],
        task: taskOf("diagnosis"),
      }),
    ).toEqual([])
  })

  it("数の帯を求めない型は数が多くても数えない", () => {
    expect(
      missesOf({ conclusion: "架空の 3 件が 2 層で 5 分遅い", task: taskOf("screen") }),
    ).toEqual([])
  })

  it("図1 が第一候補の種類でなければ figure として数え、図を置かない申告は数えない", () => {
    const figure = {
      kind: "timeline",
      title: "架空の経過",
      rows: [
        {
          name: "甲",
          lane: "",
          start: 0,
          end: 3,
          extra: [],
          uncertain: { until: "", label: "" },
          after: [],
          tone: "none",
        },
      ],
      events: [],
      emphasis: [],
      aside: "",
      fold: "",
    } as const
    expect(missesOf({ task: taskOf("decision"), figure })).toEqual([
      { kind: "template-miss", count: 1, misses: ["figure"] },
    ])
    expect(
      missesOf({ task: taskOf("decision"), figure: { kind: "none", reason: "no-shape" } }),
    ).toEqual([])
  })

  it.each([
    [
      "選択肢の比較",
      {
        kind: "optionCompare",
        title: "架空の2案",
        options: [
          { name: "架空の案A", summary: "架空の要旨", verdict: "adopt" },
          { name: "架空の案B", summary: "架空の要旨", verdict: "reject" },
        ],
        criteria: [{ name: "架空の観点", values: ["架空の値", "架空の値"] }],
      },
    ],
    [
      "決定の一覧",
      {
        kind: "decisions",
        title: "架空の決定",
        items: [
          {
            topic: "架空の論点",
            adopted: { name: "架空の決定" },
            reason: "架空の理由",
            by: "user",
          },
        ],
      },
    ],
  ] as const)("判断の型で主役が%sなら、figure の外れに数えない", (_, figure) => {
    const components = reportInput({ figure }).components

    expect(
      missesOf({
        task: taskOf("decision"),
        components: z.array(a2uiReportComponentSchema).parse(components),
      }),
    ).toEqual([])
  })

  it.each(["screen", "work"] as const)(
    "%s の型で主役が確認済みの場面なら、figure の外れに数えない",
    (genre) => {
      const components = reportInput({
        figure: {
          kind: "shots",
          title: "架空の場面",
          items: [
            { path: "架空/wide.png", label: "架空の広い幅", width: 1400, status: "ok" },
            { path: "架空/narrow.png", label: "架空の狭い幅", width: 390, status: "ok" },
          ],
        },
      }).components

      expect(
        missesOf({
          task: taskOf(genre),
          components: z.array(a2uiReportComponentSchema).parse(components),
        }),
      ).toEqual([])
    },
  )

  it.each(["research", "status"] as const)(
    "%s の型で主役が計測値の分布なら、figure の外れに数えない",
    (genre) => {
      const components = reportInput({
        figure: {
          kind: "samples",
          title: "架空の計測",
          values: [1.2, 1.4, 1.3],
          unit: "秒",
          label: "架空の待ち時間",
        },
      }).components

      expect(
        missesOf({
          task: taskOf(genre),
          components: z.array(a2uiReportComponentSchema).parse(components),
        }),
      ).toEqual([])
    },
  )

  it.each(["research", "status"] as const)(
    "%s の型で主役が問いごとの所見なら、figure の外れに数えない",
    (genre) => {
      const components = reportInput({
        figure: {
          kind: "claims",
          items: [
            {
              question: "架空の問い?",
              claim: "架空の所見",
              certainty: "confirmed",
              source: "`架空.ts:3`",
            },
          ],
        },
      }).components

      expect(
        missesOf({
          task: taskOf(genre),
          components: z.array(a2uiReportComponentSchema).parse(components),
        }),
      ).toEqual([])
    },
  )

  it("diagnosis の型で主役が原因の連鎖なら、figure の外れに数えない", () => {
    const components = reportInput({
      figure: {
        kind: "causeChain",
        title: "架空の原因",
        symptom: { text: "架空の症状", evidence: "架空の記録" },
        links: [{ text: "架空の原因", evidence: "架空の根拠", certainty: "confirmed" }],
      },
    }).components

    expect(
      missesOf({
        task: taskOf("diagnosis"),
        components: z.array(a2uiReportComponentSchema).parse(components),
      }),
    ).toEqual([])
  })

  it("主役が停止の状況なら、figure の外れに数えない", () => {
    const components = reportInput({
      figure: {
        kind: "haltPoint",
        stoppedAt: "架空の停止位置",
        cause: "架空の原因",
        evidence: "架空の根拠",
        kept: [],
        reverted: [],
        needs: "架空の再開の条件",
      },
    }).components

    expect(
      missesOf({
        task: taskOf("decision"),
        components: z.array(a2uiReportComponentSchema).parse(components),
      }),
    ).toEqual([])
  })

  it("主役が手順なら、figure の外れに数えない", () => {
    const components = reportInput({
      figure: { kind: "procedure", steps: [{ title: "架空の手順1" }, { title: "架空の手順2" }] },
    }).components

    expect(
      missesOf({
        task: taskOf("decision"),
        components: z.array(a2uiReportComponentSchema).parse(components),
      }),
    ).toEqual([])
  })

  it("主役がレビューの指摘なら、figure の外れに数えない", () => {
    const components = reportInput({
      figure: {
        kind: "reviewFindings",
        title: "架空のレビュー",
        items: [{ severity: "minor", title: "架空の指摘", location: "架空.ts:1", state: "open" }],
      },
    }).components

    expect(
      missesOf({
        task: taskOf("work"),
        components: z.array(a2uiReportComponentSchema).parse(components),
      }),
    ).toEqual([])
  })

  it.each(["work", "status", "decision"] as const)(
    "%s の型で主役がタスクの依存図なら、figure の外れに数えない",
    (genre) => {
      const components = reportInput({
        figure: {
          kind: "taskGraph",
          title: "架空の登録の依存",
          tasks: ["A-1", "A-2"],
          edges: [["A-1", "A-2"]],
        },
      }).components

      expect(
        missesOf({
          task: taskOf(genre),
          components: z.array(a2uiReportComponentSchema).parse(components),
        }),
      ).toEqual([])
    },
  )

  it("型を申告していなければ何も数えない", () => {
    expect(missesOf({ conclusion: "架空の 3 件が 2 層で 5 分遅い" })).toEqual([])
    expect(
      missesOf({ conclusion: "架空の 3 件が 2 層で 5 分遅い", task: taskOf("unspecified") }),
    ).toEqual([])
  })

  it("文面は外れた点の名前を並べる", () => {
    expect(
      reportRejectionText([{ kind: "template-miss", count: 1, misses: ["key-figures", "figure"] }]),
    ).toContain("key-figures・figure")
  })
})
