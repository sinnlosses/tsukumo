import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { SessionTitleEditor } from "../../../../src/browser/features/session-switcher/session-title-editor.tsx"

const RENAME_LABEL = "題を付け直す"
const INPUT_LABEL = "セッションの題"
const HEADING = "架空の昨日の作業"
const LIMIT_NOTICE = "題は24字までです"
const FAMILY = ["👨", "👩", "👧", "👦"].join(String.fromCodePoint(0x200d))

function renderEditor(props: { heading?: string; own?: string; refusalTitle?: string } = {}) {
  const onRename = vi.fn<(title: string) => void>()
  const onParentKeyDown = vi.fn<(key: string) => void>()
  render(
    <div
      role="presentation"
      onKeyDown={(event) => {
        onParentKeyDown(event.key)
      }}
    >
      <SessionTitleEditor
        heading={props.heading ?? HEADING}
        ownHeading={props.own ?? props.heading ?? HEADING}
        onRename={onRename}
        refusalTitle={props.refusalTitle}
        place={{ kind: "pane" }}
      />
    </div>,
  )
  return { onRename, onParentKeyDown }
}

function openInput(): HTMLInputElement {
  fireEvent.click(screen.getByRole("button", { name: RENAME_LABEL }))
  const input = screen.getByRole("textbox", { name: INPUT_LABEL })
  if (!(input instanceof HTMLInputElement)) {
    throw new Error("入力欄が input でない")
  }
  return input
}

function type(input: HTMLInputElement, value: string): void {
  fireEvent.change(input, { target: { value } })
}

function codePointLength(text: string): number {
  return [...text].length
}

