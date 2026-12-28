import { describe, expect, test } from "vitest"

import {
  planNightChains,
  type NightCandidate,
  type NightChainLimit,
} from "../../../../scripts/dev/lib/night-chain.ts"

const LIMIT = { tasks: 3, chains: 2, chainLength: 2 } satisfies NightChainLimit

function candidate(
  id: string,
  paths: readonly string[],
  extra: Partial<NightCandidate> = {},
): NightCandidate {
  return { id, summary: `${id} の題`, paths, waitsFor: [], ...extra }
}

function plan(candidates: readonly NightCandidate[], limit: NightChainLimit = LIMIT) {
  const { chains, skipped } = planNightChains(candidates, limit)
  return { chains: chains.map((chain) => chain.map(({ id }) => id)), skipped }
}

describe("ほかのタスクを待つタスク", () => {
  const ROOMY = { tasks: 10, chains: 3, chainLength: 5 } satisfies NightChainLimit

  test("名指すファイルが重ならなくても、待つ相手と同じチェーンの後ろに積む", () => {
    expect(
      plan(
        [
          candidate("T-1", ["src/a.ts"]),
          candidate("T-2", ["src/b.ts"]),
          candidate("T-3", ["src/c.ts"], { waitsFor: ["T-1"] }),
        ],
        ROOMY,
      ),
    ).toEqual({ chains: [["T-1", "T-3"], ["T-2"]], skipped: [] })
  })

  test("待つ相手より先に渡されても、待ちが続いていても、相手から順に積む", () => {
    expect(
      plan(
        [
          candidate("T-3", ["src/c.ts"], { waitsFor: ["T-2"] }),
          candidate("T-2", ["src/b.ts"], { waitsFor: ["T-1"] }),
          candidate("T-1", ["src/a.ts"]),
        ],
        ROOMY,
      ),
    ).toEqual({ chains: [["T-1", "T-2", "T-3"]], skipped: [] })
  })

  test("待つ相手が候補に無いか見送られていれば、相手を添えて見送る", () => {
    expect(
      plan(
        [
          candidate("T-1", ["AGENTS.md"]),
          candidate("T-2", ["src/b.ts"]),
          candidate("T-3", ["src/c.ts"], { waitsFor: ["T-1", "T-2"] }),
          candidate("T-4", ["src/d.ts"], { waitsFor: ["T-9"] }),
        ],
        ROOMY,
      ),
    ).toEqual({
      chains: [["T-2"]],
      skipped: [
        { id: "T-1", reason: "harness の面を名指す（AGENTS.md）" },
        { id: "T-3", reason: "待つ相手が並びに無い（T-1）" },
        { id: "T-4", reason: "待つ相手が並びに無い（T-9）" },
      ],
    })
  })

  test.each([
    ["待つ相手が2本に分かれる", candidate("T-3", ["src/c.ts"], { waitsFor: ["T-1", "T-2"] })],
    ["名指すファイルが別のチェーンと重なる", candidate("T-3", ["src/b.ts"], { waitsFor: ["T-1"] })],
  ])("1本のチェーンに収まらなければ見送る: %s", (_, waiting) => {
    expect(
      plan([candidate("T-1", ["src/a.ts"]), candidate("T-2", ["src/b.ts"]), waiting], ROOMY),
    ).toEqual({
      chains: [["T-1"], ["T-2"]],
      skipped: [
        { id: "T-3", reason: "待つ相手か名指すファイルが2本のチェーンに分かれる（T-1・T-2）" },
      ],
    })
  })
})

