// 並べたサイドバーの右の境界のつまみ。幅は store を介して `:root` に書かれ、サイドバーと会話の画面が同時に動く。

import { type ReactElement, useRef } from "react"
import { clamp } from "remeda"

import type { SessionSidebarWidth } from "../../../../domain/session-sidebar-placement.ts"
import { useSessionSidebar } from "../../../../stores/session-sidebar.ts"
import { LayoutResizer } from "../../../ui/layout-resizer/layout-resizer.tsx"
import styles from "./sidebar-resizer.module.css"

const KEYBOARD_STEP_PX = 24

export function SidebarResizer(props: { readonly width: SessionSidebarWidth }): ReactElement {
  const { width } = props
  const dragWidth = useSessionSidebar((state) => state.dragWidth)
  const cancelDrag = useSessionSidebar((state) => state.cancelDrag)
  const resize = useSessionSidebar((state) => state.resize)
  const resetWidth = useSessionSidebar((state) => state.resetWidth)
  // 幅はビューポートの左端から測る。
  const pageRef = useRef(document.documentElement)
  return (
    <LayoutResizer
      orientation="vertical"
      containerRef={pageRef}
      ariaLabel="サイドバーの幅"
      resizes="before"
      toValue={(ratio, rect) => Math.round(clamp(ratio * rect.width, width))}
      onChange={dragWidth}
      onCommit={resize}
      onCancel={cancelDrag}
      keyboardStepPx={KEYBOARD_STEP_PX}
      value={width}
      onReset={resetWidth}
      className={styles["sidebar-resizer"]}
    />
  )
}
