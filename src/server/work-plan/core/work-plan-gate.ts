// 委譲の返却が届いてからメインが `work_plan` を呼ぶまでのあいだ、メインの作業のツールを拒む判定と、
// その依頼で最初の `work_plan` を受け付けるまでのあいだ、メインの `Edit`・`Write` を拒む判定。

import { isDeepEqual, isPlainObject } from "remeda"
import { z } from "zod"

import { phaseElementSchema } from "../../../shared/session/work-plan-phase-id.ts"
import {
  type LatestWorkPlan,
  parseWorkPlan,
  plannedPhasesOf,
} from "../../../shared/session/work-plan.ts"
import type { ToolVerdict } from "../../core/tool-verdict.ts"
import { tsukumoToolFullName } from "../../core/tsukumo-tool-name.ts"
import { gateLanesText } from "./band-position.ts"
import { isolatedArgsOf } from "./lane-launch.ts"

/** 委譲ゲートが拒まないツールの名前（読み取り）。 */
export const GATE_EXEMPT_TOOL_NAMES = [
  "Read",
  "Grep",
  "Glob",
  "ToolSearch",
] as const satisfies string[]

/** 委譲ゲートが拒まないツールの名前の頭（tsukumo のツール）。 */
export const GATE_EXEMPT_TOOL_PREFIX = tsukumoToolFullName("")

const DENY_REASON =
  "委譲先の返却が届いています。作業のツールは、`work_plan` でフェーズを進めるか、同じ位置のまま呼んでから使用します（読み取りと tsukumo のツールはそのまま使用できます）。返却でフェーズが完了したのにプログレスバーが動いていなければ、位置を進めて `phaseSummary` に完了したフェーズのまとめを記述して呼びます。これは利用者には見えない差し戻しです。"

/** 印が立っているときに、メインのこのツール呼び出しを通すか。サブエージェントの中の呼び出しは対象にしない。 */
export function judgeToolAgainstGate(
  toolName: string,
  inSubagent: boolean,
  bandPosition: string,
  laneTaskIds: readonly string[] = [],
): ToolVerdict {
  if (inSubagent || !isGatedTool(toolName)) {
    return { kind: "allow" }
  }
  return {
    kind: "deny",
    reason: `${DENY_REASON}${gateLanesText(laneTaskIds)}${bandPosition}`,
  }
}

/** 委譲ゲートが拒みうるツールか（読み取りと tsukumo のツール以外）。 */
export function isGatedTool(toolName: string): boolean {
  return (
    !GATE_EXEMPT_TOOL_NAMES.some((name) => name === toolName) &&
    !toolName.startsWith(GATE_EXEMPT_TOOL_PREFIX)
  )
}

const EDIT_TOOL_NAMES = ["Edit", "Write"] as const satisfies string[]

const AUTO_MEMORY_PATH = /(^|\/)\.claude\/projects\/[^/]+\/memory\//

const PLAN_MISSING_REASON =
  "`work_plan` をまだ提出していません。仕事に入る前に、`current: 0` で `work_plan` を先に提出してください（読み取りと tsukumo のツールはそのまま使用できます）。これは利用者には見えない差し戻しです。"

/**
 * その依頼で受け付け済みの `work_plan` が無いときに、メインのこのツール呼び出しを通すか。呼ぶ側が無いことを確かめてから呼ぶ。
 * 拒むのは `Edit`・`Write` だけで、サブエージェントの中と自動メモリの保存先への書き込みは通す。
 */
export function judgeEditAgainstMissingPlan(
  toolName: string,
  inSubagent: boolean,
  filePath?: string,
): ToolVerdict {
  if (
    inSubagent ||
    !EDIT_TOOL_NAMES.some((name) => name === toolName) ||
    (filePath !== undefined && isAutoMemoryPath(filePath))
  ) {
    return { kind: "allow" }
  }
  return { kind: "deny", reason: PLAN_MISSING_REASON }
}

