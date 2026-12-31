import { cleanup, render, screen } from "@testing-library/react"
import type { ReactElement } from "react"
import { afterEach, describe, expect, it } from "vitest"

import type { MainViewSurfaceHead } from "../../../../../src/browser/domain/main-view/main-view-surface-shape.ts"
import { reportProofView } from "../../../../../src/browser/features/report/domain/report-proof.ts"
import {
  ChecksTotalLine,
  SectionProof,
} from "../../../../../src/browser/features/report/leaf/proof-band.tsx"
import { HeadRegion } from "../../../../../src/browser/features/report/leaf/report-head-region.tsx"
import type {
  ReportCheckPassedRow,
  ReportCheckProblemRow,
  ReportChecksView,
} from "../../../../../src/shared/report/report-check-view.ts"

afterEach(() => {
  cleanup()
})

const EMPTY_STATUS = {
  phaseTimes: { kind: "none" },
  changedFiles: { kind: "none" },
  verification: { kind: "none" },
} as const

const problem = (label: string, supports: readonly string[]): ReportCheckProblemRow => ({
  status: "ng",
  label,
  figure: "",
  time: "",
  viaCommand: false,
  recorded: false,
  runCount: 0,
  supports,
  detail: "",
  howToVerify: "",
})

const passed = (label: string, supports: readonly string[]): ReportCheckPassedRow => ({
  label,
  labelHead: label,
  figure: "",
  time: "",
  viaCommand: false,
  recorded: true,
  runCount: 1,
  supports,
})

function checksOf(
  problems: readonly ReportCheckProblemRow[],
  passedRows: readonly ReportCheckPassedRow[],
): ReportChecksView {
  return {
    kind: "checks",
    summary: {
      passedCount: passedRows.length,
      problems: problems.length === 0 ? [] : [{ status: "ng", count: problems.length }],
      favor: { kind: "none" },
    },
    problems,
    passed: passedRows,
  }
}

function head(
  checks: ReportChecksView,
  overrides: Partial<MainViewSurfaceHead> = {},
): MainViewSurfaceHead {
  return {
    lead: { kind: "conclusion", text: "架空の結論。" },
    keyFigures: [],
    workDone: "架空のしたこと",
    notDone: { kind: "omitted" },
    checks,
    status: EMPTY_STATUS,
    finalStatus: EMPTY_STATUS,
    ...overrides,
  }
}

function headRegion(given: MainViewSurfaceHead, sectionIds: readonly string[]): ReactElement {
  const proof = reportProofView(given.checks, sectionIds, { idPrefix: "p", layout: "slides" })
  return <HeadRegion head={given} proof={proof} />
}

describe("検証のまとめ", () => {
  it("字の1行で言い、目盛りの帯は出ない", () => {
    const checks = checksOf([problem("架空の落ち", ["a"])], [passed("架空の通過", ["b"])])
    const { container } = render(headRegion(head(checks), ["a", "b"]))

    expect(screen.queryByRole("img")).toBeNull()
    expect(container.querySelector("[data-proof]")).toBeNull()
    expect(screen.getByText("2件")).toBeTruthy()
    expect(container.textContent?.split("確かめたこと").length).toBe(2)
    expect(screen.getByText("確かめたこと").parentElement?.textContent).toContain(
      "通過 1/2・失敗 1/2 ↓スライドに 2 ↓",
    )
  })

  it("作業の記録では、件数と内訳が題「確かめたこと」と同じ行に並ぶ", () => {
    const checks = checksOf([problem("架空の落ち", ["a"])], [passed("架空の通過", ["b"])])
    render(headRegion(head(checks), ["a", "b"]))

    const title = screen.getByText("確かめたこと").parentElement
    expect(title?.textContent).toBe("確かめたこと2件通過 1/2・失敗 1/2 ↓スライドに 2 ↓")
  })

  it("欄の題の中に置く形は、語を外して件数だけから始める", () => {
    const summary = {
      passedCount: 1,
      problems: [{ status: "ng", count: 1 }],
      favor: { kind: "none" },
    } as const
    const { rerender } = render(<ChecksTotalLine summary={summary} leadWord={false} />)

    expect(screen.getByText("2件")).toBeTruthy()
    expect(screen.queryByText("確かめたこと 2件")).toBeNull()

    rerender(<ChecksTotalLine summary={summary} />)

    expect(screen.getByText("確かめたこと 2件")).toBeTruthy()
  })

  it("節の印は、記録ありは回数つきの印になり、照らせない節には印を付けない", () => {
    const section = {
      sectionId: "a",
      mark: "recorded",
      runCount: 3,
      problems: [],
      passed: [passed("架空の通過", ["a"])],
    } as const
    const { rerender } = render(<SectionProof section={section} />)

    const seal = screen.getByText("記録あり・3回")
    expect(seal.getAttribute("title")).toContain("実行の記録と照合できた確認")
    expect(seal.getAttribute("aria-description")).toContain("実行の記録と照合できた確認")

    const unrecorded = { ...passed("架空の照らせない通過", ["a"]), recorded: false, runCount: 0 }
    rerender(<SectionProof section={{ ...section, mark: "declared", passed: [unrecorded] }} />)
    expect(screen.getByText("架空の照らせない通過")).toBeTruthy()
    expect(screen.queryByText(/記録あり|申告のみ/u)).toBeNull()
  })

  it("結ばれていない行だけが帯の下に残る", () => {
    const checks = checksOf(
      [problem("架空の落ち", ["a"]), problem("架空の孤立した落ち", [])],
      [passed("架空の結ばれた通過", ["a"])],
    )
    render(headRegion(head(checks), ["a"]))

    expect(screen.getByText("架空の孤立した落ち")).toBeTruthy()
    expect(screen.queryByText("架空の落ち")).toBeNull()
    expect(screen.queryByText(/架空の結ばれた通過/)).toBeNull()
  })

  it("supports を持つ行が無いレポートは今の形のまま描かれる", () => {
    const checks = checksOf([problem("架空の落ち", [])], [])
    render(headRegion(head(checks), ["a"]))

    expect(screen.queryByRole("img")).toBeNull()
    expect(screen.getByText("架空の落ち")).toBeTruthy()
  })

  it("作業の名前を持たないレポートの検証も帯になる", () => {
    const checks = checksOf([], [passed("架空の通過", ["a"])])
    render(
      headRegion(head(checks, { lead: { kind: "conclusion-lead", text: "架空の結論。" } }), ["a"]),
    )

    expect(screen.getByText("確かめたこと 1件")).toBeTruthy()
    expect(screen.getByText("通過 1/1")).toBeTruthy()
  })
})
