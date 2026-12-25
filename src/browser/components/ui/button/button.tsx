// ボタンの部品。中身は Astryx の `Button`（押された状態を持つときは `ToggleButton`）で、顔は `variant` を Astryx の variant にそのまま渡して決める。
// `ToggleButton` は variant を受けないので、名前を `data-button-variant` で渡し、テーマの上書きが読む。
// 箱の置き方は呼び出し側が `className` で渡す。
//
// 押せないは `aria-disabled` の1通り（`disabled` を使わない。フォーカスは残るので `title` の理由が読める）。
// 押されても `onClick` を呼ばない。

import { Button as AstryxButton } from "@astryxdesign/core/Button"
import { ToggleButton } from "@astryxdesign/core/ToggleButton"
import clsx from "clsx"
import { isValidElement, type MouseEvent, type ReactElement, type ReactNode, type Ref } from "react"

import { focusPressedOpener } from "../../../utils/focus-return.ts"
import type { TextSize } from "../text/text.tsx"
import styles from "./button.module.css"

type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "destructive"
  | "warning"
  | "outline"
  | "text-link"
  | "fold-head"
type ButtonSize = Exclude<TextSize, "heading" | "inherit">
/** トグルボタンの押された状態。`"none"` は `aria-pressed` を付けない（トグルボタンではない）。 */
type ButtonPressed = "none" | "on" | "off"
/**
 * 押すと開く面との関係。
 * `dialog` は `aria-haspopup="dialog"` を付け、開閉の状態（`expanded`）と戻る先の `ref` は持つ口だけが渡す。
 * `expander` は `aria-expanded` を付け、`popover` は（`popup` が `"menu"` のとき `aria-haspopup="menu"` と）`aria-expanded` と、Esc で戻る先として DOM を預ける `ref` も付ける。
 * 開く面の id（`aria-controls`）は、面の id を持たない口と、閉じているあいだ面が DOM に無い口では省く。
 * `opener` は aria を何も付けず、押した時点のフォーカスを置いて、開いた面が閉じたときの戻り先を預ける。
 */
type ButtonDisclosure =
  | { readonly kind: "none" }
  | { readonly kind: "opener" }
  | {
      readonly kind: "dialog"
      readonly expanded?: boolean
      readonly ref?: Ref<HTMLButtonElement>
    }
  | { readonly kind: "expander"; readonly expanded: boolean; readonly controls?: string }
  | {
      readonly kind: "popover"
      /** 開く面がメニューなら `"menu"`（`aria-haspopup="menu"` を付ける）。そうでなければ `"none"`。 */
      readonly popup: "menu" | "none"
      readonly ref: Ref<HTMLButtonElement>
      readonly expanded: boolean
      readonly controls?: string
    }

export type ButtonProps = {
  /** 閉じた面がフォーカスを戻す先として名指すときの DOM の id。 */
  readonly id?: string
  /** 止まり場所の群の口として、Tab で止まるか。省略するとボタンの既定のまま止まる。 */
  readonly tabIndex?: 0 | -1
  readonly variant: ButtonVariant
  readonly size: ButtonSize
  readonly pressed: ButtonPressed
  readonly disabled: boolean
  /** 見える字がそのままアクセシブルネームになるときは省略する（`×` だけの札などで使う）。 */
  readonly ariaLabel?: string
  readonly disclosure: ButtonDisclosure
  /** `disabled` の理由など、hover で読ませたい1行。省略すると付けない。 */
  readonly title?: string
  /** 名前に足す補足（押せる条件など）。読み上げに伝える。省略すると付けない。 */
  readonly ariaDescription?: string
  /** `Dialog` が開いたときにフォーカスを置く。Astryx の `Dialog` が `data-autofocus` を読む。 */
  readonly hasAutoFocus?: boolean
  /** 描いた時点でフォーカスを置く。`Dialog` の外の確かめの面で使う（`Dialog` の中は `hasAutoFocus`）。 */
  readonly hasMountFocus?: boolean
  /** 読み込み中（`aria-busy`）。 */
  readonly busy?: boolean
  /** `<button>` へそのまま載せる data 属性。 */
  readonly attributes?: Readonly<Record<`data-${string}`, string>>
  /** 置き方（margin など）と箱（高さ・余白・角丸）だけを渡す。 */
  readonly className: string
  readonly onClick: () => void
  readonly children: ReactNode
}

const ASTRYX_SIZE = {
  label: "sm",
  action: "sm",
  secondary: "sm",
  subheading: "md",
  body: "lg",
} as const satisfies Record<ButtonSize, "sm" | "md" | "lg">

export function Button(props: ButtonProps): ReactElement {
  const handleClick = (event: MouseEvent<HTMLButtonElement>): void => {
    // `aria-disabled` は native の `disabled` と違いクリックを止めないので、ここで読み替える。
    if (props.disabled) {
      return
    }
    if (
      props.disclosure.kind === "dialog" ||
      props.disclosure.kind === "popover" ||
      props.disclosure.kind === "opener"
    ) {
      focusPressedOpener(event.currentTarget)
    }
    props.onClick()
  }

  const { disclosure } = props
  const common = {
    id: props.id,
    tabIndex: props.tabIndex,
    ref: disclosure.kind === "dialog" || disclosure.kind === "popover" ? disclosure.ref : undefined,
    label: props.ariaLabel ?? visibleText(props.children),
    size: ASTRYX_SIZE[props.size],
    className: clsx(styles.button, props.className),
    "aria-disabled": props.disabled,
    "aria-haspopup": popupOf(disclosure),
    "aria-expanded":
      disclosure.kind === "none" || disclosure.kind === "opener" ? undefined : disclosure.expanded,
    "aria-controls":
      disclosure.kind === "expander" || disclosure.kind === "popover"
        ? disclosure.controls
        : undefined,
    title: props.title,
    "aria-description": props.ariaDescription,
    "data-autofocus": props.hasAutoFocus === true ? "" : undefined,
    autoFocus: props.hasMountFocus,
    "aria-busy": props.busy === true ? ("true" as const) : undefined,
    ...props.attributes,
    onClick: handleClick,
    children: props.children,
  }

  if (props.pressed === "none") {
    return <AstryxButton {...common} variant={props.variant} type="button" />
  }
  return (
    <ToggleButton
      {...common}
      isPressed={props.pressed === "on"}
      data-button-variant={props.variant}
    />
  )
}

/**
 * 見える字（`aria-hidden` の枝は除く）を集める。Astryx の `label` がアクセシブルネームになるため。
 * 中の要素は行内（`span` など）として前後の字へそのままつなぎ、連なる空白は1つに畳む。
 */
function visibleText(node: ReactNode): string {
  return wordsOf(node).replaceAll(/\s+/g, " ").trim()
}

function wordsOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node)
  }
  if (Array.isArray(node)) {
    return node.map(wordsOf).join("")
  }
  if (isValidElement<{ children?: ReactNode; "aria-hidden"?: unknown }>(node)) {
    return node.props["aria-hidden"] === undefined || node.props["aria-hidden"] === false
      ? wordsOf(node.props.children)
      : ""
  }
  return ""
}

function popupOf(disclosure: ButtonDisclosure): "dialog" | "menu" | undefined {
  switch (disclosure.kind) {
    case "dialog":
      return "dialog"
    case "popover":
      return disclosure.popup === "menu" ? "menu" : undefined
    case "none":
    case "opener":
    case "expander":
      return undefined
  }
}
