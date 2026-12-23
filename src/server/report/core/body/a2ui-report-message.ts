// `report` の `a2ui` の版の引数（部品の平らな一覧 `components`）を読み、根の props と欄ごとの字数を取り出す。
//
// 会話の内容がここを通る。
// 持ち出す先は呼び出し側の `reportEvents` だけで、ログにもファイルにも書かない。

import { omit } from "remeda"

import type {
  A2uiReportComponent,
  A2uiWrittenComponent,
} from "../../../../shared/report/a2ui-report-catalog.ts"
import {
  A2UI_ROOT_ID,
  type A2uiReportPart,
  a2uiLeafIds,
  a2uiPartsById,
  a2uiReachableIds,
} from "../../../../shared/report/a2ui-report-outline.ts"
import {
  type ReportArgumentChars,
  reportArgumentCharsOf,
} from "../../../../shared/report/report-argument-size.ts"
import { staticReportComponents } from "../../../../shared/report/report-static-component-list.ts"
import { readWrittenComponent } from "./legacy-decision.ts"

/** 読んだ結果。`droppedCount` は部品の形に合わず落とした要素と、式を評価できず静的な一覧から外した部品（`components` には書いたまま残る）の数。 */
export type A2uiReportInput = {
  /** 静的な一覧の根の `Report` の props。根が無ければ欄の無い値。 */
  readonly rootProps: Readonly<Record<string, unknown>>
  /** 欄ごとの引数の字数（数え方は ADR 0169）。根が無ければ欄は無い。 */
  readonly argumentCharFields: ReportArgumentChars["fields"]
  /** 書き手が書いたままの部品（形に合わず落としたものを除く）。 */
  readonly components: readonly A2uiWrittenComponent[]
  readonly droppedCount: number
}

/**
 * 部品の一覧を読む。部品の形に合わない要素は落として数える。旧い `Decisions` は書き換えてから読む（{@link readWrittenComponent}）。
 * 構造の規約に外れた一覧も落ちずに読む。
 */
export function a2uiReportInput(components: readonly unknown[]): A2uiReportInput {
  const writtenComponents = components.flatMap(readWrittenComponent)
  const { components: statics, droppedIds } = staticReportComponents(writtenComponents)
  const byId = a2uiPartsById(statics)
  const root = byId.get(A2UI_ROOT_ID)
  return {
    rootProps: root?.component === "Report" ? root : {},
    argumentCharFields: root?.component === "Report" ? argumentCharFieldsOf(root, byId) : {},
    components: writtenComponents,
    droppedCount: components.length - writtenComponents.length + droppedIds.length,
  }
}

/** `sections` は部品が無くても欄を持つ（差し戻しのあとの継承が、本文を渡したかをこの欄の有無で見る）。 */
function argumentCharFieldsOf(
  root: A2uiReportPart<"Report">,
  byId: ReadonlyMap<string, A2uiReportComponent>,
): ReportArgumentChars["fields"] {
  const leavesOf = (ids: readonly string[]) => a2uiLeafIds(ids, byId).map((id) => byId.get(id))
  const figureLeaf = root.figure === undefined ? undefined : leavesOf([root.figure])[0]
  return reportArgumentCharsOf({
    ...omit(root, ["id", "component", "children", "figure", "figureNone", "retrospective"]),
    figure: figureLeaf ?? root.figureNone,
    retrospective:
      root.retrospective?.blocks === undefined
        ? root.retrospective
        : { ...root.retrospective, blocks: leavesOf(root.retrospective.blocks) },
    sections: [...a2uiReachableIds(byId)]
      .filter((id) => id !== A2UI_ROOT_ID)
      .map((id) => byId.get(id)),
  }).fields
}
