// 見えるところの図（グラフと mermaid）が描き終わるのを待つ。描き始めるのは図の側（`useSeenOnce`）で、ここは印を読むだけ。

import { SEEN_MARGIN_PX } from "./seen-reveal.ts"

/** 図の読み込みが失敗・遅延しても、待つ側を止めたままにしない上限（ミリ秒）。 */
const SETTLE_LIMIT_MS = 500

const FIGURE = ".chart-block canvas, pre.mermaid-figure"

const SETTLED = '[data-processed="true"], [data-chart-failed] canvas'

/**
 * `root` の図のうち、見える範囲と先読みの余白に入るものが描き終わったら `onSettled` を1回だけ呼ぶ。
 * 上限を過ぎたとき・ページの見え隠れが替わったときも呼ぶ。返す関数は、呼ばずに待ちをやめる。
 */
export function whenFiguresSettled(
  scroller: Element,
  root: Element,
  onSettled: () => void,
  limitMs: number = SETTLE_LIMIT_MS,
): () => void {
  const check = (): void => {
    if (isDrawing(scroller, root)) {
      frame = requestAnimationFrame(check)
    } else {
      finish()
    }
  }
  const stop = (): void => {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    document.removeEventListener("visibilitychange", finish)
  }
  const finish = (): void => {
    stop()
    onSettled()
  }
  // その場では調べない。`A2uiSurface` は最初の commit で中身を描かないので、図が無いと取り違える。
  let frame = requestAnimationFrame(check)
  const timer = setTimeout(finish, limitMs)
  // 隠れたページでは `requestAnimationFrame` が来ない。
  document.addEventListener("visibilitychange", finish)
  return stop
}

function isDrawing(scroller: Element, root: Element): boolean {
  const view = scroller.getBoundingClientRect()
  const top = Math.max(view.top, 0) - SEEN_MARGIN_PX
  const bottom = Math.min(view.bottom, window.innerHeight) + SEEN_MARGIN_PX
  return [...root.querySelectorAll(FIGURE)].some((figure) => {
    // 閉じた `<details>` の中の図は、大きさを持つのに描かれない。
    if (figure.matches(SETTLED) || !figure.checkVisibility()) {
      return false
    }
    const box = figure.getBoundingClientRect()
    return box.bottom > top && box.top < bottom
  })
}
