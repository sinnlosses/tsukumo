// ページ内の `id` の要素へ、`location.hash` を書かずに転がす。
// `location.hash` は画面と見ているターンの経路なので、書くと見ているターンが外れる。

import type { MouseEvent } from "react"

export function inPageJump(targetId: string): (event: MouseEvent<HTMLAnchorElement>) => void {
  return (event) => {
    event.preventDefault()
    event.currentTarget.ownerDocument.getElementById(targetId)?.scrollIntoView({ block: "start" })
  }
}
