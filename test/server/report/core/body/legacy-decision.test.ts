import { describe, expect, it } from "vitest"

import { readWrittenComponent } from "../../../../../src/server/report/core/body/legacy-decision.ts"

const LEGACY_ITEM = {
  topic: "架空の論点",
  decision: "架空の決定の文",
  reason: "架空の理由",
  by: "writer",
  rejected: [{ name: "架空の案", reason: "架空の退けた理由" }],
}

const decisions = (items: unknown) => ({
  id: "dc",
  component: "Decisions",
  title: "架空の決定の一覧",
  items,
})

describe("旧い Decisions の受け口", () => {
  it("文字列の decision は adopted の name になり、decision が消えてほかの欄は残る", () => {
    const [component] = readWrittenComponent(decisions([LEGACY_ITEM]))

    expect(component).toMatchObject({
      component: "Decisions",
      items: [
        {
          topic: "架空の論点",
          adopted: { mark: "", name: "架空の決定の文" },
          reason: "架空の理由",
          by: "writer",
          rejected: [{ name: "架空の案", reason: "架空の退けた理由" }],
        },
      ],
    })
    expect(component).not.toHaveProperty("items.0.decision")
  })

  it("adopted を持つ項目は、その採った案のまま読める", () => {
    const current = { ...LEGACY_ITEM, adopted: { mark: "1b", name: "架空の採った案" } }

    expect(readWrittenComponent(decisions([current]))).toMatchObject([
      { items: [{ adopted: { mark: "1b", name: "架空の採った案" } }] },
    ])
  })

  it.each([
    ["items が配列でない部品", decisions("架空")],
    ["オブジェクトでない項目", decisions(["架空"])],
    ["decision が文字列でない項目", decisions([{ ...LEGACY_ITEM, decision: 1 }])],
    ["オブジェクトでない値", "架空"],
  ])("%sは読まない", (_, raw) => {
    expect(readWrittenComponent(raw)).toEqual([])
  })
})
