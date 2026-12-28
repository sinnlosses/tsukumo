// プロジェクトの「セッションを始める場所」の行。

import type { MenuAction } from "../../../ui/menu/menu.tsx"
import type { SidebarPlace } from "../domain/sidebar-group.ts"

export function startPlaceActionsOf(
  places: readonly SidebarPlace[],
  options: {
    readonly disabled: boolean
    readonly onStart: (path: string) => void
  },
): readonly MenuAction[] {
  return places.map(({ path, name, branch, sessionCount }) => ({
    key: path,
    label: name,
    note: [
      ...(branch === undefined ? [] : [branch]),
      sessionCount === 0 ? "セッションなし" : `セッション ${String(sessionCount)}`,
    ].join("・"),
    tone: "default",
    disabled: options.disabled,
    onSelect: () => {
      options.onStart(path)
    },
  }))
}
