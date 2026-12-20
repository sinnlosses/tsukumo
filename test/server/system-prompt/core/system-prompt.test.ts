import { describe, expect, it } from "vitest"

import type { ChatArchiveRecentEntry } from "../../../../src/server/chat/core/archive/chat-archive-port.ts"
import {
  type ReadRecent,
  takeChatMemoryPromptParts,
  workMemoryPromptParts,
} from "../../../../src/server/chat/core/archive/chat-memory-prompt.ts"
import { CHAT_MANNER_PROMPT } from "../../../../src/server/chat/core/chat-manner.ts"
import { CHAT_MEMORY_BUDGET } from "../../../../src/server/chat/core/memory/chat-memory-budget.ts"
import type { ChatSummary } from "../../../../src/server/core/chat-memory.ts"
import { QUESTION_NOTATION_PROMPT } from "../../../../src/server/question/core/question-notation.ts"
import { REPORT_NOTATION_PROMPT } from "../../../../src/server/report/core/prompt/report-notation.ts"
import { SLIDES_REPORT_NOTATION_PROMPT } from "../../../../src/server/report/core/prompt/slide-prompt.ts"
import type { SessionMode } from "../../../../src/server/session-driver/core/session-driver.ts"
import { DENIAL_MANNER_PROMPT } from "../../../../src/server/system-prompt/core/denial-manner.ts"
import { SPEECH_CADENCE_PROMPT } from "../../../../src/server/system-prompt/core/speech-cadence.ts"
import {
  type SystemPromptMode,
  takeSystemPromptAppend,
  toSystemPromptMode,
} from "../../../../src/server/system-prompt/core/system-prompt.ts"
import { VOCABULARY_RULE_PROMPT } from "../../../../src/server/system-prompt/core/vocabulary-rule.ts"
import { WORK_PLAN_PROMPT } from "../../../../src/server/work-plan/core/work-plan-tool.ts"
import type { ReportBodyForm } from "../../../../src/shared/session/session-default.ts"
import { fixedChatSummary, inMemoryChatSummary } from "../../../fixture/chat.ts"
import { FAKE_PRESENT_SCENE_SOURCE } from "../../../fixture/sdk-tool.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"

// `systemPrompt` に何が・どの順で載るかを、3通り（仕事・雑談・続きから始めるとき）で固定する
// （docs/architecture/character-pack.md「append に入る節の並び」）。本物の駆動を起こして確かめることはできない（`systemPrompt` は
// セッションを起こすときに固定され、あとから覗けない）ので、組み立ての側を見る。
//
// 文面そのものは写さない。 節の中身の正典は `REPORT_NOTATION_PROMPT` / `SPEECH_CADENCE_PROMPT` /
// `CHAT_MANNER_PROMPT` / `takeChatMemoryPromptParts` で、ここが見るのは並びとつなぎ方だけ。
// 期待値の見出しは定数から取り出す（文面を直してもここは二重にならない）。記憶の2節だけ
// 見出しを直に書く——前置きは `takeChatMemoryPromptParts` の外に出ておらず、ここで見たいのが
// 「どのモードで、どの順に載るか」の表そのものだから。

const PERSONA = "# 架空の精霊\n\n語尾に「なのじゃ」と付ける。"
const SUMMARY = "架空の精霊と読んだ本の話をした。"
const RECENT: readonly ChatArchiveRecentEntry[] = [
  { kind: "request", origin: { mode: "chat" }, text: "ただいま", date: "2026-09-21" },
  { kind: "speech", origin: { mode: "chat" }, text: "おかえりなのじゃ", date: "2026-09-21" },
]

/** 読み戻すと `RECENT` を返す口。 */
const READ_RECENT: ReadRecent = () => RECENT

const READ_NOTHING: ReadRecent = () => []

