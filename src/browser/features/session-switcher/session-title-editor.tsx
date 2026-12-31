// セッション1件のまとめの題。読むときは題と鉛筆のボタンで、鉛筆を押すとその場で入力欄になる。
// 入力欄の Esc・Enter・↑↓ は外（行を移す口・まとめを閉じる層）へ漏らさない。
// 入力欄の字数の上限は `userSessionTitle` と同じく書記素（見た目の1字）で数える（`maxLength` は UTF-16 の単位で数えるので使わない）。
// 上限で断ったときは、入力欄の下に一言を出す。

import { useId, useRef, useState, type KeyboardEvent, type ReactElement } from "react"
import { flushSync } from "react-dom"

import {
  MAX_SESSION_HEADING_LENGTH,
  userSessionTitle,
} from "../../../shared/session/session-choice.ts"
import { countGraphemes, splitGraphemes } from "../../../shared/utils/grapheme.ts"
import { Button } from "../../components/ui/button/button.tsx"
import { Heading } from "../../components/ui/heading/heading.tsx"
import { PencilIcon } from "../../components/ui/icon/icon.tsx"
import { Text } from "../../components/ui/text/text.tsx"
import { isComposingKey } from "../../utils/composing-key.ts"
import { SessionRowHeading } from "./session-row.tsx"
import styles from "./session-title-editor.module.css"

const RENAME_LABEL = "題を付け直す"
const INPUT_LABEL = "セッションの題"
const LIMIT_NOTICE = `題は${MAX_SESSION_HEADING_LENGTH}字までです`
const CONTAINED_KEYS = new Set(["Escape", "Enter", "ArrowUp", "ArrowDown"])

type SessionTitleEditorProps = {
  readonly heading: string
  /** 入力欄の初期値。`heading` が置き換えた題のときも、元の題を渡す。 */
  readonly ownHeading: string
  readonly onRename: (title: string) => void
  /** 付け直せないときだけ理由を持つ。 */
  readonly refusalTitle?: string
  /** `pane` はまとめの見出しで、鉛筆は題のすぐ右。`row` は一覧の行の1段目で、鉛筆は行の右端。 */
  readonly place:
    | { readonly kind: "pane" }
    | { readonly kind: "row"; readonly weight: "normal" | "semibold" }
}

type Editing =
  | { readonly kind: "reading" }
  /** `refused` は上限で断った直後だけ立ち、一言を出す。 */
  | { readonly kind: "editing"; readonly draft: string; readonly refused?: boolean }

/** 変換中は切らず、確定したときに `draftBefore` を変更前の値として切る。 */
type Composition =
  | { readonly kind: "idle" }
  | { readonly kind: "composing"; readonly draftBefore: string }

const IDLE: Composition = { kind: "idle" }

