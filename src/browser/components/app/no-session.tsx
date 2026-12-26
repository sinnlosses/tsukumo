// 開いているセッションが1件も無いときに、会話の画面の代わりに出す面。

import type { ReactElement } from "react"

import { Text } from "../ui/text/text.tsx"
import styles from "./no-session.module.css"

export function NoSession(): ReactElement {
  return (
    <main className={styles["no-session"]}>
      <Text element="p" size="body" tone="ink-soft" weight="normal" className="">
        開いているセッションはありません。
      </Text>
    </main>
  )
}
