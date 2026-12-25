// 1つだけを選ぶボタンの並びを描く部品。中身は Astryx の `SegmentedControl`（`role="radiogroup"`・`role="radio"`・`aria-checked`）。
// 件数は `count` で渡すと `--segment-count` から名前の後ろに静かな字で描く。選んだ値は `items` から引いて `T` で返す。
// 選んだ札を意味の色で塗るときは `tone` を渡す。

import {
  SegmentedControl as AstryxSegmentedControl,
  SegmentedControlItem,
} from "@astryxdesign/core/SegmentedControl"
import { clsx } from "clsx"
import type { ReactElement, ReactNode } from "react"

import styles from "./segmented-control.module.css"

type SegmentItem<T extends string> = {
  readonly value: T
  readonly label: string
  readonly icon?: ReactNode
  /** 名前の後ろに静かな字で添える件数。0 は選んでいないあいだ名前ごと沈める。 */
  readonly count?: number
  /** 選んだ札の地・字・印の意味の色。省略は Astryx の顔。 */
  readonly tone?: "ok" | "ng"
}

type SegmentedControlProps<T extends string> = {
  /** 読み上げの名前（画面には出ない）。 */
  readonly label: string
  readonly value: T
  readonly items: readonly SegmentItem<T>[]
  readonly onChange: (value: T) => void
  /** 渡さなければ Astryx の既定の大きさ。 */
  readonly size?: "sm" | "md" | "lg"
  readonly disabled?: boolean
  /**
   * 省略は `"container"`（器の幅を上限に縮み、札の名前を省略する）。
   * `"content"` は札の幅のまま縮まない。器からはみ出す分は置く側が転がす。
   */
  readonly fit?: "container" | "content"
}

export function SegmentedControl<T extends string>(props: SegmentedControlProps<T>): ReactElement {
  return (
    <AstryxSegmentedControl
      label={props.label}
      value={props.value}
      {...(props.size === undefined ? {} : { size: props.size })}
      {...(props.disabled === undefined ? {} : { isDisabled: props.disabled })}
      {...(props.fit === "content" ? { className: styles["fit-content"] } : {})}
      onChange={(next) => {
        const item = props.items.find((candidate) => candidate.value === next)
        if (item !== undefined) props.onChange(item.value)
      }}
    >
      {props.items.map((item) => (
        <SegmentedControlItem
          key={item.value}
          value={item.value}
          label={item.label}
          {...(item.icon === undefined ? {} : { icon: item.icon })}
          {...(item.count === undefined
            ? {}
            : {
                "data-count": String(item.count),
                style: { "--segment-count": `"${String(item.count)}"` },
              })}
          {...(item.tone === undefined ? {} : { "data-tone": item.tone })}
          className={clsx(
            item.count !== undefined && styles["counted"],
            item.tone !== undefined && styles["toned"],
          )}
        />
      ))}
    </AstryxSegmentedControl>
  )
}
