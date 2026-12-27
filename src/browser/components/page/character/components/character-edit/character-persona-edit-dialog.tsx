// ペルソナ（`persona.md` の `## 覚えたこと` より前）を変えるダイアログ本体。
// 開いている間だけ組み立てる。閉じたら呼び出し側がこの部品ごと外すので、次に開いたときは渡された初期値から下書きが始まる。

import { useState, type ReactElement } from "react"

import {
  isWritablePersonaBody,
  MAX_PERSONA_BODY_LENGTH,
} from "../../../../../../shared/character-pack/persona-section.ts"
import { Field } from "../../../../ui/field/field.tsx"
import { TextField } from "../../../../ui/text-field/text-field.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import styles from "../../character.module.css"
import { PERSONA_HEADING_NOTE } from "../../domain/character-edit-copy.ts"
import type { PersonaSubmitResult } from "../../domain/character-edit-model.ts"
import { CharacterEditDialogFrame } from "./character-edit-dialog-frame.tsx"

const PERSONA_HINT =
  "口調や性格を書く。保存した人格が効くのは次に起こすセッションから。雑談で覚えたことはここには出ない"

type CharacterPersonaEditDialogProps = {
  /** 開いた時点の本文。 */
  readonly persona: string
  /** 「保存する」を押したとき。返りを待ち、書き終えてから閉じる（断られたら開いたまま）。 */
  readonly onSubmit: (persona: string) => Promise<PersonaSubmitResult>
  /** 「キャンセル」・Esc・外側のクリックのいずれでも呼ばれる。 */
  readonly onClose: () => void
}

export function CharacterPersonaEditDialog(props: CharacterPersonaEditDialogProps): ReactElement {
  const [persona, setPersona] = useState(props.persona)
  const writable = isWritablePersonaBody(persona)

  async function save(): Promise<void> {
    const result = await props.onSubmit(persona)
    if (result.kind === "saved") {
      props.onClose()
    }
  }

  function submit(): void {
    void save()
  }

  return (
    <CharacterEditDialogFrame
      title="ペルソナを設定する"
      submitLabel="保存する"
      canSubmit={writable}
      onSubmit={submit}
      onClose={props.onClose}
    >
      <Field
        id="character-persona-edit-body"
        label="本文"
        hint={
          writable ? (
            <Text element="span" size="label" tone="ink-quiet" weight="inherit" className="">
              {PERSONA_HINT}
            </Text>
          ) : (
            <Text
              element="p"
              size="label"
              tone="ink-quiet"
              weight="inherit"
              className={styles["character-screen-note"]}
            >
              {PERSONA_HEADING_NOTE}
            </Text>
          )
        }
      >
        <TextField
          element="textarea"
          id="character-persona-edit-body"
          className={styles["character-persona-input"]}
          maxLength={MAX_PERSONA_BODY_LENGTH}
          value={persona}
          onChange={setPersona}
        />
      </Field>
    </CharacterEditDialogFrame>
  )
}
