import { describe, expect, test } from "vitest"

import { judgeOutput } from "../../../../scripts/dev/lib/a2ui-output-judge.ts"

const report = {
  id: "root",
  component: "Report",
  conclusion: ["架空の結論"],
  children: ["s1"],
}
const section = { id: "s1", component: "Section", heading: "架空の節", children: ["p1"] }
const paragraph = { id: "p1", component: "Paragraph", text: "架空の地の文" }

const judgeComponents = (components: readonly unknown[]) => judgeOutput(JSON.stringify(components))

describe("judgeComponents", () => {
  test("規約に沿った一覧は違反が無い", () => {
    expect(judgeComponents([report, section, paragraph]).faults).toEqual([])
  })

  test("必須の欄を欠いた部品は入力検査の層で落ちる", () => {
    const judged = judgeComponents([report, section, { id: "p1", component: "Paragraph" }])

    expect(judged.faults.map((fault) => fault.source)).toEqual(["schema"])
    expect(judged.retryText).toContain("Input validation error")
  })

  test("ChoicePicker は外した部品なので、書くと知らない部品の違反になる", () => {
    const picker = {
      id: "pick",
      component: "ChoicePicker",
      label: "種別",
      options: [{ label: "甲", value: "甲" }],
      value: { path: "/view/t1/filter" },
    }

    const judged = judgeComponents([report, { ...section, children: ["pick"] }, picker])

    expect(judged.faults.map((fault) => fault.code)).toContain("unknown-component")
  })

  test("配列でない出力は入力検査の層で落ちる", () => {
    expect(judgeOutput("配列は無い").faults).toEqual([
      { source: "schema", code: "not-a-json-array" },
    ])
  })
})

describe("judgeOutput", () => {
  const bare = JSON.stringify([report, section, paragraph])

  test.each([
    ["コードフェンスの中", `\`\`\`json\n${bare}\n\`\`\``],
    ["前後に説明がある", `次のとおり。\n${bare}\n以上。`],
  ])("%s の配列を判定する", (_label, output) => {
    expect(judgeOutput(output)).toEqual(judgeOutput(bare))
    expect(judgeOutput(bare).faults).toEqual([])
  })
})
