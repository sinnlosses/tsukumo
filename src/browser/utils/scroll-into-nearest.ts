// 要素を、内側の一覧や面で見える位置まで送る ref コールバック。
// 付けたときだけ呼ばれるよう、呼ぶ側はこの関数をそのまま `ref` に渡して参照を変えない。

import type { RefCallback } from "react"

export const scrollIntoNearest: RefCallback<HTMLElement> = (element) => {
  element?.scrollIntoView({ block: "nearest" })
}
