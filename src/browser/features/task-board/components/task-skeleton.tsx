// タスク一覧が届くまでの行の形をしたスケルトン。

import type { ReactElement } from "react"

import { SkeletonBarSet } from "../../../components/ui/skeleton-bar-set/skeleton-bar-set.tsx"
import styles from "../task-board.module.css"

export function TaskSkeleton(): ReactElement {
  return <SkeletonBarSet className={styles["task-skeleton"]} label="タスクを読み込み中" />
}
