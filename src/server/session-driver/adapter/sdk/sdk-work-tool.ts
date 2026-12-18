// 仕事のときだけ載る `work_plan` / `phase_result` / `question_brief` / `permission_request` ツール。

import { tool } from "@anthropic-ai/claude-agent-sdk"
import { isPlainObject } from "remeda"
import { z } from "zod"

import {
  type QuestionBrief,
  questionBriefSchema,
} from "../../../../shared/session-driver/question-brief.ts"
import type { SessionEvent } from "../../../../shared/session/session-event.ts"
import { parseToolUseId, type ToolUseId } from "../../../../shared/session/tool-use-id.ts"
import { workPlanShape } from "../../../../shared/session/work-plan.ts"
import {
  PERMISSION_REQUEST_TOOL_NAME,
  PHASE_RESULT_TOOL_NAME,
  QUESTION_BRIEF_TOOL_NAME,
  WORK_PLAN_TOOL_NAME,
} from "../../../core/tsukumo-tool-name.ts"
import {
  answerQuestionBriefCall,
  QUESTION_BRIEF_TOOL_DESCRIPTION,
} from "../../../question/core/question-brief.ts"
import {
  answerPhaseResultCall,
  PHASE_RESULT_COUNT_DESCRIPTION,
  PHASE_RESULT_OUTCOME_DESCRIPTION,
  PHASE_RESULT_PHASE_DESCRIPTION,
  PHASE_RESULT_REASON_DESCRIPTION,
  PHASE_RESULT_STEP_DESCRIPTION,
  PHASE_RESULT_SUMMARY_DESCRIPTION,
  PHASE_RESULT_TOOL_DESCRIPTION,
} from "../../../work-plan/core/phase-result-tool.ts"
import { phaseResultShape } from "../../../work-plan/core/phase-result.ts"
import {
  answerWorkPlanCall,
  WORK_PLAN_CURRENT_DESCRIPTION,
  WORK_PLAN_DELEGATED_RANGE_DESCRIPTION,
  WORK_PLAN_ESTIMATE_DESCRIPTION,
  WORK_PLAN_FINISHED_IN_GROUP_DESCRIPTION,
  WORK_PLAN_PHASE_SUMMARY_DESCRIPTION,
  WORK_PLAN_PHASES_DESCRIPTION,
  WORK_PLAN_SKIPPED_PHASES_DESCRIPTION,
  WORK_PLAN_TOOL_DESCRIPTION,
} from "../../../work-plan/core/work-plan-tool.ts"
import type { CallReview } from "../../core/call-review.ts"
import {
  PERMISSION_REQUEST_TOOL_DESCRIPTION,
  permissionRequestReply,
} from "../../core/denial-grant.ts"

/**
 * ワークプランを受け取るツール。引数の形は shared の `workPlanShape` に説明文を足したもの。
 * 欄をまたぐ検査は `workPlanSchema` にあり、`answerWorkPlanCall` の判定が同じ `parseWorkPlan` で行って差し戻す。
 */
export function workPlanTool(review: CallReview) {
  return tool(
    WORK_PLAN_TOOL_NAME,
    WORK_PLAN_TOOL_DESCRIPTION,
    {
      phases: workPlanShape.phases.describe(WORK_PLAN_PHASES_DESCRIPTION),
      current: workPlanShape.current.describe(WORK_PLAN_CURRENT_DESCRIPTION),
      finishedInGroup: workPlanShape.finishedInGroup.describe(
        WORK_PLAN_FINISHED_IN_GROUP_DESCRIPTION,
      ),
      phaseSummary: workPlanShape.phaseSummary.describe(WORK_PLAN_PHASE_SUMMARY_DESCRIPTION),
      delegatedRange: workPlanShape.delegatedRange.describe(WORK_PLAN_DELEGATED_RANGE_DESCRIPTION),
      skippedPhases: workPlanShape.skippedPhases.describe(WORK_PLAN_SKIPPED_PHASES_DESCRIPTION),
      estimate: workPlanShape.estimate.describe(WORK_PLAN_ESTIMATE_DESCRIPTION),
    },
    async (input) => {
      const answer = answerWorkPlanCall(review, input)
      return {
        content: [{ type: "text" as const, text: answer.text }],
        isError: answer.isError,
      }
    },
    { alwaysLoad: true },
  )
}

