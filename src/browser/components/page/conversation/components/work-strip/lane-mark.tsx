// レーンの状態の印。状態は隣の字か読み上げの名前が言うので、印は読み上げない。

import type { ReactElement } from "react"

import type { WorkStripMark } from "../../../../../../shared/session/work-strip-mark.ts"
import { CheckIcon, CloseIcon } from "../../../../ui/icon/icon.tsx"
import type { OtherLaneMark } from "./domain/lane-tab.ts"
import styles from "./work-strip.module.css"

/** 選んでいないレーンの印。動いているレーンは、済んだ区間の割合を持つ横棒。 */
export function OtherMark(props: { readonly mark: OtherLaneMark }): ReactElement {
  const { mark } = props
  return mark.kind === "bar" ? <LaneBar fill={mark.fill} /> : <LaneMark mark={mark.kind} />
}

export function LaneBar(props: { readonly fill: number }): ReactElement {
  return (
    <span className={styles["work-strip-lane-bar"]} data-mark="bar" aria-hidden="true">
      <span
        className={styles["work-strip-lane-bar-fill"]}
        style={{ inlineSize: `${String(Math.round(props.fill * 100))}%` }}
      />
    </span>
  )
}

export function LaneMark(props: { readonly mark: WorkStripMark }): ReactElement {
  return (
    <span className={styles["work-strip-lane-mark"]} data-mark={props.mark} aria-hidden="true">
      {props.mark === "dot" && <span className={styles["work-strip-dot"]} />}
      {props.mark === "square" && <span className={styles["work-strip-square"]} />}
      {props.mark === "cross" && <CloseIcon />}
      {props.mark === "check" && <CheckIcon />}
    </span>
  )
}
