// 日記の区画の吹き出しの下に置く、利用者のひとこと。
// 返す前は「ひとこと返す」、入力中は入力欄、残したあとは右寄せの紙片「あなたのひとこと」と「直す」「消す」。
// 紙片はキャラクターの吹き出しと向き・顔を分け、取り違えないようにする。
import { useId, type KeyboardEvent, type ReactElement } from "react"

import { isComposingKey } from "../../../../../utils/composing-key.ts"
import { Button } from "../../../../ui/button/button.tsx"
import { PencilIcon } from "../../../../ui/icon/icon.tsx"
import { TextField } from "../../../../ui/text-field/text-field.tsx"
import { Text } from "../../../../ui/text/text.tsx"
import {
  canSaveDiaryReply,
  DIARY_REPLY_FAILED_NOTE,
  diaryReplyCountLabel,
  type DiaryReplyNote,
} from "../../domain/diary-reply.ts"
import type { DiaryReplyEditor, DiaryReplyModel } from "../../hooks/use-diary-reply.ts"
import styles from "./diary-reply.module.css"

const OPEN_LABEL = "ひとこと返す"

type ShownReply = Extract<DiaryReplyModel, { readonly kind: "shown" }>

type DiaryReplyProps = {
  readonly reply: ShownReply
}

export function DiaryReply(props: DiaryReplyProps): ReactElement {
  const { reply } = props
  const { editor } = reply

  return (
    <div className={styles["diary-reply"]}>
      {editor.kind === "closed" && reply.note !== undefined && (
        <Note note={reply.note} disabled={reply.locked || reply.busy} reply={reply} />
      )}
      {editor.kind === "closed" && reply.note === undefined && !reply.locked && (
        <Button
          variant="ghost"
          size="secondary"
          pressed="none"
          disabled={reply.busy}
          disclosure={{ kind: "none" }}
          className={styles["diary-reply-open"]}
          onClick={reply.onOpen}
        >
          <PencilIcon />
          {OPEN_LABEL}
        </Button>
      )}
      {editor.kind !== "closed" && (
        <Composer
          editor={editor}
          hasReply={reply.note !== undefined}
          locked={reply.locked}
          reply={reply}
        />
      )}
    </div>
  )
}

function Note(props: {
  readonly note: DiaryReplyNote
  readonly disabled: boolean
  readonly reply: ShownReply
}): ReactElement {
  return (
    <figure aria-label="あなたのひとこと" className={styles["diary-reply-note"]}>
      <div className={styles["diary-reply-note-head"]}>
        <Text element="span" size="label" tone="inherit" weight="bold" className="">
          あなたのひとこと
        </Text>
        {props.note.timeLabel !== undefined && (
          <Text
            element="span"
            size="label"
            tone="ink-quiet"
            weight="inherit"
            className={styles["diary-reply-time"]}
          >
            {props.note.timeLabel}
          </Text>
        )}
        <span className={styles["diary-reply-note-actions"]}>
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={props.disabled}
            disclosure={{ kind: "none" }}
            className={styles["diary-reply-action"]}
            onClick={props.reply.onOpen}
          >
            直す
          </Button>
          <Button
            variant="ghost"
            size="label"
            pressed="none"
            disabled={props.disabled}
            disclosure={{ kind: "none" }}
            className={styles["diary-reply-action"]}
            onClick={props.reply.onDelete}
          >
            消す
          </Button>
        </span>
      </div>
      <Text
        element="p"
        size="body"
        tone="ink"
        weight="inherit"
        className={styles["diary-reply-body"]}
      >
        {props.note.body}
      </Text>
    </figure>
  )
}

function Composer(props: {
  readonly editor: Exclude<DiaryReplyEditor, { readonly kind: "closed" }>
  readonly hasReply: boolean
  readonly locked: boolean
  readonly reply: ShownReply
}): ReactElement {
  const inputId = useId()
  const { editor } = props
  const saving = editor.kind === "saving"
  const canSave = !saving && !props.locked && canSaveDiaryReply(editor.draft, props.hasReply)

  return (
    <div className={styles["diary-reply-form"]}>
      <label htmlFor={inputId} className={styles["diary-reply-label"]}>
        {OPEN_LABEL}
      </label>
      <TextField
        element="textarea"
        id={inputId}
        className={styles["diary-reply-input"]}
        value={editor.draft}
        disabled={saving}
        onChange={props.reply.onChange}
        onTextAreaKeyDown={keepEnterFromSending}
      />
      <div className={styles["diary-reply-foot"]}>
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["diary-reply-hint"]}
        >
          次の日記を書くときに読まれます
        </Text>
        <Text
          element="span"
          size="label"
          tone="ink-quiet"
          weight="inherit"
          className={styles["diary-reply-count"]}
        >
          {diaryReplyCountLabel(editor.draft)}
        </Text>
        <Button
          variant="secondary"
          size="secondary"
          pressed="none"
          disabled={saving}
          disclosure={{ kind: "none" }}
          className={styles["diary-reply-button"]}
          onClick={props.reply.onCancel}
        >
          キャンセル
        </Button>
        <Button
          variant="primary"
          size="secondary"
          pressed="none"
          disabled={!canSave}
          disclosure={{ kind: "none" }}
          className={styles["diary-reply-button"]}
          onClick={props.reply.onSave}
        >
          残す
        </Button>
      </div>
      {editor.kind === "failed" && (
        <p role="alert" className={styles["diary-reply-failure"]}>
          {DIARY_REPLY_FAILED_NOTE}
        </p>
      )}
    </div>
  )
}

/**
 * Enter は改行にも送信にもしない（ひとことは1段落で、残すのは「残す」のボタンだけ）。
 * IME の変換を確定する Enter は止めない（止めると確定できなくなる）。
 */
function keepEnterFromSending(event: KeyboardEvent<HTMLTextAreaElement>): void {
  if (event.key === "Enter" && !isComposingKey(event.nativeEvent)) {
    event.preventDefault()
  }
}
