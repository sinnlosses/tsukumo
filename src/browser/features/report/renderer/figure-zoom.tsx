// レポートの図（mermaid・graph・svg の塊）を拡大して見る口。
// 描いた svg を `<img>` の data URL にして、画像の拡大と同じ `ImageZoom`（`size="width"`）に渡す。
//
// svg の中の色や字の大きさはページの CSS が当てているので、`<img>` の中では効かない。
// 複製の側へ計算済みの値を書き写してから文字にする。

import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  useRef,
  useState,
} from "react"

import { ImageZoom, type ImageZoomFallback } from "../../../components/ui/image-zoom/image-zoom.tsx"
import { useMountEffect } from "../../../hooks/use-mount-effect.ts"
import { isActivationKey } from "../../../utils/activation-key.ts"
import { reportExportMark } from "../report-export-copy.ts"
import { FigureExportBar } from "./figure-export.tsx"
import { withFigureLegend } from "./figure-legend.ts"
import { isSvgTextShrunk, watchShrunk } from "./figure-shrunk.ts"

const ZOOM_LABEL = "この図を拡大"

const NO_FALLBACK = { kind: "none" } as const satisfies ImageZoomFallback

const SVG_COPIED_PROPERTIES = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linejoin",
  "paint-order",
  "font-family",
  "font-size",
  "font-weight",
] as const

type FigureZoomTriggerProps = typeof reportExportMark.zoom & {
  readonly role: "button"
  readonly tabIndex: 0
  readonly "aria-label": string
  readonly onClick: (event: MouseEvent<HTMLElement>) => void
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
}

/**
 * 図を押せる・キーで開ける要素にする属性。
 * 押された要素の中の svg（描き終える前は無い）を `onOpen` へ渡す。
 */
export function figureZoomTriggerProps(
  onOpen: (svg: SVGSVGElement) => void,
): FigureZoomTriggerProps {
  const open = (figure: HTMLElement): void => {
    const svg = figure.querySelector("svg")
    if (svg !== null) {
      onOpen(svg)
    }
  }
  return {
    ...reportExportMark.zoom,
    role: "button",
    tabIndex: 0,
    "aria-label": ZOOM_LABEL,
    onClick: (event) => {
      if (!isInsideLink(event.target)) {
        open(event.currentTarget)
      }
    },
    onKeyDown: (event) => {
      if (event.target !== event.currentTarget) {
        return
      }
      if (isActivationKey(event.key)) {
        event.preventDefault()
        open(event.currentTarget)
      }
    },
  }
}

type SvgZoomProps = {
  readonly svg: SVGSVGElement
  readonly onClose: () => void
}

/** 開いた状態で組み立てる拡大の面。 */
export function SvgZoom(props: SvgZoomProps): ReactElement {
  // 画像は開くときに1回作る。凡例は図の直後の兄弟から読むので、拡大の面が間に入る前に読む。
  const [src] = useState(() => svgDataUrl(props.svg))
  return (
    <ImageZoom
      src={src}
      alt="図"
      size="width"
      fallback={NO_FALLBACK}
      onClose={props.onClose}
      caption={<FigureExportBar src={src} />}
    />
  )
}

type ZoomableSvgFigureProps = {
  readonly className?: string
  readonly children: ReactNode
}

/** `svg` の塊の包み。押すと中の svg を拡大する。 */
export function ZoomableSvgFigure(props: ZoomableSvgFigureProps): ReactElement {
  const [zoomed, setZoomed] = useState<SVGSVGElement | undefined>(undefined)
  const figureRef = useRef<HTMLDivElement>(null)

  useMountEffect(() => {
    const figure = figureRef.current
    const svg = figure?.querySelector("svg")
    if (figure === null || svg === null || svg === undefined) {
      return undefined
    }
    return watchShrunk(svg, figure, () => isSvgTextShrunk(svg))
  })

  return (
    <>
      <div ref={figureRef} className={props.className} {...figureZoomTriggerProps(setZoomed)}>
        {props.children}
      </div>
      {zoomed !== undefined && <SvgZoom svg={zoomed} onClose={() => setZoomed(undefined)} />}
    </>
  )
}

/**
 * 押した先が図の中のリンクの中か。リンクは新しいタブで開くので、拡大は重ねて開かない。
 * SVG の `a` は行き先を `href` か `xlink:href` に持つので、両方の属性を見る。
 */
function isInsideLink(target: EventTarget): boolean {
  if (!(target instanceof Element)) {
    return false
  }
  const link = target.closest("a")
  return link !== null && (link.hasAttribute("href") || link.hasAttribute("xlink:href"))
}

/** svg を、実寸（`viewBox` の幅と高さ）を持つ `<img>` 用の data URL にする。 */
function svgDataUrl(svg: SVGSVGElement): string {
  const copy = svg.cloneNode(true)
  if (!(copy instanceof Element)) {
    return ""
  }
  const size = naturalSize(svg)
  copy.setAttribute("width", String(size.width))
  copy.setAttribute("height", String(size.height))
  copy.removeAttribute("style")
  copyComputedStyle(svg, copy)
  const root = withFigureLegend(svg, copy, size)
  paintSurface(svg, root)
  const text = new XMLSerializer().serializeToString(root)
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`
}

/**
 * 複製の根に面の色の地を敷く。図の地は透明で、拡大の面では後ろのページが透けるうえ、
 * 字の縁取りは面の色で描いてあるので、地が面の色でないと縁取りが浮く。
 */
function paintSurface(source: Element, target: Element): void {
  const surface = getComputedStyle(source).getPropertyValue("--surface").trim()
  if (surface === "") {
    return
  }
  target.setAttribute("style", `${target.getAttribute("style") ?? ""};background-color:${surface}`)
}

function naturalSize(svg: SVGSVGElement): { readonly width: number; readonly height: number } {
  const box = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number)
  const [, , width, height] = box
  if (box.length === 4 && width !== undefined && height !== undefined && width > 0 && height > 0) {
    return { width, height }
  }
  const rect = svg.getBoundingClientRect()
  return { width: rect.width, height: rect.height }
}

/** 同じ形の2つの木を並べて歩き、計算済みの値を書く。 */
function copyComputedStyle(source: Element, target: Element): void {
  const computed = getComputedStyle(source)
  const declarations = SVG_COPIED_PROPERTIES.map(
    (property) => [property, computed.getPropertyValue(property)] as const,
  )
    .filter(([, value]) => value !== "")
    .map(([property, value]) => `${property}:${value}`)
  target.setAttribute(
    "style",
    [target.getAttribute("style") ?? "", ...declarations].filter((part) => part !== "").join(";"),
  )
  const sourceChildren = Array.from(source.children)
  const targetChildren = Array.from(target.children)
  sourceChildren.forEach((child, index) => {
    const twin = targetChildren[index]
    if (twin !== undefined) {
      copyComputedStyle(child, twin)
    }
  })
}
