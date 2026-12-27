// 表情の名前（表情のカードの2行目）を設定するダイアログ本体。
// 開いている間だけ組み立てる。閉じたら呼び出し側がこの部品ごと外すので、次に開いたときは渡された初期値から下書きが始まる。

import { useState, type ReactElement } from "react"
import { fromKeys } from "remeda"

import { MAX_EXPRESSION_LABEL_LENGTH } from "../../../../../../shared/character-pack/character-definition.ts"
import { EXPRESSIONS, type Expression } from "../../../../../../shared/character-pack/expression.ts"
import { Field } from "../../../../ui/field/field.tsx"
import { TextField } from "../../../../ui/text-field/text-field.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import styles from "../../character.module.css"
import type { ExpressionLabelsEditModel } from "../../domain/character-edit-model.ts"
import { CharacterEditDialogFrame } from "./character-edit-dialog-frame.tsx"
import editStyles from "./character-edit.module.css"

const TITLE = "表情の名前を設定する"
const HINT =
  "表情のカードの2行目と、キャラクターに渡す表情の説明に出る名前。空にすると役割の名だけが出ます"

type Rows = Extract<ExpressionLabelsEditModel, { readonly kind: "shown" }>["rows"]

type ExpressionLabelsEditDialogProps = {
  /** 開いた時点の値。 */
  readonly rows: Rows
  /** 「保存する」を押したとき。押すとそのまま閉じる。 */
  readonly onSubmit: (labels: Readonly<Record<Expression, string>>) => void
  /** 「キャンセル」・Esc・外側のクリックのいずれでも呼ばれる。 */
  readonly onClose: () => void
}

export function ExpressionLabelsEditDialog(props: ExpressionLabelsEditDialogProps): ReactElement {
  const [labels, setLabels] = useState<Readonly<Record<Expression, string>>>(() =>
    labelsOf(props.rows),
  )

  function submit(): void {
    props.onSubmit(labels)
    props.onClose()
  }

  return (
    <CharacterEditDialogFrame
      title={TITLE}
      submitLabel="保存する"
      canSubmit={true}
      onSubmit={submit}
      onClose={props.onClose}
    >
      <Text element="p" size="label" tone="ink-quiet" weight="inherit" className="">
        {HINT}
      </Text>
      <div className={editStyles["expression-labels-grid"]}>
        {props.rows.map((row) => {
          const id = `character-expression-label-${row.expression}`
          return (
            <Field key={row.expression} id={id} label={row.role} hint={undefined}>
              <TextField
                element="input"
                id={id}
                className={styles["character-create-input"]}
                maxLength={MAX_EXPRESSION_LABEL_LENGTH}
                value={labels[row.expression]}
                onChange={(value) => {
                  setLabels((previous) => ({ ...previous, [row.expression]: value }))
                }}
              />
            </Field>
          )
        })}
      </div>
    </CharacterEditDialogFrame>
  )
}

function labelsOf(rows: Rows): Readonly<Record<Expression, string>> {
  return fromKeys(
    EXPRESSIONS,
    (expression) => rows.find((row) => row.expression === expression)?.label ?? "",
  )
}
