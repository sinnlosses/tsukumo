// セッションを移るキー（⌃⌥ と数字・⌃⌥A）と、サイドバーを畳む・開くキー（⌥ の2度押し）の受け口。どの画面を出していても効く。
// 重ねて開いたサイドバーのほかに重なる面が開いているあいだは読まない。

import { useRef } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { hasDrawer } from "../../../../domain/session-sidebar-placement.ts"
import { useEventListener } from "../../../../hooks/use-event-listener.ts"
import { openOverlayCount } from "../../../../lib/open-overlay.ts"
import { shownSlotOf, useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSessionSidebar } from "../../../../stores/session-sidebar.ts"
import { type OptionTapState, readOptionDoubleTap } from "../domain/option-double-tap.ts"
import { sessionKeyTargetOf } from "../domain/session-key.ts"
import type { SessionSelection } from "./use-session-selection.ts"

/** `overviews` は画面の行の並びの順。 */
export function useSidebarKey(
  overviews: readonly SessionOverview[],
  select: SessionSelection,
): void {
  const optionTapRef = useRef<OptionTapState>({})
  useEventListener(
    window,
    "keydown",
    (event) => {
      const { placement } = useSessionSidebar.getState()
      // 重ねて開いた全体は `Dialog` が重なる面の1つに数える。
      const drawerOverlays = hasDrawer(placement) && placement.open ? 1 : 0
      if (openOverlayCount() > drawerOverlays) {
        optionTapRef.current = {}
        return
      }
      const tap = readOptionDoubleTap(optionTapRef.current, event, event.timeStamp)
      optionTapRef.current = tap.state
      if (tap.doubleTap) {
        useSessionSidebar.getState().toggle()
        return
      }
      if (event.repeat) {
        return
      }
      const { shown } = useSessionOverview.getState()
      const target = sessionKeyTargetOf(event, overviews, shownSlotOf(shown))
      if (target === "none") {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      select(target)
    },
    { capture: true },
  )
}
