// 要素から外へ辿って、縦に転がる祖先を探し、動かす。
// 転がる祖先は画面の幅で入れ替わるので、呼ぶ側は決め打ちにせずここで探す。
//
// 利用者の操作なしで走る送りは `scrollIntoView` でなくここを通す。`scrollIntoView` は iframe を越えて親の文書の祖先まで動かすので、
// ハブの格子に並んだ部屋が呼ぶと、ハブの舞台とマスの器が送られてマスの頭が隠れる。

/** 最初に縦に転がる祖先。無ければ文書の転がり。 */
export function scrollerOf(element: Element): Element {
  for (let ancestor = element.parentElement; ancestor !== null; ancestor = ancestor.parentElement) {
    const overflowY = getComputedStyle(ancestor).overflowY
    if (overflowY === "auto" || overflowY === "scroll") {
      return ancestor
    }
  }
  return documentScroller()
}

export type ScrollWithinDocumentOptions = {
  /** `scrollIntoView` の `block` と同じ揃え方。 */
  readonly block: "start" | "nearest"
  readonly behavior: ScrollBehavior
  /** `document` は文書の中の転がる祖先を全部、`first-scroller` は最初に転がる祖先だけを動かす。 */
  readonly upTo: "document" | "first-scroller"
}

/** `element.scrollIntoView` の縦の送りを、要素のある文書の中だけで行う。 */
export function scrollWithinDocument(element: Element, options: ScrollWithinDocumentOptions): void {
  const scrollers =
    options.upTo === "document" ? scrollContainersOf(element) : [scrollerOf(element)]
  const style = getComputedStyle(element)
  const rect = element.getBoundingClientRect()
  let span = {
    top: rect.top - pixels(style.scrollMarginTop),
    bottom: rect.bottom + pixels(style.scrollMarginBottom),
  }
  for (const scroller of scrollers) {
    const delta = scrollDelta(options.block, span, scrollportOf(scroller))
    // 外側は内側が動くぶんを差し引いて測る。`smooth` は呼んだ直後にまだ動いておらず `instant` は動き終わっているので、送る前の位置から見積もる。
    const moved = Math.min(
      Math.max(delta, -scroller.scrollTop),
      Math.max(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop, 0),
    )
    scroller.scrollBy({ top: delta, behavior: options.behavior })
    span = { top: span.top - moved, bottom: span.bottom - moved }
  }
}

type VerticalSpan = { readonly top: number; readonly bottom: number }

/** 内側から順の転がる入れ物。`scrollIntoView` と同じく `overflow: hidden` も含み、末尾は文書の転がり。 */
function scrollContainersOf(element: Element): readonly Element[] {
  const containers: Element[] = []
  for (
    let ancestor = element.parentElement;
    ancestor !== null && ancestor !== document.body && ancestor !== document.documentElement;
    ancestor = ancestor.parentElement
  ) {
    const overflowY = getComputedStyle(ancestor).overflowY
    if (overflowY === "auto" || overflowY === "scroll" || overflowY === "hidden") {
      containers.push(ancestor)
    }
  }
  return [...containers, documentScroller()]
}

function documentScroller(): Element {
  return document.scrollingElement ?? document.documentElement
}

/** 入れ物の中で要素を揃える範囲。`scroll-padding` のぶんは内側に寄せる。 */
function scrollportOf(scroller: Element): VerticalSpan {
  const style = getComputedStyle(scroller)
  const top =
    scroller === documentScroller() ? 0 : scroller.getBoundingClientRect().top + scroller.clientTop
  return {
    top: top + pixels(style.scrollPaddingTop),
    bottom: top + scroller.clientHeight - pixels(style.scrollPaddingBottom),
  }
}

function scrollDelta(
  block: ScrollWithinDocumentOptions["block"],
  span: VerticalSpan,
  port: VerticalSpan,
): number {
  const toTop = span.top - port.top
  const toBottom = span.bottom - port.bottom
  if (block === "start") {
    return toTop
  }
  // 上下の両方にはみ出しているか、両方とも収まっていれば動かさない。
  if ((toTop < 0 && toBottom > 0) || (toTop >= 0 && toBottom <= 0)) {
    return 0
  }
  const fits = span.bottom - span.top <= port.bottom - port.top
  return toTop < 0 === fits ? toTop : toBottom
}

function pixels(value: string): number {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}
