// レポートの本文で選んだ字の下に出す帯（「引いて聞く」と「読みにくい語」）。位置と見た目は目視と E2E で確かめる。

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { type ReactElement, useRef } from "react"
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest"

import { SelectionPort } from "../../../../../src/browser/features/report/leaf/selection-port.tsx"
import {
  type ReplyPort,
  ReplyPortContext,
  type ReplyPortSlot,
} from "../../../../../src/browser/features/report/reply-port.ts"
import {
  type UserWordPort,
  UserWordPortContext,
  type UserWordPortSlot,
  type UserWordRegistration,
  type UserWordUnregistration,
} from "../../../../../src/browser/features/report/user-word-port.ts"

const PORT_NAME = "引いて聞く"
const WORD_NAME = "読みにくい語"
const UNREGISTER_NAME = "読みにくい語から外す"
const TWENTY_CHARS = "架".repeat(20)
const TWENTY_ONE_CHARS = "空".repeat(21)

beforeEach(() => {
  // happy-dom は描画しないので、範囲の矩形は空になる。位置を決める矩形だけ差し替える。
  Reflect.set(Object.getPrototypeOf(document.createRange()), "getClientRects", () => [
    { left: 40, right: 120, top: 80, bottom: 100 },
  ])
})

afterEach(() => {
  cleanup()
  document.getSelection()?.removeAllRanges()
})

function Report(): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null)
  return (
    <>
      <div data-report-body="" ref={rootRef}>
        <p>架空の頭の欄</p>
        <div data-report-region="section">
          <p>架空の本体</p>
          <p>架空の 空白入りの行</p>
          <p>{TWENTY_CHARS}</p>
          <p>{TWENTY_ONE_CHARS}</p>
          <p>
            架空の語<span>。</span>
          </p>
          <p>
            架空の語で<span>た</span>
          </p>
        </div>
        <SelectionPort rootRef={rootRef} />
      </div>
      <p>架空の本文の外</p>
    </>
  )
}

function renderReport(
  slot: "open" | "none",
  options: {
    readonly wordSlot?: "open" | "none"
    readonly registered?: readonly string[]
    readonly registration?: UserWordRegistration
    readonly unregistration?: UserWordUnregistration
  } = {},
): {
  readonly prependDraft: Mock<ReplyPort["prependDraft"]>
  readonly register: Mock<UserWordPort["register"]>
  readonly unregister: Mock<UserWordPort["unregister"]>
} {
  const prependDraft = vi.fn<ReplyPort["prependDraft"]>()
  const register = vi.fn<UserWordPort["register"]>(() =>
    Promise.resolve(options.registration ?? { kind: "registered" }),
  )
  const unregister = vi.fn<UserWordPort["unregister"]>(() =>
    Promise.resolve(options.unregistration ?? { kind: "unregistered" }),
  )
  const value: ReplyPortSlot =
    slot === "open"
      ? { kind: "open", port: { appendDraft: vi.fn<ReplyPort["appendDraft"]>(), prependDraft } }
      : { kind: "none" }
  const wordValue: UserWordPortSlot =
    (options.wordSlot ?? "open") === "open"
      ? {
          kind: "open",
          port: { registered: new Set(options.registered ?? []), register, unregister },
        }
      : { kind: "none" }
  render(
    <ReplyPortContext value={value}>
      <UserWordPortContext value={wordValue}>
        <Report />
      </UserWordPortContext>
    </ReplyPortContext>,
  )
  return { prependDraft, register, unregister }
}

function selectText(text: string): void {
  const node = screen.getByText(text).firstChild
  if (node === null) {
    throw new Error("フィクスチャの字が描かれていない")
  }
  const range = document.createRange()
  range.selectNodeContents(node)
  act(() => {
    const selection = document.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    fireEvent.pointerUp(document.body)
  })
}

async function pressWordButton(name: string = WORD_NAME): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }))
    await Promise.resolve()
  })
}

describe("本文で選んだ字を引く口", () => {
  it("欄の中で選んだ字も、口を押すと入力欄の頭へ引用を渡し、口が消える", () => {
    const { prependDraft } = renderReport("open")
    selectText("架空の本体")
    fireEvent.click(screen.getByRole("button", { name: PORT_NAME }))
    expect(prependDraft).toHaveBeenCalledWith("> 架空の本体")
    expect(screen.queryByRole("button", { name: PORT_NAME })).toBeNull()
  })

  it("Esc で口が消える", () => {
    renderReport("open")
    selectText("架空の頭の欄")
    act(() => {
      fireEvent.keyDown(document, { key: "Escape" })
    })
    expect(screen.queryByRole("button", { name: PORT_NAME })).toBeNull()
  })

  it("本文の外で選んだ字には口を出さない", () => {
    renderReport("open")
    selectText("架空の本文の外")
    expect(screen.queryByRole("button", { name: PORT_NAME })).toBeNull()
  })

  it("口が渡されていない描画では、選んでも口を出さない", () => {
    renderReport("none")
    selectText("架空の本体")
    expect(screen.queryByRole("button", { name: PORT_NAME })).toBeNull()
    expect(screen.queryByRole("button", { name: WORD_NAME })).toBeNull()
  })
})

