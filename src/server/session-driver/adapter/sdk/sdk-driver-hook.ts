// 駆動が `query()` へ渡す `hooks` の組み立て。事象ごとの hook を1つの表に集め、外から包む。

import type { HookCallbackMatcher, HookEvent } from "@anthropic-ai/claude-agent-sdk"

import type { ReportGate } from "../../../report/core/prompt/report-tool.ts"
import type { CallReview } from "../../core/call-review.ts"
import type { DenialGrants } from "../../core/denial-grant.ts"
import type { ExternalToolMark } from "../../core/external-tool-mark.ts"
import type { PendingAnswerQueue } from "../../core/pending-answer.ts"
import type { PresentSceneKeeper } from "../../core/present-scene-keeper.ts"
import type { SessionDriverOptions, SessionFailurePlace } from "../../core/session-driver.ts"
import type { ToolHookClock } from "../../core/tool-hook-clock.ts"
import { createRtkRewrite } from "./rtk-rewrite.ts"
import { withAskAnswer } from "./sdk-ask-answer-hook.ts"
import { askGuardHook, runAskGuard, withAskGuard } from "./sdk-ask-guard.ts"
import { handbackNoteHooks } from "./sdk-handback-note-hook.ts"
import { implementerStopHooks } from "./sdk-implementer-stop-hook.ts"
import { runLapHook, withLapHook } from "./sdk-lap-hook.ts"
import { permissionDeniedHooks } from "./sdk-permission-denied-hook.ts"
import { postToolUseHooks } from "./sdk-post-tool-use-hook.ts"
import { preToolUseHooks } from "./sdk-pre-tool-use-hook.ts"
import { stopHooks } from "./sdk-stop-hook.ts"

type DriverHooksPorts = {
  readonly options: Pick<
    SessionDriverOptions,
    "mode" | "onEvent" | "diagnose" | "workflowTw" | "mountWorkflowPlugin"
  >
  readonly reportGate: ReportGate
  readonly callReview: CallReview
  readonly externalToolMark: ExternalToolMark
  readonly toolHookClock: ToolHookClock
  readonly denials: Pick<DenialGrants, "review" | "deny">
  readonly ask: PendingAnswerQueue["ask"]
  readonly takePresentScene: PresentSceneKeeper["take"]
  readonly failedWithoutError: (place: SessionFailurePlace) => void
}

/**
 * `query()` の `options.hooks` を組む。
 * 包みは外から `withLapHook`・`withAskAnswer`・`withAskGuard` の順。
 */
export function driverHooks({
  options,
  reportGate,
  callReview,
  externalToolMark,
  toolHookClock,
  denials,
  ask,
  takePresentScene,
  failedWithoutError,
}: DriverHooksPorts): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  return withLapHook(
    withAskAnswer(
      withAskGuard(
        {
          ...stopHooks({
            mode: options.mode,
            gate: reportGate,
            onEvent: options.onEvent,
            onGateBlock: () => {
              options.diagnose({ flow: "report-gate-block" })
            },
          }),
          ...preToolUseHooks({
            gateRaised: callReview.gateRaised,
            bandPosition: callReview.bandPosition,
            gateLaneTaskIds: callReview.gateLaneTaskIds,
            externalToolMark,
            rewriteBash: createRtkRewrite(),
            ...(options.mode.kind === "work" ? { planMissing: callReview.planMissing } : {}),
            hookClock: toolHookClock,
            onEvent: options.onEvent,
            latestPlan: callReview.latestPlan,
            workflowAgentPhase: callReview.workflowAgentPhase,
            routePhaseResult: callReview.routePhaseResult,
            holdLaneCall: callReview.holdLaneCall,
            holdLaunch: callReview.holdLaunch,
            runningLaneTaskIds: callReview.runningLaneTaskIds,
            reviewByGrant: denials.review,
          }),
          ...postToolUseHooks({
            onEvent: options.onEvent,
            externalToolMark,
            hookClock: toolHookClock,
            diagnose: options.diagnose,
          }),
          ...permissionDeniedHooks(denials.deny),
          ...implementerStopHooks(
            callReview,
            () => {
              failedWithoutError("implementer-stop-unreported")
            },
            options.onEvent,
          ),
          ...handbackNoteHooks(
            callReview,
            () => {
              failedWithoutError("handback-head-mismatch")
            },
            takePresentScene,
          ),
        },
        options.mountWorkflowPlugin,
        (stdin) => runAskGuard(options.workflowTw, stdin),
        failedWithoutError,
      ),
      options.mountWorkflowPlugin
        ? [askGuardHook((stdin) => runAskGuard(options.workflowTw, stdin), failedWithoutError)]
        : [],
      ask,
    ),
    options.mountWorkflowPlugin,
    (stdin) => runLapHook(options.workflowTw, stdin),
    failedWithoutError,
  )
}
