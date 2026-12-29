// メインビューの位置。書いているあいだは末尾へ追従し、完了したら頭へ移し、上へ送って読んでいる利用者は読んでいる場所を保つ。
// 別のやり取りへ替わったときの先頭と読み位置は `useActiveTurnScroll`、答え待ちの札までの送りは `useInquiryScroll` が受け持つ。

import { useRef, useState, type RefObject } from "react"

import { hasInquiry } from "../../../../../../../shared/session/conversation-moment.ts"
import { useBeforePaintSync } from "../../../../../../hooks/use-before-paint-sync.ts"
import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"
import { useMountEffect } from "../../../../../../hooks/use-mount-effect.ts"
import {
  prefersReducedMotionNow,
  smoothScrollBehavior,
} from "../../../../../../stores/gear-preference-seed.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { scrollerOf, scrollWithinDocument } from "../../../../../../utils/scroller.ts"
import {
  positionMoveOf,
  type PaperStage,
  type PositionMotion,
  type PositionMove,
} from "../domain/position-move.ts"
import {
  isAwayFromTail,
  lastTopOf,
  leaveAfterScroll,
  type ReaderPlace,
  type TailLeave,
} from "../domain/reader-place.ts"
import {
  closedDetailsAround,
  findMarked,
  openDetailsAround,
  readingAnchorOf,
  readingElementIn,
  readingTopOf,
  turnCardHeadHeightOf,
  type ReadingAnchor,
  type ReadingBand,
} from "../domain/reading-anchor.ts"
import { tailReturnOf, type TailReturn } from "../domain/tail-return.ts"
import { isUpwardKey } from "../domain/upward-key.ts"

const AT_TAIL = { kind: "tail" } as const satisfies ReaderPlace

export type TailReturnModel = {
  readonly tail: TailReturn
  /** 流れの末尾まで転がす。 */
  readonly onReturn: () => void
}

/** いま出している中身。`turnId` は札のやり取りで、札が無ければ持たない。 */
type ShownPaper = {
  readonly stage: PaperStage
  readonly turnId?: number
}

/** 滑らかに末尾へ送っている最中か。`returning` は「末尾へ」の口で戻るあいだ。 */
type Glide = "none" | "following" | "returning"

/**
 * 完了のあと、読んでいた場所に合わせているか。`seeking` は目印の要素が描かれるのを待つあいだ。
 * `holding` は、畳みの開く動きと遅れて描かれる図のぶんを、利用者の次の操作まで合わせ直すあいだ。
 */
type Settling = "none" | "seeking" | "holding"

/** 上へ送る操作が位置を動かし始めるのを待っているか。`missed` は、待つあいだに中身が増えて追従を見送ったとき。 */
type Yielding = { readonly kind: "none" | "waiting" | "missed"; readonly frame: number }

const NOT_YIELDING = { kind: "none", frame: 0 } as const satisfies Yielding

/** キーを押してから位置が動き始めるまでは、Chromium で 40 ミリ秒ほど空く。それより長いフレームの数。 */
const YIELDED_FRAMES = 10

/** 中身の器に付ける、消えている途中の印（`turn-card/layout.css` が読む）。 */
const LEAVING_ATTRIBUTE = "data-paper-leaving"

/**
 * @param rootRef メインビューの根（転がる祖先をここから辿る）
 * @param count 並んでいる行の件数
 * @param onLeft `leaving` を終えて確定版を描いてよくなったとき。描き直しをまたいで同じ関数を渡す（替わると消し直す）
 */