describe("SessionTitleEditor", () => {
  it("鉛筆を押すと、題を初期値にした入力欄になる", () => {
    renderEditor()

    const input = openInput()

    expect(input.value).toBe(HEADING)
    expect(screen.queryByText(HEADING)).toBeNull()
  })

  it("絵文字20字は20字のまま入り、Enter で20字のまま渡る", () => {
    const { onRename } = renderEditor()
    const input = openInput()
    const emoji = "🍣".repeat(20)

    type(input, emoji)
    fireEvent.keyDown(input, { key: "Enter" })

    expect(onRename).toHaveBeenCalledExactlyOnceWith(emoji)
  })

  it("絵文字25字を打つと24字で止まる", () => {
    renderEditor()
    const input = openInput()

    type(input, "🍣".repeat(25))

    expect(input.value).toBe("🍣".repeat(24))
  })

  it("家族の絵文字4つの題は Enter で渡る", () => {
    const { onRename } = renderEditor()
    const input = openInput()
    const family = FAMILY.repeat(4)

    type(input, family)
    fireEvent.keyDown(input, { key: "Enter" })

    expect(onRename).toHaveBeenCalledExactlyOnceWith(family)
  })

  it("上限で削っても ZWJ 列の残りが入力欄に残らず、一言が出る", () => {
    renderEditor()
    const input = openInput()

    type(input, `${"a".repeat(23)}${FAMILY}`)

    expect(input.value).toBe(`${"a".repeat(23)}${FAMILY}`)
    expect(screen.queryByText(LIMIT_NOTICE)).toBeNull()

    type(input, `${"a".repeat(24)}${FAMILY}`)

    expect(input.value).toBe("a".repeat(24))
    expect(screen.queryByText(LIMIT_NOTICE)).not.toBeNull()
  })

  it("上限を超えた題の Enter は入力欄を開いたまま一言を出し、渡さない", () => {
    const { onRename } = renderEditor({ heading: "a".repeat(30) })
    const input = openInput()

    fireEvent.keyDown(input, { key: "Enter" })

    expect(onRename).not.toHaveBeenCalled()
    expect(screen.queryByRole("textbox", { name: INPUT_LABEL })).not.toBeNull()
    expect(input.getAttribute("aria-describedby")).toBe(
      screen.getByText(LIMIT_NOTICE).parentElement?.id,
    )
  })

  it("24字の題の途中に1字足しても足した字だけを断り、末尾の字を残す", () => {
    const full = `${"架".repeat(23)}末`
    renderEditor({ heading: full })
    const input = openInput()

    fireEvent.change(input, {
      target: { value: `架架架架架足${"架".repeat(18)}末`, selectionStart: 6, selectionEnd: 6 },
    })

    expect(input.value).toBe(full)
  })

  it("変換中は上限を超えても切らず、変換を確定すると上限に収まる", () => {
    renderEditor({ own: "" })
    const input = openInput()

    fireEvent.compositionStart(input)
    type(input, "あ".repeat(30))

    expect(codePointLength(input.value)).toBe(30)

    fireEvent.compositionEnd(input)

    expect(input.value).toBe("あ".repeat(24))
  })

  it.each([
    ["コマンドだけ", "/next-task"],
    ["無い", ""],
  ])("元の題が%sで題が置き換わっている行は、元の題で始まり、出ている題でも付け直せる", (_, own) => {
    const { onRename } = renderEditor({ heading: "架空のタスクの題", own })

    const input = openInput()
    expect(input.value).toBe(own)
    type(input, "架空のタスクの題")
    fireEvent.keyDown(input, { key: "Enter" })

    expect(onRename).toHaveBeenCalledExactlyOnceWith("架空のタスクの題")
  })

  it("Enter で前後の空白を落とした題を渡し、読むだけの行へ戻って鉛筆にフォーカスを返す", () => {
    const { onRename } = renderEditor()
    const input = openInput()
    type(input, "  架空の付け直した題 ")

    fireEvent.keyDown(input, { key: "Enter" })

    expect(onRename).toHaveBeenCalledExactlyOnceWith("架空の付け直した題")
    expect(screen.queryByRole("textbox", { name: INPUT_LABEL })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole("button", { name: RENAME_LABEL }))
  })

  it.each([
    ["Esc", (input: HTMLInputElement) => fireEvent.keyDown(input, { key: "Escape" })],
    ["外へ出た", (input: HTMLInputElement) => fireEvent.blur(input)],
  ])("%s ときは打った題を渡さずに閉じる", (_label, leave) => {
    const { onRename } = renderEditor()
    const input = openInput()
    type(input, "架空の付け直した題")

    leave(input)

    expect(onRename).not.toHaveBeenCalled()
    expect(screen.queryByRole("textbox", { name: INPUT_LABEL })).toBeNull()
  })

  it.each([
    ["空白だけ", "   "],
    ["元の題と同じ", ` ${HEADING} `],
  ])("%s の題は Enter でも渡さずに閉じる", (_label, value) => {
    const { onRename } = renderEditor()
    const input = openInput()
    type(input, value)

    fireEvent.keyDown(input, { key: "Enter" })

    expect(onRename).not.toHaveBeenCalled()
    expect(screen.queryByRole("textbox", { name: INPUT_LABEL })).toBeNull()
  })

  it("変換中の Enter と Esc では渡さず、入力欄のまま", () => {
    const { onRename } = renderEditor()
    const input = openInput()
    type(input, "架空の題")

    fireEvent.keyDown(input, { key: "Enter", isComposing: true })
    fireEvent.keyDown(input, { key: "Escape", isComposing: true })

    expect(onRename).not.toHaveBeenCalled()
    expect(screen.queryByRole("textbox", { name: INPUT_LABEL })).not.toBeNull()
  })

  it("変換の確定のあとに届く keyCode 229 の Enter では渡さず、入力欄のまま", () => {
    const { onRename } = renderEditor()
    const input = openInput()

    fireEvent.compositionStart(input)
    type(input, "へんかん")
    fireEvent.compositionEnd(input)
    fireEvent.keyDown(input, { key: "Enter", isComposing: false, keyCode: 229 })

    expect(onRename).not.toHaveBeenCalled()
    expect(screen.queryByRole("textbox", { name: INPUT_LABEL })).not.toBeNull()
  })

  it("入力欄の Esc・Enter・↑↓ は親の keydown へ届かず、ほかのキーは届く", () => {
    const { onParentKeyDown } = renderEditor()
    const input = openInput()

    fireEvent.keyDown(input, { key: "ArrowUp" })
    fireEvent.keyDown(input, { key: "ArrowDown" })
    fireEvent.keyDown(input, { key: "a" })
    fireEvent.keyDown(input, { key: "Escape" })

    expect(onParentKeyDown.mock.calls).toEqual([["a"]])
  })

  it("理由があると鉛筆は押せず、理由を title に出す", () => {
    renderEditor({ refusalTitle: "架空の断る理由" })

    const pencil = screen.getByRole("button", { name: RENAME_LABEL })
    fireEvent.click(pencil)

    expect(pencil.getAttribute("aria-disabled")).toBe("true")
    expect(pencil.getAttribute("title")).toBe("架空の断る理由")
    expect(screen.queryByRole("textbox", { name: INPUT_LABEL })).toBeNull()
  })
})
