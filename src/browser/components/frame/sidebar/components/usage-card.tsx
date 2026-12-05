// 狭い画面の頭の使用量のカード。細い弧と、いちばん逼迫している枠の割合だけを出す。
// どの枠の値かは読み上げの名前で読み、押すと引き出しを「使用量」のタブで開いて全部の枠を見せる。

import clsx from "clsx"
import type { ReactElement } from "react"

import { focusPressedOpener } from "../../../../utils/focus-return.ts"
import { useUsageCard } from "../hooks/use-usage-card.ts"
import styles from "./usage-card.module.css"

/** 弧の円の半径（viewBox 16 の中）。 */
const ARC_RADIUS = 6

const ARC_LENGTH = 2 * Math.PI * ARC_RADIUS

export function UsageCard(): ReactElement {
  const card = useUsageCard()
  return (
    <button
      type="button"
      className={clsx(styles["usage-card"], card.warn && styles["is-warn"])}
      aria-label={card.ariaLabel}
      aria-busy={card.busy ? "true" : undefined}
      onClick={(event) => {
        focusPressedOpener(event.currentTarget)
        card.onOpen()
      }}
    >
      <svg className={styles["usage-card-ring"]} viewBox="0 0 16 16" aria-hidden="true">
        <circle className={styles["usage-card-track"]} cx="8" cy="8" r={ARC_RADIUS} />
        {card.arc > 0 && (
          <circle
            className={styles["usage-card-arc"]}
            cx="8"
            cy="8"
            r={ARC_RADIUS}
            strokeDasharray={`${String((card.arc / 100) * ARC_LENGTH)} ${String(ARC_LENGTH)}`}
          />
        )}
      </svg>
      <span className={styles["usage-card-value"]}>{card.percentageText}</span>
    </button>
  )
}
