// 受付から来たドラフトの印。受け箱の図柄と地の字「受付」で、色のバッジにしない。

import type { ReactElement } from "react"

import { InboxIcon } from "../../../components/ui/icon/icon.tsx"
import styles from "./task-intake-mark.module.css"

export function TaskIntakeMark(): ReactElement {
  return (
    <span className={styles["task-intake-mark"]}>
      <InboxIcon />
      受付
    </span>
  )
}
