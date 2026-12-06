// 字の段・色・太さだけを表す variant 部品。中身は Astryx の `Text`。
// 文字の組み（1行で切る・字間・桁揃え・書体）と margin は呼び出し側が `className` で渡す。

import { Text as AstryxText, type TextType } from "@astryxdesign/core/Text"
import type { ReactElement, ReactNode, Ref } from "react"

type TextElement = "p" | "span" | "summary" | "h1" | "h2" | "h3"
export type TextSize =
  | "label"
  | "action"
  | "secondary"
  | "subheading"
  | "body"
  | "heading"
  | "inherit"
export type TextTone =
  | "ink"
  | "ink-soft"
  | "ink-quiet"
  | "accent"
  | "state-ok"
  | "state-warn"
  | "state-ng"
  | "state-ask"
  | "inherit"
export type TextWeight = "normal" | "semibold" | "bold" | "inherit"

export type TextProps = {
  readonly element: TextElement
  /** 描いた要素を外から読む（転がし位置など）。読まないなら省略する。 */
  readonly ref?: Ref<HTMLElement>
  readonly size: TextSize
  readonly tone: TextTone
  readonly weight: TextWeight
  /** 文字の組み（1行で切る・字間・行の高さ・桁揃え・書体）と margin だけを渡す。 */
  readonly className: string
  readonly children: ReactNode
}

/** 字の段は Astryx の `type` の段へ落ちる。`label` と `action` は同じ段になる。 */
const TEXT_TYPE = {
  label: "supporting",
  action: "supporting",
  secondary: "supporting",
  subheading: "label",
  body: "body",
  heading: "large",
  inherit: "inherit",
} satisfies Record<TextSize, TextType>

export const TEXT_COLOR = {
  ink: "primary",
  "ink-soft": "secondary",
  "ink-quiet": "disabled",
  accent: "accent",
  "state-ok": "state-ok",
  "state-warn": "state-warn",
  "state-ng": "state-ng",
  "state-ask": "state-ask",
  inherit: "inherit",
} as const satisfies Record<TextTone, string>

const TEXT_DISPLAY = {
  p: "block",
  h1: "block",
  h2: "block",
  h3: "block",
  span: "inline",
  summary: "inline",
} as const satisfies Record<TextElement, "block" | "inline">

/** `inherit` は Astryx に口が無く、字の段の既定の太さになる。 */
export const TEXT_WEIGHT = {
  normal: "normal",
  semibold: "semibold",
  bold: "bold",
  inherit: undefined,
} as const satisfies Record<TextWeight, string | undefined>

export function Text({ ref, ...props }: TextProps): ReactElement {
  const text = (
    <AstryxText
      as={props.element === "summary" ? "span" : props.element}
      ref={ref}
      type={TEXT_TYPE[props.size]}
      color={TEXT_COLOR[props.tone]}
      weight={TEXT_WEIGHT[props.weight]}
      display={TEXT_DISPLAY[props.element]}
      className={props.element === "summary" ? undefined : props.className}
    >
      {props.children}
    </AstryxText>
  )
  // Astryx の `Text` は `summary` を描けないので、`summary` が字を持たず中の `Text` が描く。
  return props.element === "summary" ? <summary className={props.className}>{text}</summary> : text
}
