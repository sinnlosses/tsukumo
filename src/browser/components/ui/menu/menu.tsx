// 「…」の口から開く操作の一覧。中身は Astryx の `MoreMenu` で、行は props で受けて Astryx の行に写す。狭い画面では下の板で出す。

import type { DropdownMenuItemData, DropdownMenuOption } from "@astryxdesign/core/DropdownMenu"
import { MoreMenu } from "@astryxdesign/core/MoreMenu"
import type { ReactElement } from "react"

import { Kbd } from "../kbd/kbd.tsx"

type MenuItemTone = "default" | "danger"

/** 選べる行1つ。 */
export type MenuAction = {
  readonly key: string
  readonly label: string
  readonly tone: MenuItemTone
  readonly disabled: boolean
  /** 行の末尾に添えるキーの押し方。`Kbd` の `keys` の書き方。 */
  readonly shortcut?: string
  readonly onSelect: () => void
}

export type MenuItem = MenuAction & {
  readonly kind: "item"
  /** この行の前に区切りの線を引く。 */
  readonly separatorBefore: boolean
}

/** 見出しつきの組。Astryx の組は中に区切りの線を持てないので、中の行は `MenuAction`。 */
export type MenuSection = {
  readonly kind: "section"
  readonly key: string
  readonly title: string
  readonly items: readonly MenuAction[]
}

export type MenuProps = {
  /** ボタンの名前。開いた面の名前にも使う。 */
  readonly triggerLabel: string
  readonly disabled: boolean
  readonly items: readonly (MenuItem | MenuSection)[]
  /** 置き方だけを渡す。 */
  readonly className: string
}

const TONE_VARIANT = {
  default: "default",
  danger: "destructive",
} satisfies Record<MenuItemTone, "default" | "destructive">

export function Menu(props: MenuProps): ReactElement {
  return (
    <MoreMenu
      label={props.triggerLabel}
      isDisabled={props.disabled}
      presentation="adaptive"
      className={props.className}
      items={props.items.flatMap((entry): DropdownMenuOption[] => {
        switch (entry.kind) {
          case "item":
            return [
              ...(entry.separatorBefore ? [{ type: "divider" as const }] : []),
              actionOf(entry),
            ]
          case "section":
            return [
              {
                type: "section",
                id: entry.key,
                title: entry.title,
                items: entry.items.map(actionOf),
              },
            ]
        }
      })}
    />
  )
}

function actionOf(action: MenuAction): DropdownMenuItemData {
  return {
    id: action.key,
    label: action.label,
    variant: TONE_VARIANT[action.tone],
    isDisabled: action.disabled,
    ...(action.shortcut !== undefined && { endContent: <Kbd keys={action.shortcut} /> }),
    onClick: action.onSelect,
  }
}
