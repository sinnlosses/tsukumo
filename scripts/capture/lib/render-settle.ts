// 撮る前に、フォントと画像の読み込みを待ち、終わりのある動きを終わらせて、ページの描き直しを落ち着かせる。

import type { Page } from "playwright-core"

/** 描き直しが終わるのを待つ上限（ミリ秒）。超えたら撮らずに落とす。 */
const RENDER_SETTLE_TIMEOUT_MS = 5_000

/**
 * ページの描き直しが終わるのを待つ。フォントと画像の読み込みを待ち、終わりのある動き
 * （CSS の transition など）は `finish()` で終わりの状態へ進めてから、描画を2フレーム進める。
 * 終わりのない動き（回る輪）と、時計でない時間軸（スクロール連動）の動きには触れない。
 * `page.clock.install()` を入れて `runFor` で進めるページでも `requestAnimationFrame` は進む
 * （`pauseAt` で止めたページは進まないので、この道具は `pauseAt` を使わない）。
 * 上限まで終わらなければ throw する（撮らずに落とす）。
 */
export async function settleRender(page: Pick<Page, "evaluate">): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`描き直しが終わらなかった（${String(RENDER_SETTLE_TIMEOUT_MS)}ms）`))
    }, RENDER_SETTLE_TIMEOUT_MS)
  })
  try {
    await Promise.race([
      page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(
          Array.from(document.images, (image) => image.decode().catch(() => undefined)),
        )
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation.timeline instanceof DocumentTimeline &&
              animation.effect?.getComputedTiming().endTime !== Infinity,
          )
          .forEach((animation) => {
            animation.finish()
          })
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolve()
            })
          })
        })
      }),
      timeout,
    ])
  } finally {
    clearTimeout(timer)
  }
}
