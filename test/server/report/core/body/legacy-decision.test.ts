import { describe, expect, it } from "vitest"

import { readWrittenComponent } from "../../../../../src/server/report/core/body/legacy-before-after.ts"
import { decisionsOfLegacyComponent } from "../../../../../src/server/report/core/body/legacy-decision.ts"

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
    expect(decisionsOfLegacyComponent(decisions([LEGACY_ITEM]))).toEqual(
      decisions([
        {
          topic: "架空の論点",
          adopted: { name: "架空の決定の文" },
          reason: "架空の理由",
          by: "writer",
          rejected: [{ name: "架空の案", reason: "架空の退けた理由" }],
        },
      ]),
    )
  })

  it("adopted を持つ項目はそのまま返す", () => {
    const current = { topic: "架空の論点", adopted: { mark: "1b", name: "架空の案" }, by: "user" }

    expect(decisionsOfLegacyComponent(decisions([current]))).toEqual(decisions([current]))
  })

  it.each([
    ["Decisions でない部品", { id: "p", component: "Paragraph", decision: "架空" }],
    ["items が配列でない部品", decisions("架空")],
    ["オブジェクトでない項目", decisions(["架空"])],
    ["decision が文字列でない項目", decisions([{ ...LEGACY_ITEM, decision: 1 }])],
    ["オブジェクトでない値", "架空"],
  ])("%sはそのまま返す", (_, raw) => {
    expect(decisionsOfLegacyComponent(raw)).toEqual(raw)
  })

  it("旧い形の Decisions を書き換えたものが部品 1 件として読める", () => {
    expect(readWrittenComponent(decisions([LEGACY_ITEM]))).toMatchObject([
      {
        component: "Decisions",
        items: [{ adopted: { mark: "", name: "架空の決定の文" }, by: "writer" }],
      },
    ])
  })
})
