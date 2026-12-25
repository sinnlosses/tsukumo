import { appendFileSync, mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { createTokenUsageLog } from "../../../../src/server/usage/adapter/token-usage-log.ts"
import {
  createOpenTaskReader,
  type OpenTaskReader,
  type TwClaimsRunner,
} from "../../../../src/server/usage/adapter/tw-claim-list.ts"
import type { TokenUsageEntry } from "../../../../src/server/usage/core/token-usage.ts"
import {
  TOKEN_USAGE_FORMAT_VERSION,
  type ModelTokenUsage,
  type TurnUsageBreakdown,
} from "../../../../src/shared/usage/token-usage.ts"
import { keysOf, readJsonLines } from "../../../fixture/jsonl.ts"
import { localEpochMs } from "../../../fixture/local-time.ts"
import { expectEveryFieldKept } from "../../../fixture/record-field.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const MODELS: readonly ModelTokenUsage[] = [
  {
    model: "claude-opus-fictional",
    inputTokens: 1_200,
    outputTokens: 340,
    thinkingTokens: 50,
    cacheReadInputTokens: 9_000,
    cacheCreationInputTokens: 800,
    costUsd: 0.125,
  },
]

// ツールの名前と長さだけの内訳（結果の本文は入らない）。
const BREAKDOWN: TurnUsageBreakdown = {
  main: {
    steps: 3,
    tokens: {
      inputTokens: 1_100,
      outputTokens: 300,
      cacheReadInputTokens: 8_000,
      cacheCreationInputTokens: 700,
    },
    tools: [
      { name: "Bash", calls: 2, resultBytes: 4_096 },
      { name: "Read", calls: 1, resultBytes: 512 },
    ],
  },
  subagent: {
    steps: 2,
    tokens: {
      inputTokens: 100,
      outputTokens: 40,
      cacheReadInputTokens: 1_000,
      cacheCreationInputTokens: 100,
    },
    tools: [{ name: "Grep", calls: 1, resultBytes: 64 }],
  },
}

const dir = useTempDir("token-usage")

/** 書き込み先（本物の `~/.tsukumo/token-usage` の代わり）。 */
function root(): string {
  return join(dir(), "token-usage")
}

const T1030 = localEpochMs("2026-09-22T10:30")

function entry(when: number = T1030): TokenUsageEntry {
  return {
    at: when,
    sessionId: "claude-session-1",
    mode: "work",
    models: MODELS,
    breakdown: BREAKDOWN,
    progressNudge: undefined,
    speakOnlySteps: 0,
  }
}

function readLines(fileName = "2026-09-22.jsonl"): unknown[] {
  return readJsonLines(join(root(), fileName))
}

/** 着手中のタスクが無い作業ツリー。 */
const NO_TASK: OpenTaskReader = { prefetch: () => {}, read: () => undefined }

/** `openTask` を結んだセッションの書く口に、サーバに1つの読み口と後始末を添えたもの。 */
function sessionLog(openTask: OpenTaskReader) {
  const log = createTokenUsageLog(root())
  return { ...log, ...log.forSession(openTask) }
}

type Claim = { readonly task: string; readonly stage: string | null }

function claimsJson(claims: readonly Claim[]): string {
  return JSON.stringify({ claims: claims.map((claim) => ({ ...claim, claim: "t" })) })
}

/** 口（`tw status --claims`）が `claims` を返す代役。打った回数も数える。 */
function claimsRunner(claims: readonly Claim[]): { run: TwClaimsRunner; calls: () => number } {
  let calls = 0
  return {
    run: async () => {
      calls += 1
      return claimsJson(claims)
    },
    calls: () => calls,
  }
}

/** 口の Promise が片付くまで待つ。 */
function settled(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
}

