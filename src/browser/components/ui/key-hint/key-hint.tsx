// 下端の帯に置く、キーの案内。

import { Fragment, type ReactElement } from "react"

import { Kbd } from "../kbd/kbd.tsx"
import styles from "./key-hint.module.css"

type KeyHintProps = {
  /** 左から並べるキーと、そのキーでできること。 */
  readonly keys: readonly { readonly keys: string; readonly label: string }[]
}

export function KeyHint(props: KeyHintProps): ReactElement {
  const lastIndex = props.keys.length - 1
  return (
    <span className={styles["key-hint"]}>
      {props.keys.map((key, index) => (
        <Fragment key={key.keys}>
          <Kbd keys={key.keys} />
          {` ${key.label}${index < lastIndex ? " " : ""}`}
        </Fragment>
      ))}
    </span>
  )
}