describe("takeSystemPromptAppend", () => {
  it("仕事のときは 人格 → セリフの間合い → ワークプラン → レポートの記法 → 質問の書き方 → 語彙の規則 → 拒否のあとの振る舞い の順でつながる", () => {
    const append = takeSystemPromptAppend({ persona: PERSONA, appearance: "", mode: workMode() })

    expect(append).toBe(
      `${PERSONA}\n\n${SPEECH_CADENCE_PROMPT}\n\n${WORK_PLAN_PROMPT}\n\n${REPORT_NOTATION_PROMPT}\n\n${QUESTION_NOTATION_PROMPT}\n\n${VOCABULARY_RULE_PROMPT}\n\n${DENIAL_MANNER_PROMPT}`,
    )
  })

  it("本文の組み方が slides なら、レポートの記法の位置にスライドの記法が載り、ほかの並びは同じ", () => {
    const append = takeSystemPromptAppend({
      persona: PERSONA,
      appearance: "",
      mode: workMode(undefined, undefined, "slides"),
    })

    expect(append).toBe(
      `${PERSONA}\n\n${SPEECH_CADENCE_PROMPT}\n\n${WORK_PLAN_PROMPT}\n\n${SLIDES_REPORT_NOTATION_PROMPT}\n\n${QUESTION_NOTATION_PROMPT}\n\n${VOCABULARY_RULE_PROMPT}\n\n${DENIAL_MANNER_PROMPT}`,
    )
  })

  it("仕事のときも記憶があれば、質問の書き方のあとに あらすじ → 直近の会話 が載る（雑談の作法は載らない）", () => {
    const summary = inMemoryChatSummary({ summary: SUMMARY, delivered: true })
    const expectedMemory = workMemoryPromptParts({
      chatSummary: summary,
      readRecent: READ_RECENT,
      readbackLimits: { recentBytes: CHAT_MEMORY_BUDGET.workRecentBytes },
    })

    const append = takeSystemPromptAppend({
      persona: PERSONA,
      appearance: "",
      mode: workMode(summary, READ_RECENT),
    })

    expect(expectedMemory).toHaveLength(2)
    expect(append).toBe(
      [
        PERSONA,
        SPEECH_CADENCE_PROMPT,
        WORK_PLAN_PROMPT,
        REPORT_NOTATION_PROMPT,
        QUESTION_NOTATION_PROMPT,
        VOCABULARY_RULE_PROMPT,
        DENIAL_MANNER_PROMPT,
        ...expectedMemory,
      ].join("\n\n"),
    )
    expect(summary.read()?.delivered).toBe(true)
  })

  it("雑談のときは 人格 → 雑談の作法 → 雑談の記憶 の順でつながる（仕事の2つは載らない）", () => {
    const summary = inMemoryChatSummary({ summary: SUMMARY, delivered: false })
    const expectedMemory = takeChatMemoryPromptParts({
      resumed: false,
      chatSummary: inMemoryChatSummary({ summary: SUMMARY, delivered: false }),
      readRecent: READ_RECENT,
      readbackLimits: { recentBytes: CHAT_MEMORY_BUDGET.recentBytes },
    })

    const append = takeSystemPromptAppend({
      persona: PERSONA,
      appearance: "",
      mode: chatMode(false, summary, READ_RECENT),
    })

    expect(append).toBe([PERSONA, CHAT_MANNER_PROMPT, ...expectedMemory].join("\n\n"))
  })

  it("続きから始めて写しが渡し済みなら、雑談の記憶は載らない（人格 → 雑談の作法 だけ）", () => {
    const summary = inMemoryChatSummary({ summary: SUMMARY, delivered: true })

    const append = takeSystemPromptAppend({
      persona: PERSONA,
      appearance: "",
      mode: chatMode(true, summary, READ_RECENT),
    })

    expect(append).toBe(`${PERSONA}\n\n${CHAT_MANNER_PROMPT}`)
  })

  it("姿の絵のパスの節は人格のすぐ後ろに、仕事にも雑談にも載る", () => {
    const appearance = "## 姿の節"
    const summary = inMemoryChatSummary({ summary: SUMMARY, delivered: true })

    const work = takeSystemPromptAppend({ persona: PERSONA, appearance, mode: workMode() })
    const chat = takeSystemPromptAppend({
      persona: PERSONA,
      appearance,
      mode: chatMode(true, summary, READ_RECENT),
    })

    expect(work.startsWith(`${PERSONA}\n\n${appearance}\n\n${SPEECH_CADENCE_PROMPT}`)).toBe(true)
    expect(chat).toBe(`${PERSONA}\n\n${appearance}\n\n${CHAT_MANNER_PROMPT}`)
  })

  it("人格が無いパック（空文字列）でも規約は載る（どのパックでも黙りっぱなしにしない）", () => {
    const append = takeSystemPromptAppend({ persona: "", appearance: "", mode: workMode() })

    expect(append).toBe(
      `${SPEECH_CADENCE_PROMPT}\n\n${WORK_PLAN_PROMPT}\n\n${REPORT_NOTATION_PROMPT}\n\n${QUESTION_NOTATION_PROMPT}\n\n${VOCABULARY_RULE_PROMPT}\n\n${DENIAL_MANNER_PROMPT}`,
    )
  })
})

