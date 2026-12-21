// ハブのページ（`tsukumo-hub` のサーバが配る）の根。tsukumo のテーマで包む。

import type { ReactElement } from "react"

import { ThemeRoot } from "../../ui/theme-root/theme-root.tsx"
import { useBringRoomToFront } from "./hooks/use-bring-room-to-front.ts"
import { useHubSnapshot } from "./hooks/use-hub-snapshot.ts"
import { useHubView } from "./hooks/use-hub-view.ts"
import { PresentationalHub } from "./presentational-hub.tsx"

export function Hub(): ReactElement {
  return (
    <ThemeRoot>
      <PresentationalHub
        snapshot={useHubSnapshot()}
        view={useHubView()}
        bringToFront={useBringRoomToFront()}
      />
    </ThemeRoot>
  )
}
