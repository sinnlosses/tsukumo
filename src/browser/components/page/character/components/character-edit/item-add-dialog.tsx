// アイテムを足すダイアログ。名前と画像を選んで「足す」を押すと送る。
// 開いている間だけ組み立てる（閉じるときは呼び出し側が外す）。断られたら開いたまま一言を出す。

import { type ReactElement, useState } from "react"

import { MAX_ITEM_NAME_LENGTH } from "../../../../../../shared/item/item.ts"
import { Field } from "../../../../ui/field/field.tsx"
import { TextField } from "../../../../ui/text-field/text-field.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import styles from "../../character.module.css"
import { PORTRAIT_FILE_ACCEPT } from "../../domain/character-edit-copy.ts"
import type { ItemAddDialogModel } from "../../domain/item-edit-model.ts"
import { CharacterEditDialogFrame } from "./character-edit-dialog-frame.tsx"

type OpenDialog = Extract<ItemAddDialogModel, { kind: "open" }>

export function ItemAddDialog(props: { readonly dialog: OpenDialog }): ReactElement {
  const { dialog } = props
  const [name, setName] = useState("")
  const [file, setFile] = useState<File | undefined>(undefined)

  const ready = name.trim() !== "" && file !== undefined

  function submit(): void {
    if (file !== undefined) {
      dialog.onSubmit(name.trim(), file)
    }
  }

  return (
    <CharacterEditDialogFrame
      title="アイテムを足す"
      submitLabel="足す"
      canSubmit={ready}
      onSubmit={submit}
      onClose={dialog.onClose}
    >
      <Field id="character-item-add-name" label="名前" hint={undefined}>
        <TextField
          element="input"
          id="character-item-add-name"
          className={styles["character-create-input"]}
          maxLength={MAX_ITEM_NAME_LENGTH}
          value={name}
          onChange={setName}
        />
      </Field>
      <Field id="character-item-add-image" label="画像" hint={undefined}>
        <input
          id="character-item-add-image"
          type="file"
          accept={PORTRAIT_FILE_ACCEPT}
          onChange={(event) => {
            setFile(event.currentTarget.files?.[0])
          }}
        />
      </Field>
      {dialog.rejection.kind === "shown" && (
        <Text element="p" size="secondary" tone="state-ng" weight="inherit" className="">
          {dialog.rejection.text}
        </Text>
      )}
    </CharacterEditDialogFrame>
  )
}
