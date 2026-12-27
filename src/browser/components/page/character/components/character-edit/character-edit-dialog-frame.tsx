// 編集系のダイアログに共通の枠（見出し・中身・「キャンセル」と確定の footer）。
// 枠・見出し・footer の CSS は作るダイアログのクラス（`.character-create-*`）をそのまま流用する。

import type { ReactElement, ReactNode } from "react"

import { Button } from "../../../../ui/button/button.tsx"
import { Dialog } from "../../../../ui/dialog/dialog.tsx"
import { Heading } from "../../../../ui/heading/heading.tsx"
import { Surface } from "../../../../ui/surface/surface.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import styles from "../../character.module.css"

type CharacterEditDialogFrameProps = {
  /** 見出しとダイアログの読み上げ名。 */
  readonly title: string
  readonly submitLabel: string
  readonly canSubmit: boolean
  readonly onSubmit: () => void
  /** 「キャンセル」・Esc・外側のクリックのいずれでも呼ばれる。 */
  readonly onClose: () => void
  readonly children: ReactNode
}

export function CharacterEditDialogFrame(props: CharacterEditDialogFrameProps): ReactElement {
  return (
    <Dialog
      open={true}
      ariaLabel={props.title}
      backdrop="dim"
      placement={{ kind: "auto" }}
      onClose={props.onClose}
      className={styles["character-create-dialog"]}
    >
      <Surface
        tone="surface"
        space="none"
        radius="xl"
        shadow="none"
        className={styles["character-create-dialog-face"]}
      >
        <Heading
          level={2}
          tone="inherit"
          weight="bold"
          className={styles["character-create-heading"]}
        >
          {props.title}
        </Heading>
        {props.children}
        <div className={styles["character-create-footer"]}>
          <div className={styles["character-create-footer-spacer"]} />
          <Button
            variant="secondary"
            size="secondary"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className={styles["character-button-outline"]}
            onClick={props.onClose}
          >
            キャンセル
          </Button>
          <Button
            variant="primary"
            size="secondary"
            pressed="none"
            disabled={!props.canSubmit}
            disclosure={{ kind: "none" }}
            className={styles["character-create-submit"]}
            onClick={props.onSubmit}
          >
            <Text element="span" size="inherit" tone="inherit" weight="bold" className="">
              {props.submitLabel}
            </Text>
          </Button>
        </div>
      </Surface>
    </Dialog>
  )
}
