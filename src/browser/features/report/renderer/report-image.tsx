// `image` の塊の画像。サーバの棚（`/report-image/`）から起動トークンを付けて読み、読めなければ「出せない」の札に替える。
//
// 許可リストが `/report-image/` 以外の `src` を属性ごと落とすので、`src` が無い `img` も札にする（外部の URL を指していた画像など）。
// 札には指したファイルの名前と出せない原因を出す。

import clsx from "clsx"
import { createContext, Fragment, type JSX, type ReactElement, use, useRef, useState } from "react"
import type { ExtraProps } from "react-markdown"

import {
  parseImageRegion,
  readReportImageRoute,
  REPORT_IMAGE_PATH_PREFIX,
  type UnshelvedImage,
  type UnshelvedImageCause,
} from "../../../../shared/report/report-image.ts"
import { REPORT_ARCHIVE_IMAGE_PATH_PREFIX } from "../../../../shared/session/report-archive.ts"
import { Button } from "../../../components/ui/button/button.tsx"
import {
  ImageZoom,
  type ImageZoomFallback,
  type ImageZoomGallery,
} from "../../../components/ui/image-zoom/image-zoom.tsx"
import { sessionTokenUrl } from "../../../domain/session-token-url.ts"
import { useExternalSync } from "../../../hooks/use-external-sync.ts"
import { readResponseStatus } from "../../../stores/rpc.ts"
import { reportExportMark } from "../report-export-copy.ts"
import { CompareSwapContext, readCaption, type SwapSide, SwapSideContext } from "./compare-swap.tsx"
import { useCaptionRow } from "./figure-caption.tsx"
import { isImageShrunk, watchShrunk } from "./figure-shrunk.ts"
import { RegionFramed } from "./region-frame.tsx"
import styles from "./report-notation.module.css"

const ZOOM_LABEL = "この画像を拡大"

const NO_FALLBACK = { kind: "none" } as const satisfies ImageZoomFallback

/**
 * 画像の代わりに出す札の文字。1要素が文節1つで、行は要素の境目でだけ折れる。
 * `pending` は書いている途中のレポートの画像。格納先に置くのは書き終えたあとなので、「出せない」とは言わない。
 * `external` は手元のファイルを指していない画像（外部の URL など）で、パスが分からない。
 */
const CARD_TEXT = {
  missing: { label: ["画像を", "出せない"], reason: ["ファイルが", "無い"] },
  unreadable: { label: ["画像を", "出せない"], reason: ["ファイルを", "読めない"] },
  released: { label: ["画像を", "出せない"], reason: ["起こし直しなどで", "手放した"] },
  external: { label: ["画像を", "出せない"], reason: ["手元の", "ファイルではない"] },
  pending: { label: ["画像は", "まだ出ない"], reason: ["レポートを", "書き終えると", "出る"] },
} as const satisfies Record<
  UnshelvedImageCause | "external" | "pending",
  { readonly label: readonly string[]; readonly reason: readonly string[] }
>

type ReportImageProps = JSX.IntrinsicElements["img"] &
  ExtraProps & {
    "data-change-region"?: string
    /** 書いている途中のレポートの画像（取り出し元が `pending`）。`src` を持たず、札は「まだ出ない」になる。 */
    readonly pending?: boolean
    /** 格納先から出せないと分かっている画像のパスと原因。`src` を持たない。 */
    readonly failure?: UnshelvedImage
  }

/** `src` に書いた棚の経路から引く、格納先に置けなかった画像（`src` を持つ Markdown の画像が読む）。 */
export const UnshelvedImagesContext = createContext<readonly UnshelvedImage[]>([])

type OwnZoom = { readonly kind: "closed" } | { readonly kind: "open"; readonly alt: string }

/**
 * 画像を並べる部品が、中の画像ごとに渡す拡大の並び（← → で送る）と、その画像の並びの中の番号。
 * 並べる部品の外と並びに入らない画像では空の並びで、拡大はその画像だけ。並びの `src` は {@link zoomableImageSrc} で作る。
 */
export const ImageGalleryContext = createContext<ImageZoomGallery>({ items: [], start: 0 })

const SERVED_PATH_PREFIXES = [REPORT_IMAGE_PATH_PREFIX, REPORT_ARCHIVE_IMAGE_PATH_PREFIX]

