import { describe, expect, it } from "vitest"

import { repairedReport } from "../../../../../src/server/report/core/review/report-repair.ts"
import type { ReportDraft } from "../../../../../src/server/report/core/rules/draft.ts"
import type { ReportRejectionReason } from "../../../../../src/server/report/core/rules/rejection-mode.ts"
import { reportViolations } from "../../../../../src/server/report/core/rules/report-violation.ts"
import type { LeafComponent } from "../../../../../src/shared/report/report-block.ts"
import { reportOutline, sectionLeaves } from "../../../../../src/shared/report/report-outline.ts"
import type { ReportSource } from "../../../../../src/shared/report/report-source.ts"
import { staticReportComponents } from "../../../../../src/shared/report/report-static-component-list.ts"
import type { ReportTerm } from "../../../../../src/shared/report/report-term.ts"
import { draft, reportDraftText } from "../../../../fixture/report-draft-block.ts"
import { reportEvent } from "../../../../fixture/report-event.ts"
import { staticOf } from "../../../../fixture/static-component-list.ts"

const repair = (blocks: readonly LeafComponent[], reasons: readonly ReportRejectionReason[]) => {
  const source = draft(blocks)
  const repaired = repairedReport(reportEvent({ components: source.components }), reasons)
  return {
    repaired,
    violations: reportViolations({ ...source, components: staticOf(repaired.components) }).map(
      (violation) => violation.kind,
    ),
    leaves: sectionLeaves(reportOutline(staticReportComponents(repaired.components).components)),
  }
}

const compare = (region: {
  left: number
  top: number
  width: number
  height: number
}): LeafComponent => ({
  kind: "compare",
  title: "架空の前後",
  relation: "before-after",
  sides: [
    {
      heading: "",
      kind: "image",
      path: "架空/before.png",
      region,
    },
    { heading: "", kind: "image", path: "架空/after.png" },
  ],
  fold: "",
  aside: "",
})

const chart = (overrides: Partial<Extract<LeafComponent, { kind: "chart" }>>): LeafComponent => ({
  kind: "chart",
  title: "",
  chartKind: "line",
  labels: ["架空A", "架空B"],
  series: [{ name: "架空系列", values: [1, 2] }],
  horizontal: false,
  emphasis: [],
  fold: "",
  aside: "",
  ...overrides,
})

const options = (verdicts: readonly ("adopt" | "consider" | "reject")[]): LeafComponent => ({
  kind: "options",
  title: "架空の比較",
  items: verdicts.map((verdict, index) => ({
    name: `架空${String(index)}`,
    verdict,
    reason: "架空の理由。",
  })),
  fold: "",
  aside: "",
})

describe("補正して通す条（ブロック）", () => {
  it("region-range: 画像の外へのはみ出しは切り詰め、残らない枠は外す", () => {
    const clamped = repair(
      [compare({ left: -5, top: 20, width: 120, height: 90 })],
      ["region-range"],
    )
    expect(clamped.violations).toEqual([])
    expect(clamped.leaves[0]).toMatchObject({
      sides: [{ region: { left: 0, top: 20, width: 100, height: 80 } }, {}],
    })

    const dropped = repair(
      [compare({ left: 100, top: 0, width: 10, height: 10 })],
      ["region-range"],
    )
    expect(dropped.violations).toEqual([])
    expect(dropped.leaves[0]).toMatchObject({ sides: [{ path: "架空/before.png" }, {}] })
    expect(JSON.stringify(dropped.leaves[0])).not.toContain("region")
  })

  it("chart-annotation-range: 当たる注記だけを捨て、当たらない注記は残す", () => {
    const result = repair(
      [
        chart({
          annotations: [
            { label: "架空系列", index: 1, text: "残る" },
            { label: "無い系列", index: 0, text: "捨てる" },
            { label: "架空系列", index: 2, text: "捨てる2" },
          ],
        }),
      ],
      ["chart-annotation-range"],
    )
    expect(result.violations).toEqual([])
    expect(result.leaves[0]).toMatchObject({
      annotations: [{ label: "架空系列", index: 1, text: "残る" }],
    })
  })

  it("chart-annotation-range: 注記を付けられない種類は注記ごと、基準線は line・bar 以外で捨てる", () => {
    const result = repair(
      [
        chart({
          chartKind: "pie",
          annotations: [{ label: "架空系列", index: 0, text: "x" }],
          references: [{ value: 1, label: "目標" }],
        }),
        chart({
          chartKind: "share",
          annotations: [{ label: "架空系列", index: 0, text: "残る" }],
          references: [{ value: 1, label: "目標" }],
        }),
      ],
      ["chart-annotation-range"],
    )
    expect(result.violations).toEqual([])
    expect(JSON.stringify(result.leaves[0])).not.toContain("annotations")
    expect(result.leaves[1]).toMatchObject({ annotations: [{ text: "残る" }] })
  })

  it("chart-tone-range: 範囲外の色の指定は捨てる", () => {
    const result = repair([chart({ tones: ["ok", "ng"] })], ["chart-tone-range"])
    expect(result.violations).toEqual([])
    expect(JSON.stringify(result.leaves[0])).not.toContain("tones")
  })

  it("unordered-options: 採る → 検討 → 採らないへ、同じ段の中は元の順で並べ替える", () => {
    const result = repair(
      [options(["reject", "adopt", "consider", "adopt"])],
      ["unordered-options"],
    )
    expect(result.violations).toEqual([])
    expect(result.leaves[0]).toMatchObject({
      items: [
        { name: "架空1", verdict: "adopt" },
        { name: "架空3", verdict: "adopt" },
        { name: "架空2", verdict: "consider" },
        { name: "架空0", verdict: "reject" },
      ],
    })
  })

  it("reasons に条が無ければ、当たる部品があっても何も変えない", () => {
    const blocks = [
      compare({ left: 0, top: 0, width: 200, height: 10 }),
      chart({ tones: ["ok"] }),
      options(["reject", "adopt"]),
    ]
    const source = reportEvent({ components: draft(blocks).components })
    expect(repairedReport(source, [])).toBe(source)
    expect(repairedReport(source, ["long-table"])).toBe(source)
    const onlyOptions = repairedReport(source, ["unordered-options"])
    expect(onlyOptions.components).toHaveLength(source.components.length)
    expect(
      reportViolations({ ...draft(blocks), components: staticOf(onlyOptions.components) }).map(
        (violation) => violation.kind,
      ),
    ).toEqual(["chart-tone-range", "region-range"])
  })
})

