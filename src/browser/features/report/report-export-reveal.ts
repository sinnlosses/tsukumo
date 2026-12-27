// 書き出しの前に、まだ描いていない mermaid の図を画面で描かせ、描き終えるまで待つ。描いた図は画面にも残る。

import { revealUnseen } from "./seen-reveal.ts"

const REVEAL_LIMIT_MS = 10_000

const PENDING = "pre.mermaid-figure[data-pending='unseen']"

export async function revealFiguresForExport(
  root: Element,
  limitMs: number = REVEAL_LIMIT_MS,
): Promise<void> {
  const targets = [...root.querySelectorAll(PENDING)]
  if (targets.length === 0) {
    return
  }
  revealUnseen(root)
  await waitUntilSettled(targets, limitMs, root)
}

async function waitUntilSettled(
  targets: readonly Element[],
  limitMs: number,
  root: Element,
): Promise<void> {
  await new Promise<void>((resolve) => {
    const finish = (): void => {
      observer.disconnect()
      clearTimeout(timer)
      resolve()
    }
    const observer = new MutationObserver(() => {
      if (targets.every(isSettled)) {
        finish()
      }
    })
    const timer = setTimeout(finish, limitMs)
    observer.observe(root, { subtree: true, attributes: true, childList: true })
  })
}

/** 図ごとの完了の印: `data-pending` が外れて `data-processed` が付くか、失敗の表示へ替わって `pre` が消える。 */
function isSettled(pre: Element): boolean {
  if (!pre.isConnected) {
    return true
  }
  return pre.getAttribute("data-pending") === null && pre.getAttribute("data-processed") === "true"
}
