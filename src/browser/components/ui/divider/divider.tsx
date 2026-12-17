// 罫の部品。Astryx の `Divider` で描く。持つのは線の濃さ・重さの色（`tone`）と向きだけで、置き方は呼び出し側が `className` で渡す。
// `ng`・`warn` は `Badge` の `tone` と同じ意味の色で引く太めの線（縦線で重さを示す用）。色だけで意味を伝えないため、そばに意味を言う語を置く。

import { Divider as AstryxDivider, type DividerVariant } from "@astryxdesign/core/Divider"
import clsx from "clsx"
import type { ReactElement } from "react"

import styles from "./divider.module.css"

type DividerTone = "strong" | "soft" | "ng" | "warn"
type DividerOrientation = "horizontal" | "vertical"

export type DividerProps = {
  readonly tone: DividerTone
  readonly orientation: DividerOrientation
  /** 置き方（margin・flex・align-self など）だけを渡す。 */
  readonly className: string
}

const DIVIDER_VARIANT_PROP = {
  strong: "strong",
  soft: "subtle",
  ng: "strong",
  warn: "strong",
} satisfies Record<DividerTone, DividerVariant>

const TONE_FACE = {
  strong: "",
  soft: "",
  ng: styles["divider-tone-ng"],
  warn: styles["divider-tone-warn"],
} satisfies Record<DividerTone, string>

export function Divider(props: DividerProps): ReactElement {
  return (
    <AstryxDivider
      variant={DIVIDER_VARIANT_PROP[props.tone]}
      orientation={props.orientation}
      className={clsx(
        styles["divider"],
        props.orientation === "vertical" && styles["divider-orientation-vertical"],
        TONE_FACE[props.tone],
        props.className,
      )}
    />
  )
}
