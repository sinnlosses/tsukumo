// 一覧の行そのものを押すボタン。中身は素の `<button>`。
// 押せないの扱い・閉じた面の戻り先・開閉の aria と、触れたときの層・フォーカスの輪を持つ。
// 行の箱と、休みの地・状態の地は呼び出し側が `className` で渡す。

import clsx from "clsx"
import type { KeyboardEvent, MouseEvent, ReactElement, ReactNode, Ref } from "react"

import { focusPressedOpener } from "../../../utils/focus-return.ts"
import styles from "./row-button.module.css"

/** 触れたときの地の持ち主。`container` は、兄弟のボタンを含む器が塗るので層を出さない。 */
type RowButtonHover = "self" | "container"

/**
 * 押すと開くものとの関係。
 * `expander` は `aria-expanded` だけを付ける。
 * `sheet` は横の板を開く行で、`aria-expanded` と、開いているあいだだけ `aria-controls` を付ける。
 * `opener` は aria を付けずに面を開く。
 * `sheet` と `opener` は、押した時点のフォーカスを行に置き、閉じたときの戻り先を預ける。
 */
type RowButtonDisclosure =
  | { readonly kind: "expander"; readonly expanded: boolean }
  | { readonly kind: "sheet"; readonly expanded: boolean; readonly controls: string }
  | { readonly kind: "opener" }

export type RowButtonProps = {
  /** 中身を上に重ねる行では省く。 */
  readonly children?: ReactNode
  /** 箱（高さ・余白・中身の並び）と、休みの地・状態の地。状態は `aria-*`・`data-*` の属性選択子で当てる。 */
  readonly className: string
  readonly hover: RowButtonHover
  readonly onClick: () => void
  /** `aria-disabled` で出す。フォーカスは残るので `title` の理由が読める。 */
  readonly disabled?: boolean
  readonly disclosure?: RowButtonDisclosure
  readonly current?: boolean | "location" | "page"
  /** ↑↓ で選んでいる行。`true` のときだけ `aria-selected` を付ける。 */
  readonly selected?: boolean
  readonly pressed?: boolean
  /** 描いた時点でフォーカスを置く。 */
  readonly autoFocus?: boolean
  readonly buttonRef?: Ref<HTMLButtonElement>
  readonly onKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void
  readonly id?: string
  /** 止まり場所の群の口として、Tab で止まるか。 */
  readonly tabIndex?: 0 | -1
  readonly ariaLabel?: string
  /** 名前にする要素の id（空白区切り）。 */
  readonly ariaLabelledBy?: string
  /** `ariaLabel` で消える中身のうち、説明として読み上げる要素の id。 */
  readonly ariaDescribedBy?: string
  readonly title?: string
  /** `<button>` へそのまま載せる data 属性。 */
  readonly attributes?: Readonly<Record<`data-${string}`, string>>
}

export function RowButton(props: RowButtonProps): ReactElement {
  const { disclosure } = props

  const handleClick = (event: MouseEvent<HTMLButtonElement>): void => {
    // `aria-disabled` は native の `disabled` と違いクリックを止めないので、ここで読み替える。
    if (props.disabled === true) {
      return
    }
    if (disclosure?.kind === "sheet" || disclosure?.kind === "opener") {
      focusPressedOpener(event.currentTarget)
    }
    props.onClick()
  }

  return (
    <button
      type="button"
      id={props.id}
      tabIndex={props.tabIndex}
      ref={props.buttonRef}
      autoFocus={props.autoFocus}
      aria-label={props.ariaLabel}
      aria-labelledby={props.ariaLabelledBy}
      aria-describedby={props.ariaDescribedBy}
      title={props.title}
      aria-disabled={props.disabled}
      aria-current={props.current}
      aria-pressed={props.pressed}
      aria-selected={props.selected === true ? true : undefined}
      aria-expanded={
        disclosure?.kind === "expander" || disclosure?.kind === "sheet"
          ? disclosure.expanded
          : undefined
      }
      aria-controls={
        disclosure?.kind === "sheet" && disclosure.expanded ? disclosure.controls : undefined
      }
      {...props.attributes}
      className={clsx(
        styles["row-button"],
        props.hover === "self" && styles["hover-self"],
        props.className,
      )}
      onClick={handleClick}
      onKeyDown={props.onKeyDown}
    >
      {props.children}
    </button>
  )
}
