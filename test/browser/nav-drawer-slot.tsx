// `<ScreenNav>` を描くテストが引き出しの差し込み口に渡す中身。
// 中身そのものを見ないテストは `EMPTY_NAV_DRAWER_SLOTS`、差し込んだものの出し分けを見るテストは `MARKED_NAV_DRAWER_SLOTS`（どの口のものかを `data-slot` で名乗る）を渡す。

import type { NavDrawerSlots } from "../../src/browser/components/frame/screen-nav/components/nav-drawer.tsx"

export const EMPTY_NAV_DRAWER_SLOTS = {
  turns: false,
  tasks: false,
  memory: false,
  usage: false,
} satisfies NavDrawerSlots

export const MARKED_NAV_DRAWER_SLOTS = {
  turns: <span data-slot="turns" />,
  tasks: <span data-slot="tasks" />,
  memory: <span data-slot="memory" />,
  usage: <span data-slot="usage" />,
} satisfies NavDrawerSlots
