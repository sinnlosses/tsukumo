// 札の詳細の題の行。読むときは題と鉛筆のボタンで、鉛筆を押すとその場で入力欄になる。
// 入力欄の Esc・Enter・↑↓ は詳細の外（行を移す口・詳細を閉じる層）へ漏らさない。

import { useId, useState, type KeyboardEvent, type ReactElement } from "react"
import { flushSync } from "react-dom"

import {
  MAX_SESSION_HEADING_LENGTH,
  userSessionTitle,
} from "../../../shared/session/session-choice.ts"
import { Button } from "../../components/ui/button/button.tsx"
import { PencilIcon } from "../../components/ui/icon/icon.tsx"
import { Text } from "../../components/ui/text/text.tsx"
import { NO_HEADING_LABEL } from "./session-switcher-row.ts"
import styles from "./session-title-editor.module.css"

const RENAME_LABEL = "題を付け直す"
const INPUT_LABEL = "セッションの題"
const CONTAINED_KEYS = new Set(["Escape", "Enter", "ArrowUp", "ArrowDown"])

type SessionTitleEditorProps = {
  readonly heading: string
  readonly onRename: (title: string) => void
  /** 付け直せないときだけ理由を持つ。 */
  readonly refusalTitle?: string
}

type Editing = { readonly kind: "reading" } | { readonly kind: "editing"; readonly draft: string }

export function SessionTitleEditor(props: SessionTitleEditorProps): ReactElement {
  const [editing, setEditing] = useState<Editing>({ kind: "reading" })
  const pencilId = useId()

  const close = (returnFocus: boolean): void => {
    flushSync(() => {
      setEditing({ kind: "reading" })
    })
    if (returnFocus) {
      document.getElementById(pencilId)?.focus()
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, draft: string): void => {
    if (!CONTAINED_KEYS.has(event.key)) {
      return
    }
    event.stopPropagation()
    if (event.nativeEvent.isComposing) {
      return
    }
    event.preventDefault()
    if (event.key === "Escape") {
      close(true)
    }
    if (event.key === "Enter") {
      const title = userSessionTitle(draft)
      if (title.kind === "valid" && title.title !== props.heading) {
        props.onRename(title.title)
      }
      close(true)
    }
  }

  if (editing.kind === "editing") {
    return (
      <div className={styles["session-title-editor"]}>
        <input
          className={styles["session-title-editor-input"]}
          aria-label={INPUT_LABEL}
          value={editing.draft}
          maxLength={MAX_SESSION_HEADING_LENGTH}
          autoFocus
          onFocus={(event) => {
            event.currentTarget.select()
          }}
          onChange={(event) => {
            setEditing({ kind: "editing", draft: event.currentTarget.value })
          }}
          onKeyDown={(event) => {
            onKeyDown(event, editing.draft)
          }}
          onBlur={() => {
            setEditing({ kind: "reading" })
          }}
        />
      </div>
    )
  }

  return (
    <div className={styles["session-title-editor"]}>
      <Text
        element="p"
        size="secondary"
        tone="ink"
        weight="bold"
        className={styles["session-title-editor-title"]}
      >
        {props.heading}
      </Text>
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
          setEditing({
            kind: "editing",
            draft: props.heading === NO_HEADING_LABEL ? "" : props.heading,
          })
        }}
      >
        <PencilIcon />
      </Button>
    </div>
  )
}
