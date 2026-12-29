// コードの行の右端に置く操作。行に触れるか、操作にフォーカスがあるあいだだけ見える。
// Astryx の `CodeBlock` に行ごとの差し込み口が無いので、描いたあとの行（`data-line`）の中に portal で置く。

import { useState, type ReactElement, type ReactNode } from "react"
import { createPortal } from "react-dom"

import { useBeforePaintSync } from "../../../hooks/use-before-paint-sync.ts"
import { useExternalSync } from "../../../hooks/use-external-sync.ts"
import styles from "./code-block.module.css"

/** `line` の行に置き、`line` から `lastLine` までのどの行に触れても見せる。どちらも行番号の列に出る数。 */
export type CodeLineAction = {
  readonly line: number
  readonly lastLine: number
  readonly content: ReactNode
}

type BlockRef = { readonly current: HTMLElement | null }

/** `block` を描く部品より後ろの兄弟に置く。行は置いたときに1回だけ引くので、行の並びか番号が変わるときは `key` を変えて置き直す。 */
export function CodeLineActions(props: {
  readonly block: BlockRef
  readonly actions: readonly CodeLineAction[]
}): ReactElement {
  const { block, actions } = props
  const [rows, setRows] = useState<ReadonlyMap<number, Element>>(new Map())
  const touchedLine = useTouchedLine(block)

  useBeforePaintSync(() => {
    const drawn = [...(block.current?.querySelectorAll("[data-line]") ?? [])]
    setRows(new Map(drawn.map((row) => [lineNumberOf(row), row])))
  }, [block])

  return (
    <>
      {actions.map(({ line, lastLine, content }) => {
        const row = rows.get(line)
        if (row === undefined) {
          return undefined
        }
        const isShown = touchedLine !== undefined && line <= touchedLine && touchedLine <= lastLine
        return createPortal(
          <span className={styles["line-action"]} data-shown={isShown}>
            {content}
          </span>,
          row,
          String(line),
        )
      })}
    </>
  )
}

/**
 * ポインタが最後に触れた行。指は離した時点で `pointerleave` が来るので、見えた操作を押せるように残す。
 * portal の中の事象は React の木では `block` を通らないので、DOM で受ける。
 */
function useTouchedLine(block: BlockRef): number | undefined {
  const [touchedLine, setTouchedLine] = useState<number>()

  useExternalSync(() => {
    const element = block.current
    if (element === null) {
      return undefined
    }
    const onOver = (event: PointerEvent): void => {
      const target = event.target instanceof Element ? event.target : element
      const row = target.closest("[data-line]") ?? undefined
      setTouchedLine(row === undefined ? undefined : lineNumberOf(row))
    }
    const onLeave = (event: PointerEvent): void => {
      if (event.pointerType !== "touch") {
        setTouchedLine(undefined)
      }
    }
    element.addEventListener("pointerover", onOver)
    element.addEventListener("pointerleave", onLeave)
    return () => {
      element.removeEventListener("pointerover", onOver)
      element.removeEventListener("pointerleave", onLeave)
    }
  }, [block])

  return touchedLine
}

function lineNumberOf(row: Element): number {
  return Number(row.getAttribute("data-line"))
}