const TERM: ReportTerm = { term: "架空語", note: "架空の注。" }
const ABSENT_TERM: ReportTerm = { term: "無い語", note: "架空の注。" }
const S1: ReportSource = { id: "s1", title: "架空の出典1", url: "https://example.com/a" }
const S2: ReportSource = { id: "s2", title: "架空の出典2", url: "https://example.com/b" }

/** 根の `Report` に欄を足したレポートを、`reasons` の条だけ直して、直したあとの違反の `kind` と根の部品を返す。 */
function repairRoot(
  report: ReportDraft,
  root: { terms?: readonly ReportTerm[]; sources?: readonly ReportSource[] },
  reasons: readonly ReportRejectionReason[],
) {
  const withRoot: ReportDraft = {
    ...report,
    components: report.components.map((part) =>
      part.component === "Report"
        ? {
            ...part,
            ...(root.terms === undefined ? {} : { terms: [...root.terms] }),
            ...(root.sources === undefined ? {} : { sources: [...root.sources] }),
          }
        : part,
    ),
  }
  const repaired = repairedReport(
    reportEvent({
      conclusion: withRoot.conclusion,
      components: withRoot.components,
    }),
    reasons,
  )
  const components = staticOf(repaired.components)
  return {
    repaired,
    violations: reportViolations({
      ...withRoot,
      conclusion: repaired.conclusion,
      components,
    }).map((violation) => violation.kind),
    root: components.find((part) => part.component === "Report"),
  }
}

describe("補正して通す条（用語の注・出典・出典の印）", () => {
  it("absent-term: 本文に無い語だけを捨て、全部無ければ terms ごと外す", () => {
    const body = draft([reportDraftText("架空語の文。")])
    const some = repairRoot(body, { terms: [TERM, ABSENT_TERM] }, ["absent-term"])
    expect(some.violations).toEqual([])
    expect(some.root).toMatchObject({ terms: [TERM] })

    const none = repairRoot(body, { terms: [ABSENT_TERM] }, ["absent-term"])
    expect(none.violations).toEqual([])
    expect(none.root).not.toHaveProperty("terms")
  })

  it("uncited-source: 引かれない出典だけを捨て、全部引かれなければ sources ごと外す", () => {
    const body = draft([reportDraftText("架空の文{{cite: s1}}。")])
    const some = repairRoot(body, { sources: [S1, S2] }, ["uncited-source"])
    expect(some.violations).toEqual([])
    expect(some.root).toMatchObject({ sources: [S1] })

    const none = repairRoot(draft([reportDraftText("架空の文。")]), { sources: [S1, S2] }, [
      "uncited-source",
    ])
    expect(none.violations).toEqual([])
    expect(none.root).not.toHaveProperty("sources")
  })

  it("misplaced-cite: 結論と置けない部品の欄の印を外し、置ける欄の印は残す", () => {
    const note: LeafComponent = {
      kind: "note",
      tone: "info",
      text: "架空の注{{cite: s1}}。",
      fold: "",
      aside: "",
    }
    const body = draft(
      [reportDraftText("架空の文{{cite: s1}}。"), note],
      "架空の結論{{cite: s1}}。",
    )
    const result = repairRoot(body, { sources: [S1] }, ["misplaced-cite"])
    expect(result.violations).toEqual([])
    expect(result.repaired.conclusion).toBe("架空の結論。")
    expect(JSON.stringify(result.repaired.components)).toContain("架空の文{{cite: s1}}。")
    expect(JSON.stringify(result.repaired.components)).not.toContain("架空の注{{cite: s1}}")
  })

  it("misplaced-cite を直しても、unknown-cite は差し戻しの条のまま残る", () => {
    const body = draft([reportDraftText("架空の文{{cite: s9}}。")], "架空の結論{{cite: s1}}。")
    const result = repairRoot(body, { sources: [S1] }, ["misplaced-cite", "uncited-source"])
    expect(result.violations).toContain("unknown-cite")
    expect(result.violations).not.toContain("misplaced-cite")
  })

  it("misplaced-cite: reasons に無ければ印を外さない", () => {
    const body = draft([reportDraftText("架空の文{{cite: s1}}。")], "架空の結論{{cite: s1}}。")
    const result = repairRoot(body, { sources: [S1] }, [])
    expect(result.repaired.conclusion).toBe("架空の結論{{cite: s1}}。")
  })
})
