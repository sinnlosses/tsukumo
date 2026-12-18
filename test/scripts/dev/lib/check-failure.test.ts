// `pnpm run check` が落ちた重いフェーズと落ちたテストを名指しする行の組み立てを検証する。

import { describe, expect, test } from "vitest"

import {
  describeFailedStages,
  parseFailedFiles,
  parseFailedTests,
  parseLintRuleCounts,
  parsePassedTests,
  parseSelectedTestCount,
  pickStagesToStop,
  type StageOutcome,
} from "../../../../scripts/dev/lib/check-failure.ts"

function outcome(
  name: string,
  status: number,
  failedTests: readonly string[] = [],
  stopped = false,
): StageOutcome {
  return { name, status, failedTests, stopped }
}

describe("parseLintRuleCounts", () => {
  test("規則ごとに数え、組み込みの warning も数え、件数の多い順・同数は規則名の順に並べる", () => {
    const output = [
      "a.ts:1:1: error tsukumo(function-order): x",
      "b.ts:2:1: error tsukumo(comment-emphasis): y",
      "c.ts:3:1: error tsukumo(function-order): z",
      "d.ts:4:1: warning eslint(no-unused-vars): w",
      "e.ts:5:1: error tsukumo(function-order): v",
    ].join("\n")
    expect(parseLintRuleCounts(output)).toEqual([
      { rule: "tsukumo/function-order", count: 3 },
      { rule: "eslint/no-unused-vars", count: 1 },
      { rule: "tsukumo/comment-emphasis", count: 1 },
    ])
  })

  test("当たる行が無ければ空", () => {
    expect(parseLintRuleCounts("Finished in 3ms\n")).toEqual([])
  })

  test("本文に同じ形を含む行は1件と数える", () => {
    expect(
      parseLintRuleCounts("a.ts:1:1: error tsukumo(function-order): see error foo(bar): x"),
    ).toEqual([{ rule: "tsukumo/function-order", count: 1 }])
  })
})

describe("describeFailedStages の lint の規則", () => {
  test("lintRules を持つ落ちた段に、規則ごとの test: 行を足す", () => {
    expect(
      describeFailedStages([
        {
          ...outcome("lint", 1),
          lintRules: [
            { rule: "tsukumo/function-order", count: 3 },
            { rule: "tsukumo/comment-emphasis", count: 1 },
          ],
        },
      ]),
    ).toEqual([
      "lint が終了コード 1 で落ちた",
      "test: lint > tsukumo/function-order ×3",
      "test: lint > tsukumo/comment-emphasis ×1",
    ])
  })

  test("lintRules の無い落ちた段と通った段には出さない", () => {
    expect(describeFailedStages([outcome("lint", 1)])).toEqual(["lint が終了コード 1 で落ちた"])
    expect(
      describeFailedStages([
        { ...outcome("lint", 0), lintRules: [{ rule: "tsukumo/function-order", count: 1 }] },
      ]),
    ).toEqual([])
  })
})

describe("describeFailedStages", () => {
  test("全フェーズが通ったときは空", () => {
    expect(describeFailedStages([outcome("test", 0), outcome("test:e2e", 0)])).toEqual([])
  })

  test("落ちたフェーズだけを名前と終了コードの1行にし、複数なら入力の順に並べる", () => {
    expect(describeFailedStages([outcome("test", 0), outcome("test:e2e", 2)])).toEqual([
      "test:e2e が終了コード 2 で落ちた",
    ])
    expect(describeFailedStages([outcome("test", 1), outcome("test:e2e", 2)])).toEqual([
      "test が終了コード 1 で落ちた",
      "test:e2e が終了コード 2 で落ちた",
    ])
  })

  test("落ちたテストはフェーズの行のあとにフェーズごとに並べる", () => {
    expect(
      describeFailedStages([
        outcome("test", 1, ["test/a.test.ts > a b"]),
        outcome("test:e2e", 2, ["test/e2e/c.test.ts > c"]),
      ]),
    ).toEqual([
      "test が終了コード 1 で落ちた",
      "test: test/a.test.ts > a b",
      "test:e2e が終了コード 2 で落ちた",
      "test:e2e: test/e2e/c.test.ts > c",
    ])
  })

  test("止めたフェーズは落ちたフェーズに数えず、最後の行に分けて出す", () => {
    expect(
      describeFailedStages([
        outcome("test", 1, ["test/a.test.ts"]),
        outcome("test:e2e", 143, [], true),
      ]),
    ).toEqual(["test が終了コード 1 で落ちた", "test: test/a.test.ts", "止めたフェーズ: test:e2e"])
  })
})

describe("pickStagesToStop", () => {
  const running = [
    { name: "lint", heavy: false },
    { name: "token-limit", heavy: false },
    { name: "test", heavy: true },
    { name: "test:e2e", heavy: true },
  ]

  test("軽いフェーズが落ちても、止めるのは重いフェーズだけで、ほかの軽いフェーズは止めない", () => {
    expect(pickStagesToStop(running, [outcome("lint", 1)]).map((stage) => stage.name)).toEqual([
      "test",
      "test:e2e",
    ])
  })

  test("落ちたフェーズが無ければ何も止めない", () => {
    expect(pickStagesToStop(running, [])).toEqual([])
    expect(pickStagesToStop(running, [outcome("lint", 0)])).toEqual([])
  })

  test("重いフェーズが落ちたら、走っている重いフェーズを止める", () => {
    expect(pickStagesToStop(running, [outcome("test", 1)])).toHaveLength(2)
  })

  test("止められただけのフェーズでは、ほかを止めない", () => {
    expect(pickStagesToStop(running, [outcome("test", 143, [], true)])).toEqual([])
  })
})

