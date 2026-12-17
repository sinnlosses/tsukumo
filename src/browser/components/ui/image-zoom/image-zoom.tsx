// 絵を拡大して見るダイアログ。中身は Astryx の `Lightbox` で、呼び出し側が開いている状態を持ち、開いている間だけこの部品を描く。
//
// 絵が読めなかったときに何を出すかは呼び出し側が渡す（`ImageZoomFallback`）。
// `Lightbox` は `<img>` の `error` を渡さないので、開くときに別の `Image` で読めるかを確かめる。
// この部品は代わりの絵と1行を出し分けるだけで、なぜ読めないかは知らない。

// `Lightbox` の拡大は画面に収めた大きさが下限なので、それより小さく見せる分はこの部品が持つ。
// 拡大していない間の ctrl 付きのホイール（トラックパッドのピンチ）を `Lightbox` より先に受け、
// 収めた大きさに対する割合を変える。割合が 1 に戻ってからは `Lightbox` の拡大に渡す。
//
// タッチの2本指は `Lightbox` が window の capture で読むので、先に受けて止めることができない。
// 指の間隔が置いたときより狭い間だけ割合を下げ、同じ指で `Lightbox` が描く下限の先の行き過ぎを隠す。
// 広げる側は `Lightbox` の拡大に任せる（置いたときの間隔で両者の大きさが一致し、途切れずに繋がる）。
// 指を離したら `Lightbox` の戻りのアニメーションを終わらせてから隠しを外す。
// 戻りの途中で次の指が始まると、`Lightbox` がその途中の大きさから続け、隠しを外したときに幅が飛ぶ。

import { Lightbox } from "@astryxdesign/core/Lightbox"
import clsx from "clsx"
import { type ReactElement, type ReactNode, useEffectEvent, useState } from "react"

import { useExternalSync } from "../../../hooks/use-external-sync.ts"
import styles from "./image-zoom.module.css"

const HEADING = "画像の拡大"

/** 器の高さに収めた幅が原寸の幅のこの倍を下回る縦長の絵は、高さに収めず縦に転がして読ませる。 */
const TALL_MIN_SCALE = 0.75

/** 収めた大きさに対する割合の下限。 */
const MIN_FIT = 0.3

const LIGHTBOX_IMAGE = "[data-lightbox-page-media] img"

const CURRENT_IMAGE = `[data-current] ${LIGHTBOX_IMAGE}`

// ホイールの量 1 あたりの変化。トラックパッドのピンチ 1 回（量の合計がおよそ 100）で半分ほどになる。
const FIT_SENSITIVITY = 0.007

/**
 * 絵が読めなかったときに代わりに出すもの。
 *
 * - `none`: 代わりは無い（読めないことが起きない。原寸がブラウザのメモリにある札など）
 * - `substitute`: 代わりの絵（`src`）と、なぜ代わりなのかを伝える1行（`note`）
 */
export type ImageZoomFallback =
  | { readonly kind: "none" }
  | { readonly kind: "substitute"; readonly src: string; readonly note: string }

type ImageZoomProps = {
  /** 拡大して見せる原寸（data URL か、原寸を配る経路の URL）。 */
  readonly src: string
  readonly alt: string
  /**
   * 呼ぶ側の意図（原寸・控えめ・幅に合わせる）。
   * `width` だけは原寸より小さい絵も原寸の2倍まで引き伸ばして器に収め、ほかは原寸が上限。
   */
  readonly size: "original" | "modest" | "width"
  /** `src` が読めなかったときに代わりに出すもの。 */
  readonly fallback: ImageZoomFallback
  /** `×`・背景のクリック・Esc のいずれでも呼ばれる（開いているかどうかは呼び出し側が持つ）。 */
  readonly onClose: () => void
  /** 絵の下の帯に出すもの（操作など）。代わりの絵を出している間は、代わりの1行が優先する。 */
  readonly caption?: ReactNode
  /**
   * ← → で送れる絵の並び。2枚以上のときだけ送れる。
   * 並びの絵には代わりの絵を出さない。
   */
  readonly gallery?: ImageZoomGallery
}

/** 並びの絵1枚。`alt` は絵の下の帯にも出す。 */
type ImageZoomItem = { readonly src: string; readonly alt: string }

/** ← → で送れる絵の並びと、開く絵の `items` の中の番号。 */
export type ImageZoomGallery = {
  readonly items: readonly ImageZoomItem[]
  readonly start: number
}

