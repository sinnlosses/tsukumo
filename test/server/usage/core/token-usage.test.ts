import { describe, expect, it } from "vitest"

import { createSpeechReview } from "../../../../src/server/session-driver/core/speech-review.ts"
import { createTokenUsageBaselines } from "../../../../src/server/usage/core/token-usage-baseline.ts"
import {
  createTokenUsageRecorder,
  type TokenUsageEntry,
  type TokenUsageLog,
} from "../../../../src/server/usage/core/token-usage.ts"
import type { SpeechEvent } from "../../../../src/shared/session/session-event-speech.ts"
import type { SessionEvent } from "../../../../src/shared/session/session-event.ts"
import { applySessionEvent } from "../../../../src/shared/session/session-fold.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import { NO_DELEGATED_RANGE } from "../../../../src/shared/session/work-plan.ts"
import type { ModelTokenUsage, TurnUsageScope } from "../../../../src/shared/usage/token-usage.ts"
import { requestEvent } from "../../../fixture/session-event.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { checkedOptionalToolUseId, checkedToolUseId } from "../../../fixture/tool-use-id.ts"

function usage(model: string, input: number, output: number, cost: number): ModelTokenUsage {
  return {
    model,
    inputTokens: input,
    outputTokens: output,
    thinkingTokens: 0,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
    costUsd: cost,
  }
}

const STARTED_STATE = applySessionEvent(
  INITIAL_SESSION_STATE,
  {
    kind: "session-info",
    sessionId: checkedSessionId("fictional-session"),
    model: undefined,
    permissionMode: undefined,
    slashCommands: [],
    terminalSlashCommands: [],
    skillNames: [],
    agentNames: [],
  },
  0,
)

/** 渡った行を登録する書き口。 */
function recordingLog(): { readonly written: TokenUsageEntry[]; readonly log: TokenUsageLog } {
  const written: TokenUsageEntry[] = []
  return {
    written,
    log: {
      append: (entry) => {
        written.push(entry)
      },
      prefetchOpenTask: () => {},
      readRange: () => [],
    },
  }
}

describe("createTokenUsageRecorder の増分", () => {
  it.each<[string, readonly ModelTokenUsage[], readonly ModelTokenUsage[], ModelTokenUsage[]]>([
    [
      "累計から前回ぶんを引いた増分を返す",
      [usage("opus", 100, 20, 0.5)],
      [usage("opus", 260, 35, 1.25)],
      [usage("opus", 160, 15, 0.75)],
    ],
    [
      "累計が振り出しに戻ったターンは負を書かず、いまの累計をそのまま増分にする",
      [usage("opus", 900, 300, 4)],
      [usage("opus", 120, 40, 0.6)],
      [usage("opus", 120, 40, 0.6)],
    ],
    [
      "増えていないモデルは並びに出さない（0だけの行を作らない）",
      [usage("opus", 100, 20, 0.5), usage("haiku", 10, 2, 0.01)],
      [usage("opus", 100, 20, 0.5), usage("haiku", 30, 5, 0.02)],
      [usage("haiku", 20, 3, 0.01)],
    ],
    [
      "途中で増えたモデル（サブエージェント）は全量が増分になる",
      [usage("opus", 100, 20, 0.5)],
      [usage("opus", 150, 25, 0.7), usage("sonnet", 40, 8, 0.03)],
      [usage("opus", 50, 5, 0.2), usage("sonnet", 40, 8, 0.03)],
    ],
    [
      "1つの数だけが減ったときも、そのモデルは振り出しに戻ったものとして扱う",
      [usage("opus", 100, 500, 2)],
      [usage("opus", 300, 40, 0.9)],
      [usage("opus", 300, 40, 0.9)],
    ],
    [
      "累計から消えたモデルは増分に出ない",
      [usage("opus", 100, 20, 0.5), usage("sonnet", 40, 8, 0.03)],
      [usage("opus", 110, 22, 0.55)],
      [usage("opus", 10, 2, 0.05)],
    ],
  ])("%s", (_name, previous, current, expected) => {
    const { written, log } = recordingLog()
    const recorder = createTokenUsageRecorder(log)
    recorder.append(previous, 0, STARTED_STATE)
    const writtenBefore = written.length
    recorder.append(current, 1, STARTED_STATE)

    expect(written.slice(writtenBefore).flatMap((entry) => entry.models)).toEqual(expected)
  })
})

