import type { ReactElement } from "react"

import type { NavMark } from "../domain/settings-nav-mark.ts"
import styles from "./screen-nav-settings-dialog.module.css"

/** 未保存の黄色い点と、既定と違う件数の丸い数。置き先の `position: relative` の中で右端に出る。 */
export function NavMarkBadges(props: { readonly mark: NavMark }): ReactElement {
  const { mark } = props
  return (
    <>
      {mark.unsaved && <span className={styles["nav-dirty"]} aria-hidden="true" />}
      {mark.changedCount > 0 && (
        <span className={styles["nav-count"]} aria-hidden="true">
          {mark.changedCount}
        </span>
      )}
    </>
  )
}
