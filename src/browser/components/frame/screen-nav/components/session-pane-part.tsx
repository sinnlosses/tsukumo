// 切り替え画面の右の欄で、まとめの下に置く並び（やり取り・最終レポート）の入れ物と、1行の注。

import type { ReactElement, ReactNode } from "react"

import { Heading } from "../../../ui/heading/heading.tsx"
import { Text } from "../../../ui/text/text.tsx"
import styles from "./session-pane.module.css"

export function PanePart(props: {
  readonly label: string
  readonly children: ReactNode
}): ReactElement {
  return (
    <div className={styles["session-pane-part"]}>
      <Heading
        level={4}
        tone="ink-quiet"
        weight="semibold"
        className={styles["session-pane-part-label"]}
      >
        <Text element="span" size="label" tone="inherit" weight="inherit" className="">
          {props.label}
        </Text>
      </Heading>
      {props.children}
    </div>
  )
}

export function PaneNote({ children }: { readonly children: string }): ReactElement {
  return (
    <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
      {children}
    </Text>
  )
}
