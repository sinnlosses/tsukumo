import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { directLeafElement } from "../../../../../src/browser/features/report/leaf/direct-leaf-view.tsx"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import { UNREADABLE_FILE_EXCERPT } from "../../../../../src/shared/repository/file-excerpt.ts"
import { PLAIN_LEAF_VALUE, renderDirectLeaf } from "../../../../fixture/direct-leaf-compare.tsx"
import {
  stubRepositoryFileLink,
  type RepositoryFileLinkStub,
} from "../../../../fixture/repository-file-link.tsx"

let stub: RepositoryFileLinkStub | undefined

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  stub?.restore()
  stub = undefined
  cleanup()
})

type ClaimItem = {
  claim: string
  certainty: "confirmed" | "inferred" | "unverified"
  basis: string
  howToVerify: string
  question: string
  source: string
}

const item = (fields: Partial<ClaimItem> & Pick<ClaimItem, "claim" | "certainty">): ClaimItem => ({
  basis: "",
  howToVerify: "",
  question: "",
  source: "",
  ...fields,
})

const ITEMS: ClaimItem[] = [
  item({ claim: "架空の確かな主張", certainty: "confirmed", basis: "架空の根拠" }),
  item({ claim: "架空の推測の主張", certainty: "inferred", howToVerify: "架空の手順" }),
  item({
    claim: "架空の未確認の主張",
    certainty: "unverified",
    basis: "架空の別の根拠",
    howToVerify: "架空の別の手順",
  }),
]

function rowTextOf(claim: string): string {
  return screen.getByText(claim).parentElement?.textContent ?? ""
}

describe("Claims の部品", () => {
  it("確度ごとに、確定・推測・未確認の語を主張の行に添える", () => {
    renderDirectLeaf({ id: "c1", component: "Claims", items: ITEMS, fold: "", aside: "" })

    expect(rowTextOf("架空の確かな主張")).toContain("確定")
    expect(rowTextOf("架空の推測の主張")).toContain("推測")
    expect(rowTextOf("架空の未確認の主張")).toContain("未確認")
  })

  it("未確認の札は注意の色にする", () => {
    const { container } = renderDirectLeaf({
      id: "c1",
      component: "Claims",
      items: ITEMS,
      fold: "",
      aside: "",
    })
    const badge = [...container.querySelectorAll<HTMLElement>("[data-tone]")].find(
      (element) => element.textContent === "？未確認",
    )

    expect(badge?.dataset["tone"]).toBe("warn")
  })

  it("根拠と確かめ方は、字のある欄だけを見出しつきで描く", () => {
    renderDirectLeaf({ id: "c1", component: "Claims", items: ITEMS, fold: "", aside: "" })

    const confirmed = rowTextOf("架空の確かな主張")
    expect(confirmed).toContain("根拠 架空の根拠")
    expect(confirmed).not.toContain("確かめ方")
    const inferred = rowTextOf("架空の推測の主張")
    expect(inferred).not.toContain("根拠")
    expect(inferred).toContain("確かめ方 架空の手順")
  })

  it("選んで写した字で札と値がつながらないよう、札と値のあいだに空白を置く", () => {
    renderDirectLeaf({ id: "c1", component: "Claims", items: ITEMS, fold: "", aside: "" })

    const unverified = rowTextOf("架空の未確認の主張")
    expect(unverified).toContain("根拠 架空の別の根拠")
    expect(unverified).toContain("確かめ方 架空の別の手順")
  })

  it("問いの無い並びには問い・出どころの欄が出ない", () => {
    renderDirectLeaf({ id: "c1", component: "Claims", items: ITEMS, fold: "", aside: "" })

    expect(screen.queryByText("出どころ")).toBeNull()
    expect(rowTextOf("架空の確かな主張")).toBe("✓確定架空の確かな主張根拠 架空の根拠")
  })

  it("問いを持つ項目は、問い → 所見 → 出どころ → 根拠・確かめ方の順に描く", () => {
    const finding = item({
      question: "架空の設定はどこで読む?",
      claim: "架空の起動時に1回だけ読む",
      certainty: "inferred",
      source: "架空の出典",
      basis: "架空の根拠",
      howToVerify: "架空の手順",
    })
    renderDirectLeaf({ id: "c1", component: "Claims", items: [finding], fold: "", aside: "" })

    expect(rowTextOf("架空の起動時に1回だけ読む")).toBe(
      "〜推測架空の設定はどこで読む?架空の起動時に1回だけ読む架空の出典根拠 架空の根拠確かめ方 架空の手順",
    )
  })

  it("出どころの path:line は押して開ける行内の記法で描く", () => {
    const finding = item({
      question: "架空の問い?",
      claim: "架空の所見",
      certainty: "confirmed",
      source: "`src/fictional/config.ts:12`",
    })
    renderDirectLeaf({ id: "c1", component: "Claims", items: [finding], fold: "", aside: "" })

    expect(screen.getByText("src/fictional/config.ts:12").closest("code")).not.toBeNull()
  })

  it("バッククォートの無い出どころも、一覧にあるパスなら押せるボタンになる", () => {
    stub = stubRepositoryFileLink(["架空/a.ts"], UNREADABLE_FILE_EXCERPT)
    const items = [
      item({ claim: "架空の所見", certainty: "confirmed", source: "架空/a.ts:1" }),
      item({ claim: "架空の主張", certainty: "confirmed", source: "架空の出典" }),
    ]
    const leaf = directLeafElement({
      part: { id: "c1", component: "Claims", items, fold: "", aside: "" },
      value: PLAIN_LEAF_VALUE,
      imageSource: { kind: "none" },
    })
    const { container } = render(stub.wrap(<div data-report-region="section">{leaf}</div>))

    const buttons = container.querySelectorAll('[role="button"]')
    expect([...buttons].map((button) => button.textContent)).toEqual(["架空/a.ts:1"])
  })

  it("問いの有無が混ざる並びでは、問いの無い項目の出どころを名前つきの欄で描く", () => {
    const items = [
      item({
        question: "架空の問い?",
        claim: "架空の所見",
        certainty: "confirmed",
        source: "架空の出典A",
      }),
      item({
        claim: "架空の主張",
        certainty: "confirmed",
        basis: "架空の根拠",
        source: "架空の出典B",
      }),
    ]
    renderDirectLeaf({ id: "c1", component: "Claims", items, fold: "", aside: "" })

    expect(rowTextOf("架空の所見")).toContain("架空の問い?")
    expect(rowTextOf("架空の主張")).toContain("根拠 架空の根拠出どころ 架空の出典B")
  })

  it("確定 → 推測 → 未確認の順に描き、同じ確度の中は書いた順に並べる", () => {
    const items = [
      item({ claim: "架空の未確認A", certainty: "unverified" }),
      item({ claim: "架空の推測B", certainty: "inferred" }),
      item({ claim: "架空の確定C", certainty: "confirmed" }),
      item({ claim: "架空の推測D", certainty: "inferred" }),
      item({ claim: "架空の確定E", certainty: "confirmed" }),
    ]
    renderDirectLeaf({ id: "c1", component: "Claims", items, fold: "", aside: "" })

    expect(screen.getAllByText(/^架空の/u).map((element) => element.textContent)).toEqual([
      "架空の確定C",
      "架空の確定E",
      "架空の推測B",
      "架空の推測D",
      "架空の未確認A",
    ])
  })
})
