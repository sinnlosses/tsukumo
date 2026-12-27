// `PreToolUse` のフックの登録を組み立てる。

import type { HookCallbackMatcher, HookEvent, HookInput } from "@anthropic-ai/claude-agent-sdk"

import { toolSummaryInput } from "../../../../shared/session-driver/tool-summary-field.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import { parseToolUseId } from "../../../../shared/session/tool-use-id.ts"
import type { LatestWorkPlan } from "../../../../shared/session/work-plan.ts"
import type { ToolVerdict } from "../../../core/tool-verdict.ts"
import {
  PHASE_RESULT_TOOL_NAME,
  SPEAK_TOOL_NAME,
  tsukumoToolFullName,
} from "../../../core/tsukumo-tool-name.ts"
import { isolatedLaunchOf } from "../../../work-plan/core/lane-launch.ts"
import {
  judgePhaseResultCaller,
  PHASE_RESULT_RETRY_VERDICT,
} from "../../../work-plan/core/phase-result-tool.ts"
import {
  GATE_EXEMPT_TOOL_NAMES,
  GATE_EXEMPT_TOOL_PREFIX,
  isGatedTool,
  judgeEditAgainstMissingPlan,
  judgeToolAgainstGate,
  judgeWorkflowPhaseIds,
} from "../../../work-plan/core/work-plan-gate.ts"
import { pinToBackground } from "../../core/background-delegation.ts"
import { rewriteBashCommand } from "../../core/bash-command-rewrite.ts"
import type { CallReview } from "../../core/call-review.ts"
import type { DenialGrants } from "../../core/denial-grant.ts"
import type { ExternalToolMark } from "../../core/external-tool-mark.ts"
import type { ToolHookClock } from "../../core/tool-hook-clock.ts"
import { matcherExcluding } from "./hook-matcher.ts"
import { waitForQueuedMessages } from "./queued-message-wait.ts"
import { isInSubagent, toAskOutput, toPreToolUseOutput } from "./sdk-hook-output.ts"

const GATE_MATCHER = matcherExcluding(GATE_EXEMPT_TOOL_NAMES, GATE_EXEMPT_TOOL_PREFIX)

/**
 * 一度だけの許可を照らすフックの matcher。委譲ゲートと同じく読み取りと tsukumo のツールを外し、`Bash` も外す（`Bash` は差し替えのフックが照らす）。
 */
const GRANT_REVIEW_MATCHER = matcherExcluding(
  [...GATE_EXEMPT_TOOL_NAMES, "Bash"],
  GATE_EXEMPT_TOOL_PREFIX,
)

export type PreToolUseHookPorts = {
  readonly gateRaised: () => boolean
  readonly bandPosition: () => string
  readonly gateLaneTaskIds: CallReview["gateLaneTaskIds"]
  readonly externalToolMark: Pick<ExternalToolMark, "observeTool">
  readonly rewriteBash: (command: string) => Promise<string | undefined>
  readonly planMissing?: () => boolean
  readonly hookClock: Pick<ToolHookClock, "started">
  readonly onEvent: (event: SessionEvent) => void
  readonly latestPlan: () => LatestWorkPlan
  readonly workflowAgentPhase: CallReview["workflowAgentPhase"]
  readonly routePhaseResult: CallReview["routePhaseResult"]
  readonly holdLaneCall: CallReview["holdLaneCall"]
  readonly holdLaunch: CallReview["holdLaunch"]
  readonly runningLaneTaskIds: CallReview["runningLaneTaskIds"]
  readonly reviewByGrant: DenialGrants["review"]
}

