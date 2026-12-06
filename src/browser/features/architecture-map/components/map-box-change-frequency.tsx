// 説明の枠で、選んだ箱の直近 30 日の commits の数と最終更新の日を出す。

import type { ReactElement } from "react"

import type { MapViewBox } from "../../../../shared/architecture-map/map-view.ts"
import styles from "./map-box-change-frequency.module.css"

const GROUPED = new Intl.NumberFormat("en-US")

export function MapBoxChangeFrequency(props: {
  readonly changeFrequency: NonNullable<MapViewBox["changeFrequency"]>
  /** 同じ図の同じ縮尺の相手のうちの順。 */
  readonly rank?: { readonly order: number; readonly total: number }
}): ReactElement {
  const { changeFrequency, rank } = props
  return (
    <div className={styles["section"]}>
      <span className={styles["label"]}>変更頻度（30日）</span>
      <ul className={styles["rows"]}>
        <li className={styles["row"]}>
          <span>commits</span>
          <span>{`${GROUPED.format(changeFrequency.commitCount)}件`}</span>
        </li>
        {changeFrequency.lastChangedOn !== undefined && (
          <li className={styles["row"]}>
            <span>最終更新</span>
            <span>{changeFrequency.lastChangedOn}</span>
          </li>
        )}
        {rank !== undefined && (
          <li className={styles["row"]}>
            <span>この図での順</span>
            <span>{`${String(rank.total)}モジュール中 ${String(rank.order)}番目`}</span>
          </li>
        )}
      </ul>
    </div>
  )
}