describe("createTokenUsageRecorder の代をまたぐ基準", () => {
  /** 代ごとに作り直した作り手が、同じ入れ物を共有する。続きで起こした代は `resumedSessionId` にそのIDを渡す。 */
  function generations() {
    const { written, log } = recordingLog()
    const baselines = createTokenUsageBaselines()
    return {
      models: () => written.map((entry) => entry.models),
      start: (resumedSessionId?: string) =>
        createTokenUsageRecorder(log, {
          baselines,
          ...(resumedSessionId === undefined ? {} : { resumedSessionId }),
        }),
    }
  }

  it("新規のセッションの最初のターンは累計をそのまま書き、同じプロセスで続きから起こした代の最初のターンは今回ぶんの増分だけを書く", () => {
    const { models, start } = generations()
    start().append([usage("opus", 100, 20, 0.5)], 0, STARTED_STATE)
    start("fictional-session").append([usage("opus", 160, 25, 0.8)], 1, STARTED_STATE)

    expect(models()).toEqual([[usage("opus", 100, 20, 0.5)], [usage("opus", 60, 5, 0.3)]])
  })

  it("基準の無いまま続きで起こした代の最初のターンは行を書かず、2回目から差を書く", () => {
    const { models, start } = generations()
    const recorder = start("fictional-session")
    recorder.append([usage("opus", 900, 300, 4)], 0, STARTED_STATE)
    expect(models()).toEqual([])

    recorder.append([usage("opus", 950, 310, 4.2)], 1, STARTED_STATE)

    expect(models()).toEqual([[usage("opus", 50, 10, 0.2)]])
  })

  it("続きの指定のIDと違うセッションの最初のターンは、累計をそのまま書く", () => {
    const { models, start } = generations()
    start("another-session").append([usage("opus", 100, 20, 0.5)], 0, STARTED_STATE)

    expect(models()).toEqual([[usage("opus", 100, 20, 0.5)]])
  })
})

// ここから下はターンの中の内訳。イベントには会話の文面が乗るが、畳んだ結果には長さしか
// 残らないことを固定する（docs/coding-standards.md「会話内容の扱い」）。フィクスチャの文面は
// すべて手で書いた架空のもの。
function toolStarted(toolUseId: string, name: string, parentToolUseId?: string): SessionEvent {
  return {
    kind: "tool-started",
    toolUseId: checkedToolUseId(toolUseId),
    name,
    input: { 架空の引数: "架空の値" },
    parentToolUseId: checkedOptionalToolUseId(parentToolUseId),
  }
}

function toolFinished(toolUseId: string, content: string, isError = false): SessionEvent {
  return { kind: "tool-finished", toolUseId: checkedToolUseId(toolUseId), content, isError }
}

function stepUsage(
  messageId: string,
  scope: TurnUsageScope,
  input: number,
  output: number,
): SessionEvent {
  return {
    kind: "step-usage",
    messageId,
    scope,
    usage: {
      inputTokens: input,
      outputTokens: output,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
    },
  }
}

/** 1ターンぶんのイベントを登録してから、そのターンの消費を記録へ1行渡し、渡った行を返す。 */
function writtenRowOf(events: readonly SessionEvent[]): TokenUsageEntry {
  const { written, log } = recordingLog()
  const recorder = createTokenUsageRecorder(log)
  for (const event of events) {
    recorder.tally(event, 0)
  }
  recorder.append([usage("opus", 1, 1, 0.01)], 0, STARTED_STATE)
  const [row] = written
  if (row === undefined) {
    throw new Error("記録へ1行も渡っていない")
  }
  return row
}