/**
 * `PreToolUse` フックを、当てるツールごとの matcher に分けて登録する。
 * 読み取り（`Read`・`Grep`・`Glob`・`ToolSearch`）と、`phase_result`・`speak` 以外の tsukumo のツールには、ワークフロースクリプトの手順のフックのほかは当たらない。
 * 1つのツールに当たった matcher のフックは並んで走り、どれかの `deny` が勝つ。
 *
 * - ワークフロースクリプトの手順（matcher なし）: サブエージェントの中の呼び出しなら `agent_id` を添えた `workflow-step-started` を `onEvent` へ流す。入力は要約に使う欄だけに絞る。
 *   ワークフロースクリプトの agent かは畳み込みが `agent_id` で決める
 * - 委譲ゲート（読み取りと tsukumo のツール以外）: 外部由来の印を立て、委譲ゲート（`judgeToolAgainstGate`）で拒む。
 *   印は結果のフック（`postToolUseHooks`）でも立てる
 * - `mcp__tsukumo__phase_result`: 行き先を `routePhaseResult` で解き、`retry` なら打ち直させる。
 *   ほかはメインの呼び出しを拒み、ワークフロースクリプトの agent のフェーズを行き先の `phaseIds` で `step` に補う（`judgePhaseResultCaller`）
 * - `mcp__tsukumo__speak`: サブエージェントの中の呼び出しを `holdLaneCall` へ渡すだけで、可否も入力も変えない。
 *   handler は呼び手を見分けられないので、レーンの声かはここで預けた呼び出しの ID で決まる
 * - `Workflow`: 起動の `phaseIds` を照らし（`judgeWorkflowPhaseIds`）、通したメインの isolated の起動を `holdLaunch` で預ける
 * - `Edit|Write`: `planMissing` が真のあいだ、メインの呼び出しを拒む（`judgeEditAgainstMissingPlan`。渡さなければ登録しない）
 * - `Agent`: メインの明示の `run_in_background: false` だけをバックグラウンドへ差し替える（許可を添える）
 * - `Bash`: `permission_mode` が `auto` でなければ、`command` を `rewriteBash` が返した短い出力の版へ差し替える（入力の差し替えだけ。サブエージェントの中の呼び出しも対象）
 * - 一度だけの許可（`Bash` はその差し替えのあと、ほかは委譲ゲートと同じ範囲から `Bash` を除いた matcher）: 呼び出しを `reviewByGrant` で印と照らし、当たれば `ask` を返して `canUseTool` へ回す。
 *   `Bash` は差し替えの前と後の両方の入力で照らす（拒否が見た入力と打ち直しの入力が、どちらの版でもずれないように）。
 *   差し替えと照合を同じフックで順に行うのは、別のフックに分けると並んで走り、差し替え後の入力が見えないため
 *
 * 委譲ゲートと `phase_result` のフックは、所要を測るために呼ばれた時刻を `hookClock` に記録する。
 * サブエージェント内の呼び出しかは、{@link isInSubagent} で真偽に畳んでから渡す。
 *
 * 委譲ゲートの印を読む前に、拒む側に当たったときだけ {@link waitForQueuedMessages} で待つ。
 */
