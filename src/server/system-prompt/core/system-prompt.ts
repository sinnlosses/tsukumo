// claude に渡す `systemPrompt` の append を組み立てる。
// 人格・tsukumo 側の規約・記憶が、どのモードのときに、どの順で入るかは、このファイルだけを読めば分かる（並べ方を他のファイルへ散らさない）。
//
// 文面そのものは持たない。
// 規約の文面は各定数が、記憶の読み戻しは `takeChatMemoryPromptParts` / `workMemoryPromptParts` が持ち、ここが決めるのはどれを・どの順で並べるかだけ。
//
// 人格（`persona.md` の全文）は文字列で受け取り、パックの型も fs も知らない。

import type { ReportBodyForm } from "../../../shared/session/session-default.ts"
import {
  type ChatMemorySources,
  type ReadRecent,
  takeChatMemoryPromptParts,
  type WorkMemorySources,
  workMemoryPromptParts,
} from "../../chat/core/archive/chat-memory-prompt.ts"
import { CHAT_MANNER_PROMPT } from "../../chat/core/chat-manner.ts"
import { CHAT_MEMORY_BUDGET } from "../../chat/core/memory/chat-memory-budget.ts"
import type { ChatSummary } from "../../core/chat-memory.ts"
import { QUESTION_NOTATION_PROMPT } from "../../question/core/question-notation.ts"
import { REPORT_NOTATION_PROMPT } from "../../report/core/prompt/report-notation.ts"
import { SLIDES_REPORT_NOTATION_PROMPT } from "../../report/core/prompt/slide-prompt.ts"
import type { SessionMode, SessionStart } from "../../session-driver/core/session-driver.ts"
import { WORK_PLAN_PROMPT } from "../../work-plan/core/work-plan-tool.ts"
import { DENIAL_MANNER_PROMPT } from "./denial-manner.ts"
import { SPEECH_CADENCE_PROMPT } from "./speech-cadence.ts"
import { VOCABULARY_RULE_PROMPT } from "./vocabulary-rule.ts"

/** {@link takeSystemPromptAppend} に渡すもの。 */
export type SystemPromptSeed = {
  /**
   * 人格（`persona.md` の全文）。無いパックは空文字列で渡す。
   * 空の節は並びから落ちるだけなので、そのパックは tsukumo 側の規約だけで起動する。
   */
  readonly persona: string
  /** 立ち絵と背景のパスの節（`appearancePromptPart`）。絵が無いパックは空文字列で、並びから落ちる。 */
  readonly appearance: string
  /** 仕事か雑談か。記憶の口の形がモードで違うので、2つで1つの合併型にしてある。 */
  readonly mode: SystemPromptMode
}

/**
 * どのモードで起こすか。`kind` は `SessionMode` と同じ語で、こちらは `systemPrompt` を組むのに要るものだけを持つ（ツールの口は持たない）。
 */
export type SystemPromptMode =
  | {
      readonly kind: "work"
      /** 記憶（あらすじと逐語）の読み戻し口。載せる条件は持たない。 */
      readonly memory: WorkMemorySources
      readonly reportBodyForm: ReportBodyForm
    }
  | {
      readonly kind: "chat"
      /** 記憶（あらすじと逐語）の読み戻し口と条件。 */
      readonly memory: ChatMemorySources
    }

/**
 * 駆動の `SessionMode` を、`systemPrompt` を組むのに要る形（{@link SystemPromptMode}）へ変える。
 * ここがするのは記憶の口を束ねることと、読む量をモードで縛ることだけ。
 * 仕事のときは印を持たないので、あらすじは読む口（`readChatSummary`）だけを渡す。
 */
export function toSystemPromptMode(
  mode: SessionMode,
  readRecent: ReadRecent,
  readChatSummary: ChatSummary["read"],
  start: SessionStart,
): SystemPromptMode {
  if (mode.kind === "work") {
    return {
      kind: "work",
      memory: {
        chatSummary: { read: readChatSummary },
        readRecent,
        readbackLimits: { recentBytes: CHAT_MEMORY_BUDGET.workRecentBytes },
      },
      reportBodyForm: mode.reportBodyForm,
    }
  }

  return {
    kind: "chat",
    memory: {
      resumed: start.kind === "resume",
      chatSummary: mode.chatSummary,
      readRecent,
      readbackLimits: { recentBytes: CHAT_MEMORY_BUDGET.recentBytes },
    },
  }
}

/** 常設の規約。仕事モードで人格と姿の節のあとに、この順で毎回載る。 */
export const WORK_RULE_PROMPTS = [
  SPEECH_CADENCE_PROMPT,
  WORK_PLAN_PROMPT,
  REPORT_NOTATION_PROMPT,
  QUESTION_NOTATION_PROMPT,
  VOCABULARY_RULE_PROMPT,
  DENIAL_MANNER_PROMPT,
] as const satisfies readonly string[]

/** 本文の組み方ごとの常設の規約。`slides` は記法だけをスライドの記法に替え、ほかは同じ並び。 */
const WORK_RULE_PROMPTS_OF = {
  sections: WORK_RULE_PROMPTS,
  slides: WORK_RULE_PROMPTS.map((prompt) =>
    prompt === REPORT_NOTATION_PROMPT ? SLIDES_REPORT_NOTATION_PROMPT : prompt,
  ),
} as const satisfies Record<ReportBodyForm, readonly string[]>

/**
 * `systemPrompt` の append を組み立てる。人格 → 姿の絵のパス → tsukumo 側の規約 → 記憶の順で、空の節は落として `\n\n` でつなぐ。
 * 規約（機械的な決まりごと）を人格の後ろに置くのは、人格の文章に埋もれさせないため。
 *
 * 並びはモードで入れ替わる:
 *
 * | 場面                     | 節の並び                                                                              |
 * | ------------------------ | -------------------------------------------------------------------------------------- |
 * | 仕事                     | 人格 → セリフの間合い → ワークプラン → レポートの記法 → 質問の書き方 → 語彙の規則 → 拒否のあとの振る舞い → あらすじ → 直近の会話 |
 * | 雑談（記憶が載るとき）   | 人格 → 雑談の作法 → あらすじ → 直近の会話                                             |
 * | 雑談（続きから・渡し済） | 人格 → 雑談の作法                                                                     |
 *
 * 雑談のときは仕事の2つと入れ替える（並べない。理由は `CHAT_MANNER_PROMPT` の冒頭）。
 *
 * 名前が `take` で始まるのは、返すだけでなく写しの印を書き換えるから（雑談で記憶を載せたとき、印が「渡し済み」に戻る）。
 */
export function takeSystemPromptAppend(seed: SystemPromptSeed): string {
  return [seed.persona, seed.appearance, ...modeParts(seed.mode)]
    .filter((part) => part.trim() !== "")
    .join("\n\n")
}

/**
 * そのモードで載る、人格より後ろの節（並び順のまま append に載る）。
 * 雑談の記憶を載せるかどうかの判断は {@link takeChatMemoryPromptParts} が閉じているので、ここはモードの分岐だけを持つ。
 */
function modeParts(mode: SystemPromptMode): readonly string[] {
  if (mode.kind === "work") {
    return [...WORK_RULE_PROMPTS_OF[mode.reportBodyForm], ...workMemoryPromptParts(mode.memory)]
  }
  return [CHAT_MANNER_PROMPT, ...takeChatMemoryPromptParts(mode.memory)]
}
