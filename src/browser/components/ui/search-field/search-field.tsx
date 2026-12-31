// 一覧を絞る検索欄（combobox の形）。中身は Astryx の `TextInput`。
// 枠は呼び出し側の箱が持つので、ここは枠・背景・影を持たず、箱の残りを埋める。
// 選んでいる行は `aria-activedescendant` で指し、DOM のフォーカスは欄に残す。
// type を search にするとブラウザが Esc で語を全部消し、変換中の Esc でも確定済みの字まで消える。
// 末尾を持つ欄は、件数と「×」の枠は語が無くても確保する。

import { TextInput } from "@astryxdesign/core/TextInput"
import clsx from "clsx"
import type { KeyboardEvent, ReactElement, Ref } from "react"

import { CloseIcon } from "../icon/icon.tsx"
import styles from "./search-field.module.css"

type SearchFieldProps = {
  readonly ref?: Ref<HTMLInputElement>
  /** 読み上げの名前。画面には出さない。 */
  readonly label: string
  readonly value: string
  readonly onChange: (value: string) => void
  /** 候補の一覧の DOM の id。 */
  readonly listId: string
  /** 候補の一覧の役割。省略すると listbox。 */
  readonly listRole?: "listbox" | "grid"
  /** 選んでいる行の DOM の id。行が無ければ `undefined`。 */
  readonly activeOptionId?: string
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
  readonly placeholder?: string
  /** 開いたときにフォーカスを置く。Astryx が `data-autofocus` を書くので、`Dialog` の中でも効く。 */
  readonly hasAutoFocus?: boolean
  readonly className?: string
  /** 渡すと欄の後ろに当たりの件数と「語を消す」を置く。`visible` が偽のあいだは見えず、Tab で止まらない。 */
  readonly matchTail?: { readonly visible: boolean; readonly matchCount: number }
}

export function SearchField(props: SearchFieldProps): ReactElement {
  const { matchTail } = props
  return (
    <>
      <TextInput
        ref={props.ref}
        type="text"
        enterKeyHint="search"
        role="combobox"
        aria-haspopup={props.listRole === "grid" ? "grid" : undefined}
        aria-expanded={true}
        aria-controls={props.listId}
        aria-activedescendant={props.activeOptionId}
        label={props.label}
        isLabelHidden
        containerClassName={styles["search-field-container"]}
        controlClassName={clsx(styles["search-field-control"], props.className)}
        value={props.value}
        placeholder={props.placeholder}
        hasAutoFocus={props.hasAutoFocus}
        onChange={(value) => props.onChange(value)}
        onKeyDown={(event) => props.onKeyDown(event)}
      />
      {matchTail !== undefined && (
        <span className={styles["search-field-tail"]} data-visible={matchTail.visible}>
          <span
            className={styles["search-field-count"]}
          >{`${String(matchTail.matchCount)}件`}</span>
          <button
            type="button"
            className={styles["search-field-clear"]}
            aria-label="語を消す"
            tabIndex={matchTail.visible ? 0 : -1}
            onMouseDown={(event) => {
              event.preventDefault()
            }}
            onClick={() => {
              props.onChange("")
            }}
          >
            <CloseIcon />
          </button>
        </span>
      )}
    </>
  )
}
