// キャラクターを消す／同梱に戻す前の確かめ。画面全体を覆い、中央に置く。
//
// 打った id がパックの id と完全に一致するまで実行ボタンは押せない。
//
// 開くときにだけ組み立て、閉じたら呼び出し側がこの部品ごと外す。
// 常にマウントして `open` を追随させると、打ちかけの id が次に開いたときに残る。

import { useState, type ReactElement } from "react"

import { CharacterFace } from "../../../../frame/character-face.tsx"
import { Button } from "../../../../ui/button/button.tsx"
import { Dialog } from "../../../../ui/dialog/dialog.tsx"
import { Field } from "../../../../ui/field/field.tsx"
import { Heading } from "../../../../ui/heading/heading.tsx"
import { TextField } from "../../../../ui/text-field/text-field.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import { VStack } from "../../../../ui/v-stack/v-stack.tsx"
import characterStyles from "../../character.module.css"
import type { CharacterDeleteBandModel } from "../../domain/character-edit-model.ts"
import styles from "./character-edit.module.css"

type CharacterDeleteConfirmProps = {
  readonly band: Extract<CharacterDeleteBandModel, { readonly kind: "shown" }>
  /** 打った id が一致した状態で実行ボタンを押したとき。 */
  readonly onConfirm: () => void
  /** 「キャンセル」・Esc・外側のクリックのいずれでも呼ばれる（開いているかは呼び出し側が持つ）。 */
  readonly onClose: () => void
}

export function CharacterDeleteConfirm(props: CharacterDeleteConfirmProps): ReactElement {
  const { band } = props
  const [typedId, setTypedId] = useState("")
  const canSubmit = typedId === band.pack
  const faceBlank = <span className={styles["character-delete-portrait-blank"]} />

  return (
    <Dialog
      open={true}
      ariaLabel={band.heading}
      backdrop="dim"
      placement={{ kind: "auto" }}
      onClose={props.onClose}
      className={styles["character-delete-dialog"]}
    >
      <VStack
        element="div"
        name={{ kind: "none" }}
        gap="lg"
        align="stretch"
        justify="start"
        wrap="nowrap"
        className=""
      >
        <div className={styles["character-delete-head"]}>
          {band.face.kind === "shown" ? (
            <CharacterFace
              url={band.face.url}
              alt=""
              className={styles["character-delete-portrait"]}
              blank={faceBlank}
            />
          ) : (
            faceBlank
          )}
          <Heading level={2} tone="inherit" weight="bold" className="">
            {band.dialogHeading}
          </Heading>
        </div>
        <Text
          element="p"
          size="secondary"
          tone="ink-quiet"
          weight="inherit"
          className={styles["character-delete-note"]}
        >
          {band.dialogNote}
        </Text>
        <Field
          id="character-delete-id"
          label="確かめのため、id を入力してください"
          hint={undefined}
        >
          <TextField
            element="input"
            id="character-delete-id"
            className={styles["character-delete-input"]}
            placeholder="id"
            value={typedId}
            onChange={setTypedId}
          />
        </Field>
        <div className={styles["character-delete-actions"]}>
          <Button
            variant="secondary"
            size="secondary"
            pressed="none"
            disabled={false}
            disclosure={{ kind: "none" }}
            className={characterStyles["character-button-outline"]}
            onClick={props.onClose}
          >
            キャンセル
          </Button>
          <Button
            variant="destructive"
            size="secondary"
            pressed="none"
            disabled={!canSubmit}
            disclosure={{ kind: "none" }}
            className={styles["character-delete-ok"]}
            onClick={props.onConfirm}
          >
            <Text element="span" size="inherit" tone="inherit" weight="bold" className="">
              {band.okLabel}
            </Text>
          </Button>
        </div>
      </VStack>
    </Dialog>
  )
}
