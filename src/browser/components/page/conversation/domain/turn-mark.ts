/** 並んだやり取りの1件ぶんの要素に付ける属性。値はやり取りの番号。 */
export const TURN_ATTRIBUTE = "data-turn"

export function turnElementOf(root: ParentNode, turnId: number): HTMLElement | undefined {
  return root.querySelector<HTMLElement>(`[${TURN_ATTRIBUTE}="${String(turnId)}"]`) ?? undefined
}