export function usePaperPosition(
  rootRef: RefObject<HTMLElement | null>,
  shown: ShownPaper,
  count: number,
  onLeft: () => void,
): TailReturnModel {
  const { stage, turnId } = shown
  const [leave, setLeave] = useState<TailLeave>(AT_TAIL)
  // `opening` は、別のやり取りへ替わってから `useActiveTurnScroll` の送りが済むまで。
  const shownRef = useRef<ShownPaper | { readonly stage: "opening"; readonly turnId?: never }>({
    stage: "resting",
  })
  const countRef = useRef(count)
  const readerRef = useRef<ReaderPlace>(AT_TAIL)
  const anchorElementRef = useRef<{ readonly element?: Element }>({})
  // 最後に見たか、自分で動かした位置。これと違う位置は、利用者の操作かほかの送りによる。
  const topRef = useRef(0)
  const glideRef = useRef<Glide>("none")
  const glideTopRef = useRef(0)
  const yieldingRef = useRef<Yielding>(NOT_YIELDING)
  const settlingRef = useRef<Settling>("none")
  // 完了した時点で決めた動き。消えているあいだに利用者がスクロールしても変えない。
  const closingRef = useRef<PositionMove>({ kind: "to-head", swap: "instant" })

  function stopYielding(): void {
    cancelAnimationFrame(yieldingRef.current.frame)
    yieldingRef.current = NOT_YIELDING
  }

  function putReader(reader: ReaderPlace): void {
    readerRef.current = reader
    // 目印は転がるたびに替わるので、描き直しの材料には入れない。
    setLeave((previous) => {
      if (reader.kind === "tail") {
        return AT_TAIL
      }
      return previous.kind === "above" && previous.countWhenLeft === reader.countWhenLeft
        ? previous
        : { kind: "above", countWhenLeft: reader.countWhenLeft }
    })
  }

  function measureAnchor(root: HTMLElement): ReadingAnchor {
    const band = readingBandOf(root)
    const element = readingElementIn(root, band)
    anchorElementRef.current = element === undefined ? {} : { element }
    return element === undefined ? { kind: "none" } : readingAnchorOf(element, band)
  }

  function remeasure(root: HTMLElement): void {
    const reader = readerRef.current
    if (reader.kind === "above") {
      putReader({ ...reader, anchor: measureAnchor(root) })
    }
  }

  function scrollInstantly(scroller: Element, top: number): void {
    glideRef.current = "none"
    scroller.scrollTo({ top, behavior: "instant" })
    topRef.current = scroller.scrollTop
  }

  function glideToTail(scroller: Element, glide: Exclude<Glide, "none">): void {
    const last = lastTopOf(scroller)
    const behavior = smoothScrollBehavior()
    if (behavior === "instant") {
      scrollInstantly(scroller, last)
      return
    }
    // 同じ行き先へ送り直すと、動きが速さ 0 から始まり直す。
    const underway = glideRef.current !== "none" && glideTopRef.current === last
    glideRef.current = last - scroller.scrollTop < 1 ? "none" : glide
    if (glideRef.current !== "none" && !underway) {
      glideTopRef.current = last
      scroller.scrollTo({ top: last, behavior })
    }
  }

  function toHead(root: HTMLElement): void {
    if (glideRef.current !== "none") {
      // 頭にいて動く距離が 0 のときも、進行中の追従を止める。
      const scroller = scrollerOf(root)
      scrollInstantly(scroller, scroller.scrollTop)
    }
    // 答え待ちの札の送りも `#app` を動かすので、札があるときは最初に転がる祖先だけを動かす。
    scrollWithinDocument(root, {
      block: "start",
      behavior: "instant",
      upTo: hasInquiry(useSession.getState().state) ? "first-scroller" : "document",
    })
    topRef.current = scrollerOf(root).scrollTop
  }

  function hold(root: HTMLElement, anchor: ReadingAnchor): void {
    if (anchor.kind === "none") {
      remeasure(root)
      return
    }
    const search = findMarked(root, anchor.target, anchorElementRef.current.element)
    if (search.kind === "drawing") {
      return
    }
    const seeking = settlingRef.current === "seeking"
    if (search.kind === "gone") {
      settlingRef.current = "none"
      if (seeking) {
        toHead(root)
      } else {
        remeasure(root)
      }
      return
    }
    const { element, target } = search
    if (seeking) {
      openDetailsAround(element)
      settlingRef.current = "holding"
    }
    if (closedDetailsAround(element) !== undefined) {
      remeasure(root)
      return
    }
    anchorElementRef.current = { element }
    if (readerRef.current.kind === "above") {
      readerRef.current = { ...readerRef.current, anchor: { ...anchor, target } }
    }
    const delta = readingTopOf(element) - readingBandOf(root).top - anchor.offsetPx
    if (delta !== 0) {
      const scroller = scrollerOf(root)
      scrollInstantly(scroller, scroller.scrollTop + delta)
    }
  }

  function move(root: HTMLElement, position: PositionMove): void {
    const scroller = scrollerOf(root)
    switch (position.kind) {
      case "follow-tail":
        if (position.pace === "instant") {
          scrollInstantly(scroller, lastTopOf(scroller))
        } else {
          glideToTail(scroller, glideRef.current === "returning" ? "returning" : "following")
        }
        break
      case "to-head":
        toHead(root)
        break
      case "hold":
        hold(root, position.anchor)
        break
    }
  }

  function onScroll(): void {
    const root = rootRef.current
    if (root === null) {
      return
    }
    const scroller = scrollerOf(root)
    const last = lastTopOf(scroller)
    const previousTop = Math.min(topRef.current, last)
    const top = scroller.scrollTop
    topRef.current = top
    if (top === previousTop) {
      return
    }
    settlingRef.current = "none"
    const { stage: scrolled } = shownRef.current
    if (glideRef.current !== "returning" && (scrolled === "following" || scrolled === "asking")) {
      const next = leaveAfterScroll(readerRef.current, previousTop, scroller, countRef.current)
      if (next.kind === "above" && glideRef.current === "following") {
        // 上への送りの `scroll` が届く前に始まった追従は、放っておくと末尾へ連れ戻す。
        scrollInstantly(scroller, top)
      }
      putReader(next.kind === "tail" ? AT_TAIL : { ...next, anchor: measureAnchor(root) })
    }
    if (last - top < 1) {
      glideRef.current = "none"
    }
  }

  function onLayoutChange(root: HTMLElement, kind: "grew" | "resized"): void {
    const scroller = scrollerOf(root)
    const top = Math.min(topRef.current, lastTopOf(scroller))
    const following = shownRef.current.stage === "following" && readerRef.current.kind === "tail"
    // 中身を差し替える途中で面が一度縮むと、位置が切り詰められる。戻してから追従し、上への送りに数えない。
    // 差し替えの途中で呼ばれることもあるので、まだ戻せないぶんは `topRef` に残す。
    if (scroller.scrollTop < top) {
      if (following && yieldingRef.current.kind === "none") {
        scroller.scrollTo({ top, behavior: "instant" })
        glideTopRef.current = top
      } else {
        topRef.current = scroller.scrollTop
      }
    }
    if (following && yieldingRef.current.kind !== "none") {
      yieldingRef.current = { ...yieldingRef.current, kind: "missed" }
      return
    }
    if (shownRef.current.stage === "asking") {
      remeasure(root)
      return
    }
    if (shownRef.current.stage === "following" || settlingRef.current !== "none") {
      // 滑らかな追従の最中に面の大きさが変わったら、瞬時に送って動きを切らずに行き先だけを替える。
      const cause = { kind: glideRef.current === "none" ? kind : "grew" } as const
      move(root, positionMoveOf(cause, readerRef.current, motionNow()))
    }
  }

  function onScrollEnd(): void {
    const root = rootRef.current
    const glide = glideRef.current
    glideRef.current = "none"
    if (root === null || glide !== "returning") {
      return
    }
    // 滑らかな転がりは、慣性で続く利用者の転がりに打ち消されると途中で止まる。
    const scroller = scrollerOf(root)
    if (isAwayFromTail(scroller)) {
      scrollInstantly(scroller, lastTopOf(scroller))
    }
  }

  /** 上へ送る操作が来たら、進行中の追従をその場で止める。止めないと、操作で動く前に末尾へ連れ戻す。 */
  function onReaderInput(upward: boolean): void {
    settlingRef.current = "none"
    const root = rootRef.current
    // WebKit は位置を動かしてから入力を届けることがある。先に読まないと、その動きを自分の送りに数える。
    onScroll()
    if (!upward || root === null || glideRef.current === "returning") {
      return
    }
    if (glideRef.current === "following") {
      const scroller = scrollerOf(root)
      scrollInstantly(scroller, scroller.scrollTop)
    }
    yieldToInput(root)
  }

  function yieldToInput(root: HTMLElement): void {
    stopYielding()
    let framesLeft = YIELDED_FRAMES
    const onFrame = (): void => {
      framesLeft -= 1
      const { kind } = yieldingRef.current
      if (framesLeft > 0) {
        yieldingRef.current = { kind, frame: requestAnimationFrame(onFrame) }
        return
      }
      yieldingRef.current = NOT_YIELDING
      if (kind === "missed") {
        onLayoutChange(root, "grew")
      }
    }
    yieldingRef.current = { kind: "waiting", frame: requestAnimationFrame(onFrame) }
  }

  function decideClosing(root: HTMLElement): PositionMove {
    remeasure(root)
    closingRef.current = positionMoveOf(
      { kind: "closed", headDistancePx: scrollerOf(root).scrollTop },
      readerRef.current,
      motionNow(),
    )
    return closingRef.current
  }

  function onClosed(root: HTMLElement): void {
    const position = closingRef.current
    if (position.kind === "hold" && position.anchor.kind === "none") {
      toHead(root)
      return
    }
    if (position.kind === "hold") {
      settlingRef.current = "seeking"
    }
    move(root, position)
  }

  useBeforePaintSync(() => {
    const previous = shownRef.current
    const root = rootRef.current
    settlingRef.current = "none"
    const sameTurn = previous.turnId === turnId
    const wasWorking = previous.stage === "following" || previous.stage === "asking"
    if (stage === "leaving") {
      // 描いていた続きでない（付け直した・過去のやり取りを見ている・消えている途中でほかを選んだ）なら、消さずに替える。
      if (sameTurn && wasWorking && root !== null) {
        shownRef.current = { ...previous, stage }
        const position = decideClosing(root)
        const frame = root.querySelector("[data-main-view-content]")
        if (position.kind === "to-head" && position.swap === "fade" && frame !== null) {
          return fadeOut(frame, onLeft)
        }
      }
      onLeft()
      return undefined
    }
    if (sameTurn && (wasWorking || previous.stage === "leaving")) {
      shownRef.current = { ...previous, stage }
      if (previous.stage === "leaving" && stage === "resting" && root !== null) {
        onClosed(root)
      }
      return undefined
    }
    shownRef.current = { stage: "opening" }
    glideRef.current = "none"
    putReader(AT_TAIL)
    return undefined
  }, [stage, turnId, rootRef, onLeft])

  useBeforePaintSync(() => {
    countRef.current = count
    const root = rootRef.current
    if (root !== null) {
      onLayoutChange(root, "grew")
    }
  }, [count, rootRef])

  // `useActiveTurnScroll` が先頭か読み位置へ送ったあとに走らせる。
  useExternalSync(() => {
    const root = rootRef.current
    if (shownRef.current.stage !== "opening" || root === null) {
      return
    }
    shownRef.current = { stage, ...(turnId === undefined ? {} : { turnId }) }
    topRef.current = scrollerOf(root).scrollTop
    if (stage === "following") {
      move(root, positionMoveOf({ kind: "opened" }, readerRef.current, motionNow()))
    }
  }, [stage, turnId, rootRef])

  useMountEffect(() => {
    const root = rootRef.current
    if (root === null) {
      return undefined
    }
    const scroller = scrollerOf(root)
    const mutations = new MutationObserver(() => {
      onLayoutChange(root, "grew")
    })
    mutations.observe(root, { subtree: true, childList: true })
    const sizes = new ResizeObserver((entries) => {
      if (entries.some((entry) => entry.target === scroller)) {
        onLayoutChange(root, "resized")
      } else if (readerRef.current.kind === "above") {
        // 末尾を見ているあいだは根の大きさで追従しない。追従すると、利用者が畳みを開いただけで末尾へ送る。
        onLayoutChange(root, "grew")
      }
    })
    sizes.observe(scroller)
    sizes.observe(root)
    const listening = new AbortController()
    const passive = { capture: true, passive: true, signal: listening.signal }
    document.addEventListener("scroll", onScroll, passive)
    document.addEventListener("scrollend", onScrollEnd, passive)
    const isInside = (event: Event): boolean =>
      event.target instanceof Node && scroller.contains(event.target)
    document.addEventListener(
      "wheel",
      (event) => {
        if (isInside(event)) {
          onReaderInput(event.deltaY < 0)
        }
      },
      passive,
    )
    document.addEventListener(
      "keydown",
      ({ key, isComposing, shiftKey, target }) => {
        onReaderInput(
          isUpwardKey({ key, isComposing, shiftKey, ...(target === null ? {} : { target }) }),
        )
      },
      passive,
    )
    // スクロールバーを押したときは、転がる要素そのものに届く。
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (isInside(event)) {
          onReaderInput(event.target === scroller)
        }
      },
      passive,
    )
    const touch: { y?: number } = {}
    const onTouch = (event: TouchEvent): void => {
      const y = event.touches[0]?.clientY
      if (y !== undefined && isInside(event)) {
        onReaderInput(touch.y !== undefined && y > touch.y)
        touch.y = y
      }
    }
    document.addEventListener(
      "touchstart",
      (event) => {
        delete touch.y
        onTouch(event)
      },
      passive,
    )
    document.addEventListener("touchmove", onTouch, passive)
    return () => {
      listening.abort()
      stopYielding()
      mutations.disconnect()
      sizes.disconnect()
    }
  })

  return {
    tail: tailReturnOf(leave, count, stage !== "resting"),
    onReturn: () => {
      const root = rootRef.current
      if (root !== null) {
        stopYielding()
        putReader(AT_TAIL)
        glideToTail(scrollerOf(root), "returning")
      }
    },
  }
}

