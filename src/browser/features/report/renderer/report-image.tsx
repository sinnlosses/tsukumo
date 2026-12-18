// `image` の塊の画像。サーバの棚（`/report-image/`）から起動トークンを付けて読み、読めなければ「出せない」の札に替える。
//
// 許可リストが `/report-image/` 以外の `src` を属性ごと落とすので、`src` が無い `img` も札にする（外部の URL を指していた画像など）。

import clsx from "clsx"
import {
  createContext,
  type JSX,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  use,
  useId,
  useRef,
  useState,
} from "react"
import { flushSync } from "react-dom"
import type { ExtraProps } from "react-markdown"

import {
  type ImageRegion,
  parseImageRegion,
  REPORT_IMAGE_PATH_PREFIX,
} from "../../../../shared/report/report-image.ts"
import { Button } from "../../../components/ui/button/button.tsx"
import {
  ImageZoom,
  type ImageZoomFallback,
  type ImageZoomGallery,
} from "../../../components/ui/image-zoom/image-zoom.tsx"
import { Slider } from "../../../components/ui/slider/slider.tsx"
import { sessionTokenUrl } from "../../../domain/session-token-url.ts"
import { useTabStopGroup } from "../../../domain/use-tab-stop-group.ts"
import { useExternalSync } from "../../../hooks/use-external-sync.ts"
import type { ChangedRegion } from "../domain/changed-region.ts"
import { reportExportMark } from "../report-export-copy.ts"
import { compareLoadedImages } from "./compare-loaded-image.ts"
import { type CompareView, loadCompareView, saveCompareView } from "./compare-view.ts"
import { CompareZoom } from "./compare-zoom.tsx"
import { FigureCaptionScope, useCaptionedScope, useCaptionRow } from "./figure-caption.tsx"
import { isImageShrunk, watchShrunk } from "./figure-shrunk.ts"
import { RegionFramed } from "./region-frame.tsx"
import styles from "./report-notation.module.css"

const ZOOM_LABEL = "この画像を拡大"

const NO_FALLBACK = { kind: "none" } as const satisfies ImageZoomFallback

/**
 * 画像の代わりに出す札の文字。
 * `pending` は書いている途中のレポートの画像。格納先に置くのは書き終えたあとなので、「出せない」とは言わない。
 */
const CARD_TEXT = {
  missing: { label: "画像を出せない", reason: "読めなかったか、tsukumo を起こし直して手放した" },
  pending: { label: "画像はまだ出ない", reason: "レポートを書き終えると出る" },
} as const satisfies Record<string, { readonly label: string; readonly reason: string }>

type ReportImageProps = JSX.IntrinsicElements["img"] &
  ExtraProps & {
    "data-change-region"?: string
    /** 書いている途中のレポートの画像（取り出し元が `pending`）。`src` を持たず、札は「まだ出ない」になる。 */
    readonly pending?: boolean
  }

type SwapSide = "before" | "after"

type SwapThumb = {
  readonly side: SwapSide
  readonly src: string
  readonly alt: string
  readonly region?: ImageRegion
}

type NaturalSize = { readonly width: number; readonly height: number }

const OVERLAY_RATIO_TOLERANCE = 0.01

const OVERLAY_START_POSITION = 50

/**
 * 画像を押したときの拡大の先。`swap` は塊の前後の面（押した側と、戻すフォーカスの先を渡す）、`own` は画像ごとの拡大。
 */
type ImageZoomTarget =
  | { readonly kind: "own" }
  | {
      readonly kind: "swap"
      readonly open: (side: SwapSide, opener?: HTMLElement) => void
    }

/**
 * 前後の画像の部品の中の画像が、札に替わったことと、読めた画像の `src`・`alt` を塊へ知らせる口と、押したときの拡大の先。
 * 画像がどちらの側かは {@link SwapSideContext} が言い、無ければ `alt` の先頭の字（前の画面・後の画面）で決める。塊の外では何もせず、拡大は画像ごと。
 */
