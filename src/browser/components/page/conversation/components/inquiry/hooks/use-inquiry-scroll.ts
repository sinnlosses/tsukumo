// お伺いのカードまで連れてくるフック。
// 合図は4つで、新しい答え待ちが来たとき（`askId` が変わる）と、フォーカスした選択肢が替わったとき（詳細が出入りして札の高さが変わる）と、`useInquiryJump` の合図が変わったときと、札か札を転がす区画の大きさが変わって、頭が見えたまま足が区画の下に出たとき。
// 詳細の中身は読み込みを待って遅れて描かれるので、選択肢が替わった時点では札はまだ伸びておらず、伸びるのは送ったあとになる。

import { useRef, type RefObject } from "react"

import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"
import { smoothScrollBehavior } from "../../../../../../stores/gear-preference-seed.ts"
import type { InquiryJump } from "../../../../../../stores/inquiry-jump.ts"
import { scrollWithinDocument } from "../../../../../../utils/scroller.ts"
import type { InquiryModel } from "../../../domain/inquiry-answer.ts"

/** 札の中で最初にフォーカスを受ける選択肢。 */
const FIRST_CHOICE_SELECTOR = "input"

/**
 * お伺いのカードに付ける ref。`block: "nearest"` なので、すでに見えている札では動かない。
 *
 * @param inquiry いまの答え待ち。別の答え待ちに変わるたびと、フォーカスした選択肢が替わるたびに連れてくる
 * @param jump `useInquiryJump` の合図。`signal` が付いたときから変わったときだけ連れてくる。
 *   `focus` のときは最初の選択肢へフォーカスを移す
 */
export function useInquiryScroll(
  inquiry: InquiryModel,
  jump: InquiryJump,
): RefObject<HTMLElement | null> {
  const cardRef = useRef<HTMLElement>(null)
  // 札が付く前に呼ばれた合図は、あとから付いた札では拾わない（勝手にフォーカスを移さない）。
  const handledSignalRef = useRef(jump.signal)
  const askId = inquiry.kind === "none" ? undefined : inquiry.id
  const focusedLabel =
    inquiry.kind !== "none" && inquiry.focusedLabel.kind === "option"
      ? inquiry.focusedLabel.label
      : undefined

  // 中身が入れ替わって先頭へ戻すスクロール（`useActiveTurnScroll`。親の effect なので札より後に走る）に打ち消されないよう、次の描画で連れてくる。
  useExternalSync(() => {
    if (askId === undefined) {
      return undefined
    }
    const frame = requestAnimationFrame(() => {
      bringIntoView(cardRef.current)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [askId])

  useExternalSync(() => {
    const card = cardRef.current
    if (askId === undefined || card === null) {
      return undefined
    }
    const scroller = scrollerOf(card)
    const observer = new ResizeObserver(() => {
      // 利用者が札の頭を見ているときだけ送る。転がして札から離れていたら動かさない。
      if (isFootCutOff(card.getBoundingClientRect(), viewportOf(scroller))) {
        bringIntoView(card)
      }
    })
    observer.observe(card)
    observer.observe(scroller)
    return () => {
      observer.disconnect()
    }
  }, [askId])

  useExternalSync(() => {
    if (focusedLabel === undefined) {
      return
    }
    bringIntoView(cardRef.current)
  }, [focusedLabel])

  useExternalSync(() => {
    if (jump.signal === handledSignalRef.current) {
      return
    }
    handledSignalRef.current = jump.signal
    const card = cardRef.current
    bringIntoView(card)
    if (jump.focus) {
      card?.querySelector<HTMLElement>(FIRST_CHOICE_SELECTOR)?.focus({ preventScroll: true })
    }
  }, [jump])

  return cardRef
}

/** 札が見えるところまで、部屋の文書の中だけを送る。 */
function bringIntoView(card: HTMLElement | null): void {
  if (card !== null) {
    scrollWithinDocument(card, {
      block: "nearest",
      behavior: smoothScrollBehavior(),
      upTo: "document",
    })
  }
}

type VerticalSpan = { readonly top: number; readonly bottom: number }

/** 頭は見えていて、足が見える範囲の下に出ている。 */
function isFootCutOff(box: VerticalSpan, viewport: VerticalSpan): boolean {
  return box.top >= viewport.top && box.top < viewport.bottom && box.bottom > viewport.bottom
}

/** 札をいちばん近くで転がす祖先。無ければ文書の根。 */
function scrollerOf(element: HTMLElement): HTMLElement {
  const parent = element.parentElement
  if (parent === null) {
    return document.documentElement
  }
  const overflowY = getComputedStyle(parent).overflowY
  return overflowY === "auto" || overflowY === "scroll" ? parent : scrollerOf(parent)
}

/** 文書の根が転がすときは画面の見える範囲。 */
function viewportOf(scroller: HTMLElement): VerticalSpan {
  return scroller === document.documentElement
    ? { top: 0, bottom: window.innerHeight }
    : scroller.getBoundingClientRect()
}