describe("parseFailedTests", () => {
  const report = (testResults: readonly unknown[]): string => JSON.stringify({ testResults })

  test("落ちたテストをルートからの相対ファイルとテスト名にする", () => {
    const json = report([
      {
        name: "/repo/test/a.test.ts",
        status: "failed",
        assertionResults: [
          { fullName: "a ok", status: "passed" },
          { fullName: "a ng", status: "failed" },
        ],
      },
    ])
    expect(parseFailedTests(json, "/repo", "vitest")).toEqual(["test/a.test.ts > a ng"])
  })

  test.each([
    ["全部通ったときは空", "passed", []],
    ["落ちたファイルに落ちたテストが無いときはファイル名だけ", "failed", ["test/a.test.ts"]],
  ])("%s", (_label, status, expected) => {
    const json = report([{ name: "/repo/test/a.test.ts", status, assertionResults: [] }])
    expect(parseFailedTests(json, "/repo", "vitest")).toEqual(expected)
  })

  test("読めない・形が違う JSON は空", () => {
    expect(parseFailedTests("", "/repo", "vitest")).toEqual([])
    expect(parseFailedTests("{", "/repo", "vitest")).toEqual([])
    expect(parseFailedTests("[]", "/repo", "vitest")).toEqual([])
    expect(parseFailedTests('{"testResults":3}', "/repo", "vitest")).toEqual([])
  })
})

describe("parsePassedTests", () => {
  test("通ったテストだけを parseFailedTests と同じ書式で返し、読めない JSON は空", () => {
    const json = JSON.stringify({
      testResults: [
        {
          name: "/repo/test/a.test.ts",
          status: "failed",
          assertionResults: [
            { fullName: "a ok", status: "passed" },
            { fullName: "a ng", status: "failed" },
          ],
        },
      ],
    })
    expect(parsePassedTests(json, "/repo", "vitest")).toEqual(["test/a.test.ts > a ok"])
    expect(parsePassedTests("{", "/repo", "vitest")).toEqual([])
  })
})

describe("parseFailedFiles", () => {
  test("bail で打ち切られたファイル（passed で assertionResults が空）は落ちたファイルに数えない", () => {
    const json = JSON.stringify({
      numFailedTests: 1,
      testResults: [
        {
          name: "/repo/test/e2e/a.test.ts",
          status: "failed",
          assertionResults: [
            { fullName: "a1", status: "failed" },
            { fullName: "a2", status: "pending" },
          ],
        },
        { name: "/repo/test/e2e/b.test.ts", status: "passed", assertionResults: [] },
      ],
    })
    expect(parseFailedFiles(json, "/repo", "vitest")).toEqual({
      files: ["test/e2e/a.test.ts"],
      failedTestCount: 1,
    })
  })

  test("読めない JSON は空の列と 0", () => {
    expect(parseFailedFiles("{", "/repo", "vitest")).toEqual({ files: [], failedTestCount: 0 })
  })
})

describe("Playwright の JSON を直接読む", () => {
  const json = JSON.stringify({
    config: { projects: [{ testDir: "/repo/test/e2e" }] },
    stats: { expected: 2, unexpected: 1, flaky: 0, skipped: 1 },
    suites: [
      {
        title: "a.test.ts",
        file: "a.test.ts",
        specs: [{ title: "直下", tests: [{ status: "expected" }] }],
        suites: [
          {
            title: "外",
            specs: [{ title: "飛ばす", tests: [{ status: "skipped" }] }],
            suites: [
              {
                title: "内",
                specs: [
                  { title: "通る", tests: [{ status: "expected" }] },
                  { title: "落ちる", tests: [{ status: "unexpected" }] },
                ],
              },
            ],
          },
        ],
      },
    ],
  })

  test("入れ子の題を空白でつなぎ、落ちたテストと通ったテストを `<ファイル> > <題>` にする", () => {
    expect(parseFailedTests(json, "/repo", "playwright")).toEqual([
      "test/e2e/a.test.ts > 外 内 落ちる",
    ])
    expect(parsePassedTests(json, "/repo", "playwright")).toEqual([
      "test/e2e/a.test.ts > 直下",
      "test/e2e/a.test.ts > 外 内 通る",
    ])
  })

  test("落ちたファイルと数を stats から読む", () => {
    expect(parseFailedFiles(json, "/repo", "playwright")).toEqual({
      files: ["test/e2e/a.test.ts"],
      failedTestCount: 1,
    })
  })

  test("選ばれた総数は stats の合計、vitest は numTotalTests", () => {
    expect(parseSelectedTestCount(json, "playwright")).toBe(4)
    expect(parseSelectedTestCount(JSON.stringify({ numTotalTests: 7 }), "vitest")).toBe(7)
  })

  test("読めない・形が違う JSON は空と undefined", () => {
    expect(parseFailedTests("{", "/repo", "playwright")).toEqual([])
    expect(parseFailedFiles("{}", "/repo", "playwright")).toEqual({ files: [], failedTestCount: 0 })
    expect(parseSelectedTestCount("not json", "playwright")).toBeUndefined()
    expect(parseSelectedTestCount("{}", "vitest")).toBeUndefined()
  })
})