type CompareSwapContextValue = {
  readonly reportMissing: () => void
  readonly reportImage: (thumb: SwapThumb) => void
  readonly reportSize: (side: SwapSide, size: NaturalSize) => void
  readonly reportLoaded: (side: SwapSide, element: HTMLImageElement, hasRegion: boolean) => void
  /** 書き手が `region` を渡さなかった対を、tsukumo が画素で比べた結果。「後」の側が枠にする。 */
  readonly detected: ChangedRegion
  readonly zoom: ImageZoomTarget
}

const CompareSwapContext = createContext<CompareSwapContextValue>({
  reportMissing: () => undefined,
  reportImage: () => undefined,
  reportSize: () => undefined,
  reportLoaded: () => undefined,
  detected: { kind: "none" },
  zoom: { kind: "own" },
})

type LoadedImage = { readonly element: HTMLImageElement; readonly hasRegion: boolean }

type SwapZoom = {
  readonly side: SwapSide
  readonly caption: { readonly number: string; readonly text: string }
}

type OwnZoom = { readonly kind: "closed" } | { readonly kind: "open"; readonly alt: string }

/**
 * 画像を並べる部品が、中の画像ごとに渡す拡大の並び（← → で送る）と、その画像の並びの中の番号。
 * 並べる部品の外と並びに入らない画像では空の並びで、拡大はその画像だけ。並びの `src` は {@link zoomableImageSrc} で作る。
 */
export const ImageGalleryContext = createContext<ImageZoomGallery>({ items: [], start: 0 })

/** 拡大して見せられる画像の `src`（起動トークン付き）。棚の経路でなければ札になる画像なので `undefined`。 */
export function zoomableImageSrc(src?: string): string | undefined {
  return src?.startsWith(REPORT_IMAGE_PATH_PREFIX) === true
    ? sessionTokenUrl(src, window.location.href)
    : undefined
}

/** 見比べの包みの中の画像がどちらの側か。`by-alt` は包みの側が言わない画像で、`alt` から決める。 */
export const SwapSideContext = createContext<SwapSide | "by-alt">("by-alt")

/** 両側が画像の見比べの包みの設定。`labels` は見本と拡大の面の札、`overlay` は「重ねる」を出すか。 */
export type SwapSettings = {
  readonly labels: Readonly<Record<SwapSide, string>>
  readonly overlay: boolean
  /** 両側に `region` が無いとき、画素を比べて変わった範囲を「後」の側に囲むか。 */
  readonly markChange: boolean
  /** 紙の見せ方が「後だけ」「前だけ」のとき、選んだ側の1枚だけを出す（見せ方の組・つまみ・見本は出さない）。 */
  readonly pairView: "side" | "after" | "before"
  /** 紙の見せ方の切り替えが付いた紙の中の対か。真のとき群は「切り替え」「重ねる」だけで、「並べる」は紙の切り替えが担う。 */
  readonly paperSwitch: boolean
}

const AFTER_ALT_PREFIX = "後"

const SWAP_SIDES = ["before", "after"] as const satisfies readonly SwapSide[]

const SWAP_VIEW_LABEL = {
  side: "並べる",
  switch: "切り替え",
  overlay: "重ねる",
} as const satisfies Record<CompareView, string>

const SWAP_VIEWS = ["side", "switch", "overlay"] as const satisfies readonly CompareView[]

type CompareSwapProps = {
  readonly className?: string
  readonly settings: SwapSettings
  /** 見せ方の組と同じ行の左に並べる子（紙の見せ方の切り替え）。 */
  readonly lead?: ReactNode
  readonly children: ReactNode
}

/**
 * 両側が画像の見比べの包み。題の行の右の組で「並べる」「切り替え」「重ねる」を選び、選び方を覚える。
 * 組は止まり場所の群で、Tab では押している口（無ければ先頭）に止まり、←→ はフォーカスだけを移す。
 * 切り替えでは大きな1枚（左か右）と両側の見本が並び、見本か、大きな1枚にフォーカスがあるときの Space で入れかわる。
 * 重ねるでは左の上に右を重ね、つまみ（スライダー）の位置から右だけ右の側を見せる。`overlay` が真で、両側の縦横比が揃う（差が 1% 以内）ときだけ選べる。
 * 画像が一枚でも札になったら押しボタンも見本も出さず、並べる形に落とす。
 */