export function preToolUseHooks({
  gateRaised,
  bandPosition,
  gateLaneTaskIds,
  externalToolMark,
  rewriteBash,
  planMissing,
  hookClock,
  onEvent,
  latestPlan,
  workflowAgentPhase,
  routePhaseResult,
  holdLaneCall,
  holdLaunch,
  runningLaneTaskIds,
  reviewByGrant,
}: PreToolUseHookPorts): Partial<Record<HookEvent, HookCallbackMatcher[]>> {
  const notedDeny = (verdict: ToolVerdict, reason: string, inSubagent: boolean): ToolVerdict => {
    if (verdict.kind === "deny") {
      onEvent({
        kind: "gate-refused",
        source: "pre-tool-use",
        reason,
        role: inSubagent ? "delegate" : "main",
        mode: "reject",
      })
    }
    return verdict
  }
  return {
    PreToolUse: [
      {
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse" || input.agent_id === undefined) {
              return {}
            }
            const toolUseId = parseToolUseId(input.tool_use_id)
            if (toolUseId !== undefined) {
              onEvent({
                kind: "workflow-step-started",
                agentId: input.agent_id,
                toolUseId,
                name: input.tool_name,
                input: toolSummaryInput(input.tool_name, input.tool_input),
                cwd: input.cwd,
              })
            }
            return {}
          },
        ],
      },
      {
        matcher: GATE_MATCHER,
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            hookClock.started(input.tool_use_id)
            // バックグラウンドへ回った（detached の）結果では Claude Code が PostToolUse を呼ばずに結果を返すので、ここでも印を立てる。
            externalToolMark.observeTool(input.tool_name)
            const inSubagent = isInSubagent(input)
            if (inSubagent || !isGatedTool(input.tool_name)) {
              return {}
            }
            await waitForQueuedMessages()
            const gated = judgeToolAgainstGate(
              input.tool_name,
              inSubagent,
              bandPosition(),
              gateLaneTaskIds(),
            )
            return toPreToolUseOutput(
              notedDeny(
                gated.kind === "deny" && gateRaised() ? gated : { kind: "allow" },
                "gate",
                inSubagent,
              ),
            )
          },
        ],
      },
      {
        matcher: tsukumoToolFullName(PHASE_RESULT_TOOL_NAME),
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            hookClock.started(input.tool_use_id)
            const agent = input.agent_id === undefined ? {} : { agentId: input.agent_id }
            const toolUseId = parseToolUseId(input.tool_use_id)
            const route = routePhaseResult({
              ...agent,
              ...(toolUseId === undefined ? {} : { toolUseId }),
              toolInput: input.tool_input,
            })
            return toPreToolUseOutput(
              route.kind === "retry"
                ? notedDeny(PHASE_RESULT_RETRY_VERDICT, "phase-result-retry", isInSubagent(input))
                : notedDeny(
                    judgePhaseResultCaller({
                      toolName: input.tool_name,
                      ...agent,
                      toolInput: input.tool_input,
                      workflowAgentPhase,
                      phaseIds: route.phaseIds,
                    }),
                    "phase-result-caller",
                    isInSubagent(input),
                  ),
            )
          },
        ],
      },
      {
        matcher: tsukumoToolFullName(SPEAK_TOOL_NAME),
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse" || input.agent_id === undefined) {
              return {}
            }
            const toolUseId = parseToolUseId(input.tool_use_id)
            if (toolUseId !== undefined) {
              holdLaneCall({ agentId: input.agent_id, toolUseId })
            }
            return {}
          },
        ],
      },
      {
        matcher: "Workflow",
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            const inSubagent = isInSubagent(input)
            const verdict = notedDeny(
              judgeWorkflowPhaseIds(
                input.tool_name,
                input.tool_input,
                inSubagent,
                latestPlan(),
                runningLaneTaskIds(),
              ),
              "workflow-phase-ids",
              inSubagent,
            )
            const toolUseId = parseToolUseId(input.tool_use_id)
            const launch = inSubagent ? undefined : isolatedLaunchOf(input.tool_input)
            if (verdict.kind === "allow" && toolUseId !== undefined && launch !== undefined) {
              holdLaunch(toolUseId, launch)
            }
            return toPreToolUseOutput(verdict)
          },
        ],
      },
      ...(planMissing === undefined
        ? []
        : [
            {
              matcher: "Edit|Write",
              hooks: [
                async (input: HookInput) => {
                  if (input.hook_event_name !== "PreToolUse" || !planMissing()) {
                    return {}
                  }
                  return toPreToolUseOutput(
                    notedDeny(
                      judgeEditAgainstMissingPlan(
                        input.tool_name,
                        isInSubagent(input),
                        filePathOf(input.tool_input),
                      ),
                      "edit-without-plan",
                      isInSubagent(input),
                    ),
                  )
                },
              ],
            },
          ]),
      {
        matcher: "Agent",
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            return toPreToolUseOutput(
              pinToBackground(input.tool_name, input.tool_input, isInSubagent(input)),
            )
          },
        ],
      },
      {
        matcher: GRANT_REVIEW_MATCHER,
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            return reviewByGrant(input.tool_name, [input.tool_input], input.tool_use_id) === "ask"
              ? toAskOutput()
              : {}
          },
        ],
      },
      {
        matcher: "Bash",
        hooks: [
          async (input) => {
            if (input.hook_event_name !== "PreToolUse") {
              return {}
            }
            const verdict = await rewriteBashCommand(
              input.tool_name,
              input.tool_input,
              rewriteBash,
              input.permission_mode,
            )
            const rewritten = verdict.kind === "rewrite" ? verdict.input : undefined
            const inputs =
              rewritten === undefined ? [input.tool_input] : [input.tool_input, rewritten]
            return reviewByGrant(input.tool_name, inputs, input.tool_use_id) === "ask"
              ? toAskOutput(rewritten)
              : toPreToolUseOutput(verdict)
          },
        ],
      },
    ],
  }
}

function filePathOf(toolInput: unknown): string | undefined {
  if (typeof toolInput !== "object" || toolInput === null || !("file_path" in toolInput)) {
    return undefined
  }
  return typeof toolInput.file_path === "string" ? toolInput.file_path : undefined
}