describe("createTokenUsageRecorder の内訳", () => {
  it("同じ名前のツールを1つに畳み、呼び出し回数と結果の長さの合計を数える", () => {
    const { breakdown } = writtenRowOf([
      toolStarted("t-1", "Bash"),
      toolFinished("t-1", "12345"),
      toolStarted("t-2", "Bash"),
      toolFinished("t-2", "123"),
      toolStarted("t-3", "Read"),
      toolFinished("t-3", "1"),
    ])

    expect(breakdown.main.tools).toEqual([
      { name: "Bash", calls: 2, resultBytes: 8 },
      { name: "Read", calls: 1, resultBytes: 1 },
    ])
    expect(breakdown.subagent.tools).toEqual([])
  })

  it("結果の長さは UTF-8 のバイト数で数える（文字数ではない）", () => {
    const { breakdown } = writtenRowOf([toolStarted("t-1", "Read"), toolFinished("t-1", "あいう")])

    expect(breakdown.main.tools).toEqual([{ name: "Read", calls: 1, resultBytes: 9 }])
  })

  it("結果の長さの大きい順に並べる（同じなら名前順）", () => {
    const { breakdown } = writtenRowOf([
      toolStarted("t-1", "Read"),
      toolFinished("t-1", "1"),
      toolStarted("t-2", "Bash"),
      toolFinished("t-2", "123456"),
      toolStarted("t-3", "Edit"),
      toolFinished("t-3", "1"),
    ])

    expect(breakdown.main.tools.map((tool) => tool.name)).toEqual(["Bash", "Edit", "Read"])
  })

  it("結果が返らなかった呼び出しも回数には数える（長さは 0）", () => {
    const { breakdown } = writtenRowOf([toolStarted("t-1", "Bash")])

    expect(breakdown.main.tools).toEqual([{ name: "Bash", calls: 1, resultBytes: 0 }])
  })

  it("サブエージェントの中のツールは別立てで数える（メインに混ぜない）", () => {
    const { breakdown } = writtenRowOf([
      toolStarted("t-1", "Agent"),
      toolStarted("t-2", "Grep", "t-1"),
      toolFinished("t-2", "1234"),
      toolStarted("t-3", "Read", "t-1"),
      toolFinished("t-3", "12"),
      toolFinished("t-1", "123456"),
    ])

    expect(breakdown.main.tools).toEqual([{ name: "Agent", calls: 1, resultBytes: 6 }])
    expect(breakdown.subagent.tools).toEqual([
      { name: "Grep", calls: 1, resultBytes: 4 },
      { name: "Read", calls: 1, resultBytes: 2 },
    ])
  })

  // 同じ `message.id` の `assistant` が何度も届く（返答が流れている間。最初の1つは
  // `output_tokens` が 1〜3 になる）ので、最後に届いたものだけを数える。
  it("同じ message.id のステップは最後の usage だけを数え、持ち場ごとにステップ数と usage を足す", () => {
    const { breakdown } = writtenRowOf([
      stepUsage("msg-1", "main", 43_145, 1),
      stepUsage("msg-1", "main", 43_145, 791),
      stepUsage("msg-1", "main", 43_145, 13_371),
      stepUsage("msg-2", "main", 150, 30),
      stepUsage("msg-3", "subagent", 55_431, 400),
    ])

    expect(breakdown.main.steps).toBe(2)
    expect(breakdown.main.tokens.inputTokens).toBe(43_295)
    expect(breakdown.main.tokens.outputTokens).toBe(13_401)
    expect(breakdown.subagent.steps).toBe(1)
    expect(breakdown.subagent.tokens.inputTokens).toBe(55_431)
  })

  it("本文・セリフ・依頼の文面は内訳に登録しない（ツールの呼び出しと usage だけを見る）", () => {
    const { breakdown } = writtenRowOf([
      requestEvent("架空の依頼の文面"),
      { kind: "utterance", text: "架空の本文" },
      { kind: "speech", text: "架空のセリフ", expression: "default" },
      { kind: "turn-finished", outcome: { kind: "completed" } },
    ])

    expect(breakdown.main.tools).toEqual([])
    expect(breakdown.main.steps).toBe(0)
    expect(breakdown.subagent.tools).toEqual([])
    expect(breakdown.subagent.steps).toBe(0)
  })

  // この検査がいちばん重要（docs/coding-standards.md「会話内容の扱い」）。記録へ渡る行に、
  // ツールの引数と結果の文面が1文字も残らない。
  it("ツールの引数と結果の文面は、記録へ渡る行に残らない", () => {
    const secrets = ["架空のツールの引数", "架空のツールの結果", "架空の値"]
    const row = writtenRowOf([
      toolStarted("t-1", "Bash"),
      toolFinished("t-1", `${secrets[1] ?? ""}${secrets[0] ?? ""}`),
    ])

    const written = JSON.stringify(row)
    for (const secret of secrets) {
      expect(written).not.toContain(secret)
    }
    // 長さだけは残る（54 バイト = 架空の文面2つ・18文字ぶんの UTF-8 バイト数）。
    expect(row.breakdown.main.tools).toEqual([{ name: "Bash", calls: 1, resultBytes: 54 }])
  })
})

/** 本番と同じく、駆動が出したイベントを `SpeechReview.pass` に通した並びにする。 */
function speechPassed(driven: readonly SessionEvent[]): readonly SessionEvent[] {
  const review = createSpeechReview(
    {
      hasNews: () => true,
      position: () => 0,
      markDrawn: () => {},
      backgroundRunning: () => false,
    },
    () => NO_DELEGATED_RANGE,
    () => [],
  )
  return driven.flatMap(review.pass)
}

const speech: SpeechEvent = { kind: "speech", text: "架空のセリフ", expression: "default" }

function speakCalled(toolUseId: string): SessionEvent {
  return { kind: "speak-called", toolUseId: checkedToolUseId(toolUseId), speech }
}