/** 拡大して見せられる画像の `src`（起動トークン付き）。棚と保存先の経路でなければ札になる画像なので `undefined`。 */
export function zoomableImageSrc(src?: string): string | undefined {
  return src !== undefined && SERVED_PATH_PREFIXES.some((prefix) => src.startsWith(prefix))
    ? sessionTokenUrl(src, window.location.href)
    : undefined
}

const AFTER_ALT_PREFIX = "後"

export function ReportImage(props: ReportImageProps): ReactElement {
  const [loadFailure, setLoadFailure] = useState<UnshelvedImageCause>()
  const [ownZoom, setOwnZoom] = useState<OwnZoom>({ kind: "closed" })
  const { reportMissing, reportImage, reportSize, reportLoaded, detected, zoom } =
    use(CompareSwapContext)
  const sideScope = use(SwapSideContext)
  const gallery = use(ImageGalleryContext)
  const captionRow = useCaptionRow()
  const imageRef = useRef<HTMLImageElement>(null)
  const alt = props.alt ?? ""
  const side = sideScope === "by-alt" ? sideOfAlt(alt) : sideScope
  const unshelved = use(UnshelvedImagesContext)
  const path = props.failure?.path ?? shelvedPathOf(props.src)
  const failure = props.failure ?? unshelved.find((candidate) => candidate.path === path)
  const src =
    loadFailure !== undefined || failure !== undefined ? undefined : zoomableImageSrc(props.src)
  const ownsZoom = zoom.kind === "own"
  const hasImage = src !== undefined

  useExternalSync(() => {
    const element = imageRef.current
    if (!ownsZoom || !hasImage || element === null) {
      return undefined
    }
    return watchShrunk(element, element, () => isImageShrunk(element))
  }, [ownsZoom, hasImage])

  async function showLoadFailure(failedSrc: string): Promise<void> {
    setLoadFailure(await readLoadFailureCause(failedSrc))
  }

  function openZoom(): void {
    if (zoom.kind === "swap") {
      zoom.open(side, imageRef.current?.closest("button") ?? undefined)
    } else {
      setOwnZoom({ kind: "open", alt: alt === "" ? captionTextOf(captionRow) : alt })
    }
  }

  if (src === undefined) {
    const pending = props.pending === true
    const cause = failure?.cause ?? loadFailure ?? "external"
    const text = CARD_TEXT[pending ? "pending" : cause]
    const name = pending ? undefined : path?.split("/").at(-1)
    const spoken = [name, text.reason.join("")].filter((part) => part !== undefined).join("、")
    const said = `${text.label.join("")}（${spoken}）`
    return (
      <span
        role="img"
        aria-label={alt === "" ? said : `${alt}：${said}`}
        className={clsx(styles["report-image-missing"], pending && styles["report-image-pending"])}
        ref={(element) => {
          if (element !== null) {
            reportMissing(side)
          }
        }}
      >
        <span className={styles["report-image-missing-body"]} aria-hidden="true">
          <ImageCardIcon struck={!pending} />
          <span className={styles["report-image-missing-label"]}>
            <Phrases phrases={text.label} />
          </span>
          {name !== undefined && (
            <span className={styles["report-image-missing-name"]}>{name}</span>
          )}
          <span className={styles["report-image-missing-reason"]}>
            <Phrases phrases={text.reason} />
          </span>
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
      onError={() => void showLoadFailure(src)}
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

/**
 * `<img>` の読み込みの失敗は理由を持たないので、同じ `src` を引き直して状態を見る。
 * 格納先に無い(404)ときだけ手放した画像で、配れたのに描けない・取得できないは読めない画像。
 */
async function readLoadFailureCause(src: string): Promise<UnshelvedImageCause> {
  return (await readResponseStatus(src)) === 404 ? "released" : "unreadable"
}

/** 棚の経路の `src` が指す、書かれたままのパス。棚の経路でなければ `undefined`。 */
function shelvedPathOf(src?: string): string | undefined {
  return src?.startsWith(REPORT_IMAGE_PATH_PREFIX) === true
    ? readReportImageRoute(src.slice(REPORT_IMAGE_PATH_PREFIX.length))?.path
    : undefined
}

/** 文節の境目にだけ折り返しの機会を置く（CSS の `keep-all` と対）。 */
function Phrases(props: { readonly phrases: readonly string[] }): ReactElement {
  return (
    <>
      {props.phrases.map((phrase, index) => (
        <Fragment key={phrase}>
          {index > 0 && <wbr />}
          {phrase}
        </Fragment>
      ))}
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
