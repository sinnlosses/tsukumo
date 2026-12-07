// 出している中身が変わったら（自分で前後へ移った・新しいターンに連れていかれた・地図とレポートを入れ替えた）、その先頭から読ませるフック。
// 過去のやり取りへ移って戻ったときは、そのやり取りで最後に読んでいた見出しの位置から見せる（ページを開いているあいだだけ覚える）。
//
// 先頭へ戻すのは `scrollTop` ではなく `scrollIntoView` で、どの祖先が転がっているかを呼ぶ側が知らなくても、転がる祖先を全部たどって動かす。
// 実際に転がる祖先は、広い画面も狭い画面（≤760px）も `main[data-region="main"]` で、ページ自身は転がらない。
// 狭い画面の背の低い窓だけは `#app` も転がるので、ここでの送りが頭を画面の外へ送ることがある。
// 答え待ちのあいだは `#app` を答え待ちのカードの送り（`PendingAskCard`）に任せ、最初に転がる祖先だけを先頭へ揃える。
// 両方が `#app` を動かすと後に走ったほうが勝ち、カードの下端が画面の外に出る。
// 読み位置を戻すときも差を測って最初に転がる祖先だけを動かすので、転がる祖先を自分で探す（`scrollerOf`）。

import { useRef, useState, type RefObject } from "react"

import { useEventListener } from "../../../../../../hooks/use-event-listener.ts"
import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"
import { useMountEffect } from "../../../../../../hooks/use-mount-effect.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { subscribeScrollFrame } from "../../../../../../utils/scroll-frame.ts"
import { scrollerOf } from "../../../../../../utils/scroller.ts"
import { hasInquiry } from "../../../domain/inquiry-answer.ts"
import { readableHeadings } from "../../../domain/report-heading.ts"
import {
  rememberedPosition,
  useReadingPosition,
  type ReadingPosition,
} from "../../../stores/reading-position.ts"
import { readingPositionOf, scrollDeltaToRestore } from "../domain/reading-position.ts"

/** いま出している中身。`none` は先頭へ戻す相手が無い（始め方の一覧を出している）とき。 */
export type ShownTarget =
  | { readonly kind: "none" }
  | { readonly kind: "work" | "report"; readonly turnId: number }

/** 出している中身が変わるたびに、`scrollerRef` の入れ物を先頭（覚えた読み位置があればそこ）へ戻す。`none` のときは戻さない。 */
export function useActiveTurnScroll(
  scrollerRef: RefObject<HTMLElement | null>,
  shownTarget: ShownTarget,
): void {
  const shownRef = useRef<ShownTarget>({ kind: "none" })
  const currentRef = useRef<ShownPosition | undefined>(undefined)
  const geometryRef = useRef<ScrollGeometry | undefined>(undefined)
  const [stableTarget, setStableTarget] = useState(shownTarget)
  if (!isSameTarget(stableTarget, shownTarget)) {
    setStableTarget(shownTarget)
  }

  function resolve(): void {
    const root = scrollerRef.current
    geometryRef.current = root === null ? undefined : resolveGeometry(root)
  }
  function onScroll(): void {
    const root = scrollerRef.current
    const current = shownRef.current
    if (root === null || current.kind !== "report") {
      return
    }
    currentRef.current = {
      generation: useSession.getState().generation,
      turnId: current.turnId,
      position: measure(root, geometryRef),
    }
  }

  useMountEffect(() => {
    resolve()
    return subscribeScrollFrame(onScroll)
  })
  useEventListener(window, "resize", resolve)

  useExternalSync(() => {
    const shown = stableTarget
    const previous = shownRef.current
    shownRef.current = shown

    const store = useReadingPosition.getState()
    const generation = useSession.getState().generation
    if (previous.kind === "report") {
      const left = currentRef.current
      if (
        left?.generation === generation &&
        left.turnId === previous.turnId &&
        left.position !== undefined
      ) {
        store.remember(generation, previous.turnId, left.position)
      } else {
        store.forget(generation, previous.turnId)
      }
    }
    currentRef.current = undefined

    const scroller = scrollerRef.current
    if (scroller === null || shown.kind === "none") {
      return
    }
    const closedJustNow = previous.kind === "work" && previous.turnId === shown.turnId
    const remembered = rememberedPosition(useReadingPosition.getState(), generation, shown.turnId)
    if (shown.kind === "report" && !closedJustNow && remembered !== undefined) {
      if (restore(scroller, remembered, geometryRef)) {
        currentRef.current = { generation, turnId: shown.turnId, position: remembered }
        return
      }
    }
    if (hasInquiry(useSession.getState().state)) {
      scrollNearestScrollerToStart(scroller)
    } else {
      scroller.scrollIntoView({ block: "start" })
    }
  }, [scrollerRef, stableTarget])
}

function isSameTarget(a: ShownTarget, b: ShownTarget): boolean {
  if (a.kind === "none" || b.kind === "none") {
    return a.kind === b.kind
  }
  return a.kind === b.kind && a.turnId === b.turnId
}

type ShownPosition = {
  readonly generation: number
  readonly turnId: number
  readonly position?: ReadingPosition
}

function measure(
  root: HTMLElement,
  geometryRef: RefObject<ScrollGeometry | undefined>,
): ReadingPosition | undefined {
  const { baseline } = baselineOf(root, geometryRef)
  return readingPositionOf(headingTopsOf(root), baseline)
}

function restore(
  root: HTMLElement,
  position: ReadingPosition,
  geometryRef: RefObject<ScrollGeometry | undefined>,
): boolean {
  const { scroller, baseline } = baselineOf(root, geometryRef)
  const delta = scrollDeltaToRestore(headingTopsOf(root), position, baseline)
  if (delta === undefined) {
    return false
  }
  scroller.scrollBy({ top: delta, behavior: "instant" })
  return true
}

/** `root.scrollIntoView({ block: "start" })` と同じ位置へ、最初に転がる祖先だけを送る。 */
function scrollNearestScrollerToStart(root: HTMLElement): void {
  const scroller = scrollerOf(root)
  const scrollportTop =
    scroller === document.documentElement
      ? 0
      : scroller.getBoundingClientRect().top + scroller.clientTop
  const margin = Number.parseFloat(getComputedStyle(root).scrollMarginTop)
  const top = root.getBoundingClientRect().top - (Number.isFinite(margin) ? margin : 0)
  scroller.scrollBy({ top: top - scrollportTop, behavior: "instant" })
}

function headingTopsOf(root: HTMLElement): readonly number[] {
  return readableHeadings(root).map((heading) => heading.getBoundingClientRect().top)
}

/** 購読を張るときに解く、転がる祖先と札の頭の高さ。 */
type ScrollGeometry = { readonly scroller: Element; readonly headHeight: number }

function resolveGeometry(root: HTMLElement): ScrollGeometry {
  const headHeight = Number.parseFloat(
    getComputedStyle(root).getPropertyValue("--turn-card-head-height"),
  )
  return { scroller: scrollerOf(root), headHeight: Number.isFinite(headHeight) ? headHeight : 0 }
}

/** 転がる祖先と、読む面の基準の線（祖先の上端＋札の頭の高さ）。解いていなければここで解く。 */
function baselineOf(
  root: HTMLElement,
  geometryRef: RefObject<ScrollGeometry | undefined>,
): { readonly scroller: Element; readonly baseline: number } {
  const { scroller, headHeight } = geometryRef.current ?? resolveGeometry(root)
  const top = scroller === document.documentElement ? 0 : scroller.getBoundingClientRect().top
  return { scroller, baseline: top + headHeight }
}
