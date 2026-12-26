// 押すと開くポップオーバーの開閉。
// ボタンを2つ以上持てるので、押した口はコールバック ref で集める。

import { useRef, useState, type RefCallback, type RefObject } from "react"

import { useDismissSignal, type DismissCause } from "./use-dismiss-signal.ts"

type Popover = {
  readonly open: boolean
  readonly onToggle: () => void
  /** フォーカスは動かさずに閉じる。 */
  readonly close: () => void
  readonly toggleRef: RefCallback<HTMLButtonElement>
}

type PopoverOptions = {
  /** この箱の外を押すと閉じる。 */
  readonly rootRef: RefObject<HTMLElement | null>
  /** `rootRef` の外にあっても、押して閉じない箱。 */
  readonly extraRootRefs?: readonly RefObject<HTMLElement | null>[]
  /** 真のとき、この箱の外の要素へフォーカスが移っても閉じる。 */
  readonly focusOutside?: boolean
  /** 開閉が変わるたびに、開閉の直後に呼ぶ。 */
  readonly onReset: () => void
}

export function usePopover(options: PopoverOptions): Popover {
  const { rootRef, extraRootRefs = [], focusOutside, onReset } = options
  const [open, setOpen] = useState(false)
  const toggleNodes = useRef(new Set<HTMLButtonElement>())

  function onToggle(): void {
    setOpen((wasOpen) => !wasOpen)
    onReset()
  }

  function close(): void {
    setOpen(false)
    onReset()
  }

  const toggleRef: RefCallback<HTMLButtonElement> = (node) => {
    // cleanup を返す形なので React 19 は `null` で呼び直さない（外れるのは下の cleanup）。
    if (node === null) {
      return
    }
    const nodes = toggleNodes.current
    nodes.add(node)
    return () => {
      nodes.delete(node)
    }
  }

  function onDismiss(cause: DismissCause): void {
    close()
    if (cause === "escape") {
      // 集めた口のうち見えているのは1つだけで、見えていない口は `display: none` なので `.focus()` が効かない。
      for (const node of toggleNodes.current) {
        node.focus()
      }
    }
  }

  useDismissSignal({ open, rootRefs: [rootRef, ...extraRootRefs], focusOutside, onDismiss })

  return { open, onToggle, close, toggleRef }
}