/**
 * 器を消し、消え終わったら `onGone` を1回だけ呼ぶ。返す関数は、印を外して待ちをやめる。
 * 遷移が取り消されたとき（器が外れた・隠れた）と、遷移が始まらなかったときも呼ぶ。
 */
function fadeOut(frame: Element, onGone: () => void): () => void {
  const waiting = new AbortController()
  const finish = (): void => {
    if (!waiting.signal.aborted) {
      waiting.abort()
      onGone()
    }
  }
  frame.setAttribute(LEAVING_ATTRIBUTE, "")
  const fades = frame
    .getAnimations()
    .filter(
      (animation) =>
        "transitionProperty" in animation && animation.transitionProperty === "opacity",
    )
  void Promise.all(fades.map((fade) => fade.finished)).then(finish, finish)
  document.addEventListener("visibilitychange", finish, { signal: waiting.signal })
  return () => {
    waiting.abort()
    frame.removeAttribute(LEAVING_ATTRIBUTE)
  }
}

function motionNow(): PositionMotion {
  return prefersReducedMotionNow() || document.hidden ? "reduced" : "animated"
}

function readingBandOf(root: HTMLElement): ReadingBand {
  const rect = scrollerOf(root).getBoundingClientRect()
  return { top: rect.top + turnCardHeadHeightOf(root), bottom: rect.bottom }
}