export function CompareSwap(props: CompareSwapProps): ReactElement {
  const [chosen, setChosen] = useState<CompareView>(loadCompareView)
  const [shown, setShown] = useState<SwapSide>("before")
  const [missing, setMissing] = useState(false)
  const [thumbs, setThumbs] = useState<readonly SwapThumb[]>([])
  const [sizes, setSizes] = useState<Partial<Record<SwapSide, NaturalSize>>>({})
  const [position, setPosition] = useState(OVERLAY_START_POSITION)
  const [zoom, setZoom] = useState<SwapZoom | undefined>(undefined)
  const [detected, setDetected] = useState<ChangedRegion>({ kind: "none" })
  const loadedRef = useRef<Partial<Record<SwapSide, LoadedImage>>>({})
  const comparedRef = useRef(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const openerRef = useRef<HTMLElement | undefined>(undefined)
  const { captionId, caption } = useCaptionedScope()
  const overlayable = props.settings.overlay && !missing && sameRatio(sizes.before, sizes.after)
  const pairOnly = props.settings.pairView !== "side"
  const view = pairOnly || (chosen === "overlay" && !overlayable) ? "side" : chosen
  const switches = view === "switch" && !missing
  const viewChoices = SWAP_VIEWS.filter(
    (choice) =>
      (choice !== "overlay" || overlayable) && (choice !== "side" || !props.settings.paperSwitch),
  )
  const viewIdPrefix = useId()
  const viewDomIdOf = (choice: CompareView): string => `${viewIdPrefix}-${choice}`
  const viewGroup = useTabStopGroup({
    keys: viewChoices.map(viewDomIdOf),
    chosen: viewDomIdOf(view),
    axis: "horizontal",
  })

  function openZoom(side: SwapSide, opener?: HTMLElement): void {
    openerRef.current = opener
    setZoom({ side, caption: readCaption(rootRef.current) })
  }

  function reportLoaded(side: SwapSide, element: HTMLImageElement, hasRegion: boolean): void {
    loadedRef.current[side] = { element, hasRegion }
    const { before, after } = loadedRef.current
    if (
      !props.settings.markChange ||
      comparedRef.current ||
      before === undefined ||
      after === undefined
    ) {
      return
    }
    comparedRef.current = true
    if (!before.hasRegion && !after.hasRegion) {
      setDetected(compareLoadedImages(before.element, after.element))
    }
  }

  function closeZoom(): void {
    flushSync(() => setZoom(undefined))
    openerRef.current?.focus()
  }

  function chooseView(next: CompareView): void {
    const target = props.settings.paperSwitch && next === view ? "side" : next
    setChosen(target)
    saveCompareView(target)
  }

  function toggleShown(event: KeyboardEvent<HTMLDivElement>): void {
    if (
      switches &&
      event.key === " " &&
      event.target instanceof Element &&
      event.target.closest(`.${styles["report-image-zoom"] ?? ""}`) !== null
    ) {
      event.preventDefault()
      setShown(shown === "before" ? "after" : "before")
    }
  }

  return (
    <CompareSwapContext
      value={{
        reportMissing: () => setMissing(true),
        reportImage: (thumb) => setThumbs((current) => withThumb(current, thumb)),
        reportSize: (side, size) => setSizes((current) => ({ ...current, [side]: size })),
        reportLoaded,
        detected: missing ? { kind: "none" } : detected,
        zoom: missing ? { kind: "own" } : { kind: "swap", open: openZoom },
      }}
    >
      <div
        ref={rootRef}
        className={props.className}
        role="figure"
        aria-labelledby={captionId}
        data-view={missing ? "side" : view}
        data-pair-view={pairOnly ? props.settings.pairView : undefined}
        data-shown={shown}
        style={{ "--overlay-position": `${String(position)}%` }}
        onKeyDown={toggleShown}
      >
        <div className={styles["report-compare-swap-tools"]} {...reportExportMark.drop}>
          {props.lead}
          {!missing && !pairOnly && (
            <div
              role="group"
              aria-label="見せ方"
              className={styles["report-compare-swap-views"]}
              onKeyDown={viewGroup.onKeyDown}
              onFocus={viewGroup.onFocus}
              onBlur={viewGroup.onBlur}
            >
              {viewChoices.map((choice) => (
                <Button
                  key={choice}
                  id={viewDomIdOf(choice)}
                  tabIndex={viewGroup.tabIndexOf(viewDomIdOf(choice))}
                  variant="ghost"
                  size="label"
                  pressed={view === choice ? "on" : "off"}
                  disabled={false}
                  disclosure={{ kind: "none" }}
                  className={styles["report-compare-swap-view"]}
                  onClick={() => chooseView(choice)}
                >
                  {SWAP_VIEW_LABEL[choice]}
                </Button>
              ))}
            </div>
          )}
        </div>
        <FigureCaptionScope caption={caption}>{props.children}</FigureCaptionScope>
        {view === "overlay" && (
          <div className={styles["report-compare-swap-slider"]} {...reportExportMark.drop}>
            <Slider
              label="前後の境"
              labelVisibility="hidden"
              valueText="hidden"
              min={0}
              max={100}
              step={1}
              value={position}
              disabled={false}
              onChange={setPosition}
            />
          </div>
        )}
        {switches && (
          <div className={styles["report-compare-swap-thumbs"]} {...reportExportMark.drop}>
            {SWAP_SIDES.map((side) => {
              const thumb = thumbs.find((candidate) => candidate.side === side)
              return (
                thumb !== undefined && (
                  <Button
                    key={side}
                    variant="secondary"
                    size="label"
                    pressed={shown === side ? "on" : "off"}
                    disabled={false}
                    disclosure={{ kind: "none" }}
                    className={styles["report-compare-swap-thumb"]}
                    onClick={() => setShown(side)}
                  >
                    <img src={thumb.src} alt="" />
                    <span>{props.settings.labels[side]}</span>
                  </Button>
                )
              )
            })}
          </div>
        )}
        {zoom !== undefined && thumbs.length > 0 && (
          <CompareZoom
            images={thumbs}
            start={zoom.side}
            labels={props.settings.labels}
            caption={zoom.caption}
            onClose={closeZoom}
          />
        )}
      </div>
    </CompareSwapContext>
  )
}

export function ReportImage(props: ReportImageProps): ReactElement {
  const [failed, setFailed] = useState(false)
  const [ownZoom, setOwnZoom] = useState<OwnZoom>({ kind: "closed" })
  const { reportMissing, reportImage, reportSize, reportLoaded, detected, zoom } =
    use(CompareSwapContext)
  const sideScope = use(SwapSideContext)
  const gallery = use(ImageGalleryContext)
  const captionRow = useCaptionRow()
  const imageRef = useRef<HTMLImageElement>(null)
  const alt = props.alt ?? ""
  const side = sideScope === "by-alt" ? sideOfAlt(alt) : sideScope
  const src = failed ? undefined : zoomableImageSrc(props.src)
  const ownsZoom = zoom.kind === "own"
  const hasImage = src !== undefined

  useExternalSync(() => {
    const element = imageRef.current
    if (!ownsZoom || !hasImage || element === null) {
      return undefined
    }
    return watchShrunk(element, element, () => isImageShrunk(element))
  }, [ownsZoom, hasImage])

  function openZoom(): void {
    if (zoom.kind === "swap") {
      zoom.open(side, imageRef.current?.closest("button") ?? undefined)
    } else {
      setOwnZoom({ kind: "open", alt: alt === "" ? captionTextOf(captionRow) : alt })
    }
  }

  if (src === undefined) {
    const pending = props.pending === true
    const text = CARD_TEXT[pending ? "pending" : "missing"]
    return (
      <span
        role="img"
        aria-label={alt || `${text.label}（${text.reason}）`}
        className={clsx(styles["report-image-missing"], pending && styles["report-image-pending"])}
        ref={(element) => {
          if (element !== null) {
            reportMissing()
          }
        }}
      >
        <span className={styles["report-image-missing-body"]} aria-hidden="true">
          <ImageCardIcon struck={!pending} />
          <span className={styles["report-image-missing-label"]}>{text.label}</span>
          <span className={styles["report-image-missing-reason"]}>{text.reason}</span>
        </span>
      </span>
    )
  }
  const ownRegion = parseImageRegion(props["data-change-region"])
  const detectedRegion =
    side === "after" && detected.kind === "region" ? detected.region : undefined
  const region = ownRegion ?? detectedRegion
  const image = (
    <img
      {...reportExportMark.zoom}
      src={src}
      alt={alt}
      width={props.width}
      height={props.height}
      loading="lazy"
      decoding="async"
      ref={(element) => {
        imageRef.current = element
        if (element !== null) {
          reportImage({ side, src, alt, region })
        }
      }}
      onLoad={(event) => {
        reportSize(side, {
          width: event.currentTarget.naturalWidth,
          height: event.currentTarget.naturalHeight,
        })
        reportLoaded(side, event.currentTarget, ownRegion !== undefined)
      }}
      onError={() => setFailed(true)}
    />
  )
  return (
    <>
      <Button
        variant="ghost"
        size="label"
        pressed="none"
        disabled={false}
        ariaLabel={ZOOM_LABEL}
        disclosure={{ kind: "none" }}
        className={styles["report-image-zoom"]}
        onClick={openZoom}
      >
        {region === undefined ? (
          image
        ) : (
          <RegionFramed region={region} side={side} hostClassName={undefined}>
            {image}
          </RegionFramed>
        )}
      </Button>
      {ownZoom.kind === "open" && (
        <ImageZoom
          src={src}
          alt={ownZoom.alt}
          size="width"
          fallback={NO_FALLBACK}
          gallery={gallery}
          onClose={() => setOwnZoom({ kind: "closed" })}
        />
      )}
    </>
  )
}

function sideOfAlt(alt: string): SwapSide {
  return alt.startsWith(AFTER_ALT_PREFIX) ? "after" : "before"
}

/** 拡大の面には題の行が無いので、題の行の字を拡大した画像の名前にする。 */
function captionTextOf(row: { readonly id?: string }): string {
  if (row.id === undefined) {
    return ""
  }
  const caption = readCaption(document.getElementById(row.id))
  return [caption.number, caption.text].filter((part) => part !== "").join(" ")
}

function readCaption(root: HTMLElement | null): SwapZoom["caption"] {
  const read = (name: string): string => root?.querySelector(`.${name}`)?.textContent ?? ""
  const numberClass = styles["report-caption-number"]
  const textClass = styles["report-caption-text"]
  return {
    number: numberClass === undefined ? "" : read(numberClass),
    text: textClass === undefined ? "" : read(textClass),
  }
}

function sameRatio(a?: NaturalSize, b?: NaturalSize): boolean {
  if (a === undefined || b === undefined || a.height === 0 || b.height === 0) {
    return false
  }
  const ratioA = a.width / a.height
  const ratioB = b.width / b.height
  return Math.abs(ratioA - ratioB) / ratioB <= OVERLAY_RATIO_TOLERANCE
}

function withThumb(thumbs: readonly SwapThumb[], next: SwapThumb): readonly SwapThumb[] {
  const current = thumbs.find((thumb) => thumb.side === next.side)
  if (
    current?.src === next.src &&
    current.alt === next.alt &&
    sameRegion(current.region, next.region)
  ) {
    return thumbs
  }
  return [...thumbs.filter((thumb) => thumb.side !== next.side), next]
}

function sameRegion(a?: ImageRegion, b?: ImageRegion): boolean {
  return (
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      a.left === b.left &&
      a.top === b.top &&
      a.width === b.width &&
      a.height === b.height)
  )
}

/** 札の画像の印。`struck` は出せない画像で、印に斜線を引く。 */
function ImageCardIcon(props: { readonly struck: boolean }): ReactElement {
  return (
    <span className={styles["report-image-missing-icon"]}>
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="3" y="4" width="18" height="16" rx="2.5" />
        <circle cx="9" cy="10" r="1.6" />
        <path d={props.struck ? "M21 16l-5-5-6 6M3 3l18 18" : "M21 16l-5-5-6 6"} />
      </svg>
    </span>
  )
}
