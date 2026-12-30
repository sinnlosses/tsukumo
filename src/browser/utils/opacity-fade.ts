// CSS の遷移で要素を消し、消え終わりを待つ。

/**
 * 印 `mark` を付けて要素を消し、消え終わったら `onGone` を1回だけ呼ぶ。返す関数は、印を外して待ちをやめる。
 * 遷移が取り消されたとき（要素が外れた・隠れた）と、遷移が始まらなかったときも呼ぶ。
 */
export function fadeOut(element: Element, mark: string, onGone: () => void): () => void {
  const waiting = new AbortController()
  const finish = (): void => {
    if (!waiting.signal.aborted) {
      waiting.abort()
      onGone()
    }
  }
  element.setAttribute(mark, "")
  const fades = element
    .getAnimations()
    .filter(
      (animation) =>
        "transitionProperty" in animation && animation.transitionProperty === "opacity",
    )
  void Promise.all(fades.map((fade) => fade.finished)).then(finish, finish)
  document.addEventListener("visibilitychange", finish, { signal: waiting.signal })
  return () => {
    waiting.abort()
    element.removeAttribute(mark)
  }
}
