// レーンの1行。印・タスク ID・題・小さな下線・今のフェーズの名前・役・位置を、列の幅をそろえて並べる。
// 下線は区間を見せるだけの飾りで、押せない。

import type { ReactElement } from "react"

import type { LaneRowModel } from "./domain/lane-row.ts"
import { LaneMark } from "./lane-mark.tsx"
import styles from "./work-strip.module.css"

const ID_CHARS_FLOOR = 7
const ID_CHARS_CEILING = 12

/** 並べる行のうちいちばん長いタスク ID の字数。行ごとに列の幅が変わらないよう、並べる側が1回だけ数えて渡す。 */
export function laneIdCharsOf(rows: readonly { readonly taskId: string }[]): number {
  const longest = Math.max(ID_CHARS_FLOOR, ...rows.map((row) => row.taskId.length))
  return Math.min(longest, ID_CHARS_CEILING)
}

export function LaneRow(props: {
  readonly row: LaneRowModel
  readonly idChars: number
  /** 選択中の行は右端にチェックが付いて狭くなる。ほかの行は同じ幅をあけ、列の幅を行ごとに変えない。 */
  readonly reserveCheck?: boolean
}): ReactElement {
  const { row, idChars, reserveCheck = false } = props
  return (
    <span
      className={styles["work-strip-lane-row"]}
      data-status={row.status}
      data-reserve-check={reserveCheck ? "true" : undefined}
      style={{ "--lane-id-chars": idChars }}
    >
      <LaneMark mark={row.mark} />
      <span className={styles["work-strip-lane-row-id"]} title={row.taskId}>
        {row.taskId}
      </span>
      <span className={styles["work-strip-lane-row-title"]} title={row.title}>
        {row.title}
      </span>
      <ol
        aria-hidden="true"
        className={styles["work-strip-lane-row-track"]}
        data-settle={row.status === "stopped" ? "stopped" : undefined}
      >
        {row.segments.map((segment) => (
          <li
            key={segment.key}
            className={styles["work-strip-lane-row-segment"]}
            data-row-segment={segment.state}
          />
        ))}
      </ol>
      <span className={styles["work-strip-lane-row-phase"]}>{row.phaseName}</span>
      <span className={styles["work-strip-lane-row-role"]}>{row.role}</span>
      <span className={styles["work-strip-lane-row-position"]}>{row.position}</span>
    </span>
  )
}
