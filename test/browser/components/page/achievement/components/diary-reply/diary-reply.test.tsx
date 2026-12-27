import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { useState, type ReactElement } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { DiaryReply } from "../../../../../../../src/browser/components/page/achievement/components/diary-reply/diary-reply.tsx"
import {
  useDiaryReply,
  type DiaryReplyEditor,
  type DiaryReplyModel,
} from "../../../../../../../src/browser/components/page/achievement/hooks/use-diary-reply.ts"
import type { DailyDiaryStatus } from "../../../../../../../src/shared/diary/diary.ts"
import { characterPackName } from "../../../../../../fixture/character.ts"
import { dateKey } from "../../../../../../fixture/date-key.ts"
import { queryClientWrapper } from "../../../../../query-client.tsx"

// ひとことはすべて架空の文（実物を使わない）。手続きは呼ばず、入力欄の状態だけを部品の中で持つ。

afterEach(() => {
  cleanup()
})

type Note = { readonly body: string; readonly timeLabel?: string }

function Harness(props: {
  readonly initialNote?: Note
  readonly initialEditor?: DiaryReplyEditor
  readonly locked?: boolean
  readonly onSave?: (draft: string) => void
  readonly onDelete?: () => void
}): ReactElement {
  const [note, setNote] = useState<Note | undefined>(props.initialNote)
  const [editor, setEditor] = useState<DiaryReplyEditor>(props.initialEditor ?? { kind: "closed" })
  const model: Extract<DiaryReplyModel, { readonly kind: "shown" }> = {
    kind: "shown",
    ...(note === undefined ? {} : { note }),
    editor,
    locked: props.locked ?? false,
    busy: false,
    onOpen: () => {
      setEditor({ kind: "composing", draft: note?.body ?? "" })
    },
    onChange: (draft) => {
      setEditor({ kind: "composing", draft })
    },
    onCancel: () => {
      setEditor({ kind: "closed" })
    },
    onSave: () => {
      if (editor.kind === "composing") {
        props.onSave?.(editor.draft)
        setNote(
          editor.draft === "" ? undefined : { body: editor.draft, timeLabel: "9月24日 22:10" },
        )
        setEditor({ kind: "closed" })
      }
    },
    onDelete: () => {
      props.onDelete?.()
      setNote(undefined)
    },
  }
  return <DiaryReply reply={model} />
}

function input(): HTMLTextAreaElement {
  return screen.getByRole<HTMLTextAreaElement>("textbox", { name: "ひとこと返す" })
}

function isDisabled(name: string): boolean {
  return screen.getByRole("button", { name }).getAttribute("aria-disabled") === "true"
}

describe("DiaryReply", () => {
  it("ひとこと返す → 書く → 残すで紙片になり、直す・消すができる", () => {
    render(<Harness />)

    fireEvent.click(screen.getByRole("button", { name: "ひとこと返す" }))
    expect(screen.getByText("次の日記を書くときに読まれます")).toBeDefined()
    fireEvent.change(input(), { target: { value: "架空のひとこと" } })
    expect(screen.getByText("7 / 140")).toBeDefined()
    fireEvent.click(screen.getByRole("button", { name: "残す" }))

    const note = screen.getByRole("figure", { name: "あなたのひとこと" })
    expect(note.textContent).toContain("架空のひとこと")
    expect(note.textContent).toContain("9月24日 22:10")

    fireEvent.click(screen.getByRole("button", { name: "直す" }))
    expect(input().value).toBe("架空のひとこと")
    fireEvent.change(input(), { target: { value: "直した架空のひとこと" } })
    fireEvent.click(screen.getByRole("button", { name: "残す" }))
    expect(screen.getByRole("figure", { name: "あなたのひとこと" }).textContent).toContain(
      "直した架空のひとこと",
    )

    fireEvent.click(screen.getByRole("button", { name: "消す" }))
    expect(screen.queryByRole("figure", { name: "あなたのひとこと" })).toBeNull()
    expect(screen.getByRole("button", { name: "ひとこと返す" })).toBeDefined()
  })

  it("141字では「残す」を押せない", () => {
    render(<Harness initialEditor={{ kind: "composing", draft: "あ".repeat(141) }} />)

    expect(screen.getByText("141 / 140")).toBeDefined()
    expect(isDisabled("残す")).toBe(true)
  })

  it("Enter では送らず改行もしない（IME の確定の Enter は止めない）", () => {
    const onSave = vi.fn<(draft: string) => void>()
    render(
      <Harness initialEditor={{ kind: "composing", draft: "架空のひとこと" }} onSave={onSave} />,
    )

    const enter = fireEvent.keyDown(input(), { key: "Enter" })
    const composing = fireEvent.keyDown(input(), { key: "Enter", isComposing: true })
    const committing = fireEvent.keyDown(input(), {
      key: "Enter",
      isComposing: false,
      keyCode: 229,
    })

    expect(enter).toBe(false)
    expect(composing).toBe(true)
    expect(committing).toBe(true)
    expect(onSave).not.toHaveBeenCalled()
  })

  it("残せなかったときは、打った文を残して失敗の文を出す", () => {
    render(<Harness initialEditor={{ kind: "failed", draft: "架空のひとこと" }} />)

    expect(input().value).toBe("架空のひとこと")
    expect(screen.getByRole("alert").textContent).toBe(
      "ひとことを残せませんでした。もう一度お試しください。",
    )
  })

  it("書いているあいだは「ひとこと返す」を出さず、「直す」「消す」を押せない", () => {
    const { unmount } = render(<Harness locked />)
    expect(screen.queryByRole("button", { name: "ひとこと返す" })).toBeNull()
    unmount()

    const onDelete = vi.fn<() => void>()
    render(<Harness locked initialNote={{ body: "架空のひとこと" }} onDelete={onDelete} />)
    expect(isDisabled("直す")).toBe(true)
    expect(isDisabled("消す")).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: "消す" }))
    expect(onDelete).not.toHaveBeenCalled()
  })

  it.each<[string, DailyDiaryStatus]>([
    ["日記の無い日", { kind: "none" }],
    ["日記が読めない日", { kind: "unreadable" }],
  ])("%sは「ひとこと返す」を出さない", (_label, diary) => {
    function Section(): ReactElement {
      const reply = useDiaryReply({ daySwitch: KNOWN, diary, writing: { kind: "none" } })
      return <div>{reply.kind === "shown" && <DiaryReply reply={reply} />}</div>
    }
    render(<Section />, { wrapper: queryClientWrapper() })

    expect(screen.queryByRole("button", { name: "ひとこと返す" })).toBeNull()
  })

  it("日記のある日は「ひとこと返す」を出す", () => {
    function Section(): ReactElement {
      const reply = useDiaryReply({ daySwitch: KNOWN, diary: WRITTEN, writing: { kind: "none" } })
      return <div>{reply.kind === "shown" && <DiaryReply reply={reply} />}</div>
    }
    render(<Section />, { wrapper: queryClientWrapper() })

    expect(screen.getByRole("button", { name: "ひとこと返す" })).toBeDefined()
  })
})

const KNOWN = { kind: "known", date: dateKey("2026-09-24"), today: dateKey("2026-09-24") } as const

const WRITTEN: DailyDiaryStatus = {
  kind: "written",
  diary: {
    version: 1,
    date: dateKey("2026-09-24"),
    paragraphs: [
      {
        writtenAt: "2026-09-24T21:40:00+09:00",
        body: "架空の日記の本文。",
        expression: "proud",
        writer: { pack: characterPackName("fixture-pack"), name: "架空の名前" },
      },
    ],
    bookmark: { kind: "none" },
  },
}