describe("createTokenUsageRecorder の speak だけの応答の数", () => {
  it.each<[string, readonly SessionEvent[], number]>([
    [
      "speak だけのメッセージを数え、別のツールと並べたメッセージ・差し戻されたメッセージは数えない",
      [
        speakCalled("s-1"),
        stepUsage("m-1", "main", 1, 1),
        toolFinished("s-1", "ok"),
        speakCalled("s-2"),
        toolStarted("t-2", "Bash"),
        stepUsage("m-2", "main", 1, 1),
        toolFinished("s-2", "ok"),
        toolFinished("t-2", "ok"),
        speakCalled("s-3"),
        stepUsage("m-3", "main", 1, 1),
        toolFinished("s-3", "差し戻し", true),
      ],
      1,
    ],
    [
      "同じメッセージに speak が2つ並んでいても1つに数え、委譲先のツールは並んだものに数えない",
      [
        speakCalled("s-1"),
        speakCalled("s-2"),
        toolStarted("t-sub", "Read", "agent-1"),
        stepUsage("m-sub", "subagent", 1, 1),
        stepUsage("m-1", "main", 1, 1),
        toolFinished("s-1", "ok"),
        toolFinished("s-2", "ok"),
      ],
      1,
    ],
    [
      "同じ messageId の返答が分かれて届いても、ツールの呼び出しがあればそのメッセージは数えない",
      [
        speakCalled("s-1"),
        stepUsage("m-1", "main", 1, 1),
        toolStarted("t-1", "Bash"),
        stepUsage("m-1", "main", 1, 1),
        toolFinished("s-1", "ok"),
        toolFinished("t-1", "ok"),
      ],
      0,
    ],
    ["speak の無いターンは 0 を書く", [stepUsage("m-1", "main", 1, 1)], 0],
  ])("%s", (_name, driven, expected) => {
    expect(writtenRowOf(speechPassed(driven)).speakOnlySteps).toBe(expected)
  })
})

describe("createTokenUsageRecorder の進みの差し込みの印", () => {
  const nudged: SessionEvent = { kind: "progress-nudged" }
  const mainSpeakCalled = speakCalled("s-1")
  const mainSpeakFinished = toolFinished("s-1", "ok")
  const mainSpeakRejected = toolFinished("s-1", "差し戻し", true)
  const turnFinished: SessionEvent = { kind: "turn-finished", outcome: { kind: "completed" } }

  it.each([
    ["差し込みも speak も無いターン", [], undefined],
    [
      "差し込みの前に描かれたメインの speak",
      [mainSpeakCalled, mainSpeakFinished, nudged],
      "silent",
    ],
    ["差し込みの無いターンのメインの speak", [mainSpeakCalled, mainSpeakFinished], undefined],
    [
      "差し込み後にメインの speak が描かれた",
      [nudged, mainSpeakCalled, mainSpeakFinished],
      "spoke",
    ],
    ["差し込み後に speak が出なかった", [nudged], "silent"],
    ["差し込み後に委譲先の speech だけが来た", [nudged, speech], "silent"],
    [
      "差し込み後のメインの speak が差し戻された",
      [nudged, mainSpeakCalled, mainSpeakRejected],
      "silent",
    ],
    [
      "差し込み後のメインの speak が結果の無いままターンが終わった（預かりの speak は描かれる）",
      [nudged, mainSpeakCalled, turnFinished],
      "spoke",
    ],
  ] satisfies readonly [string, readonly SessionEvent[], "spoke" | "silent" | undefined][])(
    "%s: 印は %s",
    (_name, driven, expected) => {
      expect(writtenRowOf(speechPassed(driven)).progressNudge).toBe(expected)
    },
  )

  it("印とターンを開いた最初のイベントの時刻（openTaskSince）はターンの終わりに捨て、次のターンへ持ち越さない", () => {
    const { written, log } = recordingLog()
    const recorder = createTokenUsageRecorder(log)
    recorder.tally({ kind: "turn-resumed" }, 500)
    recorder.tally({ kind: "turn-started" }, 600)
    recorder.tally(nudged, 650)
    recorder.append([usage("opus", 1, 1, 0.01)], 700, STARTED_STATE)
    recorder.finishTurn()
    recorder.append([usage("opus", 2, 2, 0.02)], 800, STARTED_STATE)

    expect(
      written.map(({ progressNudge, openTaskSince }) => ({ progressNudge, openTaskSince })),
    ).toEqual([
      { progressNudge: "silent", openTaskSince: 500 },
      { progressNudge: undefined, openTaskSince: undefined },
    ])
  })
})
