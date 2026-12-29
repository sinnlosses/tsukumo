// 字が読めない大きさまで縮んだ図に、拡大の印を出す目印（`data-figure-shrunk`）を付け外しする。
// 印の見た目は `report-notation-prose.css`。mermaid は `shrinkToFull` が同じ目印を付ける。

import { isReadableTextPx } from "./mermaid-figure-measure.ts"

/** 画像の描画幅が原寸の幅のこの倍を下回ると、縮んだ図として扱う。 */
const IMAGE_MIN_SCALE = 0.75

/** 字の大きさを持たない svg の自然な字の大きさ。 */
const DEFAULT_SVG_TEXT_PX = 16

/**
 * `target` の大きさが変わるたびに `isShrunk` を測り直し、`host` の目印を付け外しする。
 * 画像は読み込みのあとで原寸が分かるので、`load` でも測り直す。戻り値は止める関数。
 */
export function watchShrunk(
  target: Element,
  host: HTMLElement,
  isShrunk: () => boolean,
): () => void {
  const update = (): void => {
    if (isShrunk()) {
      host.dataset["figureShrunk"] = ""
    } else {
      delete host.dataset["figureShrunk"]
    }
  }
  update()
  const observer = new ResizeObserver(update)
  observer.observe(target)
  target.addEventListener("load", update)
  return () => {
    observer.disconnect()
    target.removeEventListener("load", update)
    delete host.dataset["figureShrunk"]
  }
}

/** svg の中の最も小さい字が、描いた縮尺で下限を下回るか。字が無い svg は 16px の字として測る。 */
export function isSvgTextShrunk(svg: SVGSVGElement): boolean {
  const { width: naturalWidth, height: naturalHeight } = svg.viewBox.baseVal
  const box = svg.getBoundingClientRect()
  if (naturalWidth <= 0 || naturalHeight <= 0 || box.width <= 0 || box.height <= 0) {
    return false
  }
  const scale = Math.min(box.width / naturalWidth, box.height / naturalHeight)
  return !isReadableTextPx(smallestSvgFontPx(svg) * scale)
}

/** svg の中の最も小さい字の、自然な大きさ。字が無い svg は 16px。 */
export function smallestSvgFontPx(svg: SVGSVGElement): number {
  const sizes = Array.from(svg.querySelectorAll("text"))
    .map((text) => Number.parseFloat(getComputedStyle(text).fontSize))
    .filter((size) => size > 0)
  return sizes.length > 0 ? Math.min(...sizes) : DEFAULT_SVG_TEXT_PX
}

/** 画像の描画幅が原寸の幅の 0.75 倍を下回るか。原寸が分からない（読み込み前）ときは縮んでいない。 */
export function isImageShrunk(image: HTMLImageElement): boolean {
  return (
    image.naturalWidth > 0 &&
    image.getBoundingClientRect().width < image.naturalWidth * IMAGE_MIN_SCALE
  )
}
