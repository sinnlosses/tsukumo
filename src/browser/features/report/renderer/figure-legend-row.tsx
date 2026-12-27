// HTML で描く図の凡例。図（見比べでは2つの箱）の直後の兄弟に置く。

import type { ReactElement } from "react"

import { figureLegendMark } from "./figure-legend.ts"
import { PhrasedText } from "./phrased-text.tsx"
import styles from "./report-notation.module.css"

/** `key` は見本の見た目と字の両方を含み、見た目も字も同じ項目だけが同じ値になる。`label` は `plainInline` を通した字。 */
export type FigureLegendEntry = {
  readonly key: string
  readonly mark: ReactElement
  readonly label: string
}

export function FigureLegend(props: {
  readonly entries: readonly FigureLegendEntry[]
}): ReactElement {
  return (
    <>
      {props.entries.length > 0 && (
        <div className={styles["report-figure-legend"]} {...figureLegendMark.legend}>
          {props.entries.map(({ key, mark, label }) => (
            <span key={key} className={styles["report-figure-legend-item"]}>
              {mark}
              <span>
                <PhrasedText text={label} />
              </span>
            </span>
          ))}
        </div>
      )}
    </>
  )
}
