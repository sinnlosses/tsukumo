import { describe, expect, it } from "vitest"
import { z } from "zod"

import { isMainImageFileRead } from "../../../../../src/server/report/core/usage/report-usage.ts"
import { a2uiReportComponentSchema } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import type { compareSideSchema } from "../../../../../src/shared/report/report-block-diagram.ts"
import type { LeafComponent } from "../../../../../src/shared/report/report-block.ts"
import type { ReportCheck } from "../../../../../src/shared/report/report-check.ts"
import type { ToolStartedEvent } from "../../../../../src/shared/session/session-event.ts"
import { reportInput } from "../../../../fixture/a2ui-report.ts"
import { reportEvent, reportOfDrawn } from "../../../../fixture/report-event.ts"
import { usageEntryOf, usageEntryOfBlocks } from "../../../../fixture/report-usage-entry.ts"
import { checkedOptionalToolUseId, checkedToolUseId } from "../../../../fixture/tool-use-id.ts"

describe("reportUsageEntryOf", () => {
  it("hasModifiedFiles は常に false で、前後図か画像の有無・task の有無を塊の欄とは別の真偽値で持つ", () => {
    const files = (change: "modified" | "read"): LeafComponent => ({
      kind: "files",
      items: [{ path: "架空/a.ts", change, note: "" }],
      title: "",
      fold: "",
      aside: "",
    })
    const compareFigure: LeafComponent = {
      kind: "compare",
      title: "架空の前後",
      relation: "before-after",
      sides: [
        { heading: "", kind: "points", points: ["前"] },
        { heading: "", kind: "points", points: ["後"] },
      ],
      fold: "",
      aside: "",
    }
    const image: LeafComponent = {
      kind: "image",
      path: "架空/after.png",
      caption: "架空の画面",
      notes: [],
      fold: "",
      aside: "",
    }
    const task = {
      kind: "task",
      id: "架空-1",
      name: "架空の作業",
      outcome: "finished",
      genre: "work",
    } as const
    const table: readonly {
      readonly blocks: readonly LeafComponent[]
      readonly task: boolean
      readonly expected: readonly [boolean, boolean, boolean]
    }[] = [
      { blocks: [files("modified")], task: false, expected: [false, false, false] },
      { blocks: [files("modified")], task: true, expected: [false, false, true] },
      { blocks: [files("modified"), compareFigure], task: false, expected: [false, true, false] },
      { blocks: [files("modified"), image], task: true, expected: [false, true, true] },
      { blocks: [files("read")], task: false, expected: [false, false, false] },
      { blocks: [files("read"), image], task: false, expected: [false, true, false] },
    ]

    for (const row of table) {
      const event = reportOfDrawn({
        sections: [{ heading: "", blocks: row.blocks }],
        task: row.task ? task : { kind: "none" },
      })
      const entry = usageEntryOf(event)

      expect([entry.hasModifiedFiles, entry.hasComparisonOrImage, entry.forTask]).toEqual(
        row.expected,
      )
    }
  })

  it.each([
    ["行が1つ", 1, true],
    ["行が2つ", 2, true],
    ["行が3つ", 3, false],
  ] as const)("表の%sなら shortTable は %s", (_, rowCount, expected) => {
    const rows = Array.from({ length: rowCount }, () => ["1", "2"])
    const table: LeafComponent = {
      kind: "table",
      title: "",
      columns: ["a", "b"],
      rows,
      rest: "",
      fold: "",
      aside: "",
    }

    expect(usageEntryOfBlocks([table]).shortTable).toBe(expected)
  })

  describe("hasFigure", () => {
    const figureOf = (block: LeafComponent): boolean => usageEntryOfBlocks([block]).hasFigure
    const svgShape = { kind: "text", x: 1, y: 1, text: "架空", anchor: "start" } as const
    const codeSide = { kind: "code", language: "ts", source: "x" } as const
    const pointsSide: z.output<typeof compareSideSchema> = { kind: "points", points: ["架空の点"] }
    type Side = z.output<typeof compareSideSchema>
    const compareFigureOf = (before: Side, after: Side): LeafComponent => ({
      kind: "compare",
      title: "",
      relation: "before-after",
      sides: [
        { heading: "", ...before },
        { heading: "", ...after },
      ],
      fold: "",
      aside: "",
    })

    it("image・mermaid・svg の塊と、前後の Compare の図の側を図として数える", () => {
      expect(figureOf({ kind: "text", text: "架空の根拠。", fold: "", aside: "" })).toBe(false)
      expect(
        figureOf({ kind: "mermaid", title: "", source: "sequenceDiagram", fold: "", aside: "" }),
      ).toBe(true)
      expect(
        figureOf({
          kind: "image",
          path: "/tmp/a.png",
          caption: "架空",
          notes: [],
          fold: "",
          aside: "",
        }),
      ).toBe(true)
      expect(
        figureOf({
          kind: "graph",
          title: "",
          direction: "TD",
          legend: [],
          source: "架空",
          fold: "",
          aside: "",
        }),
      ).toBe(true)
      expect(
        figureOf({
          kind: "svg",
          title: "",
          width: 10,
          height: 10,
          shapes: [svgShape],
          legend: [],
          fold: "",
          aside: "",
        }),
      ).toBe(true)
      expect(
        figureOf(
          compareFigureOf(
            { kind: "svg", width: 10, height: 10, shapes: [svgShape], legend: [] },
            codeSide,
          ),
        ),
      ).toBe(true)
      expect(figureOf(compareFigureOf(codeSide, pointsSide))).toBe(false)
    })
  })

  describe("readImageWithoutImageBlock", () => {
    const entryOf = usageEntryOfBlocks
    const text: LeafComponent = { kind: "text", text: "架空の根拠。", fold: "", aside: "" }
    const image: LeafComponent = {
      kind: "image",
      path: "/tmp/a.png",
      caption: "架空",
      notes: [],
      fold: "",
      aside: "",
    }
    const compareFigureImage: LeafComponent = {
      kind: "compare",
      title: "",
      relation: "before-after",
      sides: [
        { heading: "", kind: "image", path: "/tmp/a.png" },
        { heading: "", kind: "image", path: "/tmp/b.png" },
      ],
      fold: "",
      aside: "",
    }

    it("読んだのに image が無ければ真、image か前後の Compare の image の側があるか読んでいなければ偽", () => {
      expect(entryOf([text], true).readImageWithoutImageBlock).toBe(true)
      expect(entryOf([text, image], true).readImageWithoutImageBlock).toBe(false)
      expect(entryOf([compareFigureImage], true).readImageWithoutImageBlock).toBe(false)
      expect(entryOf([text], false).readImageWithoutImageBlock).toBe(false)
    })
  })

  describe("強調と graph の数", () => {
    const entryOf = usageEntryOfBlocks

    it("強調の対を text・list・表のセルに散らして合計し、インラインコードの中の ** は数えない", () => {
      const entry = entryOf([
        { kind: "text", text: "架空の**結論**と`**飾り**`。", fold: "", aside: "" },
        {
          kind: "list",
          style: "bullet",
          items: [
            {
              label: "",
              text: "**一**と**二**",
              done: false,
              source: "",
              branch: "",
              branchTone: "warn",
            },
            {
              label: "",
              text: "なし",
              done: false,
              source: "",
              branch: "**分岐**",
              branchTone: "warn",
            },
          ],
          fold: "",
          aside: "",
        },
        {
          kind: "table",
          title: "",
          columns: ["a", "b"],
          rows: [["**甲**", { status: "ok", text: "**乙**" }, { from: "**前**", to: "後" }]],
          rest: "",
          fold: "",
          aside: "",
        },
      ])

      expect(entry.emphasisCount).toBe(7)
    })

    it("graph が2つあればエッジとラベルの無いエッジを合計し、ノード数は多いほうにする", () => {
      const graph = (source: string): LeafComponent => ({
        kind: "graph",
        title: "",
        direction: "TD",
        legend: [],
        source,
        fold: "",
        aside: "",
      })

      const entry = entryOf([
        graph("架空A -> 架空B: 渡す\n架空B -> 架空C"),
        graph("架空D -> 架空E: 呼ぶ"),
      ])

      expect(entry.graphEdgeCount).toBe(3)
      expect(entry.graphUnlabeledEdgeCount).toBe(1)
      expect(entry.graphNodeCount).toBe(3)
    })
  })

  describe("確かめ方の有無", () => {
    const check = (status: ReportCheck["status"], howToVerify: string): ReportCheck => ({
      status,
      label: "架空の確認",
      figure: "",
      command: "",
      detail: "",
      howToVerify,
    })
    const flagsOf = (checks: readonly ReportCheck[]) => {
      const entry = usageEntryOf(reportEvent({ checks }))
      return [entry.hasUnverifiedCheck, entry.hasHowToVerify]
    }

    it("unobserved が無ければ両方偽、全部に確かめ方があれば両方真、1つでも空なら確かめ方は偽", () => {
      expect(flagsOf([])).toEqual([false, false])
      expect(flagsOf([check("ok", ""), check("ng", "")])).toEqual([false, false])
      expect(
        flagsOf([
          check("unobserved", "架空のウィンドウを開く"),
          check("unobserved", "架空のカードを見る"),
        ]),
      ).toEqual([true, true])
      expect(
        flagsOf([check("unobserved", "架空のウィンドウを開く"), check("unobserved", " ")]),
      ).toEqual([true, false])
    })
  })

  describe("報告の種類と必須の塊の手掛かり", () => {
    it.each([
      [
        "genre のある task",
        { kind: "task", id: "架空-1", name: "架空", outcome: "stopped", genre: "decision" },
        ["decision", "stopped"],
      ],
      [
        "genre の無い task",
        { kind: "task", id: "架空-1", name: "架空", outcome: "finished", genre: "unspecified" },
        ["unspecified", "finished"],
      ],
      ["task の無いレポート", { kind: "none" }, ["none", "none"]],
    ] as const)("%s は種類と終わり方をそのまま持つ", (_, task, expected) => {
      const entry = usageEntryOf(reportEvent({ task }))

      expect([entry.taskGenre, entry.taskOutcome]).toEqual(expected)
    })

    it("favor が空白だけなら偽、中身があれば真", () => {
      const favorOf = (favor: string) => usageEntryOf(reportEvent({ favor })).hasFavor

      expect([favorOf(""), favorOf(" "), favorOf("架空のお願い。")]).toEqual([false, false, true])
    })

    it.each([
      [
        "text の URL",
        { kind: "text", text: "架空の出典 https://example.com/a", fold: "", aside: "" },
        true,
      ],
      [
        "list の path:line",
        {
          kind: "list",
          style: "bullet",
          items: [
            {
              label: "",
              text: "src/a.ts:12 で読む",
              done: false,
              source: "",
              branch: "",
              branchTone: "warn",
            },
          ],
          fold: "",
          aside: "",
        },
        true,
      ],
      [
        "表のセルの path:line",
        {
          kind: "table",
          title: "",
          columns: ["根拠", "補足"],
          rows: [["src/b.ts:3", "架空"]],
          rest: "",
          fold: "",
          aside: "",
        },
        true,
      ],
      [
        "note の URL",
        { kind: "note", tone: "info", text: "http://example.com", fold: "", aside: "" },
        true,
      ],
      [
        "markdown の path:line",
        { kind: "markdown", markdown: "> a.ts:1", fold: "", aside: "" },
        true,
      ],
      [
        "code の path",
        {
          kind: "code",
          language: "ts",
          path: "src/a.ts",
          source: "架空",
          marks: [],
          fold: "",
          aside: "",
        },
        true,
      ],
      [
        "path の無い code",
        {
          kind: "code",
          language: "ts",
          path: "",
          source: "https://example.com",
          marks: [],
          fold: "",
          aside: "",
        },
        false,
      ],
      ["行番号の無いパス", { kind: "text", text: "src/a.ts を読んだ", fold: "", aside: "" }, false],
      [
        "原因の連鎖の段の根拠の path:line",
        {
          kind: "causeChain",
          title: "架空の原因",
          symptom: { text: "架空の症状", evidence: "架空の記録" },
          links: [
            {
              text: "架空の原因",
              evidence: "src/a.ts:7 の分岐",
              certainty: "confirmed",
              howToVerify: "",
            },
          ],
          ruledOut: [],
          fold: "",
          aside: "",
        },
        true,
      ],
      [
        "確度つきの主張の根拠の path:line",
        {
          kind: "claims",
          items: [
            {
              claim: "架空の主張",
              certainty: "confirmed",
              basis: "src/a.ts:7 の分岐",
              howToVerify: "",
              question: "",
              source: "",
            },
          ],
          fold: "",
          aside: "",
        },
        true,
      ],
    ] as const)("%s なら出典の有無は %s", (_, block, expected) => {
      expect(usageEntryOfBlocks([block]).hasSourceReference).toBe(expected)
    })
  })

  describe("figure", () => {
    const image = {
      kind: "image",
      path: "/tmp/a.png",
      caption: "架空",
      notes: [],
      fold: "",
      aside: "",
    } as const

    it("図を置いた回は種類だけを持ち、none の回は理由を持つ（中身は持たない）", () => {
      const placed = usageEntryOf(reportOfDrawn({ figure: image }))
      const none = usageEntryOf(
        reportOfDrawn({
          figure: { kind: "none", reason: "no-material" },
          sections: [
            {
              heading: "",
              blocks: [{ kind: "text", text: "架空の本文", fold: "", aside: "" }],
            },
          ],
        }),
      )

      expect(placed.figure).toEqual({ figureKind: "image" })
      expect(none.figure).toEqual({ figureKind: "none", noneReason: "no-material" })
    })

    it("figure の図も塊の種類・段1の図・画像の有無に数える", () => {
      const entry = usageEntryOf(reportOfDrawn({ figure: image }), true)

      expect(entry.blockKinds).toContain("image")
      expect(entry.hasFigure).toBe(true)
      expect(entry.hasComparisonOrImage).toBe(true)
      expect(entry.readImageWithoutImageBlock).toBe(false)
    })

    it("報告のパターンを主役の種類と task の終わり方から導いて持つ", () => {
      const stopped = {
        kind: "task",
        id: "架空-1",
        name: "架空",
        outcome: "stopped",
        genre: "work",
      } as const

      expect(
        [reportOfDrawn({ figure: image }), reportOfDrawn({ task: stopped }), reportOfDrawn({})].map(
          (event) => usageEntryOf(event).pattern,
        ),
      ).toEqual(["change", "halt", "none"])
    })

    it("主役の欄の選択肢の比較は種類を optionCompare で持ち、推奨の印なら proposal、採否の印なら decision", () => {
      const entryWith = (verdicts: readonly ("recommend" | "adopt" | "reject" | undefined)[]) =>
        usageEntryOf(
          reportEvent({
            components: z.array(a2uiReportComponentSchema).parse(
              reportInput({
                figure: {
                  kind: "optionCompare",
                  title: "架空の2案",
                  options: verdicts.map((verdict, index) => ({
                    name: `架空の案${String(index + 1)}`,
                    summary: "架空の要旨",
                    ...(verdict === undefined ? {} : { verdict }),
                  })),
                  criteria: [{ name: "架空の観点", values: verdicts.map(() => "架空の値") }],
                },
              }).components,
            ),
          }),
        )
      const proposed = entryWith(["recommend", undefined])
      const decided = entryWith(["adopt", "reject"])

      expect([proposed.figure, decided.figure]).toEqual([
        { figureKind: "optionCompare" },
        { figureKind: "optionCompare" },
      ])
      expect([proposed.pattern, decided.pattern]).toEqual(["proposal", "decision"])
    })

    it("主役の欄の決定の一覧は種類を decisions で持ち、パターンは decision", () => {
      const entry = usageEntryOf(
        reportEvent({
          components: z.array(a2uiReportComponentSchema).parse(
            reportInput({
              figure: {
                kind: "decisions",
                title: "架空の決定",
                items: [
                  { topic: "架空の論点", decision: "架空の決定", reason: "架空の理由", by: "user" },
                ],
              },
            }).components,
          ),
        }),
      )

      expect(entry.figure).toEqual({ figureKind: "decisions" })
      expect(entry.pattern).toBe("decision")
    })

    it("主役の欄の確認済みの場面は種類を shots で持ち、パターンは change で、画像の部品に数える", () => {
      const entry = usageEntryOf(
        reportEvent({
          components: z.array(a2uiReportComponentSchema).parse(
            reportInput({
              figure: {
                kind: "shots",
                title: "架空の場面",
                items: [
                  { path: "架空/wide.png", label: "架空の広い幅", width: 1400, status: "ok" },
                  { path: "架空/narrow.png", label: "架空の狭い幅", width: 390, status: "ok" },
                ],
              },
            }).components,
          ),
        }),
      )

      expect(entry.figure).toEqual({ figureKind: "shots" })
      expect(entry.pattern).toBe("change")
      expect(entry.hasComparisonOrImage).toBe(true)
    })

    it("主役の欄の計測値の分布は種類を samples で持ち、パターンは measurement", () => {
      const entry = usageEntryOf(
        reportEvent({
          components: z.array(a2uiReportComponentSchema).parse(
            reportInput({
              figure: {
                kind: "samples",
                title: "架空の計測",
                values: [1.2, 1.4, 1.3, 1.1],
                unit: "秒",
                label: "架空の待ち時間",
                target: { value: 1, label: "目標" },
              },
            }).components,
          ),
        }),
      )

      expect(entry.figure).toEqual({ figureKind: "samples" })
      expect(entry.pattern).toBe("measurement")
    })

    it("主役の欄の原因の連鎖は種類を causeChain で持ち、パターンは diagnosis", () => {
      const entry = usageEntryOf(
        reportEvent({
          components: z.array(a2uiReportComponentSchema).parse(
            reportInput({
              figure: {
                kind: "causeChain",
                title: "架空の原因",
                symptom: { text: "架空の症状", evidence: "架空の記録" },
                links: [{ text: "架空の原因", evidence: "架空の根拠", certainty: "confirmed" }],
              },
            }).components,
          ),
        }),
      )

      expect(entry.figure).toEqual({ figureKind: "causeChain" })
      expect(entry.pattern).toBe("diagnosis")
    })

    it("主役の欄の停止の状況は種類を haltPoint で持ち、終わり方が finished でもパターンは halt", () => {
      const entry = usageEntryOf(
        reportEvent({
          task: { kind: "task", id: "架空-1", name: "架空", outcome: "finished", genre: "work" },
          components: z.array(a2uiReportComponentSchema).parse(
            reportInput({
              figure: {
                kind: "haltPoint",
                stoppedAt: "架空の停止位置",
                cause: "架空の原因",
                evidence: "架空の根拠",
                kept: [],
                reverted: [],
                needs: "架空の再開の条件",
              },
            }).components,
          ),
        }),
      )

      expect(entry.figure).toEqual({ figureKind: "haltPoint" })
      expect(entry.pattern).toBe("halt")
    })

    it("主役の欄のレビューの指摘は種類を reviewFindings で持ち、パターンは review", () => {
      const entry = usageEntryOf(
        reportEvent({
          components: z.array(a2uiReportComponentSchema).parse(
            reportInput({
              figure: {
                kind: "reviewFindings",
                title: "架空のレビュー",
                items: [
                  {
                    severity: "major",
                    title: "架空の指摘",
                    location: "架空.ts:1",
                    state: "open",
                  },
                ],
              },
            }).components,
          ),
        }),
      )

      expect(entry.figure).toEqual({ figureKind: "reviewFindings" })
      expect(entry.pattern).toBe("review")
    })

    it("主役の欄のタスクの依存図は種類を taskGraph で持ち、パターンは tasks", () => {
      const entry = usageEntryOf(
        reportEvent({
          components: z.array(a2uiReportComponentSchema).parse(
            reportInput({
              figure: {
                kind: "taskGraph",
                title: "架空の登録",
                tasks: ["A-1", "A-2"],
                edges: [["A-1", "A-2"]],
              },
            }).components,
          ),
        }),
      )

      expect(entry.figure).toEqual({ figureKind: "taskGraph" })
      expect(entry.pattern).toBe("tasks")
    })

    it("主役の欄の問いごとの所見は種類を claims で持ち、パターンは research で、問いと出どころの欄と出典を数える", () => {
      const entry = usageEntryOf(
        reportEvent({
          components: z.array(a2uiReportComponentSchema).parse(
            reportInput({
              figure: {
                kind: "claims",
                items: [
                  {
                    question: "架空の問い?",
                    claim: "架空の所見",
                    certainty: "confirmed",
                    source: "`架空`",
                  },
                ],
              },
            }).components,
          ),
        }),
      )

      expect(entry.figure).toEqual({ figureKind: "claims" })
      expect(entry.pattern).toBe("research")
      expect(entry.blockFields).toEqual(expect.arrayContaining(["claimsQuestion", "claimsSource"]))
      expect(entry.hasSourceReference).toBe(true)
    })
  })
})