/** 2本指を置いたときの間隔と割合。指が2本でなくなるまで持つ。 */
type PinchStart = { readonly distance: number; readonly fit: number }

/** 開いた状態で組み立てられる部品。閉じるときは呼び出し側がこの部品ごと外す。 */
export function ImageZoom(props: ImageZoomProps): ReactElement {
  // 読めなかったか。開くたびに組み立て直す部品なので、閉じて開き直せばまた原寸を取りに行く。
  const [failed, setFailed] = useState(false)
  const substitute = failed && props.fallback.kind === "substitute" ? props.fallback : undefined
  const hasSubstitute = props.fallback.kind === "substitute"

  useExternalSync(() => {
    if (!hasSubstitute) {
      return
    }
    const probe = new Image()
    probe.addEventListener("error", () => setFailed(true))
    probe.src = props.src
  }, [hasSubstitute, props.src])

  const [dialog, setDialog] = useState<HTMLDialogElement>()
  // 収めた大きさ（原寸と器の小さいほう）に対する割合。開くたびに組み立て直すので、開き直せば 1 に戻る。
  const [fit, setFit] = useState(1)
  const gallery =
    props.gallery !== undefined && props.gallery.items.length > 1 ? props.gallery : undefined
  const [index, setIndex] = useState(gallery?.start ?? 0)

  useExternalSync(() => {
    if (dialog === undefined) {
      return
    }
    // load は泡立たないので capture で受ける。代わりの絵に替わったときも、並びの隣の絵が読めたときも届く。
    const read = (): void => markNaturalSizes(dialog)
    read()
    dialog.addEventListener("load", read, { capture: true })
    // 器の高さが変わると、縦長かどうかの境も動く。
    const observer = new ResizeObserver(read)
    observer.observe(dialog)
    return () => {
      dialog.removeEventListener("load", read, { capture: true })
      observer.disconnect()
    }
  }, [dialog])

  useExternalSync(() => {
    if (dialog === undefined) {
      return
    }
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey || isLightboxZoomed(dialog)) {
        return
      }
      const shrinking = event.deltaY > 0
      if (!shrinking && fit >= 1) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      setFit(nextFit(fit, event.deltaY))
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "0") {
        setFit(1)
      }
    }
    // 写真の箱の wheel より先に受けるため、dialog の capture で張る。
    dialog.addEventListener("wheel", onWheel, { capture: true, passive: false })
    dialog.addEventListener("keydown", onKeyDown)
    return () => {
      dialog.removeEventListener("wheel", onWheel, { capture: true })
      dialog.removeEventListener("keydown", onKeyDown)
    }
  }, [dialog, fit])

  // 写真の箱にフォーカスがあるまま送ると、`Lightbox` が新しい今の場面の写真の箱へフォーカスを移すときに
  // 並びの器（overflow: hidden）が転がり、今の場面が画面外へずれる。器は転がして送る作りではない（送りは場面の位置）ので、
  // 転がった時点（scroll は泡立たないので capture で受ける）で 0 に戻す。
  useExternalSync(() => {
    if (dialog === undefined) {
      return
    }
    const rewind = (event: Event): void => {
      const target = event.target
      if (
        target instanceof HTMLElement &&
        target.querySelector(":scope > * > [data-lightbox-page]") !== null
      ) {
        target.scrollLeft = 0
      }
    }
    dialog.addEventListener("scroll", rewind, { capture: true })
    return () => {
      dialog.removeEventListener("scroll", rewind, { capture: true })
    }
  }, [dialog])

  const [veiled, setVeiled] = useState(false)
  const readFit = useEffectEvent((): number => fit)

  useExternalSync(() => {
    if (dialog === undefined) {
      return
    }
    let pinch: PinchStart | undefined
    let frame: number | undefined
    const release = (): void => {
      pinch = undefined
      if (frame !== undefined) {
        cancelAnimationFrame(frame)
      }
      // 離した時点では `Lightbox` の戻りのアニメーションがまだ積まれていないことがあるので、次のフレームで終わらせる。
      frame = requestAnimationFrame(() => {
        finishLightboxAnimations(dialog)
        if (pinch === undefined) {
          setVeiled(false)
        }
      })
    }
    const onTouchStart = (event: TouchEvent): void => {
      const distance = pinchDistance(event.touches)
      if (distance === undefined) {
        if (pinch !== undefined) {
          release()
        }
        return
      }
      if (!isLightboxZoomed(dialog)) {
        pinch = { distance, fit: readFit() }
      }
    }
    const onTouchMove = (event: TouchEvent): void => {
      const distance = pinchDistance(event.touches)
      if (pinch === undefined || distance === undefined) {
        return
      }
      const ratio = distance / pinch.distance
      const shrinking = ratio < 1
      setFit(shrinking ? Math.max(MIN_FIT, pinch.fit * ratio) : pinch.fit)
      setVeiled(shrinking)
    }
    const onTouchEnd = (event: TouchEvent): void => {
      if (pinch !== undefined && event.touches.length !== 2) {
        release()
      }
    }
    const options = { capture: true, passive: true }
    dialog.addEventListener("touchstart", onTouchStart, options)
    dialog.addEventListener("touchmove", onTouchMove, options)
    dialog.addEventListener("touchend", onTouchEnd, options)
    dialog.addEventListener("touchcancel", onTouchEnd, options)
    return () => {
      dialog.removeEventListener("touchstart", onTouchStart, options)
      dialog.removeEventListener("touchmove", onTouchMove, options)
      dialog.removeEventListener("touchend", onTouchEnd, options)
      dialog.removeEventListener("touchcancel", onTouchEnd, options)
      if (frame !== undefined) {
        cancelAnimationFrame(frame)
      }
    }
  }, [dialog])

  return (
    <Lightbox
      ref={(element) => setDialog(element ?? undefined)}
      className={clsx(
        styles["image-zoom"],
        props.size === "width" && styles["fill"],
        veiled && styles.veiled,
      )}
      style={{ "--image-zoom-fit": String(fit) }}
      isOpen={true}
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          props.onClose()
        }
      }}
      media={
        gallery !== undefined
          ? gallery.items.map((item) => ({ src: item.src, alt: item.alt, caption: item.alt }))
          : {
              src: substitute?.src ?? props.src,
              alt: props.alt,
              caption: substitute?.note ?? props.caption,
            }
      }
      index={gallery === undefined ? undefined : index}
      onIndexChange={(next) => {
        setIndex(next)
        setFit(1)
      }}
      hasZoom={true}
      aria-label={HEADING}
    />
  )
}

