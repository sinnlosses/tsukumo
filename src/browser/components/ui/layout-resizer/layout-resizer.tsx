// 仕切り1本ぶんのドラッグ配線。
// ドラッグは主ボタンの `pointerdown` で始まり、離す（`onCommit`）か取り消す（`onCancel`）の1回で終わる。
// 見た目と `separator` の役は Astryx の `ResizeHandle`。`resizable` は渡さない（ドラッグはここで配線する）。

import { ResizeHandle } from "@astryxdesign/core/Resizable"
import clsx from "clsx"
import {
  useEffectEvent,
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactElement,
  type RefObject,
} from "react"

import { useUnmountEffect } from "../../../hooks/use-mount-effect.ts"
import styles from "./layout-resizer.module.css"

type Orientation = "horizontal" | "vertical"

type Resizes = "before" | "after"

/** ドラッグの終わり方。離したら確定、それ以外は取り消し。 */
type DragEnd = "release" | "cancel"

// `ResizeHandle` の `direction` は並べる向きで、仕切りの線の向き（`orientation`）と逆。
const ORIENTATION_DIRECTION = {
  vertical: "horizontal",
  horizontal: "vertical",
} satisfies Record<Orientation, Orientation>

export type LayoutResizerValue = {
  readonly now: number
  readonly min: number
  readonly max: number
}

type LayoutResizerProps = {
  readonly orientation: Orientation
  /** 動かす対象そのもの（仕切りの両側を含む要素）。`toValue` の比率の基準にする。 */
  readonly containerRef: RefObject<HTMLElement | null>
  readonly ariaLabel: string
  /** 値が大きさを表す領域が、仕切りの前（左・上）か後ろ（右・下）か。その領域と仕切りの境界を、掴んだ位置からのずれを保って動かす。 */
  readonly resizes: Resizes
  /** 境界の位置を `containerRef` の中の比率（0〜1）に換えたものから、呼び出し側の単位の値を作る。 */
  readonly toValue: (ratio: number, rect: DOMRect) => number
  /** ドラッグ中、値が変わるたびに呼ばれる。 */
  readonly onChange: (value: number) => void
  /**
   * 離したら、最後に渡した値で1回だけ呼ばれる（保存のタイミング）。
   * 一度も動かさずに離したときは呼ばない（仕切りを掴んだだけで位置が動いて見えるのを防ぐ）。
   */
  readonly onCommit: (value: number) => void
  /**
   * 動かしたドラッグが確定せずに終わったら1回だけ呼ばれる（Esc・`pointercancel`・`lostpointercapture`・仕切りが外れた）。
   * `onChange` へ渡した途中の値を捨て、確定済みの見た目へ戻す。
   */
  readonly onCancel: () => void
  /**
   * 渡すと仕切りがフォーカスを受け、矢印キー（縦の仕切りは ←→、横の仕切りは ↑↓）でこの px ずつ動く。
   * 動いた値は `onChange` と `onCommit` の両方へ渡す。
   */
  readonly keyboardStepPx?: number
  /**
   * 渡すと今の値と可動域を `aria-valuenow`・`aria-valuemin`・`aria-valuemax` で読ませ、
   * Home で `min`・End で `max` を `onChange` と `onCommit` の両方へ渡す。単位は `toValue` が作る値と同じ。
   */
  readonly value?: LayoutResizerValue
  /** 渡すと、仕切りのダブルクリックで呼ばれる。 */
  readonly onReset?: () => void
  /** 置き方だけを渡す。 */
  readonly className: string
}

