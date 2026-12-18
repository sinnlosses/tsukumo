// 紙の見せ方（並べる・後だけ・前だけ）の切り替え。最初の `before-after` の対の図の右上に1つだけ置く。
// 組は止まり場所の群で、Tab では押している口に止まり、←→ はフォーカスだけを移す（選ぶのは押す・Enter・Space）。

import { type ReactElement, use, useId } from "react"

import { Button } from "../../../components/ui/button/button.tsx"
import { useTabStopGroup } from "../../../domain/use-tab-stop-group.ts"
import type { PairView } from "../domain/pair-view.ts"
import styles from "../renderer/report-notation.module.css"
import { reportExportMark } from "../report-export-copy.ts"
import { PairViewContext } from "./pair-view-context.ts"

/** 図の左右（前が左・後が右）と同じ順に並べる。 */
const CHOICES = ["side", "before", "after"] as const satisfies readonly PairView[]

export function PairViewSwitch(): ReactElement {
  const { view, setView, labels } = use(PairViewContext)
  const idPrefix = useId()
  const domIdOf = (choice: PairView): string => `${idPrefix}-${choice}`
  const group = useTabStopGroup({
    keys: CHOICES.map(domIdOf),
    chosen: domIdOf(view),
    axis: "horizontal",
  })
  const words = { side: "並べる", after: labels.after, before: labels.before }
  return (
    <div className={styles["report-pair-switch-row"]} {...reportExportMark.drop}>
      <div
        role="group"
        aria-label="見せ方"
        className={styles["report-pair-switch"]}
        onKeyDown={group.onKeyDown}
        onFocus={group.onFocus}
        onBlur={group.onBlur}
      >
        {CHOICES.map((choice) => (
          <Button
            key={choice}
            id={domIdOf(choice)}
            tabIndex={group.tabIndexOf(domIdOf(choice))}
            variant="ghost"
            size="label"
            pressed={view === choice ? "on" : "off"}
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["report-pair-switch-view"]}
            onClick={() => setView(choice)}
          >
            {words[choice]}
          </Button>
        ))}
      </div>
    </div>
  )
}
