// 絵だけのボタン（既定は「…」）から開く操作の一覧。中身は Astryx の `MoreMenu` で、行は props で受けて Astryx の行に写す。狭い画面では下の板で出す。

import type { DropdownMenuItemData, DropdownMenuOption } from "@astryxdesign/core/DropdownMenu"
import { MoreMenu } from "@astryxdesign/core/MoreMenu"
import type { ReactElement } from "react"

import styles from "./menu.module.css"

type MenuItemTone = "default" | "danger"

/** 選べる行1つ。 */
export type MenuAction = {
  readonly key: string
  readonly label: string
  /** 名前の下に添える説明。 */
  readonly note?: string
  readonly tone: MenuItemTone
  readonly disabled: boolean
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
  /** ボタンの絵。省略すると「…」。 */
  readonly icon?: ReactElement
  /** ボタンの大きさ。省略すると周りの大きさ、無ければ中。 */
  readonly size?: "sm"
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
      icon={props.icon}
      size={props.size}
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

function wrappedText(text: string): ReactElement {
  return <span className={styles["wrapped-text"]}>{text}</span>
}

function actionOf(action: MenuAction): DropdownMenuItemData {
  return {
    id: action.key,
    label: wrappedText(action.label),
    ...(action.note === undefined ? {} : { description: wrappedText(action.note) }),
    variant: TONE_VARIANT[action.tone],
    isDisabled: action.disabled,
    onClick: action.onSelect,
  }
}
