// セリフを受け取る `speak` ツールと、セリフの引数の形。

import { tool } from "@anthropic-ai/claude-agent-sdk"

import {
  type ExpressionChoice,
  expressionGuideForSpeak,
  expressionNames,
} from "../../../../shared/character-pack/expression-choice.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import { SPEAK_TOOL_NAME } from "../../../core/tsukumo-tool-name.ts"
import type { CallReview } from "../../core/call-review.ts"
import { speakInputShape } from "../../core/message/speak-input.ts"
import type { SessionMode } from "../../core/session-driver.ts"
import type { SpeechVerdict } from "../../core/speech-review.ts"
import { toolUseIdOfCall } from "./sdk-tool-use-id.ts"

/** モデルに見せる `speak` ツールの説明。セリフと本文の境目はここだけで説明する。 */
const SPEAK_TOOL_DESCRIPTION =
  "キャラクターがユーザーに向けて話す。掛け声・呼びかけ・リアクション・感想はこのツールで言う。" +
  "`report` を呼ぶターンの締めの一言はここではなく `report` の closing に入れる。" +
  "手順・コード・表・判断とその理由は本文に書き、ここには入れない。" +
  "委譲先のフェーズを番号で言うセリフでは、その番号を `phase` で申告する。" +
  "仕事のときは、直前に描いたセリフのあと新しい依頼・ツールの結果・バックグラウンドタスクの完了が届いていない呼び出し（同じ応答に並べたツールの結果は次のセリフの分）を差し戻す。" +
  "わかりにくい語・欄の名前・日本語でない漢字を含むセリフも差し戻す。差し戻したセリフは画面に出ない。"

/** モデルに見せる `speak` の `phase` 引数の説明。 */
const SPEAK_PHASE_DESCRIPTION =
  "セリフが委譲先のフェーズを番号で言うとき（「フェーズ2が返った」など）、その番号（1から委譲先のフェーズの数まで。`phase_result` の `phase` と同じ数え方）。" +
  "委譲の範囲があるあいだ、範囲の外の番号は差し戻される。" +
  "番号で言わないセリフと、計画・レビューのような範囲の外のフェーズ（名前で言う）では省略する"

/**
 * セリフを受け取るツール。差し戻すかは仕事のときだけ `CallReview` が決める。
 * レーンの委譲先の呼び出しは SDK のストリームに流れないので、その声だけは handler が `lane-speech` として流す。
 */
export function speakTool(
  expressions: readonly ExpressionChoice[],
  mode: SessionMode,
  review: CallReview,
  onEvent: (event: SessionEvent) => void,
) {
  return tool(
    SPEAK_TOOL_NAME,
    SPEAK_TOOL_DESCRIPTION,
    {
      ...speechShape(expressions),
      phase: speakInputShape(expressionNames(expressions)).phase.describe(SPEAK_PHASE_DESCRIPTION),
    },
    async ({ phase, text, expression }, extra) => {
      const verdict =
        mode.kind === "work"
          ? review.judgeSpeech({ text, phase }, toolUseIdOfCall(extra))
          : ACCEPTED_SPEECH
      if (verdict.kind === "rejected") {
        return { content: [{ type: "text" as const, text: verdict.text }], isError: true }
      }
      if (verdict.kind === "accepted-in-lane") {
        onEvent({ kind: "lane-speech", lane: verdict.lane, text, expression })
      }
      return { content: [{ type: "text" as const, text: "ok" }] }
    },
    { alwaysLoad: true },
  )
}

const ACCEPTED_SPEECH = { kind: "accepted" } as const satisfies SpeechVerdict

/** セリフの引数の形（`speak` と `report` の `closing`・`waitingLine` で同じ）。 */
export function speechShape(expressions: readonly ExpressionChoice[]) {
  const shape = speakInputShape(expressionNames(expressions))
  return {
    text: shape.text.describe("セリフ。1〜2文の短い一言"),
    expression: shape.expression.describe(expressionGuideForSpeak(expressions)),
  }
}
