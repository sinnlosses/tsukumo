import { cleanup } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { A2uiReportComponent } from "../../../../../src/shared/report/a2ui-report-catalog.ts"
import { renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"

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
    fold: "",
    aside: "",
    ...overrides,
  }
  const { container } = renderDirectLeaf(part)
  const terms = [...container.querySelectorAll("dl dt")].map((term) => term.textContent)
  const values = [...container.querySelectorAll("dl dd")]
  return { terms, values }
}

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
})
