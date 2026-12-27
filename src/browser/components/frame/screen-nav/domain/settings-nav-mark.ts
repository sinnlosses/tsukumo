/** 保存するまで書かない面。未保存の印はこの面にだけ付く。 */
const WORKFLOW_FACE_KEY = "workflow"

/** 設定のナビに出す、ページごとの印。未保存の点と、既定と違う件数の丸い数。 */
export type NavMark = {
  readonly unsaved: boolean
  readonly changedCount: number
}

/** 1ページの印。未保存はワークフローの面だけ、件数は「既定に戻す」を持つ面だけが数える。 */
export function navMarkOf(
  face: { readonly key: string; readonly foot: "reset" | "own" },
  draftCount: number,
  pageReset: Readonly<Partial<Record<string, { readonly count: number }>>>,
): NavMark {
  return {
    unsaved: face.key === WORKFLOW_FACE_KEY && draftCount > 0,
    changedCount: face.foot === "reset" ? (pageReset[face.key]?.count ?? 0) : 0,
  }
}

/** 印の文。未保存と件数のどちらもあれば並べる。 */
export function markSentence(mark: NavMark): string {
  const parts = [
    ...(mark.unsaved ? ["未保存の変更がある"] : []),
    ...(mark.changedCount > 0 ? [`既定と違う項目が ${String(mark.changedCount)} 件ある`] : []),
  ]
  return parts.join("・")
}

/** 選んでいないページすべての印をまとめる。未保存は論理和、件数は合計。 */
export function othersMarkOf(marks: ReadonlyMap<string, NavMark>, selectedKey: string): NavMark {
  let unsaved = false
  let changedCount = 0
  for (const [key, mark] of marks) {
    if (key !== selectedKey) {
      unsaved = unsaved || mark.unsaved
      changedCount += mark.changedCount
    }
  }
  return { unsaved, changedCount }
}
