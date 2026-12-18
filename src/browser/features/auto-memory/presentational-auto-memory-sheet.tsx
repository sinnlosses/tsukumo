// 記憶の面の器だけ。フックも算出も持たず、受け取った値と呼び先をそのまま置く。
// 枠は `SideSheetFrame`、中身は記憶1件の本文の欄（内側で転がる）。
// 中身は記憶ごとに作り直す（前の記憶で転がした位置を持ち越さない）。

import type { ReactElement } from "react"

import { SideSheetFrame } from "../../components/ui/side-sheet-frame/side-sheet-frame.tsx"
import {
  AutoMemoryArticle,
  type AutoMemoryBodyRenderer,
} from "./components/auto-memory-article.tsx"
import { AUTO_MEMORY_SHEET_DOM_ID } from "./domain/auto-memory-row-dom-id.ts"
import type { AutoMemorySheetView } from "./hooks/use-auto-memory-sheet-view.ts"

const TITLE_ID = "auto-memory-sheet-title"

export function PresentationalAutoMemorySheet(props: {
  readonly view: AutoMemorySheetView
  readonly Body: AutoMemoryBodyRenderer
}): ReactElement {
  const { view } = props
  return <>{view.kind === "open" && <OpenAutoMemorySheet view={view} Body={props.Body} />}</>
}

function OpenAutoMemorySheet(props: {
  readonly view: Extract<AutoMemorySheetView, { readonly kind: "open" }>
  readonly Body: AutoMemoryBodyRenderer
}): ReactElement {
  const { view } = props
  const { asideRef } = view
  return (
    <SideSheetFrame
      domId={AUTO_MEMORY_SHEET_DOM_ID}
      titleId={TITLE_ID}
      asideRef={asideRef}
      onKeyDown={view.onKeyDown}
      tabOut={view.tabOut}
      step={{
        previousLabel: "前の記憶",
        nextLabel: "次の記憶",
        canPrevious: view.canStep.previous,
        canNext: view.canStep.next,
        onStep: view.onStep,
      }}
      onClose={view.onClose}
    >
      <AutoMemoryArticle
        key={view.article.entry.fileName}
        article={view.article}
        titleId={TITLE_ID}
        Body={props.Body}
      />
    </SideSheetFrame>
  )
}
