import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { directLeafElement } from "../../../../../src/browser/features/report/leaf/direct-leaf-view.tsx"
import { ReportOutcomeContext } from "../../../../../src/browser/features/report/leaf/report-outcome-context.ts"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { PLAIN_LEAF_VALUE, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
})

type HaltPointPart = Extract<A2uiReportComponent, { readonly component: "HaltPoint" }>

function drawn(overrides: Partial<HaltPointPart> = {}) {
  const part: HaltPointPart = {
    id: "hp",
    component: "HaltPoint",
    stoppedAt: "架空の移行の 3 番目のフェーズ",
    cause: "架空の重複したキー",
    evidence: "架空の記録の 12 行目",
    kept: ["架空の定義", "架空の一覧"],
    reverted: ["架空の移行済みの行"],
    needs: "架空の重複の扱いの決定",
    steps: [],
    fold: "",
    aside: "",
    ...overrides,
  }
  const { container } = renderDirectLeaf(part)
  const terms = [...container.querySelectorAll("dl dt")].map((term) => term.textContent)
  const values = [...container.querySelectorAll("dl dd")]
  return { container, terms, values }
}

const fourSteps: HaltPointPart["steps"] = [
  { name: "架空の定義", state: "done" },
  { name: "架空の読み出し", state: "done" },
  { name: "架空の移行", state: "stopped" },
  { name: "架空の索引", state: "todo" },
]

describe("HaltPoint の部品", () => {
  it("停止位置・原因・現在の状態・再開の条件の 4 項目が決まった順に並ぶ", () => {
    const { terms, values } = drawn()

    expect(terms).toEqual(["停止位置", "原因", "現在の状態", "再開の条件"])
    expect(values[0]?.textContent).toBe("架空の移行の 3 番目のフェーズ")
    expect(values[3]?.textContent).toBe("架空の重複の扱いの決定")
  })

  it("根拠が原因の下に出る", () => {
    const { values } = drawn()

    expect([...(values[1]?.querySelectorAll("p") ?? [])].map((line) => line.textContent)).toEqual([
      "架空の重複したキー",
      "架空の記録の 12 行目",
    ])
  })

  it("現在の状態は残したもの・戻したものの順に項目を並べる", () => {
    const { values } = drawn()
    const state = values[2]

    expect([...(state?.querySelectorAll("li") ?? [])].map((item) => item.textContent)).toEqual([
      "架空の定義",
      "架空の一覧",
      "架空の移行済みの行",
    ])
    const text = state?.textContent ?? ""
    expect(text.indexOf("残したもの")).toBeLessThan(text.indexOf("架空の定義"))
    expect(text.indexOf("架空の一覧")).toBeLessThan(text.indexOf("戻したもの"))
  })

  it("残したもの・戻したものが空の並びなら、それぞれ「なし」と出る", () => {
    const { values } = drawn({ kept: [], reverted: [] })

    expect(values[2]?.querySelectorAll("li")).toHaveLength(0)
    expect(values[2]?.textContent).toBe("残したものなし戻したものなし")
  })

  it("段階の並びは停止位置の行より前に、段階の名前と状態の字を順に並べる", () => {
    const { container } = drawn({ steps: fourSteps })
    const band = container.querySelector("ol")
    const steps = [...(band?.querySelectorAll("li") ?? [])].map((step) => [
      step.querySelector("span[data-progress]")?.textContent,
      step.querySelector(".astryx-step-description")?.textContent,
    ])

    expect(steps).toEqual([
      ["架空の定義", "済み"],
      ["架空の読み出し", "済み"],
      ["架空の移行", "停止"],
      ["架空の索引", "未着手"],
    ])
    const list = container.querySelector("dl")
    expect(
      list !== null && band?.compareDocumentPosition(list) === Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(true)
  })

  it("止めた段階は今の段階として停止の状態を持つ", () => {
    const { container } = drawn({ steps: fourSteps })
    const labels = [...container.querySelectorAll("ol li")].map((step) => {
      const label = step.querySelector("span[data-progress]")
      return [label?.getAttribute("data-progress"), label?.getAttribute("data-status")]
    })

    expect(labels).toEqual([
      ["completed", null],
      ["completed", null],
      ["in-progress", "error"],
      ["not-started", null],
    ])
  })

  it("答え待ちのレポートは止めた段階を失敗の赤でなく「答え待ち」の警告で描く", () => {
    const part: HaltPointPart = {
      id: "hp",
      component: "HaltPoint",
      stoppedAt: "架空の移行",
      cause: "架空の問い",
      evidence: "架空の記録",
      kept: [],
      reverted: [],
      needs: "架空の答え",
      steps: fourSteps,
      fold: "",
      aside: "",
    }
    const { container } = render(
      <ReportOutcomeContext value="awaiting-answer">
        <div data-report-region="section">
          {directLeafElement({ part, value: PLAIN_LEAF_VALUE, imageSource: { kind: "none" } })}
        </div>
      </ReportOutcomeContext>,
    )
    const stopped = container.querySelectorAll("ol li")[2]

    const label = stopped?.querySelector("span[data-progress]")

    expect(label?.getAttribute("data-status")).toBe("warning")
    expect(stopped?.textContent).toContain("答え待ち")
  })

  it("段階の並びが空なら帯を描かない", () => {
    const { container } = drawn({ steps: [] })

    expect(container.querySelector("ol")).toBeNull()
  })
})
