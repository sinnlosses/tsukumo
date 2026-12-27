// 作るダイアログの必須の立ち絵（`default`）を選ぶ大きな枠。
// 見た目は表情のカードの空欄の class（`character-card` / `character-card-blank`）を大きさだけ変えて流用する。
//
// 立ち絵がまだ無い間は点線の枠に「いつもの顔の立ち絵」の案内、選んだあとはその画像を出す。
// どちらの状態でも画像を落とせる（落とすと差し替え）。

import clsx from "clsx"
import type { DragEvent, ReactElement } from "react"

import { UploadIcon } from "../../../../ui/icon/icon.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import characterStyles from "../../character.module.css"
import { PORTRAIT_FILE_ACCEPT } from "../../domain/character-edit-copy.ts"
import styles from "./character-create.module.css"
import type { PortraitDropModel } from "./hooks/use-character-create.ts"

export function PortraitDrop(props: { readonly drop: PortraitDropModel }): ReactElement {
  const { drop } = props

  return (
    <>
      <PortraitCard drop={drop} />
      {drop.note.kind === "shown" && (
        <Text element="span" size="secondary" tone="state-ng" weight="inherit" className="">
          {drop.note.text}
        </Text>
      )}
    </>
  )
}

function PortraitCard(props: { readonly drop: PortraitDropModel }): ReactElement {
  const { drop } = props

  const onDrop = (event: DragEvent): void => {
    event.preventDefault()
    const file = event.dataTransfer.files[0]
    if (file !== undefined) {
      drop.onDropFile(file)
    }
  }

  const fileInput = (
    <input
      type="file"
      className={characterStyles["character-card-file"]}
      aria-label={drop.pickAriaLabel}
      accept={PORTRAIT_FILE_ACCEPT}
      onChange={(event) => {
        drop.onPick(event.currentTarget)
      }}
    />
  )

  if (drop.image.kind === "picked") {
    return (
      <label
        className={clsx(
          characterStyles["character-card"],
          characterStyles["character-create-portrait"],
          styles["character-create-portrait-picked"],
        )}
        onDragOver={onDragOver}
        onDrop={onDrop}
      >
        <img className={styles["character-create-portrait-image"]} src={drop.image.url} alt="" />
        <Text element="span" size="label" tone="inherit" weight="inherit" className="">
          差し替えるにはもう一度選ぶ
        </Text>
        {fileInput}
      </label>
    )
  }

  return (
    <label
      className={clsx(
        characterStyles["character-card"],
        characterStyles["character-card-blank"],
        characterStyles["character-create-portrait"],
      )}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <span className={characterStyles["character-card-plus"]}>
        <UploadIcon />
      </span>
      <Text element="span" size="secondary" tone="ink" weight="inherit" className="">
        いつもの顔の立ち絵
      </Text>
      <Text element="span" size="label" tone="inherit" weight="inherit" className="">
        画像をドロップ、または押して選ぶ
        <br />
        ほかの表情はあとから足せます
      </Text>
      {fileInput}
    </label>
  )
}

function onDragOver(event: DragEvent): void {
  event.preventDefault()
}