describe("isMainImageFileRead", () => {
  const started = (name: string, input: unknown, parentToolUseId?: string): ToolStartedEvent => ({
    kind: "tool-started",
    toolUseId: checkedToolUseId("toolu_1"),
    name,
    input,
    parentToolUseId: checkedOptionalToolUseId(parentToolUseId),
  })

  it("メインの Read で、拡張子が画像（png・jpg・jpeg・gif・webp）のどれかなら真（大文字小文字は問わない）", () => {
    expect(isMainImageFileRead(started("Read", { file_path: "/tmp/a.png" }))).toBe(true)
    expect(isMainImageFileRead(started("Read", { file_path: "/tmp/A.JPG" }))).toBe(true)
    expect(isMainImageFileRead(started("Read", { file_path: "/tmp/a.webp" }))).toBe(true)
  })

  it("画像でない拡張子・サブエージェントの呼び出し・Read でないツール・file_path の無い入力は偽", () => {
    expect(isMainImageFileRead(started("Read", { file_path: "/tmp/a.ts" }))).toBe(false)
    expect(isMainImageFileRead(started("Read", { file_path: "/tmp/a.png" }, "toolu_parent"))).toBe(
      false,
    )
    expect(isMainImageFileRead(started("Write", { file_path: "/tmp/a.png" }))).toBe(false)
    expect(isMainImageFileRead(started("Read", {}))).toBe(false)
    expect(isMainImageFileRead(started("Read", undefined))).toBe(false)
  })
})