/** 口 `run` の読みを先に済ませてから1行書き、書いた行を返す。 */
async function lineWrittenAfterPrefetch(run: TwClaimsRunner): Promise<unknown> {
  const log = sessionLog(createOpenTaskReader(run))
  log.prefetchOpenTask(T1030)
  await settled()
  log.append(entry())
  await log.flush()
  return readLines()[0]
}

describe("createTokenUsageLog", () => {
  it("1行の鍵は版・日時・セッションID・モード・モデルごとの数・内訳で、日時は ISO 8601（オフセット付き）。進みの差し込みの印は持つ行にだけ書き、読み戻せる", async () => {
    const log = sessionLog(NO_TASK)
    const marked: TokenUsageEntry = { ...entry(), progressNudge: "spoke" }

    log.append(entry())
    log.append(marked)
    await log.flush()

    const [plain, written] = readLines()
    expect(keysOf(plain)).toEqual([
      "v",
      "at",
      "sessionId",
      "mode",
      "speakOnlySteps",
      "models",
      "breakdown",
    ])
    expect(plain).toMatchObject({
      v: 4,
      sessionId: "claude-session-1",
      mode: "work",
      models: MODELS,
      breakdown: BREAKDOWN,
    })
    // オフセットはそのマシンのローカル時刻で決まるので、頭と形だけを見る。
    expect(JSON.stringify(plain)).toMatch(/"at":"2026-09-22T10:30:00[+-]\d{2}:\d{2}"/)
    expect(written).toMatchObject({ progressNudge: "spoke" })
    expectEveryFieldKept(marked, written)
    const read = log.readRange({ startDate: "2026-09-22", endDate: "2026-09-22" })
    expect(read.map((record) => record.progressNudge)).toEqual([undefined, "spoke"])
  })

  // 文字列で入るのは時刻・セッションID・モード・鍵の名前・モデルの名前だけ
  // （docs/coding-standards.md「会話内容の扱い」）。会話の文面が混ざる余地が無いことを、
  // 行に出てくる文字列を数え上げて固定する。
  it("行に出てくる文字列は、鍵の名前とモデル・ツールの名前・セッションID・モード・時刻だけ", async () => {
    const log = sessionLog(NO_TASK)

    log.append(entry())
    await log.flush()

    const [line] = readFileSync(join(root(), "2026-09-22.jsonl"), "utf8").trimEnd().split("\n")
    const strings = [...(line ?? "").matchAll(/"([^"]*)"/g)].flatMap(([, value]) => value ?? [])
    expect(strings.filter((value) => value.startsWith("2026-09-22T")).length).toBe(1)
    // 同じ鍵の名前が内訳の持ち場ごとに繰り返す（`inputTokens` は合計と2つの持ち場に出る）ので、
    // 種類を数え上げる。見たいのは「知らない文字列が1つも無い」こと。
    const kinds = [...new Set(strings.filter((value) => !value.startsWith("2026-09-22T")))]
    expect(kinds.toSorted()).toEqual(
      [
        "Bash",
        "Grep",
        "Read",
        "at",
        "breakdown",
        "cacheCreationInputTokens",
        "cacheReadInputTokens",
        "calls",
        "claude-opus-fictional",
        "claude-session-1",
        "costUsd",
        "inputTokens",
        "main",
        "mode",
        "model",
        "models",
        "name",
        "outputTokens",
        "resultBytes",
        "sessionId",
        "speakOnlySteps",
        "steps",
        "subagent",
        "thinkingTokens",
        "tokens",
        "tools",
        "v",
        "work",
      ].toSorted(),
    )
  })
})

