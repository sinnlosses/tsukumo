// メインビューの位置。送信・追従・完了・選んだやり取りへの移動・ほかの画面から戻ったときの位置を、ここだけで決める。
// 例外は、お伺いの札までの送り（`useInquiryScroll`）。

import { useEffectEvent, useRef, useState, type RefObject } from "react"
import { flushSync } from "react-dom"
import { isDeepEqual } from "remeda"

import { hasInquiry } from "../../../../../../../shared/session/conversation-moment.ts"
import { whenFiguresSettled } from "../../../../../../features/report/figure-settle.ts"
import { useBeforePaintSync } from "../../../../../../hooks/use-before-paint-sync.ts"
import {
  prefersReducedMotionNow,
  smoothScrollBehavior,
} from "../../../../../../stores/gear-preference-seed.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { fadeOut } from "../../../../../../utils/opacity-fade.ts"
import { scrollerOf, scrollWithinDocument } from "../../../../../../utils/scroller.ts"
import { turnElementOf } from "../../../domain/turn-mark.ts"
import { useFoldedTurns } from "../../../stores/folded-turn.ts"
import { useOpenedTurns } from "../../../stores/opened-turn.ts"
import {
  chooseReadingTurn,
  followChosenTurn,
  releaseChosenTurn,
  releaseMovedTurn,
  writeReadingTurn,
} from "../../../stores/reading-turn.ts"
import {
  followNewestTurn,
  settleTravel,
  type TurnTravel,
  useTurnTravel,
} from "../../../stores/turn-travel.ts"
import {
  headGapOf,
  isHiddenPaper,
  readingBandOf,
  readingTurnIn,
  turnIdAround,
} from "../domain/paper-measure.ts"
import {
  positionMoveOf,
  type PaperStage,
  type PositionCause,
  type PositionMotion,
  type PositionMove,
} from "../domain/position-move.ts"
import {
  isAwayFromTail,
  lastTopOf,
  type PaperNow,
  placeAfterScroll,
  placeAfterToggle,
  placeAtRest,
  type ReaderPlace,
} from "../domain/reader-place.ts"
import {
  closedDetailsAround,
  findMarked,
  openDetailsAround,
  readingAnchorOf,
  readingElementIn,
  readingTopOf,
  turnAnchorOf,
  type ReadingAnchor,
} from "../domain/reading-anchor.ts"
import { tailReturnOf, type TailReturn } from "../domain/tail-return.ts"
import { foldableTurnIds } from "../domain/turn-fold.ts"
import type { TurnStreamItem } from "../domain/turn-stream.ts"
import { useInputYield } from "./use-input-yield.ts"
import { usePaperInput } from "./use-paper-input.ts"
import { usePaperWatch } from "./use-paper-watch.ts"
import { foldCandidatesOf, useTurnFoldWait } from "./use-turn-fold.ts"

const AT_TAIL = { kind: "tail" } as const satisfies ReaderPlace

export type PaperView = {
  readonly stage: PaperStage
  /** 並んだやり取り。末尾が最新。 */
  readonly items: readonly TurnStreamItem[]
}

export type PaperPosition = {
  readonly tail: TailReturn
  /** 最新のやり取りの依頼の上端より上を読んでいるか。 */
  readonly readingPast: boolean
  /** 押した行の画面上の位置を保って、やり取りを開閉する。 */
  readonly toggleTurn: (turnId: number) => void
}

type ShownPaper = { readonly stage: PaperStage; readonly newestId: number }

/** 滑らかに末尾へ送っている最中か。`returning` は下端の口で戻るあいだ。 */
type Glide = "none" | "following" | "returning"

/** 位置を保つ目印と、それを選んだ要素。`turnId` は、そのやり取りが畳まれて目印が消えたときの行き先。 */
type HeldAnchor = {
  readonly anchor: ReadingAnchor
  readonly element?: Element
  readonly turnId?: number
}

