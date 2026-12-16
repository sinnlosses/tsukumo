// 「手順」の面にフォーカスがあるときの、↑↓←→ の移り先と、下端の案内の項を決める。
// ↑↓ は開くレーン（ピルの選択と1つ）、←→ は開いた図の手元の持ち主を前後へ移す。

import type { TaskId } from "../../../../../../../shared/session-driver/task-id.ts"
import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import type { OneRowDiagram } from "./one-row-diagram.ts"
import type { WorkStripDiagrams } from "./work-strip-step-list.ts"
import type { WorkflowAgentHand, WorkflowHandOwner } from "./workflow-agent-hand.ts"

export type StepsKey = "up" | "down" | "left" | "right"

/** `ignored` は面で受けない（既定の動きに任せる）、`stay` は受けるが端で動かない。 */
export type StepsKeyMove =
  | { readonly kind: "ignored" }
  | { readonly kind: "stay" }
  | { readonly kind: "lane"; readonly taskId: LaneTaskId }
  | { readonly kind: "agent"; readonly run: TaskId; readonly index: number }
  | { readonly kind: "main"; readonly run: TaskId; readonly first: number }

const IGNORED: StepsKeyMove = { kind: "ignored" }
const STAY: StepsKeyMove = { kind: "stay" }

/** 案内の1項。`KeyHint` の `keys` の形。 */
export type StepsKeyHint = { readonly keys: string; readonly label: string }

type HandTarget = {
  readonly run: TaskId
  readonly diagram: OneRowDiagram
  readonly hand?: WorkflowAgentHand
}

export function stepsKeyMoveOf(diagrams: WorkStripDiagrams, key: StepsKey): StepsKeyMove {
  return key === "up" || key === "down" ? laneMoveOf(diagrams, key) : handMoveOf(diagrams, key)
}

/** 案内の項。↑↓・←→ の項は、そのキーを `ignored` にしない場面だけ出し、Esc はいつも出す。 */
export function stepsKeyHintOf(diagrams: WorkStripDiagrams): readonly StepsKeyHint[] {
  return [
    ...(stepsKeyMoveOf(diagrams, "down").kind === "ignored"
      ? []
      : [{ keys: "↑↓", label: "開くレーン" }]),
    ...(stepsKeyMoveOf(diagrams, "right").kind === "ignored"
      ? []
      : [{ keys: "←→", label: "エージェント" }]),
    { keys: "Esc", label: "閉じる" },
  ]
}

function laneMoveOf(diagrams: WorkStripDiagrams, key: "up" | "down"): StepsKeyMove {
  if (diagrams.kind !== "lanes") {
    return IGNORED
  }
  const shown = diagrams.lanes.findIndex((lane) => lane.view.kind === "open" && lane.view.shown)
  if (shown < 0) {
    return IGNORED
  }
  const next = diagrams.lanes[shown + (key === "up" ? -1 : 1)]
  return next === undefined ? STAY : { kind: "lane", taskId: next.taskId }
}

function handMoveOf(diagrams: WorkStripDiagrams, key: "left" | "right"): StepsKeyMove {
  const targets = targetsOf(diagrams)
  const target = targets.find((candidate) => candidate.hand?.chosen === true) ?? targets[0]
  if (target === undefined) {
    return IGNORED
  }
  const owners = ownersOf(target)
  if (owners.length === 0) {
    return IGNORED
  }
  const current =
    target.hand === undefined
      ? -1
      : owners.findIndex(
          (candidate) => target.hand !== undefined && sameOwner(candidate, target.hand.owner),
        )
  const at =
    current < 0 ? (key === "right" ? 0 : owners.length - 1) : current + (key === "right" ? 1 : -1)
  const picked = owners[at]
  if (picked === undefined) {
    return STAY
  }
  return picked.kind === "agent"
    ? { kind: "agent", run: target.run, index: picked.index }
    : { kind: "main", run: target.run, first: picked.first }
}

function targetsOf(diagrams: WorkStripDiagrams): readonly HandTarget[] {
  if (diagrams.kind === "lanes") {
    return diagrams.lanes.flatMap((lane) =>
      lane.view.kind === "open"
        ? [{ run: lane.scope.run, diagram: lane.view.diagram, hand: lane.view.hand }]
        : [],
    )
  }
  return diagrams.workflows.flatMap((workflow) =>
    workflow.view.kind === "open"
      ? [{ run: workflow.taskId, diagram: workflow.view.diagram, hand: workflow.view.hand }]
      : [],
  )
}

function ownersOf(target: HandTarget): readonly WorkflowHandOwner[] {
  return target.diagram.groups.flatMap((group): readonly WorkflowHandOwner[] =>
    group.kind === "agents"
      ? group.bands.map((band) => ({ kind: "agent", index: band.index }))
      : group.steps.length > 0
        ? [{ kind: "main", first: group.first }]
        : [],
  )
}

function sameOwner(left: WorkflowHandOwner, right: WorkflowHandOwner): boolean {
  return left.kind === "agent"
    ? right.kind === "agent" && right.index === left.index
    : right.kind === "main" && right.first === left.first
}