describe("着手中のタスクとの結び付き", () => {
  it("口が着手中のタスクを返せば、行にタスクIDとフェーズが入る", async () => {
    const record = await lineWrittenAfterPrefetch(
      claimsRunner([{ task: "job-7", stage: "accept" }]).run,
    )

    expect(record).toMatchObject({ v: 4, taskId: "job-7", stage: "accept" })
    expect(keysOf(record)).toEqual([
      "v",
      "at",
      "sessionId",
      "mode",
      "taskId",
      "stage",
      "speakOnlySteps",
      "models",
      "breakdown",
    ])
  })

  it.each<[string, TwClaimsRunner, readonly string[]]>([
    [
      "フェーズが null なら、タスクIDだけ",
      claimsRunner([{ task: "job-7", stage: null }]).run,
      ["taskId"],
    ],
    ["着手中のタスクが無ければ、どちらも", claimsRunner([]).run, []],
    [
      "着手中が2件あるときは、どのタスクか決められないのでどちらも",
      claimsRunner([
        { task: "job-7", stage: "delegate" },
        { task: "job-8", stage: "ship" },
      ]).run,
      [],
    ],
    ["JSON が読めないときは、どちらも", async () => "not json", []],
    ["口が打てないときは、どちらも", async () => undefined, []],
  ])("%s入る", async (_name, run, expected) => {
    const keys = keysOf(await lineWrittenAfterPrefetch(run))

    expect(keys.filter((key) => key === "taskId" || key === "stage")).toEqual(expected)
  })

  it("先読み前の append は口を打たず、タスクIDもフェーズも付けずに書く", async () => {
    const runner = claimsRunner([{ task: "job-7", stage: "delegate" }])
    const log = sessionLog(createOpenTaskReader(runner.run))

    log.append(entry())
    await log.flush()

    expect(runner.calls()).toBe(0)
    expect(keysOf(readLines()[0])).not.toContain("taskId")
  })

  it("append は口を打たない（先読みが済んだあとでも）", async () => {
    const runner = claimsRunner([{ task: "job-7", stage: "delegate" }])
    const log = sessionLog(createOpenTaskReader(runner.run))

    log.prefetchOpenTask(T1030)
    await settled()
    log.append(entry())
    log.append(entry(T1030 + 1_000))

    expect(runner.calls()).toBe(1)
  })

  it("読みが走っている間の先読みは重ねない", () => {
    const runner = claimsRunner([{ task: "job-7", stage: "delegate" }])
    const log = sessionLog(createOpenTaskReader(runner.run))

    log.prefetchOpenTask(T1030)
    log.prefetchOpenTask(T1030)

    expect(runner.calls()).toBe(1)
  })

  it("10秒を過ぎても read は最後に読んだ値を返し、ターンの途中の先読みは10秒を過ぎてから打ち直す", async () => {
    const runner = claimsRunner([{ task: "job-7", stage: "delegate" }])
    const reader = createOpenTaskReader(runner.run)

    reader.prefetch(T1030, "turn-open")
    await settled()
    expect(reader.read()?.taskId).toBe("job-7")

    reader.prefetch(T1030 + 9_000, "midway")
    await settled()
    expect(runner.calls()).toBe(1)

    reader.prefetch(T1030 + 10_000)
    await settled()
    expect(runner.calls()).toBe(2)
  })

  it("ターンを開く呼び出しは重ねず、走行中なら終わったあとに1回だけ読み直す", async () => {
    const runner = claimsRunner([{ task: "job-7", stage: "delegate" }])
    const reader = createOpenTaskReader(runner.run)

    reader.prefetch(T1030, "turn-open")
    reader.prefetch(T1030 + 1, "turn-open")
    reader.prefetch(T1030 + 2, "turn-open")
    expect(runner.calls()).toBe(1)
    await settled()
    expect(runner.calls()).toBe(2)
    await settled()
    expect(runner.calls()).toBe(2)

    reader.prefetch(T1030 + 3, "turn-open")
    await settled()
    expect(runner.calls()).toBe(3)
  })

  it("起点より前の記録は結ばず、起点以降に着手ありと読めれば結ぶ", async () => {
    const T1031 = localEpochMs("2026-09-22T10:31")
    let claims: readonly Claim[] = [{ task: "job-7", stage: "plan" }]
    const reader = createOpenTaskReader(async () => claimsJson(claims))

    reader.prefetch(T1030, "turn-open")
    await settled()
    // 次のターン: 起点は後で、その後は着手なししか読めていない
    claims = []
    expect(reader.read(T1031)).toBeUndefined()
    reader.prefetch(T1031, "turn-open")
    await settled()
    expect(reader.read(T1031)).toBeUndefined()

    // 途中で着手が見えたら結ぶ。そのあと外れても、同じターンの行には結ぶ
    claims = [{ task: "job-8", stage: null }]
    reader.prefetch(T1031 + 20_000, "midway")
    await settled()
    claims = []
    reader.prefetch(T1031 + 40_000, "midway")
    await settled()
    expect(reader.read(T1031)).toEqual({ taskId: "job-8", stage: undefined })
  })

  it("失敗も記録する", async () => {
    let calls = 0
    const reader = createOpenTaskReader(async () => {
      calls += 1
      return undefined
    })

    reader.prefetch(T1030)
    await settled()
    reader.prefetch(T1030 + 1_000)
    await settled()

    expect(calls).toBe(1)
  })

  it("口が拒否しても例外は漏れず、着手していない扱いになる", async () => {
    const reader = createOpenTaskReader(() => Promise.reject(new Error("boom")))

    reader.prefetch(T1030)
    await settled()

    expect(reader.read()).toBeUndefined()
  })
})

