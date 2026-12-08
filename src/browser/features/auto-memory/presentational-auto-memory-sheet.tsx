// 記憶の面の器だけ。フックも算出も持たず、受け取った値と呼び先をそのまま置く。
// 枠は `SideSheetFrame`、中身は題・種類・更新日・閲覧のみの印・説明・本文・ファイルのパス（内側で転がる）。
// 中身は記憶ごとに作り直す（前の記憶で転がした位置を持ち越さない）。

import type { ComponentType, ReactElement } from "react"

import { Badge } from "../../components/ui/badge/badge.tsx"
import { Button } from "../../components/ui/button/button.tsx"
import { ChevronLeftIcon } from "../../components/ui/icon/icon.tsx"
import { SideSheetFrame } from "../../components/ui/side-sheet-frame/side-sheet-frame.tsx"
import styles from "./components/auto-memory-sheet.module.css"
import { autoMemoryTypeLabel } from "./domain/auto-memory-overview.ts"
import { AUTO_MEMORY_SHEET_DOM_ID } from "./domain/auto-memory-row-dom-id.ts"
import type { AutoMemorySheetView } from "./hooks/use-auto-memory-sheet-view.ts"

/** 本文の描き手。`knownIds` にそのまま当たる行き先のリンクは `onJump` を呼ぶ。 */
export type AutoMemoryBodyRenderer = ComponentType<{
  readonly text: string
  readonly knownIds: ReadonlySet<string>
  readonly onJump: (id: string) => void
}>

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
  const { view, Body } = props
  const { entry, breadcrumb, asideRef } = view
  return (
    <SideSheetFrame
      domId={AUTO_MEMORY_SHEET_DOM_ID}
      titleId={TITLE_ID}
      asideRef={asideRef}
      onKeyDown={view.onKeyDown}
      step={{
        previousLabel: "前の記憶",
        nextLabel: "次の記憶",
        canPrevious: view.canStep.previous,
        canNext: view.canStep.next,
        onStep: view.onStep,
      }}
      onClose={view.onClose}
    >
      <section
        key={entry.fileName}
        aria-label={`${entry.title} の本文`}
        className={styles["auto-memory-sheet-content"]}
      >
        {breadcrumb.kind === "some" && (
          <nav aria-label="記憶のつながり" className={styles["auto-memory-sheet-breadcrumb"]}>
            <Button
              variant="ghost"
              size="action"
              pressed="none"
              disabled={false}
              disclosure={{ kind: "none" }}
              className={styles["auto-memory-sheet-back"]}
              onClick={breadcrumb.onBack}
            >
              <ChevronLeftIcon />
              {breadcrumb.previousTitle} に戻る
            </Button>
          </nav>
        )}
        <h3 id={TITLE_ID} className={styles["auto-memory-sheet-title"]}>
          {entry.title}
        </h3>
        <p className={styles["auto-memory-sheet-meta"]}>
          <Badge tone="neutral" className={styles["auto-memory-sheet-type"]}>
            {autoMemoryTypeLabel(entry.type)}
          </Badge>
          <span>{`更新 ${view.updatedOn}`}</span>
          <span className={styles["auto-memory-sheet-readonly"]}>閲覧のみ</span>
        </p>
        {entry.description !== undefined && (
          <p className={styles["auto-memory-sheet-description"]}>{entry.description}</p>
        )}
        <article aria-label="本文">
          <Body text={entry.body} knownIds={view.knownFileNames} onJump={view.onJump} />
        </article>
        <p className={styles["auto-memory-sheet-path"]}>{view.path}</p>
      </section>
    </SideSheetFrame>
  )
}