function nextFit(fit: number, deltaY: number): number {
  return Math.min(1, Math.max(MIN_FIT, fit * Math.exp(-deltaY * FIT_SENSITIVITY)))
}

// `Lightbox` は拡大している間、写真の箱に aria-pressed="true" を立てる。
function isLightboxZoomed(dialog: HTMLDialogElement): boolean {
  return dialog.querySelector('[data-lightbox-page-media][aria-pressed="true"]') !== null
}

function finishLightboxAnimations(dialog: HTMLDialogElement): void {
  for (const animation of dialog.querySelector(CURRENT_IMAGE)?.getAnimations() ?? []) {
    animation.finish()
  }
}

// 並びの隣の絵は送る途中に原寸の違う絵と並んで見えるので、原寸は絵ごとに持たせる。
// 読めていない絵と大きさを持たない svg は、ブラウザが原寸を 0 で返すので印を付けない（器だけで収める）。
function markNaturalSizes(dialog: HTMLDialogElement): void {
  for (const image of dialog.querySelectorAll<HTMLImageElement>(LIGHTBOX_IMAGE)) {
    if (image.naturalWidth === 0 || image.naturalHeight === 0) {
      continue
    }
    image.style.setProperty("--image-zoom-natural-width", `${String(image.naturalWidth)}px`)
    image.style.setProperty("--image-zoom-natural-height", `${String(image.naturalHeight)}px`)
    image.style.setProperty("--image-zoom-ratio", String(image.naturalWidth / image.naturalHeight))
    image.dataset["imageZoomMeasured"] = ""
    const stageHeight = image.closest("[data-lightbox-page-media]")?.clientHeight ?? 0
    const fittedWidth = (stageHeight * image.naturalWidth) / image.naturalHeight
    if (stageHeight > 0 && fittedWidth < image.naturalWidth * TALL_MIN_SCALE) {
      image.dataset["imageZoomTall"] = ""
    } else {
      delete image.dataset["imageZoomTall"]
    }
  }
}

/** 指がちょうど2本のときの間隔。 */
function pinchDistance(touches: TouchList): number | undefined {
  const first = touches[0]
  const second = touches[1]
  if (touches.length !== 2 || first === undefined || second === undefined) {
    return undefined
  }
  return Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY)
}
