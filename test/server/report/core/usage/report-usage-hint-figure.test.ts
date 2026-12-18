// 使われ方の記録の `figure`（主役の欄の種類）と、そこから導く報告のパターン。
import { describe, expect, it } from "vitest"
import { z } from "zod"

import { a2uiReportComponentSchema } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { reportInput } from "../../../../fixture/a2ui-report.ts"
import { reportEvent, reportOfDrawn } from "../../../../fixture/report-event.ts"
import { usageEntryOf } from "../../../../fixture/report-usage-entry.ts"

describe("reportUsageEntryOf", () => {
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
                  {
                    topic: "架空の論点",
                    adopted: { name: "架空の決定" },
                    reason: "架空の理由",
                    by: "user",
                  },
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
