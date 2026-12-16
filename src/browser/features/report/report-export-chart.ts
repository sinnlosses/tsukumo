// 書き出し用に、画面の Chart を明るい環境・印刷用と暗い環境用の2枚の画に描き直す。
// 画面の canvas は暗い見た目の色で描いてあり、見えない位置の Chart は描いてもいないので、フェンスの中身（設定）から描く。

import { omit } from "remeda"

import { REPORT_EXPORT_LIGHT_TOKEN_VALUES } from "../../../shared/report/report-export-token.ts"
import { loadChart } from "./renderer/chart.ts"
import {
  reportExportCharts,
  type ExportChartImage,
  type ExportChartImages,
} from "./report-export-copy.ts"

const OFF_SCREEN = "-99999px"

/**
 * 根の中の Chart ごとに、書き出し用の2枚を描く。キーは Chart の入れ物。描けなかった Chart は含めない。
 * Chart.js の既定値と系列の色は描くたびに書き換わるので、最後に画面の Chart の色へ戻す。
 */
export async function renderExportCharts(
  root: Element,
): Promise<ReadonlyMap<Element, ExportChartImages>> {
  const charts = reportExportCharts(root)
  const [first] = charts
  const images = new Map<Element, ExportChartImages>()
  if (first === undefined) {
    return images
  }
  try {
    for (const { element, spec } of charts) {
      await renderChart(images, element, spec)
    }
  } finally {
    // 色を戻せなくても書き出しの結果には関わらない（次に画面の Chart が描かれるときに読み直される）
    await loadChart(first.element).catch(() => undefined)
  }
  return images
}

async function renderChart(
  images: Map<Element, ExportChartImages>,
  element: HTMLElement,
  spec: string,
): Promise<void> {
  const { width, height } = element.getBoundingClientRect()
  try {
    const light = await paint(element, spec, { width, height, light: true })
    const dark = await paint(element, spec, { width, height, light: false })
    images.set(element, { light, dark })
  } catch {
    // 設定が読めない・Chart.js が読み込めないときは、画面の canvas の画に任せる
  }
}

/** `element` の中に見えない入れ物を置き、そこで Chart を描いて画にする。明るい側は入れ物にだけ明るい側のトークンを当てる。 */
async function paint(
  element: HTMLElement,
  spec: string,
  size: { readonly width: number; readonly height: number; readonly light: boolean },
): Promise<ExportChartImage> {
  const config: unknown = JSON.parse(spec)
  const host = element.ownerDocument.createElement("div")
  host.setAttribute("aria-hidden", "true")
  Object.assign(host.style, {
    position: "absolute",
    left: OFF_SCREEN,
    top: "0",
    width: `${String(size.width)}px`,
    height: `${String(size.height)}px`,
    visibility: "hidden",
    pointerEvents: "none",
  })
  if (size.light) {
    host.style.colorScheme = "light"
    for (const [name, value] of REPORT_EXPORT_LIGHT_TOKEN_VALUES) {
      host.style.setProperty(name, value)
    }
  }
  const canvas = element.ownerDocument.createElement("canvas")
  canvas.width = size.width
  canvas.height = size.height
  host.append(canvas)
  element.append(host)
  try {
    // 読み込みの解決から描画まで間を空けない（その間に画面の Chart が色の既定値を書き換えると混ざる）
    return await loadChart(canvas).then(() => {
      const chart = new Chart(canvas, withoutMotion(config))
      const source = canvas.toDataURL("image/png")
      chart.destroy()
      return { source, width: size.width, height: size.height }
    })
  } finally {
    host.remove()
  }
}

/** 固定の大きさで、動かさずに1回で描き切る（描いた直後の画が途中にならない）。`tsukumo` は入れ物の高さで Chart.js には渡さない。 */
function withoutMotion(config: unknown): unknown {
  const { options, ...rest }: Record<string, unknown> = isRecord(config)
    ? omit(config, ["tsukumo"])
    : {}
  return {
    ...rest,
    options: { ...(isRecord(options) ? options : {}), animation: false, responsive: false },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
