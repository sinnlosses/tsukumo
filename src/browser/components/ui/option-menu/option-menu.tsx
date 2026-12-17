// 1つを選ぶ一覧の口。中身は Astryx の `DropdownMenu` で、口の中身と行は props で受けて Astryx の行に写す。
// 選んだ行は末尾にチェックを付ける。重なる一覧は選んだ行を `aria-checked` で、板は読み上げだけの「（選択中）」で伝える。
// 下から上がる板で出すときは、`label` が板の見出しになる。

import {
  DropdownMenu,
  DropdownMenuGroup,
  type DropdownMenuOption,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@astryxdesign/core/DropdownMenu"
import type { ReactElement, ReactNode } from "react"

import { CheckIcon } from "../icon/icon.tsx"
import { VisuallyHidden } from "../visually-hidden/visually-hidden.tsx"
import styles from "./option-menu.module.css"

export type OptionMenuItem = {
  readonly key: string
  /** 行の頭の印。2行目は印の右の、`label` の頭にそろう。出さないときは空の文字列。 */
  readonly mark: ReactNode
  readonly label: ReactNode
  /** 行の2行目。出さないときは空の文字列。 */
  readonly description: ReactNode
  readonly selected: boolean
  readonly onSelect: () => void
  /** 行が属する区分の見出し。同じ見出しの行を続けて置くと1つの区分になる。区分を持たない一覧は省く。 */
  readonly group?: string
}

type OptionMenuGroup = { readonly title?: string; readonly items: readonly OptionMenuItem[] }

export type OptionMenuProps = {
  /** 一覧の名前。板で出すときの見出しにもなる。 */
  readonly label: string
  /** 口の読み上げの名前。 */
  readonly triggerLabel: string
  /** 口の中身。 */
  readonly trigger: ReactNode
  /** `popover` は口の下に重ね、`bottom-sheet` は下から上がる板で出す。 */
  readonly presentation: "popover" | "bottom-sheet"
  readonly items: readonly OptionMenuItem[]
  /** 口の置き方と顔だけを渡す。 */
  readonly className: string
}

export function OptionMenu(props: OptionMenuProps): ReactElement {
  const renderTrigger = (trigger: object): ReactElement => (
    <button type="button" {...trigger} aria-label={props.triggerLabel} className={props.className}>
      {props.trigger}
    </button>
  )
  if (props.presentation === "popover") {
    const selected = props.items.find((item) => item.selected)
    return (
      <DropdownMenu
        aria-label={props.label}
        presentation="popover"
        menuWidth="max-content"
        renderTrigger={renderTrigger}
      >
        {groupsOf(props.items).map((group, index) => {
          const radios = (
            <DropdownMenuRadioGroup
              key={`radios-${String(index)}`}
              className={styles["option-menu-group"]}
              label={props.label}
              value={selected?.key}
              onChange={(key) => props.items.find((item) => item.key === key)?.onSelect()}
            >
              {group.items.map((item) => (
                <DropdownMenuRadioItem
                  key={item.key}
                  value={item.key}
                  label={item.label}
                  {...(item.mark === "" ? {} : { icon: item.mark })}
                  {...(item.description === "" ? {} : { description: item.description })}
                  {...(item.selected ? { endContent: <CheckIcon /> } : {})}
                />
              ))}
            </DropdownMenuRadioGroup>
          )
          return group.title === undefined ? (
            radios
          ) : (
            <DropdownMenuGroup key={group.title} title={group.title}>
              {radios}
            </DropdownMenuGroup>
          )
        })}
      </DropdownMenu>
    )
  }
  return (
    <DropdownMenu
      aria-label={props.label}
      presentation="bottom-sheet"
      menuWidth="max-content"
      renderTrigger={renderTrigger}
      items={groupsOf(props.items).flatMap((group): DropdownMenuOption[] => {
        const sheetItems = group.items.map((item) => ({
          id: item.key,
          ...(item.mark === "" ? {} : { icon: item.mark }),
          label: item.selected ? (
            <>
              {item.label}
              <VisuallyHidden element="span">（選択中）</VisuallyHidden>
            </>
          ) : (
            item.label
          ),
          ...(item.description === "" ? {} : { description: item.description }),
          ...(item.selected ? { endContent: <CheckIcon /> } : {}),
          onClick: item.onSelect,
        }))
        return group.title === undefined
          ? sheetItems
          : [{ type: "section" as const, id: group.title, title: group.title, items: sheetItems }]
      })}
    />
  )
}

function groupsOf(items: readonly OptionMenuItem[]): readonly OptionMenuGroup[] {
  return items.reduce<readonly OptionMenuGroup[]>((groups, item) => {
    const last = groups.at(-1)
    return last !== undefined && last.title === item.group
      ? [...groups.slice(0, -1), { title: last.title, items: [...last.items, item] }]
      : [...groups, { title: item.group, items: [item] }]
  }, [])
}
