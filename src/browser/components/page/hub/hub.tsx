// ハブのページ（`tsukumo-hub` のサーバが配る）の根。tsukumo のテーマで包む。

import { useRef, type ReactElement } from "react"

import { ThemeRoot } from "../../ui/theme-root/theme-root.tsx"
import { useBringRoomToFront } from "./hooks/use-bring-room-to-front.ts"
import { useHubListWidth } from "./hooks/use-hub-list-width.ts"
import { useHubPage } from "./hooks/use-hub-page.ts"
import { useHubSnapshot } from "./hooks/use-hub-snapshot.ts"
import { useWorktreeStates } from "./hooks/use-worktree-state.ts"
import { PresentationalHub } from "./presentational-hub.tsx"

const NO_ROOMS = [] as const

export function Hub(): ReactElement {
  const snapshot = useHubSnapshot()
  const hubRef = useRef<HTMLElement>(null)
  return (
    <ThemeRoot>
      <PresentationalHub
        hubRef={hubRef}
        snapshot={snapshot}
        page={useHubPage(
          snapshot.state.kind === "ready" ? snapshot.state.snapshot.rooms : NO_ROOMS,
        )}
        worktreeStates={useWorktreeStates()}
        listWidth={useHubListWidth(hubRef)}
        bringToFront={useBringRoomToFront()}
      />
    </ThemeRoot>
  )
}
