// メインビューの中身と大きさの変化、スクロールの購読。

import type { RefObject } from "react"

import { useMountEffect } from "../../../../../../hooks/use-mount-effect.ts"
import { scrollerOf } from "../../../../../../utils/scroller.ts"

export type PaperWatch = {
  readonly onLayoutChange: (root: HTMLElement, kind: "grew" | "resized") => void
  /** 根の大きさの変化でも、中身が増えたとして扱うか。 */
  readonly watchesRootSize: () => boolean
  readonly onScroll: () => void
  readonly onScrollEnd: () => void
  readonly onUnmount: () => void
}

/** @param watch マウントした時点の関数を呼び続ける */
export function usePaperWatch(rootRef: RefObject<HTMLElement | null>, watch: PaperWatch): void {
  useMountEffect(() => {
    const root = rootRef.current
    if (root === null) {
      return undefined
    }
    const scroller = scrollerOf(root)
    const mutations = new MutationObserver(() => {
      watch.onLayoutChange(root, "grew")
    })
    mutations.observe(root, { subtree: true, childList: true })
    const sizes = new ResizeObserver((entries) => {
      if (entries.some((entry) => entry.target === scroller)) {
        watch.onLayoutChange(root, "resized")
      } else if (watch.watchesRootSize()) {
        watch.onLayoutChange(root, "grew")
      }
    })
    sizes.observe(scroller)
    sizes.observe(root)
    const listening = new AbortController()
    const passive = { capture: true, passive: true, signal: listening.signal }
    document.addEventListener("scroll", watch.onScroll, passive)
    document.addEventListener("scrollend", watch.onScrollEnd, passive)
    return () => {
      listening.abort()
      watch.onUnmount()
      mutations.disconnect()
      sizes.disconnect()
    }
  })
}