describe("toSystemPromptMode", () => {
  it("読み戻す量は表（CHAT_MEMORY_BUDGET）から読む", () => {
    const chatSummary = inMemoryChatSummary({ summary: SUMMARY, delivered: false })
    const sessionMode: SessionMode = {
      kind: "chat",
      personaMemory: { remember: () => "written", forget: () => "erased", finishTurn: () => {} },
      chatSummary,
    }

    const mode = toSystemPromptMode(sessionMode, READ_RECENT, () => undefined, { kind: "new" })

    expect(mode).toEqual({
      kind: "chat",
      memory: {
        resumed: false,
        chatSummary,
        readRecent: READ_RECENT,
        readbackLimits: { recentBytes: CHAT_MEMORY_BUDGET.recentBytes },
      },
    })
  })

  it("仕事のときはあらすじを読む口だけを渡し、読む量は workRecentBytes", () => {
    const readChatSummary = (): undefined => undefined
    const sessionMode: SessionMode = {
      kind: "work",
      figurePreference: "chart",
      reportBodyForm: "sections",
      presentSceneSource: FAKE_PRESENT_SCENE_SOURCE,
    }

    const mode = toSystemPromptMode(sessionMode, READ_RECENT, readChatSummary, {
      kind: "resume",
      sessionId: checkedSessionId("fictional"),
    })

    expect(mode).toEqual({
      kind: "work",
      memory: {
        chatSummary: { read: readChatSummary },
        readRecent: READ_RECENT,
        readbackLimits: { recentBytes: CHAT_MEMORY_BUDGET.workRecentBytes },
      },
      reportBodyForm: "sections",
    })
  })
})

/** 仕事のモード（既定は記憶が空。読む量は本物の配線と同じ値）。 */
function workMode(
  chatSummary: Pick<ChatSummary, "read"> = fixedChatSummary(undefined),
  readRecent: ReadRecent = READ_NOTHING,
  reportBodyForm: ReportBodyForm = "sections",
): SystemPromptMode {
  return {
    kind: "work",
    memory: {
      chatSummary,
      readRecent,
      readbackLimits: { recentBytes: CHAT_MEMORY_BUDGET.workRecentBytes },
    },
    reportBodyForm,
  }
}

/** 雑談のモード（記憶の口は呼ぶたびに作る。読む量は本物の配線と同じ値）。 */
function chatMode(
  resumed: boolean,
  chatSummary: ChatSummary,
  readRecent: ReadRecent,
): SystemPromptMode {
  return {
    kind: "chat",
    memory: {
      resumed,
      chatSummary,
      readRecent,
      readbackLimits: { recentBytes: CHAT_MEMORY_BUDGET.recentBytes },
    },
  }
}
