// 狭い画面の引き出しの「記憶」のタブの中身（仕事中だけ）。中身はサイドバーの記憶の区画のまま。
// 行を押すとサイドシートではなく記憶の一覧モードがその1件を選んで開く（記憶の概要が幅で出し分ける）。

import type { ReactElement } from "react"

import { AutoMemorySection } from "./auto-memory-section.tsx"
import styles from "./sidebar-task-pane.module.css"

export function SidebarMemoryPane(): ReactElement {
  return (
    <div className={styles["sidebar-task-pane"]}>
      <AutoMemorySection />
    </div>
  )
}
