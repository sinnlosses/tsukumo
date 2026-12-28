// 作業ツリーとプロジェクトの操作のダイアログの枠。題と導入の1行の下に、呼ぶ側が渡す本文とボタンを置く。

import type { ReactElement, ReactNode } from "react"

import { Dialog } from "../../../ui/dialog/dialog.tsx"
import { Surface } from "../../../ui/surface/surface.tsx"
import { Text } from "../../../ui/text/text.tsx"
import styles from "./worktree-dialog.module.css"

export function WorktreeDialog(props: {
  readonly title: string
  readonly lead: string
  readonly onClose: () => void
  readonly children: ReactNode
}): ReactElement {
  return (
    <Dialog
      open={true}
      ariaLabel={props.title}
      backdrop="dim"
      placement={{ kind: "auto" }}
      onClose={props.onClose}
      className={styles["worktree-dialog"]}
    >
      <Surface tone="surface" space="none" radius="lg" shadow="none" className={styles["surface"]}>
        <div className={styles["head"]}>
          <Text element="h2" size="heading" tone="inherit" weight="semibold" className="">
            {props.title}
          </Text>
          <Text element="p" size="inherit" tone="ink-soft" weight="inherit" className="">
            {props.lead}
          </Text>
        </div>
        {props.children}
      </Surface>
    </Dialog>
  )
}
