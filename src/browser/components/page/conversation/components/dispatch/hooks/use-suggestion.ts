// `<Composer>` の `/` と `@` 補完。出している候補・選んでいる位置・閉じたかどうかを持つ。
//
// 下書きそのもの（`Draft`）は呼び出し側が持ったまま渡してくる。
// ここは受け取った下書きから候補を畳み、確定したときの下書きを `onConfirmed` で返すだけで、`replaceDraft` もフォーカスの戻しも呼び出し側の役目。
//
// `/` と `@` の候補は同時に出ない。
// どちらを出しているかは1つの判別可能な合併型（`ActiveSuggestions`）に畳んであり、選択位置と閉じたかどうかはその1つに対して持つ。

import { useState } from "react"

import type { CommandDescription } from "../../../../../../../shared/session/command-description.ts"
import { commandSuggestions } from "../../../../../../../shared/session/command-suggestion.ts"
import { matchingFilePaths } from "../../../../../../domain/file-suggestion-index.ts"
import { useRepositoryFileIndex } from "../../../../../../stores/repository-file-path-list.ts"
import type { Draft } from "../../../stores/composer-draft.ts"
import { type CommandQuery, commandQuery, matchingCommands } from "../command-suggestion-list.tsx"
import type { ComposerKey } from "../domain/composer-surface.ts"
import { type FilePathQuery, filePathQuery } from "../file-suggestion-list.tsx"

/** 入力欄の下のボタンが打つ、補完の合図の文字。 */
export type CompletionTrigger = "/" | "@"

/** いま出している候補。`/` と `@` が同時に出ないことを型で保証する。 */
export type ActiveSuggestions =
  | { readonly kind: "none" }
  | {
      readonly kind: "command"
      readonly matches: readonly CommandDescription[]
      readonly query: CommandQuery
    }
  | {
      readonly kind: "file"
      readonly matches: readonly string[]
      readonly query: FilePathQuery
      /** サーバが上限で落とした件数。0 でなければ候補の元の一覧は一部だけ。 */
      readonly omittedCount: number
    }

type UseSuggestionArgs = {
  readonly draft: Draft
  readonly pendingActive: boolean
  readonly slashCommands: readonly string[]
  readonly commandDescriptions: readonly CommandDescription[]
  /** 候補を確定した下書き。`replaceDraft` とフォーカスの戻しは呼び出し側で行う。 */
  readonly onConfirmed: (draft: Draft) => void
}

type SuggestionModel = {
  readonly suggestions: ActiveSuggestions
  /** 候補の中で選んでいる位置（候補の件数に収めたもの）。 */
  readonly selectedIndex: number
  /** クリック（候補一覧の `onSelect`）での確定。 */
  readonly onSelect: (index: number) => void
  /**
   * ↑↓・Ctrl+P/N・Tab・Enter・Escape の読み替え。
   * 呼び出し側は IME の変換中は呼ばない（送信の Enter と合図を共有するため、変換中かどうかは呼び出し側が見る）。
   * 読み替えて処理した（呼び出し側はこれ以上見なくてよい）なら true。
   */
  readonly onKeyDown: (event: ComposerKey) => boolean
  /** 下書きが変わった・補完のボタンを押した直後に呼ぶ（隠した状態を解き、選択位置を先頭へ戻す）。 */
  readonly reset: () => void
}

