// 「手順」の面にフォーカスがあるときの、↑↓←→ の移り先と、下端の案内の項を決める。
// レーンのある依頼では、↑↓ は開くレーン（ピルの選択と1つ）、←→ は開いた図の手元の持ち主を前後へ移す。
// 工程表では、↑↓ は開く行を前後へ移す。←→ は担当のバッジの並びが自分で受ける。

import type { TaskId } from "../../../../../../../shared/session-driver/task-id.ts"
import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import type { OneRowDiagram } from "./one-row-diagram.ts"
import type { ProcessSheet, SheetStage } from "./process-sheet.ts"
import type { WorkStripDiagrams } from "./work-strip-step-list.ts"
import type { WorkflowAgentHand } from "./workflow-agent-hand.ts"

export type StepsKey = "up" | "down" | "left" | "right"

/**
 * `ignored` は面で受けない（既定の動きに任せる）、`stay` は受けるが端で動かない。
 * `stage` は工程表の行を開く。`unfoldsDone` はその行が「済んだ n フェーズ」の中にあり、畳みも開く印。`home` は追加で開いた行を閉じて今の行だけにする。
 */
export type StepsKeyMove =
  | { readonly kind: "ignored" }
  | { readonly kind: "stay" }
  | { readonly kind: "lane"; readonly taskId: LaneTaskId }
  | { readonly kind: "agent"; readonly run: TaskId; readonly index: number }
  | { readonly kind: "stage"; readonly key: string; readonly unfoldsDone: boolean }
  | { readonly kind: "home" }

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
  if (diagrams.kind === "sheet") {
    return key === "up" || key === "down" ? stageMoveOf(diagrams.sheet, key) : IGNORED
  }
  return key === "up" || key === "down" ? laneMoveOf(diagrams, key) : handMoveOf(diagrams, key)
}

/** 案内の項。↑↓・←→ の項は、そのキーを `ignored` にしない場面だけ出し、Esc はいつも出す。 */
export function stepsKeyHintOf(diagrams: WorkStripDiagrams): readonly StepsKeyHint[] {
  return [
    ...(stepsKeyMoveOf(diagrams, "down").kind === "ignored"
      ? []
      : [{ keys: "↑↓", label: diagrams.kind === "sheet" ? "フェーズ" : "開くレーン" }]),
    ...(stepsKeyMoveOf(diagrams, "right").kind === "ignored"
      ? []
      : [{ keys: "←→", label: "エージェント" }]),
    { keys: "Esc", label: "閉じる" },
  ]
}

/** いま開いている行の鍵。追加で開いた行が無ければ今の行、どちらも無ければ無い。 */
export function openStageKeyOf(sheet: ProcessSheet): string | undefined {
  return (
    [...sheet.stages, ...sheet.outside].find((stage) => stage.body?.disclosure === "opened") ??
    sheet.stages.find(isPinned)
  )?.key
}

function isPinned(stage: SheetStage): boolean {
  return stage.body?.disclosure === "pinned"
}

/** 止まれる行は、中身のある行。ワークプランの外で開いたままの行は、今の行ではないので飛ばす。 */
function stageMoveOf(sheet: ProcessSheet, key: "up" | "down"): StepsKeyMove {
  const stops = [
    ...sheet.stages.filter((stage) => stage.body !== undefined),
    ...sheet.outside.filter((stage) => stage.body !== undefined && !isPinned(stage)),
  ]
  if (stops.every(isPinned)) {
    return IGNORED
  }
  const openKey = openStageKeyOf(sheet)
  const at = stops.findIndex((stage) => stage.key === openKey)
  const next = at < 0 ? stops.at(key === "down" ? 0 : -1) : stops[at + (key === "down" ? 1 : -1)]
  if (next === undefined) {
    return STAY
  }
  return isPinned(next)
    ? { kind: "home" }
    : {
        kind: "stage",
        key: next.key,
        unfoldsDone: sheet.stages
          .slice(0, sheet.doneFold?.count ?? 0)
          .some((stage) => stage.key === next.key),
      }
}

type LaneDiagrams = Extract<WorkStripDiagrams, { readonly kind: "lanes" }>

function laneMoveOf(diagrams: LaneDiagrams, key: "up" | "down"): StepsKeyMove {
  const shown = diagrams.lanes.findIndex((lane) => lane.view.kind === "open" && lane.view.shown)
  if (shown < 0) {
    return IGNORED
  }
  const next = diagrams.lanes[shown + (key === "up" ? -1 : 1)]
  return next === undefined ? STAY : { kind: "lane", taskId: next.taskId }
}

function handMoveOf(diagrams: LaneDiagrams, key: "left" | "right"): StepsKeyMove {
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
      : owners.findIndex((candidate) => candidate === target.hand?.owner.index)
  const at =
    current < 0 ? (key === "right" ? 0 : owners.length - 1) : current + (key === "right" ? 1 : -1)
  const picked = owners[at]
  if (picked === undefined) {
    return STAY
  }
  return { kind: "agent", run: target.run, index: picked }
}

function targetsOf(diagrams: LaneDiagrams): readonly HandTarget[] {
  return diagrams.lanes.flatMap((lane) =>
    lane.view.kind === "open"
      ? [{ run: lane.scope.run, diagram: lane.view.diagram, hand: lane.view.hand }]
      : [],
  )
}

function ownersOf(target: HandTarget): readonly number[] {
  return target.diagram.groups.flatMap((group) => group.bands.map((band) => band.index))
}
