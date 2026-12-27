import { omit } from "remeda"
import { describe, expect, it } from "vitest"

import { listBlockSchema } from "../../../src/shared/report/report-block-prose.ts"
import {
  namedWriterBlockSchema,
  parseLeafComponents,
} from "../../../src/shared/report/report-block.ts"

describe("list の塊", () => {
  it("省いた done は値にせず、未了（false）に埋めない", () => {
    const parsed = listBlockSchema.parse({
      kind: "list",
      style: "check",
      items: [{ text: "架空の省略" }, { text: "架空の未了", done: false }],
    })

    expect(parsed.items[0]).not.toHaveProperty("done")
    expect(parsed.items[1]?.done).toBe(false)
  })
})

describe("haltPoint の塊", () => {
  const halt = {
    kind: "haltPoint",
    stoppedAt: "架空の移行の 3 番目のフェーズ",
    cause: "架空の重複したキー",
    evidence: "架空.log:12",
    kept: ["架空の定義"],
    reverted: ["架空の移行済みの行"],
    needs: "架空の重複の扱いの決定",
  }
  const blocksOf = (block: unknown) => parseLeafComponents([block])
  const stepsOf = (states: readonly string[]) =>
    states.map((state, index) => ({ name: `架空の段階 ${String(index + 1)}`, state }))

  it("残したもの・戻したものが空の並びの形を受ける", () => {
    expect(blocksOf({ ...halt, kept: [], reverted: [] })).toEqual([
      { ...halt, kept: [], reverted: [], steps: [], fold: "", aside: "" },
    ])
  })

  it.each(["stoppedAt", "cause", "evidence", "kept", "reverted", "needs"] as const)(
    "%s の欠けた形は落とす",
    (field) => {
      expect(blocksOf(omit(halt, [field]))).toEqual([])
    },
  )

  it.each([
    ["空白だけの停止位置", { stoppedAt: "  " }],
    ["空白だけの再開の条件", { needs: "  " }],
    ["空白だけの残したものの項目", { kept: ["  "] }],
    [
      "空白だけの段階の名前",
      {
        steps: [
          { name: "  ", state: "stopped" },
          { name: "架空", state: "todo" },
        ],
      },
    ],
  ])("%s は落とす", (_, extra) => {
    expect(blocksOf({ ...halt, ...extra })).toEqual([])
  })

  it("済み・停止・未着手の 4 段階の並びを書いた順のまま読む", () => {
    const steps = stepsOf(["done", "done", "stopped", "todo"])

    expect(blocksOf({ ...halt, steps })).toEqual([{ ...halt, steps, fold: "", aside: "" }])
  })

  it("段階の並びを省いた形と空の並びの形は空の並びで読み、読んだ値を読み直しても同じ値になる", () => {
    const read = blocksOf(halt)

    expect(read).toEqual([{ ...halt, steps: [], fold: "", aside: "" }])
    expect(parseLeafComponents(read)).toEqual(read)
    expect(blocksOf({ ...halt, steps: [] })).toEqual(read)
  })

  it.each([
    [
      "stopped が無い並び",
      ["done", "todo", "todo"],
      ["steps"],
      "steps は止めた段階だけをちょうど 1 つ stopped にする",
    ],
    [
      "stopped が 2 つの並び",
      ["done", "stopped", "stopped"],
      ["steps"],
      "steps は止めた段階だけをちょうど 1 つ stopped にする",
    ],
    [
      "stopped の前に todo がある並び",
      ["todo", "stopped", "todo"],
      ["steps", 0, "state"],
      "steps の1段階目は止めた段階より前なので done にする",
    ],
    [
      "stopped の後に done がある並び",
      ["done", "stopped", "done"],
      ["steps", 2, "state"],
      "steps の3段階目は止めた段階より後なので todo にする",
    ],
    ["1 段階の並び", ["stopped"], ["steps"], "steps は 2〜8 段階にする"],
    [
      "9 段階の並び",
      ["done", "done", "done", "done", "stopped", "todo", "todo", "todo", "todo"],
      ["steps"],
      "steps は 2〜8 段階にする",
    ],
  ])("%s は落とし、steps の名と直し方を言う", (_, states, path, fix) => {
    const block = { ...halt, steps: stepsOf(states) }

    expect(blocksOf(block)).toEqual([])
    expect(namedWriterBlockSchema.safeParse(block).error?.issues).toEqual([
      expect.objectContaining({ path, message: expect.stringContaining(fix) }),
    ])
  })
})
