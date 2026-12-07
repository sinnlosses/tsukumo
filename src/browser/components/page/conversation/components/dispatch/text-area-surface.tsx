// 入力欄の素の `<textarea>` の面。
// 元に戻す履歴はブラウザが要素ごとに持つ。
// 外からの書き換えは、履歴に登録するときは `insertText` で打ち、履歴を新しく始めるときは要素を作り直す。
// `value` の代入と `setRangeText` は履歴と中身をずらし、⌘Z・⌘⇧Z が古い字を入れ直す。

import {
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type ReactElement,
  type Ref,
} from "react"
import { flushSync } from "react-dom"

import { useExternalSync } from "../../../../../hooks/use-external-sync.ts"
import { useComposerDraft, type Draft } from "../../stores/composer-draft.ts"
import styles from "./dispatch.module.css"
import { changedSpan } from "./domain/changed-span.ts"
import type { ComposerSurface, ComposerSurfaceHandlers } from "./domain/composer-surface.ts"

type TextAreaSurfaceProps = ComposerSurfaceHandlers & {
  readonly ref: Ref<ComposerSurface | null>
  /** マウント時に1回だけ読む。以後の書き換えは `ComposerSurface.replace`・`reset` で受ける。 */
  readonly initialDraft: Draft
  readonly placeholder: string
  readonly label: string
}

/** いまの `<textarea>` の世代と、その要素の初期の文面。`reset` のたびに世代を進めて作り直す。 */
type TextAreaElementState = {
  readonly key: number
  readonly text: string
}

export function TextAreaSurface({
  ref,
  initialDraft,
  placeholder,
  label,
  onChange,
  onKeyDown,
  onPaste,
  onDragOver,
  onDrop,
}: TextAreaSurfaceProps): ReactElement {
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null)
  /** `replace` が打った `insertText` の `input` が、その場で同期に届くあいだ true。 */
  const writingRef = useRef(false)
  const [element, setElement] = useState<TextAreaElementState>(() => ({
    key: 0,
    text: initialDraft.text,
  }))

  const [surface] = useState<ComposerSurface>(() => {
    // `flushSync` で作り直しを同期に済ませ、直後の `focus()`・`blur()` を新しい要素に当てる。
    const reset = (text: string, caret: number): void => {
      const before = textAreaRef.current
      const hadFocus = before !== null && isFocused(before)
      flushSync(() => {
        setElement((current) => ({ key: current.key + 1, text }))
      })
      const area = textAreaRef.current
      area?.setSelectionRange(caret, caret)
      if (hadFocus) {
        area?.focus()
      }
    }
    return {
      focus: () => {
        textAreaRef.current?.focus()
      },
      blur: () => {
        textAreaRef.current?.blur()
      },
      caret: () => textAreaRef.current?.selectionStart ?? 0,
      // 打っている最中でなければ登録する手が無いので、履歴を新しく始める。
      replace: (text, caret) => {
        const area = textAreaRef.current
        if (area === null || !isFocused(area)) {
          reset(text, caret)
          return
        }
        const span = changedSpan(area.value, text)
        if (span.from !== span.to || span.insert !== "") {
          area.setSelectionRange(span.from, span.to)
          writingRef.current = true
          const inserted = area.ownerDocument.execCommand("insertText", false, span.insert)
          writingRef.current = false
          if (!inserted) {
            reset(text, caret)
            return
          }
        }
        area.setSelectionRange(caret, caret)
      },
      reset,
    }
  })
  useImperativeHandle(ref, () => surface, [surface])
  useExternalSync(() => useComposerDraft.getState().attachSurface(surface), [surface])

  const initialCaret = useEffectEvent(() => initialDraft.caret)
  // マウント時の1回だけ、初期の文面のキャレットを置く。
  useExternalSync(() => {
    const caret = initialCaret()
    textAreaRef.current?.setSelectionRange(caret, caret)
  }, [])

  return (
    <textarea
      key={element.key}
      ref={textAreaRef}
      className={styles["dispatch-text"]}
      placeholder={placeholder}
      aria-label={label}
      defaultValue={element.text}
      onChange={(event) => {
        if (writingRef.current) {
          return
        }
        onChange({ text: event.target.value, caret: event.target.selectionStart })
      }}
      onKeyDown={(event) => {
        onKeyDown({
          key: event.key,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
          keyCode: event.keyCode,
          isComposing: event.nativeEvent.isComposing,
          preventDefault: () => {
            event.preventDefault()
          },
        })
      }}
      onPaste={onPaste}
      onDragOver={onDragOver}
      onDrop={onDrop}
      required
    />
  )
}

function isFocused(area: HTMLTextAreaElement): boolean {
  return area.ownerDocument.activeElement === area
}