describe("選んだ語を「読みにくい語」として登録する口", () => {
  it.each(["架空の本体", TWENTY_CHARS])(
    "1〜20字で空白の無い「%s」を選ぶと、帯に並べて出す",
    (text) => {
      renderReport("open")
      selectText(text)
      expect(screen.getByRole("button", { name: PORT_NAME })).toBeTruthy()
      expect(screen.getByRole("button", { name: WORD_NAME })).toBeTruthy()
    },
  )

  it.each(["架空の 空白入りの行", TWENTY_ONE_CHARS, "。", "た"])(
    "空白入りか21字以上か記号かかな1字の「%s」を選ぶと、「引いて聞く」だけを出す",
    (text) => {
      renderReport("open")
      selectText(text)
      expect(screen.getByRole("button", { name: PORT_NAME })).toBeTruthy()
      expect(screen.queryByRole("button", { name: WORD_NAME })).toBeNull()
      expect(screen.queryByRole("button", { name: UNREGISTER_NAME })).toBeNull()
    },
  )

  it("登録の口が渡されていない描画では、「読みにくい語」だけを出さない", () => {
    renderReport("open", { wordSlot: "none" })
    selectText("架空の本体")
    expect(screen.getByRole("button", { name: PORT_NAME })).toBeTruthy()
    expect(screen.queryByRole("button", { name: WORD_NAME })).toBeNull()
  })

  it("押すと選んだ語で口を呼び、帯は消さない", async () => {
    const { register, prependDraft } = renderReport("open")
    selectText("架空の本体")
    await pressWordButton()
    expect(register).toHaveBeenCalledWith("架空の本体")
    expect(prependDraft).not.toHaveBeenCalled()
    expect(screen.getByRole("button", { name: PORT_NAME })).toBeTruthy()
  })

  it.each([
    [{ kind: "registered" }, "読みにくい語に登録した"],
    [{ kind: "duplicate" }, "登録済みの語"],
    [{ kind: "refused", reason: "架空の断りの理由" }, "架空の断りの理由"],
  ] as const)("結果 %o を帯の中の1行に出す", async (registration, text) => {
    renderReport("open", { registration })
    selectText("架空の本体")
    await pressWordButton()
    expect(resultLine()).toBe(text)
  })

  it("結果は押した語にだけ出し、別の語を選ぶと出さない", async () => {
    renderReport("open")
    selectText("架空の本体")
    await pressWordButton()
    expect(resultLine()).toBe("読みにくい語に登録した")

    selectText(TWENTY_CHARS)
    expect(resultLine()).toBeUndefined()
  })
})

describe("登録済みの語を「読みにくい語」から外す口", () => {
  it("登録済みの語を選ぶと、「読みにくい語」の代わりに「読みにくい語から外す」を出す", () => {
    renderReport("open", { registered: ["架空の本体"] })
    selectText("架空の本体")
    expect(screen.getByRole("button", { name: UNREGISTER_NAME })).toBeTruthy()
    expect(screen.queryByRole("button", { name: WORD_NAME })).toBeNull()
  })

  it("押すと選んだ語で外す口を呼び、登録の口は呼ばない", async () => {
    const { register, unregister } = renderReport("open", { registered: ["架空の本体"] })
    selectText("架空の本体")
    await pressWordButton(UNREGISTER_NAME)
    expect(unregister).toHaveBeenCalledWith("架空の本体")
    expect(register).not.toHaveBeenCalled()
  })

  it.each([
    [{ kind: "unregistered" }, "読みにくい語から外した"],
    [{ kind: "absent" }, "登録されていない語"],
    [{ kind: "refused", reason: "架空の断りの理由" }, "架空の断りの理由"],
  ] as const)("結果 %o を帯の中の1行に出す", async (unregistration, text) => {
    renderReport("open", { registered: ["架空の本体"], unregistration })
    selectText("架空の本体")
    await pressWordButton(UNREGISTER_NAME)
    expect(resultLine()).toBe(text)
  })
})

/** 帯の中の結果の1行（`output`）の字。出ていなければ undefined。 */
function resultLine(): string | undefined {
  return document.querySelector("output")?.textContent ?? undefined
}
