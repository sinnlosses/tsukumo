// レーンの状態の印。プルダウンの口・一覧の行・「手順」の詳細のレーンの見出しが同じ形を使う。
// 状態は隣の字か読み上げの名前が言うので、印は読み上げない。

import type { ReactElement } from "react"

import type { WorkStripMark } from "../../../../../../shared/session/work-strip-mark.ts"
import { CheckIcon, CloseIcon } from "../../../../ui/icon/icon.tsx"
import styles from "./work-strip.module.css"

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
