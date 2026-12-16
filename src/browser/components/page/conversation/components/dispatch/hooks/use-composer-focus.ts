// 入力欄へフォーカスを入れる時機と、Esc でメインビューへ移す条件。
// やり取りが閉じているときにマウントされたとき・閉じたとき（会話の画面へ戻ったときも同じ）と、スキップリンクが押されたとき、格子で部屋が広げられたとき。
// 狭い画面（760px 以下）は、開いただけでキーボードと吹き出しの畳みを起こさないよう、前の2つでは入れない。

import type { RefObject } from "react"

import { isExchangeClosed } from "../../../../../../../shared/session/conversation-moment.ts"
import { useEventListener } from "../../../../../../hooks/use-event-listener.ts"
import { useExternalSync } from "../../../../../../hooks/use-external-sync.ts"
import { isPhoneWidth } from "../../../../../../hooks/use-phone-width.ts"
import { isRoomExpandedMessage } from "../../../../../../lib/grid-key.ts"
import { isOverlayOpen } from "../../../../../../lib/open-overlay.ts"
import { useComposerFocus } from "../../../../../../stores/composer-focus.ts"
import { useSession } from "../../../../../../stores/session.ts"
import { isFocusWithinMainView, MAIN_VIEW_ATTRIBUTE } from "../../../domain/main-view-focus.ts"
import type { ComposerKey, ComposerSurface } from "../domain/composer-surface.ts"

const TOUCH_PHONE_QUERY = "(max-width: 760px) and (pointer: coarse)"

/** 触る狭い画面（仮想キーボードが出うる）か。送ったあとにフォーカスを外すかを、送る時点で決める。 */
export function isTouchPhone(): boolean {
  return window.matchMedia(TOUCH_PHONE_QUERY).matches
}

export function useComposerFocusTiming(surfaceRef: RefObject<ComposerSurface | null>): void {
  const closed = useSession((session) => isExchangeClosed(session.state))
  const signal = useComposerFocus((state) => state.signal)

  useExternalSync(() => {
    if (closed && !isPhoneWidth() && !holdsFocusElsewhere()) {
      surfaceRef.current?.focus()
    }
  }, [closed, surfaceRef])

  useExternalSync(() => {
    if (signal > 0) {
      surfaceRef.current?.focus()
    }
  }, [signal, surfaceRef])

  useEventListener(window, "message", (event) => {
    if (isRoomExpandedMessage(event) && !isOverlayOpen()) {
      surfaceRef.current?.focus()
    }
  })
}

/**
 * 修飾キーなしの Esc で、フォーカスを入力欄からメインビューの根へ移す。移したら true。
 * 重なる面が開いている間は、その面を閉じる Esc に譲る。根が描かれていない（雑談モード）ときは入力欄に残す。
 */
export function focusMainViewOnEscape(event: ComposerKey): boolean {
  if (
    event.key !== "Escape" ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    isOverlayOpen()
  ) {
    return false
  }
  const root = document.querySelector<HTMLElement>(`[${MAIN_VIEW_ATTRIBUTE}]`)
  if (root === null) {
    return false
  }
  // 根は長い本文の入れ物なので、既定のスクロールで読んでいる位置を跳ばさない。
  root.focus({ preventScroll: true })
  return true
}

/**
 * メインビューを読んでいる・重なる面が開いている・別の入力欄に打っている・
 * 格子の枠の外（格子のページや隣の部屋）にフォーカスがあるあいだは、フォーカスを奪わない。
 */
function holdsFocusElsewhere(): boolean {
  return (
    isFocusWithinMainView(document.activeElement ?? undefined) ||
    isOverlayOpen() ||
    isTypingElement() ||
    isFocusOutsideFrame()
  )
}

function isTypingElement(): boolean {
  const element = document.activeElement
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLElement && element.isContentEditable)
  )
}

function isFocusOutsideFrame(): boolean {
  return window.parent !== window && !document.hasFocus()
}
