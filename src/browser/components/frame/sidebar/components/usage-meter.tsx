// 下端の帯の使用量1つ分。短い語・割合・細い棒の形で、コンテキスト・5時間・7日・モデルごとの7日が同じ部品を使う。
// 略さない語は `title` に出す。
// 押すと詳しい面がこの目盛りの札を示して開き、開いているこの目盛りをもう一度押すと閉じる。
// 棒の縦の線は自動圧縮が始まる位置（コンテキストだけ）。
// 警告の境目を超えたら割合と棒を `--state-warn` にする。

import clsx from "clsx"
import type { ReactElement } from "react"

import { Button } from "../../../ui/button/button.tsx"
import type { UsageMeterId } from "../domain/usage-meter-id.ts"
import type { UsageMeterView } from "../hooks/use-sidebar-footer.ts"
import styles from "./usage-meter.module.css"

export function UsageMeter(props: {
  readonly meter: UsageMeterView
  readonly expanded: boolean
  readonly detailId: string
  readonly onToggle: (meter: UsageMeterId) => void
}): ReactElement {
  const { meter } = props

  return (
    <Button
      variant="ghost"
      size="label"
      pressed="none"
      disabled={false}
      ariaLabel={meter.ariaLabel}
      title={meter.word}
      busy={meter.busy}
      disclosure={{ kind: "expander", expanded: props.expanded, controls: props.detailId }}
      attributes={
        meter.source.kind === "after"
          ? { "data-finished-turn-count": String(meter.source.finishedTurnCount) }
          : {}
      }
      className={styles["usage-meter"]}
      onClick={() => {
        props.onToggle(meter.id)
      }}
    >
      <span className={clsx(styles["usage-meter-body"], meter.warn && styles["is-warn"])}>
        <span className={styles["usage-meter-word"]}>{meter.label}</span>
        <span className={styles["usage-meter-value"]}>{meter.percentageText}</span>
        <span className={styles["usage-meter-track"]} aria-hidden="true">
          <span
            className={styles["usage-meter-fill"]}
            style={{ width: `${String(meter.fillWidth)}%` }}
          />
          {meter.compact.kind === "at" && (
            <span
              className={styles["usage-meter-compact"]}
              style={{ left: `${String(meter.compact.position)}%` }}
            />
          )}
        </span>
      </span>
    </Button>
  )
}
