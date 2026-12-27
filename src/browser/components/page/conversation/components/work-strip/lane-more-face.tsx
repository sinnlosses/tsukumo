// 「ほか」のボタンの中身。隠れたレーンを、状態ごとの印と数か、合わせた数で出す。

import type { ReactElement } from "react"

import { type LaneTab, laneMarkCountsOf } from "./domain/lane-tab.ts"
import { LaneBar, LaneMark, OtherMark } from "./lane-mark.tsx"
import styles from "./work-strip.module.css"

/** 狭い画面で、数えずに印だけを並べる本数の上限。 */
const BARE_MARK_LIMIT = 2

export function LaneMoreFace(props: {
  readonly hidden: readonly LaneTab[]
  readonly form: "counts" | "plain"
  readonly compact: boolean
}): ReactElement {
  const { hidden, form, compact } = props
  if (form === "plain") {
    return <>{`ほか ${String(hidden.length)}`}</>
  }
  return (
    <span className={styles["work-strip-lane-more-face"]}>
      {!compact && "ほか"}
      {compact && hidden.length <= BARE_MARK_LIMIT
        ? hidden.map((tab) => <OtherMark key={tab.taskId} mark={tab.mark} />)
        : laneMarkCountsOf(hidden).map(({ kind, count }) => (
            <span key={kind} className={styles["work-strip-lane-more-count"]}>
              {kind === "bar" ? <LaneBar fill={0.5} /> : <LaneMark mark={kind} />}
              {count}
            </span>
          ))}
    </span>
  )
}