export function useSuggestion(args: UseSuggestionArgs): SuggestionModel {
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [dismissed, setDismissed] = useState(false)

  const command = dismissed
    ? undefined
    : commandQuery(args.draft.text, args.draft.caret, args.pendingActive)
  // `/` の候補が出ている間は `@` を見ない（同時に出さない）。
  const fileQuery =
    dismissed || args.pendingActive || command !== undefined
      ? undefined
      : filePathQuery(args.draft.text, args.draft.caret)
  const files = useRepositoryFileIndex(fileQuery !== undefined)

  const suggestions: ActiveSuggestions =
    command !== undefined
      ? {
          kind: "command",
          matches: matchingCommands(
            commandSuggestions(args.slashCommands, args.commandDescriptions),
            command.term,
          ),
          query: command,
        }
      : fileQuery === undefined
        ? { kind: "none" }
        : {
            kind: "file",
            matches: matchingFilePaths(files.index, fileQuery.term),
            query: fileQuery,
            omittedCount: files.omittedCount,
          }
  const matchCount = suggestionCount(suggestions)
  const clampedSelectedIndex = matchCount === 0 ? 0 : Math.min(selectedIndex, matchCount - 1)

  const select = (index: number): void => {
    const confirmed = confirmedDraft(suggestions, args.draft, index)
    if (confirmed === undefined) {
      return
    }
    args.onConfirmed(confirmed)
    setSelectedIndex(0)
    // 後ろが空白の位置で確定すると、キャレットの直前が確定済みの語のまま残るので閉じる。
    // `onConfirmed` の書き換えは面の `onChange` を通らないので、直後に `reset` は呼ばれない。
    setDismissed(true)
  }

  return {
    suggestions,
    selectedIndex: clampedSelectedIndex,
    onSelect: select,
    onKeyDown: (event) => {
      if (matchCount === 0) {
        return false
      }
      if (event.key === "ArrowDown" || (event.ctrlKey && !event.metaKey && event.key === "n")) {
        event.preventDefault()
        setSelectedIndex((current) => (current + 1) % matchCount)
        return true
      }
      if (event.key === "ArrowUp" || (event.ctrlKey && !event.metaKey && event.key === "p")) {
        event.preventDefault()
        setSelectedIndex((current) => (current - 1 + matchCount) % matchCount)
        return true
      }
      if (event.key === "Tab" || event.key === "Enter") {
        // Tab・Enter のどちらも確定だけ（送信しない）。
        event.preventDefault()
        select(clampedSelectedIndex)
        return true
      }
      if (event.key === "Escape") {
        setDismissed(true)
        return true
      }
      return false
    },
    reset: () => {
      setSelectedIndex(0)
      setDismissed(false)
    },
  }
}

/**
 * キャレットの位置に補完の合図の文字を差し込んだ下書き。
 * `@` は前が空白でなければ空白を1つ挟む（`@` 補完は語の頭でしか開かない。`filePathQuery`）。
 * `/` はそのまま差し込む（コマンドの補完が開くかは打ったときと同じ規則。`commandQuery`）。
 */
export function insertedTrigger(draft: Draft, caret: number, trigger: CompletionTrigger): Draft {
  const before = draft.text.slice(0, caret)
  const needsSpace = trigger === "@" && before !== "" && !/\s$/.test(before)
  const inserted = `${needsSpace ? " " : ""}${trigger}`
  return {
    text: `${before}${inserted}${draft.text.slice(caret)}`,
    caret: caret + inserted.length,
  }
}

/**
 * 候補を1つ確定したあとの下書き。確定できる候補が無ければ undefined。
 *
 * `/` も `@` も合図の範囲だけを置き換える（前後に書いた文は触らない）。どちらも末尾に空白を
 * 1つ足して、続けて引数やパスを打ち始められるようにする（`@` はすぐ後ろがすでに空白なら
 * 足さない。文の途中で確定したときに空白が2つ並ばないため）。
 */
function confirmedDraft(
  suggestions: ActiveSuggestions,
  draft: Draft,
  index: number,
): Draft | undefined {
  if (suggestions.kind === "command") {
    const command = suggestions.matches[index]
    if (command === undefined) {
      return undefined
    }
    const { start, end } = suggestions.query
    const inserted = `/${command.name} `
    return {
      text: `${draft.text.slice(0, start)}${inserted}${draft.text.slice(end)}`,
      caret: start + inserted.length,
    }
  }

  if (suggestions.kind === "file") {
    const path = suggestions.matches[index]
    if (path === undefined) {
      return undefined
    }
    const { start, end } = suggestions.query
    const following = draft.text[end]
    const inserted = `@${path}${following !== undefined && /\s/.test(following) ? "" : " "}`
    return {
      text: `${draft.text.slice(0, start)}${inserted}${draft.text.slice(end)}`,
      caret: start + inserted.length,
    }
  }

  return undefined
}

/** 出している候補の件数（キー操作の分岐はこの数だけを見る）。 */
function suggestionCount(suggestions: ActiveSuggestions): number {
  return suggestions.kind === "none" ? 0 : suggestions.matches.length
}
