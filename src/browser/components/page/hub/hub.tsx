// ハブのページ（`tsukumo-hub` のサーバが配る）の根。tsukumo のテーマで包む。

import { useRef, type ReactElement } from "react"

import { BUILTIN_GEAR_PREFERENCES } from "../../../../shared/session/gear-preference.ts"
import { ThemeRoot } from "../../ui/theme-root/theme-root.tsx"
import { useBringRoomToFront } from "./hooks/use-bring-room-to-front.ts"
import { useHubListWidth } from "./hooks/use-hub-list-width.ts"
import { useHubOperation } from "./hooks/use-hub-operation.ts"
import { useHubPage } from "./hooks/use-hub-page.ts"
import { useHubSnapshot } from "./hooks/use-hub-snapshot.ts"
import { useRevisionWatch } from "./hooks/use-revision-watch.ts"
import { useWorktreeStates } from "./hooks/use-worktree-state.ts"
import { PresentationalHub } from "./presentational-hub.tsx"

const NO_ROOMS = [] as const

/** 表示の形が届く前に出す幅。届いたら設定の幅に替わる。 */
const LIST_WIDTH_BEFORE_SNAPSHOT = BUILTIN_GEAR_PREFERENCES.hubListWidth

export function Hub(): ReactElement {
  const snapshot = useHubSnapshot()
  const hubRef = useRef<HTMLElement>(null)
  const ready = snapshot.state.kind === "ready" ? snapshot.state.snapshot : "none"
  const page = useHubPage(ready === "none" ? NO_ROOMS : ready.rooms)
  useRevisionWatch(ready, page.dialog.kind !== "none")
  return (
    <ThemeRoot>
      <PresentationalHub
        hubRef={hubRef}
        snapshot={snapshot}
        page={page}
        operations={useHubOperation(page)}
        worktreeStates={useWorktreeStates()}
        listWidth={useHubListWidth(
          hubRef,
          ready === "none" ? LIST_WIDTH_BEFORE_SNAPSHOT : ready.listWidth,
        )}
        bringToFront={useBringRoomToFront()}
      />
    </ThemeRoot>
  )
}