/**
 * 委譲先がフェーズの結果を返すツール。引数の形は shared の `phaseResultShape` に説明文を足したもの。
 * 欄をまたぐ検査は `phaseResultSchema` にあり、`answerPhaseResultCall` の判定が同じ `parsePhaseResult` で行って差し戻す。
 * メインの呼び出しは `PreToolUse` のフックが拒むので、ここでは見分けない。
 * 呼び出しの ID は {@link toolUseIdOfCall} で読み、`PreToolUse` がレーンへ預けた呼び出しを引き当てる。
 */
export function phaseResultTool(review: CallReview, onEvent: (event: SessionEvent) => void) {
  return tool(
    PHASE_RESULT_TOOL_NAME,
    PHASE_RESULT_TOOL_DESCRIPTION,
    {
      step: phaseResultShape.step.describe(PHASE_RESULT_STEP_DESCRIPTION),
      phase: phaseResultShape.phase.describe(PHASE_RESULT_PHASE_DESCRIPTION),
      count: phaseResultShape.count.describe(PHASE_RESULT_COUNT_DESCRIPTION),
      outcome: phaseResultShape.outcome.describe(PHASE_RESULT_OUTCOME_DESCRIPTION),
      reason: phaseResultShape.reason.describe(PHASE_RESULT_REASON_DESCRIPTION),
      summary: phaseResultShape.summary.describe(PHASE_RESULT_SUMMARY_DESCRIPTION),
    },
    async (input, extra) => {
      const answer = answerPhaseResultCall(review, input, onEvent, toolUseIdOfCall(extra))
      return {
        content: [{ type: "text" as const, text: answer.text }],
        isError: answer.isError,
      }
    },
    { alwaysLoad: true },
  )
}

/** 自動判定に止められた呼び出しをお願いに出すよう申し出るツール。引数は持たない。 */
export function permissionRequestTool(request: () => boolean) {
  return tool(PERMISSION_REQUEST_TOOL_NAME, PERMISSION_REQUEST_TOOL_DESCRIPTION, {}, async () => {
    const answer = permissionRequestReply(request())
    return {
      content: [{ type: "text" as const, text: answer.text }],
      isError: answer.isError,
    }
  })
}

/** 質問の添え書きを受け取るツール。形の外の検査と預け先への受け渡しは `answerQuestionBriefCall`。 */
export function questionBriefTool(
  holdBrief: (briefs: readonly QuestionBrief[]) => void,
  onEvent: (event: SessionEvent) => void,
) {
  return tool(
    QUESTION_BRIEF_TOOL_NAME,
    QUESTION_BRIEF_TOOL_DESCRIPTION,
    {
      questions: z
        .array(questionBriefSchema)
        .describe("次の AskUserQuestion の質問ごとの添え書き。1〜4件"),
    },
    async ({ questions }) => {
      const answer = answerQuestionBriefCall(questions, holdBrief)
      if (answer.isError) {
        onEvent({
          kind: "gate-refused",
          source: "question-brief",
          reason: "question-brief-call-invalid",
          role: "main",
          mode: "reject",
        })
      }
      return {
        content: [{ type: "text" as const, text: answer.text }],
        isError: answer.isError,
      }
    },
  )
}

/**
 * MCP の handler の第2引数から、Claude Code がツールの呼び出しに付ける ID（`_meta["claudecode/toolUseId"]`。公開の型に無い）を読む。
 * 無ければ undefined。
 */
function toolUseIdOfCall(extra: unknown): ToolUseId | undefined {
  if (!isPlainObject(extra)) {
    return undefined
  }
  const { _meta: meta } = extra
  return isPlainObject(meta) ? parseToolUseId(meta[TOOL_USE_ID_META_KEY]) : undefined
}

const TOOL_USE_ID_META_KEY = "claudecode/toolUseId"