describe("planNightChains", () => {
  test("候補が無ければ、チェーンも見送りも空になる", () => {
    expect(plan([])).toEqual({ chains: [], skipped: [] })
  })

  test("名指すファイルが重ならないタスクは、別のチェーンに分かれる", () => {
    expect(plan([candidate("T-1", ["src/a.ts"]), candidate("T-2", ["src/b.ts"])])).toEqual({
      chains: [["T-1"], ["T-2"]],
      skipped: [],
    })
  })

  test("同じファイルを名指すタスクは、同じチェーンの末尾に積まれる", () => {
    expect(
      plan([
        candidate("T-1", ["src/a.ts"]),
        candidate("T-2", ["src/b.ts"]),
        candidate("T-3", ["src/c.ts", "src/a.ts"]),
      ]),
    ).toEqual({ chains: [["T-1", "T-3"], ["T-2"]], skipped: [] })
  })

  test.each([
    ["先のタスクがディレクトリ", "src/report/", "src/report/leaf.ts"],
    ["後のタスクがディレクトリ", "src/report/leaf.ts", "src/report/"],
    ["末尾のスラッシュが無いディレクトリ", "src/report", "src/report/leaf.ts"],
  ])("ディレクトリはその下のファイルと重なる: %s", (_, first, second) => {
    expect(plan([candidate("T-1", [first]), candidate("T-2", [second])]).chains).toEqual([
      ["T-1", "T-2"],
    ])
  })

  test("名前の先頭が同じだけのパスは重ならない", () => {
    expect(
      plan([candidate("T-1", ["src/report"]), candidate("T-2", ["src/report-view.ts"])]).chains,
    ).toEqual([["T-1"], ["T-2"]])
  })

  test("2本以上のチェーンと重なるタスクは、重なった相手を添えて見送る", () => {
    expect(
      plan([
        candidate("T-1", ["src/a.ts"]),
        candidate("T-2", ["src/b.ts"]),
        candidate("T-3", ["src/a.ts", "src/b.ts"]),
      ]),
    ).toEqual({
      chains: [["T-1"], ["T-2"]],
      skipped: [{ id: "T-3", reason: "2本のチェーンと重なる（T-1・T-2）" }],
    })
  })

  test("チェーンの長さの上限を超えるタスクは見送り、後の候補は続けて見る", () => {
    expect(
      plan([
        candidate("T-1", ["src/a.ts"]),
        candidate("T-2", ["src/a.ts"]),
        candidate("T-3", ["src/a.ts"]),
        candidate("T-4", ["src/b.ts"]),
      ]),
    ).toEqual({
      chains: [["T-1", "T-2"], ["T-4"]],
      skipped: [{ id: "T-3", reason: "1チェーンの上限（2件）" }],
    })
  })

  test("チェーンの本数の上限を超えるタスクは見送る", () => {
    expect(
      plan([
        candidate("T-1", ["src/a.ts"]),
        candidate("T-2", ["src/b.ts"]),
        candidate("T-3", ["src/c.ts"]),
      ]),
    ).toEqual({
      chains: [["T-1"], ["T-2"]],
      skipped: [{ id: "T-3", reason: "チェーンの上限（2本）" }],
    })
  })

  test("合計の件数の上限を超えるタスクは見送る", () => {
    expect(
      plan([candidate("T-1", ["src/a.ts"]), candidate("T-2", ["src/b.ts"])], {
        ...LIMIT,
        tasks: 1,
      }),
    ).toEqual({
      chains: [["T-1"]],
      skipped: [{ id: "T-2", reason: "合計の上限（1件）" }],
    })
  })

  test.each([
    [
      "作業先が別のリポジトリ",
      candidate("T-1", ["src/a.ts"], { workRepository: "tsukumo-plugins" }),
      "作業先が別のリポジトリ（tsukumo-plugins）",
    ],
    [
      "harness の面のファイル",
      candidate("T-1", ["src/a.ts", "AGENTS.md"]),
      "harness の面を名指す（AGENTS.md）",
    ],
    [
      "harness の面の下",
      candidate("T-1", ["scripts/hook/lib/a.ts"]),
      "harness の面を名指す（scripts/hook/lib/a.ts）",
    ],
    [
      "harness の面のディレクトリそのもの",
      candidate("T-1", [".claude/rules"]),
      "harness の面を名指す（.claude/rules）",
    ],
    ["ADR", candidate("T-1", ["docs/architecture/adr/"]), "ADR を名指す（docs/architecture/adr/）"],
    ["名指すファイルが無い", candidate("T-1", []), "名指すファイルが無い"],
  ])("クラウドに渡さないタスクは理由つきで除外する: %s", (_, excluded, reason) => {
    expect(plan([excluded, candidate("T-2", ["src/a.ts"])])).toEqual({
      chains: [["T-2"]],
      skipped: [{ id: "T-1", reason }],
    })
  })
})
