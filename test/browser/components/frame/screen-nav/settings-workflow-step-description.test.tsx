import { afterEach, describe, expect, it } from "vitest"

import { typedElement } from "../../../../typed-element.ts"
import { rpcOutput } from "../../../rpc-fetch-stub.ts"
import { REPOSITORY, renderWorkflowFace, stepList, tearDownWorkflowFace } from "./workflow-face.tsx"

// 設定のダイアログの「ワークフロー」の面の、並びのカードの説明。tw の説明に入る inline code を記法のまま出さない。

afterEach(tearDownWorkflowFace)

describe("設定のダイアログの「ワークフロー」の面（並びのカードの説明）", () => {
  it("inline code は backtick を出さず code の要素で描き、title の全文にも backtick が無い", async () => {
    renderWorkflowFace(() =>
      rpcOutput({
        kind: "available",
        repository: REPOSITORY,
        sections: [
          {
            heading: { kind: "none" },
            fields: [
              {
                kind: "steps",
                key: "steps",
                label: "スキルの並び",
                description: "架空の並びの説明",
                values: [
                  {
                    value: "架空:甲",
                    label: "甲",
                    title: "架空の甲",
                    description: "`## やること` のフェーズを順に実装する",
                  },
                ],
                current: ["架空:甲"],
              },
            ],
          },
        ],
      }),
    )
    const list = await stepList()

    const description = typedElement(list.querySelector("[title]"), HTMLElement, "カードの説明")
    expect(description.textContent).toBe("## やること のフェーズを順に実装する")
    expect(description.querySelector("code")?.textContent).toBe("## やること")
    expect(description.getAttribute("title")).toBe("## やること のフェーズを順に実装する")
  })
})