export function SessionTitleEditor(props: SessionTitleEditorProps): ReactElement {
  const [editing, setEditing] = useState<Editing>({ kind: "reading" })
  const pencilId = useId()
  const noticeId = useId()
  const composition = useRef<Composition>(IDLE)

  const close = (returnFocus: boolean): void => {
    flushSync(() => {
      setEditing({ kind: "reading" })
    })
    if (returnFocus) {
      document.getElementById(pencilId)?.focus()
    }
  }

  const acceptInput = (input: HTMLInputElement, previous: string): void => {
    const fitted = fitToLimit(input.value, previous, input.selectionEnd ?? input.value.length)
    if (fitted.value === input.value) {
      setEditing({ kind: "editing", draft: input.value })
      return
    }
    // 削った値が今の下書きと同じだと、React（Compiler のメモ化）は input を描き直さず、イベントのあとで値を書き戻してキャレットを末尾へ移す。
    // 先に DOM へ削った値を書いてからキャレットを戻せば、React の書き戻しは同じ値なので何もしない。
    input.value = fitted.value
    input.setSelectionRange(fitted.caret, fitted.caret)
    setEditing({ kind: "editing", draft: fitted.value, refused: true })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, draft: string): void => {
    if (!CONTAINED_KEYS.has(event.key)) {
      return
    }
    event.stopPropagation()
    if (isComposingKey(event.nativeEvent)) {
      return
    }
    event.preventDefault()
    if (event.key === "Escape") {
      close(true)
    }
    if (event.key === "Enter") {
      const title = userSessionTitle(draft)
      if (title.kind === "valid" && title.title !== props.ownHeading) {
        props.onRename(title.title)
      }
      if (title.kind === "invalid" && countGraphemes(draft.trim()) > MAX_SESSION_HEADING_LENGTH) {
        setEditing({ kind: "editing", draft, refused: true })
        return
      }
      close(true)
    }
  }

  if (editing.kind === "editing") {
    return (
      <div className={styles["session-title-editor-editing"]}>
        <input
          className={styles["session-title-editor-input"]}
          aria-label={INPUT_LABEL}
          aria-describedby={editing.refused === true ? noticeId : undefined}
          value={editing.draft}
          autoFocus
          onFocus={(event) => {
            event.currentTarget.select()
          }}
          onCompositionStart={() => {
            composition.current = { kind: "composing", draftBefore: editing.draft }
          }}
          onCompositionEnd={(event) => {
            const started = composition.current
            composition.current = IDLE
            acceptInput(
              event.currentTarget,
              started.kind === "composing" ? started.draftBefore : editing.draft,
            )
          }}
          onChange={(event) => {
            if (composition.current.kind === "composing") {
              setEditing({ kind: "editing", draft: event.currentTarget.value })
              return
            }
            acceptInput(event.currentTarget, editing.draft)
          }}
          onKeyDown={(event) => {
            onKeyDown(event, editing.draft)
          }}
          onBlur={() => {
            setEditing({ kind: "reading" })
          }}
        />
        {editing.refused === true && (
          <p id={noticeId} className={styles["session-title-editor-notice"]}>
            <Text element="span" size="label" tone="ink-soft" weight="normal" className="">
              {LIMIT_NOTICE}
            </Text>
          </p>
        )}
      </div>
    )
  }

  return (
    <div className={styles["session-title-editor"]} data-place={props.place.kind}>
      {props.place.kind === "row" ? (
        <SessionRowHeading heading={props.heading} weight={props.place.weight} />
      ) : (
        <Heading
          level={3}
          tone="ink"
          weight="semibold"
          className={styles["session-title-editor-title"]}
        >
          {props.heading}
        </Heading>
      )}
      <Button
        id={pencilId}
        variant="ghost"
        size="action"
        pressed="none"
        disabled={props.refusalTitle !== undefined}
        ariaLabel={RENAME_LABEL}
        disclosure={{ kind: "none" }}
        title={props.refusalTitle ?? RENAME_LABEL}
        className={styles["session-title-editor-pencil"]}
        onClick={() => {
          setEditing({ kind: "editing", draft: props.ownHeading })
        }}
      >
        <PencilIcon />
      </Button>
    </div>
  )
}

type Fitted = { readonly value: string; readonly caret: number }

/**
 * 入力のあとの値 `next` を、書記素（見た目の1字）の上限へ収める。
 * 超えた分はキャレット（いま入った字の末尾。UTF-16 の位置）の手前から書記素ごと削るので、元からあった字は残る。
 * 変更前の値 `previous` が上限より長ければその長さまで通す（長い自動の題を縮める編集は断らない）。
 */
function fitToLimit(next: string, previous: string, caret: number): Fitted {
  const excess =
    countGraphemes(next) - Math.max(MAX_SESSION_HEADING_LENGTH, countGraphemes(previous))
  if (excess <= 0) {
    return { value: next, caret }
  }
  const beforeCaret = splitGraphemes(next.slice(0, caret))
  const kept = beforeCaret.slice(0, Math.max(0, beforeCaret.length - excess)).join("")
  return { value: kept + next.slice(caret), caret: kept.length }
}
