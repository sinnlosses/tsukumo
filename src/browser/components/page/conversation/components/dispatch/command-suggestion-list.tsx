// 入力欄の `/` コマンド補完。絞り込みの純粋関数と、一覧を描くだけの部品。
// 候補は `SessionState`（`commandDescriptions` / `slashCommands`）から直接引く。
//
// 前方一致を先に、続けて部分一致を出す。
// 各グループの中はアルファベット順で、合計最大 `MAX_COMMAND_SUGGESTIONS` 件（Claude Code の TUI の絞り方に合わせた）。
// キー操作（上下・Tab・Enter・Esc）と確定・送信の判断は呼び出し側が持つ（送信の Enter と同じ `keydown` を共有するため）。

import clsx from "clsx"
import type { ReactElement } from "react"
import { prop, sortBy } from "remeda"

import type { CommandDescription } from "../../../../../../shared/session/command-description.ts"
import { Text } from "../../../../ui/text/text.tsx"
import { LEADING_COMMAND } from "../../domain/leading-command.ts"
import styles from "./dispatch.module.css"
import { SuggestionFrame } from "./suggestion-frame.tsx"

const MAX_COMMAND_SUGGESTIONS = 10

/** 空白1文字。入力に空白が混じっていないかの判定に使う。 */
const WHITESPACE_PATTERN = /\s/

/** キャレットの直前にある、空白の直後の `/<打ちかけ>`。打ちかけに空白と `/` は含まない。 */
const LATER_COMMAND_WORD = /(?<=\s)\/([^\s/]*)$/

/** いま打っている `/<名前>`。`start` から `end` までを確定後の文字列で置き換える。 */
export type CommandQuery = {
  /** `/` そのものの位置。 */
  readonly start: number
  readonly end: number
  /** `/` の後ろに打った文字列（絞り込みに使う）。 */
  readonly term: string
}

/**
 * `/` 補完の合図かを見る。合図でないときと答え待ちのあいだは undefined。
 *
 * 合図は2つ。文面全体が `/` で始まり空白が無い形（範囲は文面全体）と、1行目が
 * コマンドで始まる文面の2語目以降で、キャレットの直前の語が `/` で始まる形（範囲はキャレットまで）。
 */
export function commandQuery(
  text: string,
  caret: number,
  pendingActive: boolean,
): CommandQuery | undefined {
  if (pendingActive) {
    return undefined
  }
  if (text.startsWith("/") && !WHITESPACE_PATTERN.test(text)) {
    return { start: 0, end: text.length, term: text.slice(1) }
  }

  const word = LATER_COMMAND_WORD.exec(text.slice(0, caret))
  const firstLine = text.split("\n", 1)[0] ?? ""
  // 手前が空白だけなら、その語は文頭のコマンド自身で2語目ではない。
  if (
    word === null ||
    text.slice(0, word.index).trim() === "" ||
    !LEADING_COMMAND.test(firstLine)
  ) {
    return undefined
  }
  return { start: word.index, end: caret, term: word[1] ?? "" }
}

/**
 * 打った名前（`/` を除く）に前方一致→部分一致で絞り込んだ候補。合計最大
 * {@link MAX_COMMAND_SUGGESTIONS} 件。
 */
export function matchingCommands(
  commands: readonly CommandDescription[],
  prefix: string,
): readonly CommandDescription[] {
  const prefixMatches = sortBy(
    commands.filter((command) => command.name.startsWith(prefix)),
    prop("name"),
  )
  const partialMatches = sortBy(
    commands.filter((command) => !command.name.startsWith(prefix) && command.name.includes(prefix)),
    prop("name"),
  )
  return [...prefixMatches, ...partialMatches].slice(0, MAX_COMMAND_SUGGESTIONS)
}

type CommandSuggestionsProps = {
  readonly matches: readonly CommandDescription[]
  readonly selectedIndex: number
  /** マウスで押した（`mousedown`）。既定動作（フォーカス移動）は呼び出し側で止める。 */
  readonly onSelect: (index: number) => void
}

/**
 * `/` 補完の候補一覧。`matches` が空のときは何も出さない。
 * `.dispatch-text-wrap` の中で `position: absolute` の重ねポップアップになる。
 */
export function CommandSuggestions(props: CommandSuggestionsProps): ReactElement | undefined {
  if (props.matches.length === 0) {
    return undefined
  }

  return (
    <SuggestionFrame>
      {props.matches.map((command, index) => (
        <li
          key={command.name}
          className={clsx(
            styles["dispatch-suggestion-item"],
            index === props.selectedIndex && styles["is-selected"],
          )}
          onMouseDown={(event) => {
            // mousedown の既定動作（フォーカス移動）を止め、textarea にフォーカスを残す。
            event.preventDefault()
            props.onSelect(index)
          }}
        >
          <Text
            element="span"
            size="inherit"
            tone="inherit"
            weight="inherit"
            className={styles["dispatch-suggestion-name"]}
          >
            /{command.name}
          </Text>
          {command.description !== undefined && command.description !== "" && (
            <Text
              element="span"
              size="secondary"
              tone="ink-quiet"
              weight="inherit"
              className={styles["dispatch-suggestion-description"]}
            >
              {command.description}
            </Text>
          )}
        </li>
      ))}
    </SuggestionFrame>
  )
}