export function LayoutResizer(props: LayoutResizerProps): ReactElement {
  // `pointerdown` で登録するリスナはドラッグが終わるまで生き続けるので、素のクロージャだと `pointerdown` の時点の props を握ったままになる。
  // `useEffectEvent` で包むと、呼ぶのはいつも最新のハンドラになる。
  const move = useEffectEvent((ratio: number, rect: DOMRect): number => {
    const value = props.toValue(ratio, rect)
    props.onChange(value)
    return value
  })
  const settle = useEffectEvent((how: DragEnd, value: number): void => {
    if (how === "release") {
      props.onCommit(value)
    } else {
      props.onCancel()
    }
  })
  // 今のドラッグを終わらせる関数。ドラッグしていないときは無い。
  const endDrag = useRef<(how: DragEnd) => void>(undefined)

  useUnmountEffect(() => {
    endDrag.current?.("cancel")
  })

  function onPointerDown(event: PointerEvent<HTMLDivElement>): void {
    const rect = props.containerRef.current?.getBoundingClientRect()
    if (event.button !== 0 || endDrag.current !== undefined || rect === undefined) {
      return
    }
    // 押した所から字の選択が始まるのを止める。
    event.preventDefault()
    const target = event.currentTarget
    const view = target.ownerDocument.defaultView
    if (typeof target.setPointerCapture === "function") {
      target.setPointerCapture(event.pointerId)
    }
    const { orientation } = props
    const grabOffsetPx =
      pointerPx(orientation, event) -
      boundaryPx(orientation, props.resizes, target.getBoundingClientRect())

    // ドラッグ中に最後に渡した値。一度も動かさずに終わったかどうかは、これが未定義かで分かる。
    let lastValue: number | undefined
    const onMove = (moveEvent: globalThis.PointerEvent): void => {
      const ratio = ratioAt(orientation, pointerPx(orientation, moveEvent) - grabOffsetPx, rect)
      // oxlint-disable-next-line react/rules-of-hooks -- ドラッグの間だけ生きるリスナの中で呼ぶ（docs/coding-standards/react.md）
      lastValue = move(ratio, rect)
    }
    const onUp = (): void => {
      end("release")
    }
    const onInterrupt = (): void => {
      end("cancel")
    }
    // capture 相で受けて止め、入力欄やモーダルの Esc を同時に動かさない。
    const onKey = (keyEvent: globalThis.KeyboardEvent): void => {
      if (keyEvent.key !== "Escape" || keyEvent.isComposing) {
        return
      }
      keyEvent.preventDefault()
      keyEvent.stopPropagation()
      end("cancel")
    }
    // リスナを外してから呼び先を呼ぶので、`pointerup` のあとに届く `lostpointercapture` は何もしない。
    const end = (how: DragEnd): void => {
      target.removeEventListener("pointermove", onMove)
      target.removeEventListener("pointerup", onUp)
      target.removeEventListener("pointercancel", onInterrupt)
      target.removeEventListener("lostpointercapture", onInterrupt)
      view?.removeEventListener("keydown", onKey, { capture: true })
      endDrag.current = undefined
      if (lastValue !== undefined) {
        // oxlint-disable-next-line react/rules-of-hooks -- 同上
        settle(how, lastValue)
      }
    }
    target.addEventListener("pointermove", onMove)
    target.addEventListener("pointerup", onUp)
    target.addEventListener("pointercancel", onInterrupt)
    target.addEventListener("lostpointercapture", onInterrupt)
    view?.addEventListener("keydown", onKey, { capture: true })
    endDrag.current = end
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const value = valueForKey(event.key, event.currentTarget)
    if (value === undefined) {
      return
    }
    event.preventDefault()
    props.onChange(value)
    props.onCommit(value)
  }

  // Home・End は可動域の端。
  // 矢印キーは境界のいまの位置から1歩ずらした所を、ドラッグでそこへ動かしたときと同じ比率にして値へ換える。
  function valueForKey(key: string, own: HTMLElement): number | undefined {
    if (props.value !== undefined && (key === "Home" || key === "End")) {
      return key === "Home" ? props.value.min : props.value.max
    }
    const step = props.keyboardStepPx
    const delta = step === undefined ? 0 : stepDirection(props.orientation, key) * step
    const rect = props.containerRef.current?.getBoundingClientRect()
    if (delta === 0 || rect === undefined) {
      return undefined
    }
    const boundary = boundaryPx(props.orientation, props.resizes, own.getBoundingClientRect())
    return props.toValue(ratioAt(props.orientation, boundary + delta, rect), rect)
  }

  return (
    <ResizeHandle
      className={clsx(styles[`layout-resizer-${props.orientation}`], props.className)}
      direction={ORIENTATION_DIRECTION[props.orientation]}
      label={props.ariaLabel}
      aria-valuenow={props.value?.now}
      aria-valuemin={props.value?.min}
      aria-valuemax={props.value?.max}
      tabIndex={props.keyboardStepPx === undefined ? -1 : 0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={props.onReset}
    />
  )
}

function pointerPx(
  orientation: Orientation,
  event: { readonly clientX: number; readonly clientY: number },
): number {
  return orientation === "horizontal" ? event.clientY : event.clientX
}

/** 値が大きさを表す領域と仕切りの境界の位置（px）。 */
function boundaryPx(orientation: Orientation, resizes: Resizes, own: DOMRect): number {
  if (orientation === "horizontal") {
    return resizes === "before" ? own.top : own.bottom
  }
  return resizes === "before" ? own.left : own.right
}

function ratioAt(orientation: Orientation, positionPx: number, rect: DOMRect): number {
  return orientation === "horizontal"
    ? (positionPx - rect.top) / rect.height
    : (positionPx - rect.left) / rect.width
}

/** 矢印キーが仕切りを動かす向き（前へ -1・後ろへ 1）。仕切りの向きに合わないキーは 0。 */
function stepDirection(orientation: Orientation, key: string): -1 | 0 | 1 {
  const [back, forward] =
    orientation === "vertical" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"]
  if (key === back) {
    return -1
  }
  return key === forward ? 1 : 0
}
