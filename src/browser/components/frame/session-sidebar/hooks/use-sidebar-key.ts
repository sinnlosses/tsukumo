// セッションを移るキー（⌃⌥ と数字・⌃⌥A）と、サイドバーを畳む・開くキー（⌥ の2度押し）の受け口。どの画面を出していても効く。
// 引き出しのほかに重なる面が開いているあいだと、サイドバーを出さないとき（ハブの iframe の中・概況が届く前）は読まない。

import { useRef } from "react"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import { useEventListener } from "../../../../hooks/use-event-listener.ts"
import { type OptionTapState, readOptionDoubleTap } from "../../../../lib/grid-key.ts"
import { openOverlayCount } from "../../../../lib/open-overlay.ts"
import { shownSlotOf, useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSessionSidebar } from "../../../../stores/session-sidebar.ts"
import { sessionKeyTargetOf } from "../domain/session-key.ts"
import type { SessionSelection } from "./use-session-selection.ts"

/** `overviews` は画面の行の並びの順。 */
export function useSidebarKey(
  overviews: readonly SessionOverview[],
  select: SessionSelection,
): void {
  const enabled = useSessionSidebar((state) => state.placement.kind !== "none")
  const optionTapRef = useRef<OptionTapState>({})
  useEventListener(
    window,
    "keydown",
    (event) => {
      const { placement } = useSessionSidebar.getState()
      // 開いた引き出しは `Dialog` が重なる面の1つに数える。
      const drawerOverlays = placement.kind === "overlay" && placement.open ? 1 : 0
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
    { enabled, capture: true },
  )
}