const NO_ANCHOR = { anchor: { kind: "none" } } as const satisfies HeldAnchor

/** 中身の器に付ける、消えている印（`turn-card/layout.css` が読む）。確定版に替わったあとも、図が描き終わるまで残る。 */
const LEAVING_ATTRIBUTE = "data-paper-leaving"

/**
 * @param rootRef メインビューの根（転がる祖先をここから辿る）
 * @param count 並んでいる行の件数
 * @param onLeft `leaving` を終えて確定版を描いてよくなったとき。描き直しをまたいで同じ関数を渡す（替わると消し直す）
 */
export function usePaperPosition(
  rootRef: RefObject<HTMLElement | null>,
  view: PaperView,
  count: number,
  onLeft: () => void,
): PaperPosition {
  const { stage, items } = view
  const newestId = items.at(-1)?.turn.id
  const travel = useTurnTravel((state) => state.travel)
  const travelling = isTravelling(travel, items)
  const [reader, setReader] = useState<ReaderPlace>(AT_TAIL)
  // ほかの画面を出しているあいだも残り、戻ったときの位置をここから決める。
  const shownRef = useRef<ShownPaper | undefined>(undefined)
  const countRef = useRef(count)
  const readerRef = useRef<ReaderPlace>(AT_TAIL)
  const anchorRef = useRef<HeldAnchor>(NO_ANCHOR)
  // 最後に見たか、自分で動かした位置。これと違う位置は、利用者の操作かほかの送りによる。
  const topRef = useRef(0)
  const glideRef = useRef<Glide>("none")
  const glideTopRef = useRef(0)
  const inputYield = useInputYield()
  // 完了のあと、読んでいた場所の要素が描かれるのを待っているか。
  const seekingRef = useRef(false)
  // 完了した時点で決めた動き。消えているあいだに利用者がスクロールしても変えない。
  const closingRef = useRef<PositionMove>({ kind: "hold" })

  function stopYielding(): void {
    inputYield.stop()
  }

  function putReader(next: ReaderPlace): void {
    readerRef.current = next
    setReader((previous) => (isDeepEqual(previous, next) ? previous : next))
  }

  function paperNow(root: HTMLElement): PaperNow {
    const newest = shownRef.current && turnElementOf(root, shownRef.current.newestId)
    const reached = newest === undefined || headGapOf(root, newest) <= 0
    return { count: countRef.current, newest: reached ? "reached" : "above" }
  }

  function keepAnchor(root: HTMLElement): void {
    const band = readingBandOf(root)
    const element = readingElementIn(root, band)
    anchorRef.current =
      element === undefined
        ? NO_ANCHOR
        : { anchor: readingAnchorOf(element, band), element, ...turnIdAround(element) }
  }

  function settlePlace(root: HTMLElement): void {
    putReader(placeAtRest(readerRef.current, scrollerOf(root), paperNow(root)))
  }

  function scrollInstantly(scroller: Element, top: number): void {
    glideRef.current = "none"
    scroller.scrollTo({ top, behavior: "instant" })
    topRef.current = scroller.scrollTop
    followChosenTurn(topRef.current)
  }

  /** 消えている途中の姿と、隠れた画面の寸法では印を動かさない。 */
  function markReading(): void {
    const root = rootRef.current
    const shown = shownRef.current
    if (root !== null && shown !== undefined && shown.stage !== "leaving" && !isHiddenPaper(root)) {
      writeReadingTurn((chosen) =>
        readingTurnIn(root, {
          ...chosen,
          stage: shown.stage,
          reader: readerRef.current.kind,
          printing: window.matchMedia("print").matches,
        }),
      )
    }
  }

  function glideToTail(scroller: Element, glide: Exclude<Glide, "none">): void {
    releaseChosenTurn()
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

  function toHead(root: HTMLElement, turnId: number): void {
    const scroller = scrollerOf(root)
    if (glideRef.current !== "none") {
      // 頭にいて動く距離が 0 のときも、進行中の追従を止める。
      scrollInstantly(scroller, scroller.scrollTop)
    }
    // 答え待ちの札の送りも `#app` を動かすので、札があるときは最初に転がる祖先だけを動かす。
    const turn = turnElementOf(root, turnId)
    scrollWithinDocument(turn ?? root, {
      block: "start",
      behavior: "instant",
      upTo: hasInquiry(useSession.getState().state) ? "first-scroller" : "document",
    })
    topRef.current = scroller.scrollTop
    settlePlace(root)
    if (turn === undefined) {
      keepAnchor(root)
    } else {
      anchorRef.current = { anchor: turnAnchorOf(turn, turnId, readingBandOf(root)) }
      chooseReadingTurn(turnId, scroller.scrollTop)
    }
  }

  function hold(root: HTMLElement): void {
    const { anchor, element: known, turnId } = anchorRef.current
    if (anchor.kind === "none") {
      keepAnchor(root)
      return
    }
    const search = findMarked(root, anchor.target, known)
    if (search.kind === "drawing") {
      return
    }
    const seeking = seekingRef.current
    seekingRef.current = false
    if (search.kind === "gone") {
      if (seeking && shownRef.current !== undefined) {
        toHead(root, shownRef.current.newestId)
        return
      }
      if (turnId !== undefined) {
        uncoverFoldedCard(root, turnId)
      }
      keepAnchor(root)
      return
    }
    const { element, target } = search
    if (seeking) {
      openDetailsAround(element)
    }
    if (closedDetailsAround(element) !== undefined) {
      keepAnchor(root)
      return
    }
    anchorRef.current = { ...anchorRef.current, element, anchor: { ...anchor, target } }
    const delta = readingTopOf(element) - readingBandOf(root).top - anchor.offsetPx
    if (delta !== 0) {
      const scroller = scrollerOf(root)
      // WebKit は端数を切り捨てるので、丸めないと目印が 1px 近くずれる。
      scrollInstantly(scroller, Math.round(scroller.scrollTop + delta))
    }
  }

  /** 読んでいたやり取りが畳まれたとき、カードを線より上に隠さない。 */
  function uncoverFoldedCard(root: HTMLElement, turnId: number): void {
    const card = turnElementOf(root, turnId)
    if (card?.dataset["turnForm"] !== "folded") {
      return
    }
    const hidden = readingBandOf(root).top - card.getBoundingClientRect().top
    if (hidden > 0) {
      const scroller = scrollerOf(root)
      scrollInstantly(scroller, scroller.scrollTop - hidden)
    }
  }

  function move(root: HTMLElement, position: PositionMove): void {
    const scroller = scrollerOf(root)
    switch (position.kind) {
      case "follow-tail":
        putReader(AT_TAIL)
        releaseChosenTurn()
        if (position.pace === "instant") {
          scrollInstantly(scroller, lastTopOf(scroller))
        } else {
          glideToTail(scroller, glideRef.current === "returning" ? "returning" : "following")
        }
        break
      case "to-head":
        toHead(root, position.turnId)
        break
      case "hold":
        hold(root)
        break
    }
  }

  function respond(root: HTMLElement, cause: PositionCause): void {
    move(root, positionMoveOf(cause, readerRef.current, motionNow()))
  }

  function readScroll(): void {
    const root = rootRef.current
    const shown = shownRef.current
    if (root === null || shown === undefined || isHiddenPaper(root)) {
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
    releaseMovedTurn(top)
    seekingRef.current = false
    if (last - top < 1) {
      glideRef.current = "none"
    }
    const resting = shown.stage === "resting"
    if (
      shown.stage === "leaving" ||
      glideRef.current === "returning" ||
      // 閉じる直前に始まった追従は、着くまで続ける。
      (resting && glideRef.current !== "none")
    ) {
      return
    }
    const next = resting
      ? placeAtRest(readerRef.current, scroller, paperNow(root))
      : placeAfterScroll(readerRef.current, previousTop, scroller, paperNow(root))
    if (next.kind === "above" && glideRef.current === "following") {
      // 上への送りの `scroll` が届く前に始まった追従は、放っておくと末尾へ連れ戻す。
      scrollInstantly(scroller, top)
    }
    putReader(next)
    if (resting || next.kind === "above") {
      keepAnchor(root)
    }
  }

  function onScroll(): void {
    readScroll()
    markReading()
  }

  function applyLayoutChange(root: HTMLElement, kind: "grew" | "resized"): void {
    const shown = shownRef.current
    if (shown === undefined || shown.stage === "leaving" || isHiddenPaper(root)) {
      return
    }
    const scroller = scrollerOf(root)
    const atTail = readerRef.current.kind === "tail"
    if ((shown.stage === "resting" || !atTail) && scroller.scrollTop > topRef.current) {
      // 瞬時の送りの `scroll` は次のフレームで届く。先に読まないと、送る前の位置へ戻す。
      readScroll()
    }
    const top = Math.min(topRef.current, lastTopOf(scroller))
    const following = shown.stage === "following" && atTail
    // 中身を差し替える途中で面が一度縮むと、位置が切り詰められる。戻してから追従し、上への送りに数えない。
    // 差し替えの途中で呼ばれることもあるので、まだ戻せないぶんは `topRef` に残す。
    if (scroller.scrollTop < top) {
      if (following && !inputYield.isWaiting()) {
        scroller.scrollTo({ top, behavior: "instant" })
        glideTopRef.current = top
      } else {
        topRef.current = scroller.scrollTop
      }
    }
    if (following && inputYield.postpone()) {
      return
    }
    if (shown.stage === "asking" && atTail) {
      return
    }
    if (shown.stage === "resting" && glideRef.current === "none") {
      hold(root)
      settlePlace(root)
      return
    }
    // 滑らかな追従の最中に面の大きさが変わったら、瞬時に送って動きを切らずに行き先だけを替える。
    respond(root, { kind: glideRef.current === "none" ? kind : "grew" })
  }

  function onLayoutChange(root: HTMLElement, kind: "grew" | "resized"): void {
    applyLayoutChange(root, kind)
    markReading()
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
    seekingRef.current = false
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
    inputYield.start(() => {
      onLayoutChange(root, "grew")
    })
  }

  function decideClosing(root: HTMLElement, turnId: number): PositionMove {
    if (readerRef.current.kind === "above") {
      keepAnchor(root)
    }
    const request = turnElementOf(root, turnId) ?? root
    const headDistancePx = Math.abs(headGapOf(root, request))
    closingRef.current = positionMoveOf(
      { kind: "closed", turnId, headDistancePx },
      readerRef.current,
      motionNow(),
    )
    return closingRef.current
  }

  function onClosed(root: HTMLElement, turnId: number): void {
    const position = closingRef.current
    if (position.kind === "hold" && anchorRef.current.anchor.kind === "none") {
      toHead(root, turnId)
      return
    }
    seekingRef.current = position.kind === "hold"
    move(root, position)
    settlePlace(root)
  }

  function onStarted(root: HTMLElement, opening: boolean, turnId: number): void {
    const here = travel.kind === "sent"
    if (stage === "resting" && (opening || here || readerRef.current.kind === "tail")) {
      toHead(root, turnId)
    } else if (opening) {
      respond(root, { kind: "opened" })
    } else {
      respond(root, { kind: "started", by: here ? "here" : "elsewhere" })
    }
    if (here) {
      followNewestTurn()
      settleTravel()
    }
  }

  function onContinued(root: HTMLElement, previous: PaperStage, turnId: number): void {
    if (previous === stage) {
      restore(root)
    } else if (previous === "leaving") {
      onClosed(root, turnId)
    } else if (previous === "resting") {
      if (stage === "following" || readerRef.current.kind === "above") {
        respond(root, { kind: "resumed" })
      }
    } else if (stage === "resting" && glideRef.current === "none") {
      settlePlace(root)
      keepAnchor(root)
    }
  }

  /** ほかの画面から戻ったとき。隠れているあいだは面が大きさを持たず、位置がブラウザに残るとは限らない。 */
  function restore(root: HTMLElement): void {
    const scroller = scrollerOf(root)
    scrollInstantly(
      scroller,
      stage === "following" && readerRef.current.kind === "tail"
        ? lastTopOf(scroller)
        : topRef.current,
    )
    if (stage === "resting" || readerRef.current.kind === "above") {
      hold(root)
    }
  }

  function toggleTurn(turnId: number): void {
    const root = rootRef.current
    const row = root === null ? undefined : turnElementOf(root, turnId)?.firstElementChild
    if (root === null || row === undefined || row === null) {
      return
    }
    const scroller = scrollerOf(root)
    stopYielding()
    scrollInstantly(scroller, scroller.scrollTop)
    // 開いた行は合わせる線に留まるので、線より上には置けない。
    const offsetPx = Math.max(row.getBoundingClientRect().top - readingBandOf(root).top, 0)
    // 開閉を描いてから位置を合わせる。あとで描かれると、追従が先に行を動かす。
    flushSync(() => {
      useOpenedTurns.getState().toggle(useSession.getState().generation, turnId)
    })
    seekingRef.current = false
    anchorRef.current = { anchor: { kind: "mark", target: { kind: "turn", turnId }, offsetPx } }
    if (shownRef.current?.stage === "leaving") {
      closingRef.current = { kind: "hold" }
    } else {
      uncover(root)
    }
    respond(root, { kind: "toggled" })
    topRef.current = scroller.scrollTop
    putReader(placeAfterToggle(readerRef.current, scroller, paperNow(root)))
    markReading()
  }

  /** 読んでいる行を基準に、読む範囲の外へ出た古い全文を畳む。できないときは次の出来事を待つ。 */
  function foldPassedTurns(): void {
    const root = rootRef.current
    const shown = shownRef.current
    // 滑らかに送っている途中と、消えている途中は、位置も中身も動かさない。
    if (root === null || shown === undefined || isHiddenPaper(root)) {
      return
    }
    onScroll()
    if (shown.stage === "leaving" || glideRef.current !== "none" || seekingRef.current) {
      return
    }
    const scroller = scrollerOf(root)
    const turnIds = foldableTurnIds(foldCandidatesOf(root, items), {
      band: readingBandOf(root),
      scrollTop: scroller.scrollTop,
      lastTop: lastTopOf(scroller),
    })
    if (turnIds.length === 0) {
      return
    }
    keepAnchor(root)
    flushSync(() => {
      useFoldedTurns.getState().fold(useSession.getState().generation, turnIds)
    })
    hold(root)
    topRef.current = scroller.scrollTop
    markReading()
  }

  useTurnFoldWait(items, stage, foldPassedTurns)

  const closesWithFade = useEffectEvent((root: HTMLElement, turnId: number): boolean => {
    const position = decideClosing(root, turnId)
    return !travelling && position.kind === "to-head" && position.swap === "fade"
  })

  const place = useEffectEvent((root: HTMLElement, turnId: number, previous?: ShownPaper): void => {
    if (travelling) {
      return
    }
    if (previous?.newestId === turnId) {
      onContinued(root, previous.stage, turnId)
    } else {
      onStarted(root, previous === undefined, turnId)
    }
    markReading()
  })

  const appearsAfterFigures = useEffectEvent(
    (root: HTMLElement, turnId: number, previous?: ShownPaper): boolean =>
      !travelling &&
      previous?.stage === "leaving" &&
      previous.newestId === turnId &&
      contentFrameOf(root)?.hasAttribute(LEAVING_ATTRIBUTE) === true,
  )

  const travelled = useEffectEvent((): void => {
    markReading()
  })

  const beforeTravel = useEffectEvent((): void => {
    stopYielding()
  })

  const grew = useEffectEvent((root: HTMLElement): void => {
    onLayoutChange(root, "grew")
  })

  useBeforePaintSync(() => {
    const previous = shownRef.current
    const root = rootRef.current
    seekingRef.current = false
    if (root === null || newestId === undefined) {
      shownRef.current = undefined
      if (root !== null) {
        uncover(root)
      }
      onLeft()
      return undefined
    }
    if (stage === "leaving") {
      if (
        previous?.newestId === newestId &&
        (previous.stage === "following" || previous.stage === "asking")
      ) {
        shownRef.current = { stage, newestId }
        const frame = contentFrameOf(root)
        if (closesWithFade(root, newestId) && frame !== undefined) {
          return fadeOut(frame, LEAVING_ATTRIBUTE, onLeft)
        }
      }
      uncover(root)
      onLeft()
      return undefined
    }
    shownRef.current = { stage, newestId }
    place(root, newestId, previous)
    if (appearsAfterFigures(root, newestId, previous)) {
      return whenFiguresSettled(scrollerOf(root), root, () => {
        uncover(root)
      })
    }
    uncover(root)
    return undefined
  }, [stage, newestId, rootRef, onLeft])

  useBeforePaintSync(() => {
    const root = rootRef.current
    if (root === null || newestId === undefined) {
      return
    }
    if (!travelling) {
      if (travel.kind === "turn") {
        settleTravel()
      }
      return
    }
    if (stage === "leaving") {
      onLeft()
      return
    }
    uncover(root)
    beforeTravel()
    if (travel.kind === "turn") {
      const folded = items.some(({ turn, form }) => turn.id === travel.turnId && form === "folded")
      if (folded && travel.folded === "open") {
        // 開いた並びで描き直したあと、もう一度ここへ来て移る。
        useOpenedTurns.getState().open(useSession.getState().generation, travel.turnId)
        return
      }
      respond(root, { kind: "travelled", turnId: travel.turnId })
      if (travel.focus === "turn") {
        const card = folded ? turnElementOf(root, travel.turnId)?.querySelector("button") : root
        card?.focus({ preventScroll: true })
      }
    } else if (stage === "resting") {
      respond(root, { kind: "travelled", turnId: newestId })
    } else {
      putReader(AT_TAIL)
      glideToTail(scrollerOf(root), "returning")
    }
    settleTravel()
    travelled()
  }, [travel, travelling, items, stage, newestId, rootRef, onLeft])

  useBeforePaintSync(() => {
    countRef.current = count
    const root = rootRef.current
    if (root !== null) {
      grew(root)
    }
  }, [count, rootRef])

  usePaperInput(rootRef, onReaderInput)

  usePaperWatch(rootRef, {
    onLayoutChange,
    // 末尾を見ているあいだは根の大きさで追従しない。追従すると、利用者が畳みを開いただけで末尾へ送る。
    watchesRootSize: () =>
      readerRef.current.kind === "above" || shownRef.current?.stage === "resting",
    onScroll,
    onScrollEnd,
    onUnmount: stopYielding,
  })

  return {
    tail: tailReturnOf(reader, count, stage !== "resting"),
    readingPast: reader.kind === "above" && reader.newest === "above",
    toggleTurn,
  }
}

function contentFrameOf(root: HTMLElement): Element | undefined {
  return root.querySelector("[data-main-view-content]") ?? undefined
}

function uncover(root: HTMLElement): void {
  contentFrameOf(root)?.removeAttribute(LEAVING_ATTRIBUTE)
}

/** いま果たせる移動の要求があるか。 */
function isTravelling(travel: TurnTravel, items: readonly TurnStreamItem[]): boolean {
  return (
    travel.kind === "newest" ||
    (travel.kind === "turn" && items.some(({ turn }) => turn.id === travel.turnId))
  )
}

function motionNow(): PositionMotion {
  return prefersReducedMotionNow() || document.hidden ? "reduced" : "animated"
}
