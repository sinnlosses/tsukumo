// 「手順」の面にフォーカスがあるときの、↑↓ の移り先と、下端の案内の項を決める。
// レーンのある依頼では開くレーン（ピルの選択と1つ）を、工程表では開く行を前後へ移す。

import type { LaneTaskId } from "../../../../../../../shared/session/lane.ts"
import { MAIN_ROW_ID } from "./lane-section.ts"
import type { ProcessSheet, SheetStage } from "./process-sheet.ts"
import type { WorkStripDiagrams } from "./work-strip-step-list.ts"

export type StepsKey = "up" | "down"

/**
 * `ignored` は面で受けない（既定の動きに任せる）、`stay` は受けるが端で動かない。
 * `lane` は「メイン」の行（{@link MAIN_ROW_ID}）も指す。
 * `stage` は工程表の行を開く。`unfoldsDone` はその行が「済んだ n フェーズ」の中にあり、畳みも開く印。`home` は追加で開いた行を閉じて今の行だけにする。
 */
export type StepsKeyMove =
  | { readonly kind: "ignored" }
  | { readonly kind: "stay" }
  | { readonly kind: "lane"; readonly taskId: LaneTaskId }
  | { readonly kind: "stage"; readonly key: string; readonly unfoldsDone: boolean }
  | { readonly kind: "home" }

const IGNORED: StepsKeyMove = { kind: "ignored" }
const STAY: StepsKeyMove = { kind: "stay" }

/** 案内の1項。`KeyHint` の `keys` の形。 */
export type StepsKeyHint = { readonly keys: string; readonly label: string }

export function stepsKeyMoveOf(diagrams: WorkStripDiagrams, key: StepsKey): StepsKeyMove {
  return diagrams.kind === "sheet" ? stageMoveOf(diagrams.sheet, key) : laneMoveOf(diagrams, key)
}

/** 案内の項。↑↓ の項は、そのキーを `ignored` にしない場面だけ出し、Esc はいつも出す。 */
export function stepsKeyHintOf(diagrams: WorkStripDiagrams): readonly StepsKeyHint[] {
  return [
    ...(stepsKeyMoveOf(diagrams, "down").kind === "ignored"
      ? []
      : [{ keys: "↑↓", label: diagrams.kind === "sheet" ? "フェーズ" : "開くレーン" }]),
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
function stageMoveOf(sheet: ProcessSheet, key: StepsKey): StepsKeyMove {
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

/** 面に並ぶ行の順で移す。ピルがレーンも「メイン」も出していないあいだは受けない。 */
function laneMoveOf(
  diagrams: Extract<WorkStripDiagrams, { readonly kind: "lanes" }>,
  key: StepsKey,
): StepsKeyMove {
  if (diagrams.press === "open") {
    return IGNORED
  }
  const rows = diagrams.sections
    .flatMap((section) => section.entries)
    .map((entry) =>
      entry.kind === "main"
        ? { taskId: MAIN_ROW_ID, open: entry.view.kind === "open" }
        : { taskId: entry.lane.taskId, open: entry.lane.view.kind === "open" },
    )
  const at = rows.findIndex((row) => row.open)
  if (at < 0) {
    return IGNORED
  }
  const next = rows[at + (key === "up" ? -1 : 1)]
  return next === undefined ? STAY : { kind: "lane", taskId: next.taskId }
}
