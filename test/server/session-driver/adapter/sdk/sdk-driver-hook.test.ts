import { describe, expect, it } from "vitest"

import { createReportGate } from "../../../../../src/server/report/core/prompt/report-tool.ts"
import { driverHooks } from "../../../../../src/server/session-driver/adapter/sdk/sdk-driver-hook.ts"
import { createCallReview } from "../../../../../src/server/session-driver/core/call-review.ts"
import { createDenialGrants } from "../../../../../src/server/session-driver/core/denial-grant.ts"
import { createExternalToolMark } from "../../../../../src/server/session-driver/core/external-tool-mark.ts"
import { createPendingAnswerQueue } from "../../../../../src/server/session-driver/core/pending-answer.ts"
import { createToolHookClock } from "../../../../../src/server/session-driver/core/tool-hook-clock.ts"
import { sessionDriverOptions } from "../../../../fixture/session-driver-option.ts"

/** 組み立ての形。事象の名前と、matcher の個数。 */
function shapeOf(mountWorkflowPlugin: boolean) {
  const callReview = createCallReview(() => [])
  const denials = createDenialGrants({
    onEvent: () => {},
    sendNotice: () => "架空の知らせ",
    unrequestedAtTurnEnd: "drop",
  })
  const queue = createPendingAnswerQueue({
    granted: denials.takeArmed,
    onChange: () => {},
    onRefused: () => {},
    onAnswered: () => {},
  })
  const hooks = driverHooks({
    options: sessionDriverOptions({ mountWorkflowPlugin }),
    reportGate: createReportGate(callReview.nothingNewRejected, callReview.backgroundRunning),
    callReview,
    externalToolMark: createExternalToolMark(),
    toolHookClock: createToolHookClock(() => 0),
    denials,
    ask: queue.ask,
    takePresentScene: () => Promise.resolve(""),
    failedWithoutError: () => {},
  })
  return Object.fromEntries(
    Object.entries(hooks).map(([event, matchers]) => [event, matchers.length]),
  )
}

describe("driverHooks の組み立ての形", () => {
  it("プラグインを載せないときは、問いの番人とラップの hook も自分で登録する", () => {
    expect(shapeOf(false)).toEqual({
      Stop: 1,
      PreToolUse: 11,
      PostToolUse: 1,
      PostToolUseFailure: 1,
      PermissionDenied: 1,
      UserPromptSubmit: 1,
      SubagentStart: 1,
      SubagentStop: 2,
    })
  })

  it("プラグインを載せるときは、プラグインが登録する分を重ねない", () => {
    expect(shapeOf(true)).toEqual({
      Stop: 1,
      PreToolUse: 10,
      PostToolUse: 1,
      PostToolUseFailure: 1,
      PermissionDenied: 1,
      UserPromptSubmit: 1,
      SubagentStop: 1,
    })
  })
})
