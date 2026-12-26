// 行の ⋯ の「作業ツリー」の組。

import type { MenuSection } from "../../../ui/menu/menu.tsx"
import { worktreeNameOf } from "../domain/session-row-view.ts"

const REMOVE_LABELS = {
  vacant: "作業ツリーを削除…",
  session: "セッションを閉じて作業ツリーを削除…",
} as const satisfies Record<"vacant" | "session", string>

/** 消せない作業ツリーでは空。 */
export function worktreeMenuOf(
  worktree: { readonly path: string; readonly removable: boolean },
  options: {
    readonly row: keyof typeof REMOVE_LABELS
    readonly disabled: boolean
    readonly onRemove: (path: string) => void
  },
): readonly MenuSection[] {
  const { path, removable } = worktree
  return removable
    ? [
        {
          kind: "section",
          key: "worktree",
          title: `作業ツリー ${worktreeNameOf(path)}`,
          items: [
            {
              key: "remove",
              label: REMOVE_LABELS[options.row],
              tone: "default",
              disabled: options.disabled,
              onSelect: () => {
                options.onRemove(path)
              },
            },
          ],
        },
      ]
    : []
}