export type ImplementerStopVerdict =
  | { readonly kind: "allow" }
  | { readonly kind: "block"; readonly reason: string }

/**
 * ワークフロースクリプトの実装役の agent が終わろうとするときに、委譲の範囲の `impl-` のフェーズがすべて `phase_result` で申告されているかを、受け付け済みのワークプランで照らす。
 * `agentPhaseTitle` はワークフロースクリプトの写しでその agent がいるフェーズの題（フェーズの id）。写しに無い agent は呼ぶ側が止めずに通す。
 * 残っていれば、残りの `impl-` のフェーズの id を添えて止める。
 * 実装役は題が `impl-` で始まる agent で、レビュー・設計などほかの役は止めない。
 * フェーズの id を持たないワークプラン、委譲の範囲が確定していないワークプラン、実装の範囲の外の agent は止めない。
 * `stopped` を申告済みの agent（`declaredStopped`）と、一度止められたあと（`stopHookActive`）の終わりも通す。
 */
export function judgeImplementerStop(
  agentPhaseTitle: string,
  plan: LatestWorkPlan,
  stopHookActive: boolean,
  declaredStopped: boolean,
): ImplementerStopVerdict {
  if (
    stopHookActive ||
    declaredStopped ||
    !isImplPhaseId(agentPhaseTitle) ||
    plan.kind !== "planned" ||
    plan.delegatedRange.kind !== "range"
  ) {
    return { kind: "allow" }
  }
  const { first, count } = plan.delegatedRange
  const position = plan.phaseIds.indexOf(agentPhaseTitle)
  if (position < first || position >= first + count) {
    return { kind: "allow" }
  }
  const phases = plannedPhasesOf(plan)
  const remaining = plan.phaseIds
    .slice(first, first + count)
    .filter((id, offset) => isImplPhaseId(id) && phases[first + offset]?.state !== "done")
  if (remaining.length === 0) {
    return { kind: "allow" }
  }
  return {
    kind: "block",
    reason:
      `実装のフェーズの phase_result が不足しています。残りのフェーズ ${JSON.stringify(remaining)} を番号の順に完了し、フェーズごとに phase_result（count は ${String(count)}。飛ばすなら outcome を skipped）を呼んでから終了してください。` +
      "これは利用者には見えない差し戻しです。",
  }
}

const WORKFLOW_TOOL_NAME = "Workflow"

const phaseIdsArgSchema = z.array(z.union([phaseElementSchema, z.array(phaseElementSchema)]))

/**
 * ワークフロースクリプト（`Workflow`）の起動の args の `phaseIds` を、今のワークプランのフェーズの id の並び全体（計画のフェーズを含む）と照らす。
 * 違えば、正しい並びを添えて拒む。
 * `phaseIds` の無い起動、`Workflow` 以外、サブエージェントの中、フェーズの id を持たないワークプラン、委譲の範囲を持たないワークプランは通す。
 * ただしメインの isolated の起動は例外で、`phaseIds` が無くても、ワークプランが範囲を持たなくても、`judgeIsolatedLaunch` の4条件で照らして拒みうる。
 */
export function judgeWorkflowPhaseIds(
  toolName: string,
  toolInput: unknown,
  inSubagent: boolean,
  plan: LatestWorkPlan,
  runningLaneTaskIds: readonly string[] = [],
): ToolVerdict {
  const given = givenPhaseIdsOf(toolInput)
  const isolatedArgs = isolatedArgsOf(toolInput)
  if (toolName === WORKFLOW_TOOL_NAME && !inSubagent && isolatedArgs !== undefined) {
    return judgeIsolatedLaunch(isolatedArgs, given, plan, runningLaneTaskIds)
  }
  if (
    toolName !== WORKFLOW_TOOL_NAME ||
    inSubagent ||
    given === undefined ||
    plan.kind !== "planned" ||
    plan.phaseIds.length === 0 ||
    plan.delegatedRange.kind === "none"
  ) {
    return { kind: "allow" }
  }
  const expected = plan.phaseIds
  if (given.kind === "ids" && isDeepEqual(given.ids, expected)) {
    return { kind: "allow" }
  }
  return {
    kind: "deny",
    reason:
      `Workflow の args の phaseIds が、今のワークプランのフェーズの id の並びと違います。正しい並びは ${JSON.stringify(expected)} です。` +
      "`tw plan-phases` の phases をそのまま `work_plan` と args の両方へ指定し直してください。これは利用者には見えない差し戻しです。",
  }
}

