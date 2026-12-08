// `<AutoMemorySheet>`（サイドシートの記憶の面）のロジック。
// 開いている記憶は `useSideSheet` が持ち、ここは写しからその1件を引いて、前後・閉じる・本文のリンクで移る口に畳む。
// 開いている記憶が写し（ready・not-loaded）から消えたら閉じる。届く前と unavailable のあいだは閉じずに描かない。
// 外側（`KEEPS_SHEET_OPEN` の外）を押しても閉じる。
//
// 本文のリンク・パンくずの「戻る」は、押すと面が作り直り押した要素ごと DOM から消えてフォーカスが body へ落ちるので、
// `focusSignal` が増えるたびに器（`asideRef`）へフォーカスを戻す（0 のままの初回はフォーカスを奪わない）。

import { useRef, type KeyboardEvent, type RefObject } from "react"

import type { AutoMemoryEntry } from "../../../../shared/auto-memory/auto-memory.ts"
import { useEventListener } from "../../../hooks/use-event-listener.ts"
import { useExternalSync } from "../../../hooks/use-external-sync.ts"
import { neighborOf, useSideSheet, type SideSheetSubject } from "../../../stores/side-sheet.ts"
import { localTimeZoneId } from "../../../utils/clock.ts"
import { autoMemoryUpdatedOn } from "../domain/auto-memory-overview.ts"
import { AUTO_MEMORY_SHEET_DOM_ID, autoMemoryRowDomId } from "../domain/auto-memory-row-dom-id.ts"
import { useAutoMemory } from "../use-auto-memory.ts"

/** 押してもサイドシートを閉じない場所。サイドシートそのもの、行を押して切り替えるサイドバー、開いたまま書いて送る入力欄。 */
const KEEPS_SHEET_OPEN = `#${AUTO_MEMORY_SHEET_DOM_ID}, [data-region="sidebar"], [data-region="dispatch"]`

export type AutoMemorySheetView =
  | { readonly kind: "closed" }
  | {
      readonly kind: "open"
      readonly entry: AutoMemoryEntry
      /** `YYYY-MM-DD`。 */
      readonly updatedOn: string
      /** 写しのディレクトリと名前をつないだ、ファイルのパス。 */
      readonly path: string
      /** 本文のリンクが照らす、いまの写しの名前。 */
      readonly knownFileNames: ReadonlySet<string>
      readonly breadcrumb:
        | { readonly kind: "none" }
        | { readonly kind: "some"; readonly previousTitle: string; readonly onBack: () => void }
      readonly asideRef: RefObject<HTMLElement | null>
      readonly canStep: { readonly previous: boolean; readonly next: boolean }
      readonly onStep: (delta: 1 | -1) => void
      /** 「×」と Esc。開いていた行へフォーカスを戻す。 */
      readonly onClose: () => void
      readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void
      readonly onJump: (fileName: string) => void
    }

export function useAutoMemorySheetView(
  sheet: Extract<SideSheetSubject, { readonly kind: "memory" }>,
): AutoMemorySheetView {
  const report = useAutoMemory()
  const focusSignal = useSideSheet((state) => state.focusSignal)
  const order = useSideSheet((state) => state.order.memory)
  const step = useSideSheet((state) => state.step)
  const jump = useSideSheet((state) => state.jump)
  const back = useSideSheet((state) => state.back)
  const close = useSideSheet((state) => state.close)
  const asideRef = useRef<HTMLElement>(null)

  const entries = report.kind === "ready" ? report.entries : []
  const byName = new Map(entries.map((entry) => [entry.fileName, entry]))
  const entry = byName.get(sheet.fileName)
  const vanished = (report.kind === "ready" || report.kind === "not-loaded") && entry === undefined
  const shownFocusSignal = entry === undefined ? 0 : focusSignal

  useExternalSync(() => {
    if (shownFocusSignal > 0) {
      asideRef.current?.focus()
    }
  }, [shownFocusSignal])

  useExternalSync(() => {
    if (vanished) {
      close()
    }
  }, [vanished, close])

  useEventListener(
    document,
    "pointerdown",
    (event) => {
      // フォーカスは押した先へ移るのに任せ、行へは戻さない。
      if (event.target instanceof Element && !event.target.closest(KEEPS_SHEET_OPEN)) {
        close()
      }
    },
    { enabled: entry !== undefined },
  )

  if (report.kind !== "ready" || entry === undefined) {
    return { kind: "closed" }
  }

  const knownFileNames = new Set(byName.keys())
  const closeToRow = (): void => {
    globalThis.document.getElementById(autoMemoryRowDomId(sheet.fileName))?.focus()
    close()
  }
  const previous =
    sheet.previousFileName === undefined ? undefined : byName.get(sheet.previousFileName)

  return {
    kind: "open",
    entry,
    updatedOn: autoMemoryUpdatedOn(entry, localTimeZoneId()),
    path: `${report.directory}/${entry.fileName}`,
    knownFileNames,
    breadcrumb:
      sheet.previousFileName === undefined
        ? { kind: "none" }
        : {
            kind: "some",
            previousTitle: previous?.title ?? sheet.previousFileName,
            onBack: back,
          },
    asideRef,
    canStep: {
      previous: neighborOf(order, sheet.fileName, -1) !== undefined,
      next: neighborOf(order, sheet.fileName, 1) !== undefined,
    },
    onStep: step,
    onClose: closeToRow,
    onKeyDown: (event) => {
      if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey) {
        return
      }
      if (event.altKey) {
        if (event.key === "ArrowLeft" && sheet.previousFileName !== undefined) {
          event.preventDefault()
          back()
        }
        return
      }
      if (event.key === "Escape") {
        event.preventDefault()
        closeToRow()
      }
    },
    onJump: (fileName) => {
      if (knownFileNames.has(fileName)) {
        jump(fileName)
      }
    },
  }
}
