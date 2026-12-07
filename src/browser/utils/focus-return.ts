// モーダルを閉じたあと、フォーカスを開いた口へ戻す。
// 開いた口は開く時点で記録し、閉じたときに取れなければ画面ごとに決まった口へ戻す。

/** いまフォーカスのある要素。どこにも無い（body・html・null）なら undefined。 */
export function focusedElement(): HTMLElement | undefined {
  const active = document.activeElement
  if (
    !(active instanceof HTMLElement) ||
    active === document.body ||
    active === document.documentElement
  ) {
    return undefined
  }
  return active
}

/**
 * 押した開く口へ、開く前にフォーカスを置く。
 * WebKit はクリック・タップでボタンにフォーカスを移さないので、置かないと開く時点の activeElement を記録する側が口を取り違える。
 */
export function focusPressedOpener(opener: HTMLElement): void {
  opener.focus({ preventScroll: true })
}

/**
 * opener へ戻し、取れなければ（外れた・隠れた・inert）fallbackDomId の要素へ。どちらも取れなければ動かさない。
 * モーダルを閉じた描画の受動 effect の後始末から呼ぶ。
 * Astryx の Dialog が `close()` してモーダルの外の inert を解くのは受動 effect の本体で、React は後始末を本体より先に走らせるので、マイクロタスクで後へ回す。
 */
export function returnFocus(fallbackDomId: string, opener?: HTMLElement): void {
  queueMicrotask(() => {
    opener?.focus()
    if (opener !== undefined && document.activeElement === opener) {
      return
    }
    document.getElementById(fallbackDomId)?.focus()
  })
}
