import { describe, expect, test } from "vitest"

import {
  E2E_SCENARIO_LIST_END,
  E2E_SCENARIO_LIST_START,
  readE2eScenarios,
  rewriteE2eScenarioList,
} from "../../../scripts/document/e2e-scenario-list.ts"

function source(...header: readonly string[]): string {
  return [
    'import { test } from "./room-fixture.ts"',
    "",
    'export const WATCHED_REGIONS = ["main"] as const',
    "",
    ...header,
    "",
    'test("架空", () => {})',
  ].join("\n")
}

describe("readE2eScenarios", () => {
  test("継続の行を直前のラベルの値に足し、3つのラベルの組を繰り返して読む", () => {
    const text = source(
      "// 流れ: 架空の流れ（前半・",
      "//   後半）",
      "// 場面: `fake-scene`",
      "// 残す理由: 流れ（4.1）",
      "// 流れ: 2つ目の流れ",
      "// 場面: 名指し無し",
      "//   継続の1行目",
      "//   継続の2行目",
      "// 残す理由: 実寸",
      "//",
      "// 定型の外の制約の行",
    )

    expect(readE2eScenarios(text)).toEqual([
      { flow: ["架空の流れ（前半・", "後半）"], scene: ["`fake-scene`"], reason: ["流れ（4.1）"] },
      {
        flow: ["2つ目の流れ"],
        scene: ["名指し無し", "継続の1行目", "継続の2行目"],
        reason: ["実寸"],
      },
    ])
  })

  test.each([
    ["定型の行が無い", ["// 冒頭の説明"]],
    ["ラベルが欠ける", ["// 流れ: a", "// 場面: b"]],
    ["ラベルの順が違う", ["// 場面: b", "// 流れ: a", "// 残す理由: c"]],
    ["2組目が欠ける", ["// 流れ: a", "// 場面: b", "// 残す理由: c", "// 流れ: d"]],
    ["値が空", ["// 流れ: a", "// 場面:", "// 残す理由: c"]],
  ])("%sファイルは、定型の行を持たない（空）", (_, header) => {
    expect(readE2eScenarios(source(...header))).toEqual([])
  })
})

describe("rewriteE2eScenarioList", () => {
  const files = [
    {
      path: "test/e2e/a.test.ts",
      scenarios: [{ flow: ["流れ1", "続き"], scene: ["`scene-a`"], reason: ["流れ（4.1）"] }],
    },
    {
      path: "test/e2e/b.test.ts",
      scenarios: [
        { flow: ["流れ2"], scene: ["名指し無し"], reason: ["実寸"] },
        { flow: ["流れ3"], scene: ["`scene-b`"], reason: ["往復"] },
      ],
    },
  ]

  test("印に挟まれた範囲だけを、ファイルとシナリオごとの箇条に書き直す", () => {
    const text = `前\n${E2E_SCENARIO_LIST_START}\n古い\n${E2E_SCENARIO_LIST_END}\n後\n`

    expect(rewriteE2eScenarioList(text, files)).toBe(
      [
        "前",
        E2E_SCENARIO_LIST_START,
        "",
        "- `test/e2e/a.test.ts`",
        "  - 流れ: 流れ1",
        "    続き",
        "  - 場面: `scene-a`",
        "  - 残す理由: 流れ（4.1）",
        "- `test/e2e/b.test.ts`",
        "  - 流れ: 流れ2",
        "  - 場面: 名指し無し",
        "  - 残す理由: 実寸",
        "- `test/e2e/b.test.ts`",
        "  - 流れ: 流れ3",
        "  - 場面: `scene-b`",
        "  - 残す理由: 往復",
        "",
        E2E_SCENARIO_LIST_END,
        "後",
        "",
      ].join("\n"),
    )
  })

  test("印が無い文書は変えない", () => {
    expect(rewriteE2eScenarioList("本文\n", files)).toBe("本文\n")
  })
})
