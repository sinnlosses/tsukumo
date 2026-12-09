// 記憶の面（サイドシートに開く自動の記憶1件）の入口。
// 開いている面（`useSideSheet` の `sheet`）と本文の描き手は配置先が渡す。
// 本文の描き手はタスクの本文と同じもので、機能どうしは import しないので置く側から受ける。

import type { ReactElement } from "react"

import type { SideSheetSubject } from "../../stores/side-sheet.ts"
import type { AutoMemoryBodyRenderer } from "./components/auto-memory-article.tsx"
import { useAutoMemorySheetView } from "./hooks/use-auto-memory-sheet-view.ts"
import { PresentationalAutoMemorySheet } from "./presentational-auto-memory-sheet.tsx"

export function AutoMemorySheet(props: {
  readonly sheet: Extract<SideSheetSubject, { readonly kind: "memory" }>
  readonly Body: AutoMemoryBodyRenderer
}): ReactElement {
  return (
    <PresentationalAutoMemorySheet view={useAutoMemorySheetView(props.sheet)} Body={props.Body} />
  )
}
