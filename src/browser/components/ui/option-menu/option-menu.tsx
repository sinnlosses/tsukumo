// 1つを選ぶ一覧の口。中身は Astryx の `DropdownMenu` で、口の中身と行は props で受けて Astryx の行に写す。
// 選んだ行は末尾にチェックを付ける。下から上がる板で出すときは、`label` が板の見出しになる。

import { DropdownMenu } from "@astryxdesign/core/DropdownMenu"
import type { ReactElement, ReactNode } from "react"

import { CheckIcon } from "../icon/icon.tsx"

export type OptionMenuItem = {
  readonly key: string
  /** 行の頭の印。2行目は印の右の、`label` の頭にそろう。出さないときは空の文字列。 */
  readonly mark: ReactNode
  readonly label: ReactNode
  /** 行の2行目。出さないときは空の文字列。 */
  readonly description: ReactNode
  readonly selected: boolean
  readonly onSelect: () => void
}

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
  return (
    <DropdownMenu
      aria-label={props.label}
      presentation={props.presentation}
      menuWidth="max-content"
      renderTrigger={(trigger) => (
        <button
          type="button"
          {...trigger}
          aria-label={props.triggerLabel}
          className={props.className}
        >
          {props.trigger}
        </button>
      )}
      items={props.items.map((item) => ({
        id: item.key,
        ...(item.mark === "" ? {} : { icon: item.mark }),
        label: item.label,
        ...(item.description === "" ? {} : { description: item.description }),
        ...(item.selected ? { endContent: <CheckIcon /> } : {}),
        onClick: item.onSelect,
      }))}
    />
  )
}
