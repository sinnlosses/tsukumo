// 領域をまたいで使う入力欄（1行と複数行）。中身は Astryx の `TextInput`・`TextArea`。
// 名札は外の `Field`・`<label htmlFor>` が持ち、入力欄の側の名札は隠す。
// 外に名札の無い欄だけ `label` を渡す（外の名札がある欄に渡すと名前が二重になる）。
// 寸法・余白・`resize` などは呼び出し側が `className`（Astryx の `controlClassName`）で渡す。

import { TextArea } from "@astryxdesign/core/TextArea"
import { TextInput } from "@astryxdesign/core/TextInput"
import clsx from "clsx"
import type { KeyboardEvent, ReactElement } from "react"

import styles from "./text-field.module.css"

type TextFieldProps = {
  readonly element: "input" | "textarea"
  readonly id: string
  readonly className: string
  readonly value: string
  readonly label?: string
  readonly maxLength?: number
  readonly placeholder?: string
  readonly disabled?: boolean
  /** 1行の入力欄を、開いたときにフォーカスを置く欄にする。Astryx が `data-autofocus` を書くので、`Dialog` の中でも効く。 */
  readonly hasAutoFocus?: boolean
  readonly onChange: (value: string) => void
  /** 複数行の入力欄のキー（Enter で改行させない欄など）。1行の入力欄には渡らない。 */
  readonly onTextAreaKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  /** 1行の入力欄のキー。複数行の入力欄には渡らない。 */
  readonly onInputKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void
}

export function TextField(props: TextFieldProps): ReactElement {
  if (props.element === "textarea") {
    // `TextArea` の型に `onKeyDown` は無いが、残りの props として textarea へ通る。
    const passedToTextArea = { onKeyDown: props.onTextAreaKeyDown }
    return (
      <TextArea
        {...passedToTextArea}
        label={props.label ?? ""}
        isLabelHidden
        id={props.id}
        controlClassName={clsx(styles["text-field-textarea-control"], props.className)}
        value={props.value}
        maxLength={props.maxLength}
        placeholder={props.placeholder}
        isDisabled={props.disabled}
        onChange={(value) => props.onChange(value)}
      />
    )
  }
  // `TextInput` の型に `maxLength` は無いが、残りの props として入力欄へ通る。
  const passedToInput = { maxLength: props.maxLength }
  return (
    <TextInput
      {...passedToInput}
      label={props.label ?? ""}
      isLabelHidden
      id={props.id}
      controlClassName={clsx(styles["text-field-control"], props.className)}
      value={props.value}
      placeholder={props.placeholder}
      isDisabled={props.disabled}
      hasAutoFocus={props.hasAutoFocus}
      onChange={(value) => props.onChange(value)}
      onKeyDown={props.onInputKeyDown}
    />
  )
}
