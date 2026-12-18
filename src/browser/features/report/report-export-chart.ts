// 書き出し用に、画面の Chart を明るい環境・印刷用と暗い環境用の2枚の画に描き直す。
// 画面の canvas は暗い見た目の色で描いてあり、見えない位置の Chart は描いてもいないので、フェンスの中身（設定）から描く。

import { loadChart, paintChartImage } from "./renderer/chart.ts"
import { reportExportCharts, type ExportChartImages } from "./report-export-copy.ts"

/**
 * 根の中の Chart ごとに、書き出し用の2枚を描く。キーは Chart の入れ物。描けなかった Chart は含めない。
 * 読み込みのあとは同期で描き切るので、そのあいだに画面の Chart が既定値を書き換えて色が混ざることはない。
 */
export async function renderExportCharts(
  root: Element,
): Promise<ReadonlyMap<Element, ExportChartImages>> {
  const charts = reportExportCharts(root)
  const images = new Map<Element, ExportChartImages>()
  if (charts.length === 0) {
    return images
  }
  try {
    await loadChart()
  } catch {
    // Chart.js が読み込めないときは、どの Chart も画面の canvas の画に任せる
    return images
  }
  for (const { element, spec } of charts) {
    const { width, height } = element.getBoundingClientRect()
    try {
      // 系列の色は描くときに設定の datasets へ書き込まれるので、明暗それぞれ読み直した設定で描く
      images.set(element, {
        light: paintChartImage(element, JSON.parse(spec), { width, height, light: true }),
        dark: paintChartImage(element, JSON.parse(spec), { width, height, light: false }),
      })
    } catch {
      // 設定が読めないときは、画面の canvas の画に任せる
    }
  }
  return images
}