/**
 * メインの isolated の起動（レーンを1つ走らせる起動）を、次の4条件で照らす。違えば当たらなかった条件を言って拒む。
 * 1. メインのワークプランの並列のフェーズに、id が `args.taskId` のフェーズがある
 * 2. `args.phaseIds` に `impl-` の頭を持つ id がある
 * 3. 同じタスクのレーンの実行が走っていない
 * 4. `args.workPlan` が `work_plan` と同じ検査（`parseWorkPlan`）に合格し、その id の並びが `args.phaseIds` と一致する
 */
function judgeIsolatedLaunch(
  args: Record<string, unknown>,
  given: GivenPhaseIds | undefined,
  plan: LatestWorkPlan,
  runningLaneTaskIds: readonly string[],
): ToolVerdict {
  const taskId = typeof args.taskId === "string" ? args.taskId : ""
  const ids = given?.kind === "ids" ? given.ids : []
  const launchPlan = parseWorkPlan(args.workPlan)
  const failed = [
    {
      met: hasParallelPhase(plan, taskId),
      reason: "メインのワークプランの並列のフェーズに、id が args.taskId のフェーズがありません",
    },
    {
      met: ids.some(isImplPhaseId),
      reason: "args.phaseIds に impl- の頭を持つ id がありません",
    },
    {
      met: !runningLaneTaskIds.includes(taskId),
      reason: "同じタスクのレーンがすでに走っています",
    },
    {
      met: launchPlan !== undefined && isDeepEqual(launchPlan.phaseIds, ids),
      reason:
        "args.workPlan が work_plan と同じ検査に不合格か、その id の並びが args.phaseIds と一致しません",
    },
  ].find(({ met }) => !met)
  if (failed === undefined) {
    return { kind: "allow" }
  }
  return {
    kind: "deny",
    reason:
      `isolated の起動の条件に当たりません（${failed.reason}）。` +
      "`tw plan-phases <タスク ID>` の JSON をそのまま args.workPlan に、その phases を args.phaseIds に指定し直してください。これは利用者には見えない差し戻しです。",
  }
}

function hasParallelPhase(plan: LatestWorkPlan, taskId: string): boolean {
  return (
    plan.kind === "planned" &&
    plannedPhasesOf(plan).some(
      (phase) => plan.phaseIds[phase.index] === taskId && Array.isArray(plan.phases[phase.entry]),
    )
  )
}

type GivenPhaseIds =
  | { readonly kind: "ids"; readonly ids: readonly string[] }
  | { readonly kind: "malformed" }

/** 起動の入力の `args.phaseIds` を、平らにした読み順の id にする。`phaseIds` が無ければ undefined。 */
function givenPhaseIdsOf(toolInput: unknown): GivenPhaseIds | undefined {
  const args = isPlainObject(toolInput) ? toolInput.args : undefined
  if (!isPlainObject(args) || args.phaseIds === undefined) {
    return undefined
  }
  const parsed = phaseIdsArgSchema.safeParse(args.phaseIds)
  return parsed.success
    ? {
        kind: "ids",
        ids: parsed.data
          .flat()
          .map((element) => (typeof element === "string" ? element : element.id)),
      }
    : { kind: "malformed" }
}

function isImplPhaseId(id: string): boolean {
  return id.startsWith("impl-")
}

function isAutoMemoryPath(filePath: string): boolean {
  return AUTO_MEMORY_PATH.test(filePath) && !filePath.split("/").includes("..")
}
