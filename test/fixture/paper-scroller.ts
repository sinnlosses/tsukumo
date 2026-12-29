// 寸法を持たない happy-dom の上で、縦に積んだ行と、それを転がす面を再現する。
// 行の高さは `data-height` で与える。滑らかな送りは行き先だけを覚え、`glideStep` で進める。

export type PaperScroller = {
  readonly scroller: HTMLElement
  readonly root: HTMLElement
  /** 面の高さ。中身がこれより低ければ転がらない。 */
  readonly setPort: (height: number) => void
  /** 進行中の滑らかな送りの行き先。 */
  readonly glideTarget: () => number | undefined
  /** 滑らかな送りを `px` だけ進める。行き先に着いたら `scrollend` を送る。 */
  readonly glideStep: (px: number) => void
  /** 利用者がスクロールした。 */
  readonly userScrollTo: (top: number) => void
  /** 瞬時の送りの `scroll` を届ける。ブラウザは送った直後でなく次のフレームで届ける。 */
  readonly deliverScroll: () => void
  /** 面の上端から見た、要素の上端の位置。 */
  readonly topOf: (element: Element) => number
  readonly remove: () => void
}

/** 高さ `height` の行の要素。`attributes` は印。 */
export function paperRow(
  height: number,
  attributes: Readonly<Record<string, string>> = {},
): HTMLElement {
  const row = document.createElement("div")
  row.dataset["height"] = String(height)
  for (const [name, value] of Object.entries(attributes)) {
    row.setAttribute(name, value)
  }
  return row
}

export function createPaperScroller(portHeight: number): PaperScroller {
  const scroller = document.createElement("div")
  scroller.style.overflowY = "auto"
  const root = document.createElement("div")
  scroller.append(root)
  document.body.append(scroller)

  let port = portHeight
  let top = 0
  let target: number | undefined = undefined
  const lastTop = (): number => Math.max(heightOf(root) - port, 0)
  const topNow = (): number => {
    top = Math.min(Math.max(top, 0), lastTop())
    return top
  }
  const deliverScroll = (): void => {
    document.dispatchEvent(new Event("scroll"))
  }
  const put = (next: number): void => {
    top = next
    deliverScroll()
  }

  Object.defineProperties(scroller, {
    scrollHeight: { get: () => Math.max(heightOf(root), port) },
    clientHeight: { get: () => port },
    scrollTop: { get: topNow },
    scrollTo: {
      value: (options: ScrollToOptions) => {
        if (options.behavior === "smooth") {
          target = options.top
          return
        }
        target = undefined
        top = options.top ?? 0
      },
    },
    scrollBy: {
      value: (options: ScrollToOptions) => {
        target = undefined
        top = topNow() + (options.top ?? 0)
      },
    },
  })
  scroller.getBoundingClientRect = () => new DOMRect(0, 0, 0, port)
  // 行の要素は後から足されるので、位置は読まれたときに木から計算する。
  const original = Object.getOwnPropertyDescriptor(Element.prototype, "getBoundingClientRect")
  Element.prototype.getBoundingClientRect = function rectOf(this: Element): DOMRect {
    return root.contains(this)
      ? new DOMRect(0, offsetIn(root, this) - topNow(), 0, heightOf(this))
      : new DOMRect()
  }

  return {
    scroller,
    root,
    setPort: (height) => {
      port = height
    },
    glideTarget: () => target,
    glideStep: (px) => {
      if (target === undefined) {
        return
      }
      const arrived = topNow() + px >= target
      put(Math.min(topNow() + px, target))
      if (arrived) {
        target = undefined
        document.dispatchEvent(new Event("scrollend"))
      }
    },
    userScrollTo: put,
    deliverScroll,
    topOf: (element) => offsetIn(root, element) - topNow(),
    remove: () => {
      scroller.remove()
      if (original !== undefined) {
        Object.defineProperty(Element.prototype, "getBoundingClientRect", original)
      }
    },
  }
}

/** 閉じた `<details>` の中は高さを持たない。 */
function heightOf(element: Element): number {
  if (element instanceof HTMLElement && element.dataset["height"] !== undefined) {
    return Number(element.dataset["height"])
  }
  if (element instanceof HTMLDetailsElement && !element.open) {
    return 0
  }
  return [...element.children].reduce((sum, child) => sum + heightOf(child), 0)
}

function offsetIn(root: Element, element: Element): number {
  let offset = 0
  for (
    let current = element;
    current !== root && current.parentElement !== null;
    current = current.parentElement
  ) {
    for (
      let before = current.previousElementSibling;
      before !== null;
      before = before.previousElementSibling
    ) {
      offset += heightOf(before)
    }
  }
  return offset
}