describe("readRange", () => {
  it("日またぎの境界: 期間に入る日のファイルだけを読む", async () => {
    const log = sessionLog(NO_TASK)
    log.append(entry(localEpochMs("2026-09-21T23:59")))
    log.append(entry(localEpochMs("2026-09-22T00:00")))
    log.append(entry(localEpochMs("2026-09-23T00:00")))
    await log.flush()

    const records = log.readRange({ startDate: "2026-09-22", endDate: "2026-09-22" })

    expect(records.map((record) => record.at.slice(0, 10))).toEqual(["2026-09-22"])
  })

  // 版1・壊れた行は読まずに落とす（版1を残す価値が無いという判断。
  // まだ開発中で「内訳を空として読む」ことはしない）。1行ずつ検証するので、他の正しい行は
  // 生き残る。版2（`taskId`・`stage` の欄が無い）は読める。
  it("壊れた行や版1の行が混じっても落として続け、版2の行は欄なしで読める", () => {
    const line = (v: number, minute: number, extra: object = {}) =>
      JSON.stringify({
        v,
        at: `2026-09-22T09:0${minute}:00+09:00`,
        sessionId: "claude-session-1",
        mode: "work",
        ...extra,
        models: MODELS,
        breakdown: BREAKDOWN,
      })
    const missingKeyLine = JSON.stringify({
      v: TOKEN_USAGE_FORMAT_VERSION,
      at: "2026-09-22T09:02:00+09:00",
    })
    mkdirSync(root(), { recursive: true })
    appendFileSync(
      join(root(), "2026-09-22.jsonl"),
      [
        line(TOKEN_USAGE_FORMAT_VERSION, 0),
        line(1, 1),
        "これはJSONではない",
        missingKeyLine,
        line(2, 3),
        line(3, 4, { taskId: "job-7", stage: "accept" }),
        "",
        "",
      ].join("\n"),
    )
    const log = sessionLog(NO_TASK)

    const records = log.readRange({ startDate: "2026-09-22", endDate: "2026-09-22" })

    expect(records.map((record) => record.at)).toEqual([
      "2026-09-22T09:00:00+09:00",
      "2026-09-22T09:03:00+09:00",
      "2026-09-22T09:04:00+09:00",
    ])
    expect(records[1]).toMatchObject({ v: 2, taskId: undefined, stage: undefined })
    expect(records[2]).toMatchObject({ v: 3, taskId: "job-7", stage: "accept" })
  })
})
