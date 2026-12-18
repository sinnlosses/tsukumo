// 図の配色を読むのを、印刷のあいだは待つ。
// 印刷のあいだは会話の画面の印刷の規則が色のトークンを紙の明るい値に替えるので、そのあいだに配色を読むと、画面の図が明るい配色のまま残る。

/**
 * 画面のメディアなら今 `start` を呼び、印刷のあいだなら印刷が終わってから呼ぶ。
 * 返す関数は、待っているあいだなら待ちをやめ、呼んだあとなら `start` が返した後片付けを呼ぶ。
 */
export function onScreenMedia(start: () => () => void): () => void {
  const print = window.matchMedia("print")
  if (!print.matches) {
    return start()
  }
  let stop = (): void => {
    print.removeEventListener("change", onChange)
  }
  function onChange(): void {
    if (print.matches) {
      return
    }
    print.removeEventListener("change", onChange)
    stop = start()
  }
  print.addEventListener("change", onChange)
  return () => {
    stop()
  }
}
