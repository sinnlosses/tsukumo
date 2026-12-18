// Tab の止まれる口を DOM の順で探し、器の端の Tab を DOM の順と違う口へ移す。
// 止まれる口はブラウザの Tab と同じく、押せない・inert の中・描かれていない・tabIndex が負の口を除く。
// aria-disabled の口は止まれる（押せない理由を読ませる）。正の tabIndex による並べ替えは扱わない。

import type { KeyboardEvent } from "react"

/** 器の端の Tab の行き先。どちらも DOM の id で、無ければブラウザの Tab のまま。 */
export type EdgeTabTarget = {
  /** 最後の止まれる口の Tab は、この id の要素の後ろ（中は含まない）で最初の止まれる口へ。 */
  readonly afterId: string
  /** 最初の止まれる口の Shift+Tab は、この id の要素へ。 */
  readonly beforeId: string
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button",
  "input",
  "select",
  "textarea",
  "iframe",
  "summary",
  "[tabindex]",
  "[contenteditable]:not([contenteditable='false'])",
].join(",")

/** `root` の中の止まれる口を DOM の順に。 */
export function tabbableIn(root: Element): readonly HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter(isTabbable)
}

/**
 * 器（`event.currentTarget`）の最後の止まれる口の Tab と、最初の止まれる口の Shift+Tab を `target` の口へ移す。
 * 器の中のモーダルの `<dialog>` にフォーカスがあるあいだは移さない。
 */
export function redirectEdgeTab(event: KeyboardEvent<HTMLElement>, target: EdgeTabTarget): void {
  const from = event.target
  if (!isPlainTab(event) || !(from instanceof Element) || insideDialog(from, event.currentTarget)) {
    return
  }
  const stops = tabbableIn(event.currentTarget)
  if (from !== (event.shiftKey ? stops[0] : stops.at(-1))) {
    return
  }
  const { ownerDocument } = event.currentTarget
  const next = event.shiftKey
    ? ownerDocument.getElementById(target.beforeId)
    : tabbablesAfterId(ownerDocument, target.afterId)[0]
  if (next instanceof HTMLElement) {
    event.preventDefault()
    next.focus()
  }
}

function isTabbable(element: HTMLElement): boolean {
  return (
    element.tabIndex >= 0 &&
    !element.matches(":disabled") &&
    element.closest("[inert]") === null &&
    element.checkVisibility({ visibilityProperty: true })
  )
}

function isPlainTab(event: KeyboardEvent<HTMLElement>): boolean {
  return (
    event.key === "Tab" &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.nativeEvent.isComposing
  )
}

function insideDialog(element: Element, container: Element): boolean {
  const dialog = element.closest("dialog")
  return dialog !== null && container.contains(dialog)
}

/** `id` の要素の後ろ（中は含まない）の止まれる口を DOM の順に。要素が無ければ空。 */
function tabbablesAfterId(ownerDocument: Document, id: string): readonly HTMLElement[] {
  const container = ownerDocument.getElementById(id)
  if (container === null) {
    return []
  }
  return tabbableIn(ownerDocument.documentElement).filter(
    (element) =>
      !container.contains(element) &&
      (container.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
  )
}
