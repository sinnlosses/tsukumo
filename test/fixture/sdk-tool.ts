import type { McpSdkServerConfigWithInstance } from "@anthropic-ai/claude-agent-sdk"

import {
  tsukumoServer,
  type TsukumoServerPorts,
} from "../../src/server/session-driver/adapter/sdk/sdk-tool.ts"
import {
  type CallReview,
  createCallReview,
} from "../../src/server/session-driver/core/call-review.ts"
import type { PresentSceneSource } from "../../src/server/session-driver/core/present-scene-keeper.ts"
import type { SessionMode } from "../../src/server/session-driver/core/session-driver.ts"
import type { QuestionBrief } from "../../src/shared/session-driver/question-brief.ts"
import type { SessionEvent } from "../../src/shared/session/session-event.ts"
import { fixedChatSummary } from "./chat.ts"

export const TOOL_EXPRESSIONS = [{ name: "default", role: "通常", label: "通常" }] as const
export const FAKE_CWD = "/tmp/tsukumo-架空のcwd"

/** いまの様子の、何も読めない架空の口（時は 0・依頼の時刻は空・数は unknown・札は none）。 */
export const FAKE_PRESENT_SCENE_SOURCE: PresentSceneSource = {
  localHourAt: () => 0,
  earlierTimes: () => Promise.resolve({ requestTimes: [], asideTimes: [] }),
  doneToday: () => Promise.resolve({ kind: "unknown" }),
  nextTask: () => ({ kind: "none" }),
  draftBacklog: () => ({ kind: "unknown" }),
  estimateFit: () => ({}),
}

export const WORK_MODE: Extract<SessionMode, { readonly kind: "work" }> = {
  kind: "work",
  figurePreference: "chart",
  reportBodyForm: "sections",
  presentSceneSource: FAKE_PRESENT_SCENE_SOURCE,
}

export const CHAT_MODE: SessionMode = {
  kind: "chat",
  personaMemory: { remember: () => "written", forget: () => "erased", finishTurn: () => {} },
  chatSummary: fixedChatSummary(undefined),
}

/** `report` に渡す締めのセリフ（架空）。 */
export const CLOSING = { text: "架空の締めの一言", expression: "default" }

/** `report` に渡す待ちの一言とセッションの要約（架空）。どちらも組んだ値に欠かせない。 */
export const WAITING_LINE = { text: "架空の待ちの一言", expression: "default" }
export const SESSION_SUMMARY = "架空の要約"
export const TURN_TITLE = "架空の題"
export const REMAINING = "架空の残り"

/** `report` に渡す図の欄。旧い形の、理由つきの `none`。 */
export const FIGURE = { kind: "none", reason: "short-answer" }

/**
 * 仕事のサーバ。handler が流したイベントは `events` に登録する。
 * `report` が受け取った題は `titles` に、`question_brief` が預けた添え書きは `heldBriefs` に登録する。
 */
export function workServer(
  events: SessionEvent[] = [],
  titles: string[] = [],
  callReview: CallReview = createCallReview(),
  heldBriefs: (readonly QuestionBrief[])[] = [],
  mode: SessionMode = WORK_MODE,
): McpSdkServerConfigWithInstance {
  return toolServer({
    mode,
    callReview,
    onReportTitle: (title) => {
      titles.push(title)
    },
    onEvent: (event) => {
      events.push(event)
    },
    holdBrief: (briefs) => {
      heldBriefs.push(briefs)
    },
  })
}

/** 渡さなかった欄を既定（仕事のモード・新しい `CallReview`・架空の cwd・何もしない口・覚えるのは許し、お願いは出さない）で埋めたサーバ。 */
export function toolServer(
  given: Partial<TsukumoServerPorts> = {},
): McpSdkServerConfigWithInstance {
  return tsukumoServer({
    expressions: TOOL_EXPRESSIONS,
    mode: WORK_MODE,
    callReview: createCallReview(),
    onReportTitle: () => {},
    cwd: FAKE_CWD,
    onEvent: () => {},
    holdBrief: () => {},
    allowsRemember: () => true,
    requestPermission: () => false,
    ...given,
  })
}
