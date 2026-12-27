import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { AutoMemorySection } from "../../../../src/browser/components/frame/sidebar/components/auto-memory-section.tsx"
import { RequestedAutoMemoryBoard } from "../../../../src/browser/components/page/conversation/components/requested-task-board/requested-task-board.tsx"
import { loadTaskBody } from "../../../../src/browser/features/task-board/deferred-task-body.tsx"
import { useSideSheet } from "../../../../src/browser/stores/side-sheet.ts"
import type {
  AutoMemoryEntry,
  AutoMemoryReport,
} from "../../../../src/shared/auto-memory/auto-memory.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import { entry } from "../../../fixture/auto-memory-entry.ts"
import { typedElement } from "../../../typed-element.ts"
import { stubPhoneWidth } from "../../phone-width.ts"
import { queryClientWrapper } from "../../query-client.tsx"
import { rpcError, rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../rpc-fetch-stub.ts"
import { putSession } from "../../session-store.ts"

// 記憶の一覧モード。記憶はすべて手で書いた架空の中身。サイドバーの記憶の区画と、会話の画面が置く一覧モードを並べて描く。

let fetchStub: RpcFetchStub | undefined = undefined

beforeAll(async () => {
  await loadTaskBody()
})

afterEach(() => {
  fetchStub?.restore()
  fetchStub = undefined
})

const ENTRIES: readonly AutoMemoryEntry[] = [
  entry("alpha.md", {
    title: "架空のアルファ",
    description: "架空の説明",
    body: "アルファの架空の本文",
  }),
  entry("beta.md", {
    title: "架空のベータ",
    type: { kind: "known", value: "project" },
    body: "ベータの架空の本文",
  }),
  entry("loose.md", { title: "架空の覚え書き", indexed: false, body: "覚え書きの架空の本文" }),
]

function renderScreen(): void {
  const report: AutoMemoryReport = { kind: "ready", directory: "/架空/memory", entries: ENTRIES }
  fetchStub = stubRpcFetch((call) =>
    call.procedure === "autoMemory/read" ? rpcOutput(report) : rpcError(500),
  )
  putSession(INITIAL_SESSION_STATE)
  render(
    <>
      <AutoMemorySection />
      <RequestedAutoMemoryBoard />
    </>,
    { wrapper: queryClientWrapper() },
  )
}

function listOpen(): HTMLElement {
  return screen.getByRole("button", { name: "一覧を見る" })
}

async function openBoard(): Promise<HTMLElement> {
  const opener = listOpen()
  opener.focus()
  fireEvent.click(opener)
  return await screen.findByRole("listbox", { name: "記憶" })
}

function board(): HTMLElement {
  return screen.getByRole("dialog", { name: "記憶" })
}

function optionTitles(): readonly (string | undefined)[] {
  return within(screen.getByRole("listbox", { name: "記憶" }))
    .getAllByRole("option")
    .map((option) => ENTRIES.find((known) => option.textContent.includes(known.title))?.title)
}

function shownTitle(): string | undefined {
  return screen.getByRole("region", { name: /の本文$/ }).getAttribute("aria-label") ?? undefined
}

describe("記憶の一覧モード", () => {
  it("「一覧を見る」で開き、索引の順・索引に無いファイルの順に並べて先頭の本文を出す", async () => {
    renderScreen()

    await openBoard()

    expect(board().hasAttribute("open")).toBe(true)
    expect(optionTitles()).toEqual(["架空のアルファ", "架空のベータ", "架空の覚え書き"])
    expect(screen.getByRole("group", { name: "索引に無いファイル 1" })).toBeTruthy()
    expect(shownTitle()).toBe("架空のアルファ の本文")
    expect(screen.getByText("アルファの架空の本文")).toBeTruthy()
  })

  it("検索欄の語で名前・説明を探して表を絞る", async () => {
    renderScreen()
    await openBoard()

    fireEvent.change(within(board()).getByRole("combobox", { name: "記憶を探す" }), {
      target: { value: "ベータ" },
    })

    expect(optionTitles()).toEqual(["架空のベータ"])
    expect(shownTitle()).toBe("架空のベータ の本文")
  })

  it("種類と索引に無いの札で絞り、件数は絞る前の全体を出す", async () => {
    renderScreen()
    await openBoard()
    const chips = screen.getByRole("radiogroup", { name: "種類で絞る" })

    const countOf = (name: string): string | null =>
      within(chips).getByRole("radio", { name }).getAttribute("data-count")

    expect(countOf("project")).toBe("1")
    fireEvent.click(within(chips).getByRole("radio", { name: "project" }))
    expect(optionTitles()).toEqual(["架空のベータ"])

    expect(countOf("索引に無い")).toBe("1")
    fireEvent.click(within(chips).getByRole("radio", { name: "索引に無い" }))
    expect(optionTitles()).toEqual(["架空の覚え書き"])
    expect(countOf("すべて")).toBe("3")
  })

  it("↑↓ で選ぶ行が移り、右の本文が替わる", async () => {
    renderScreen()
    const list = await openBoard()

    fireEvent.keyDown(list, { key: "ArrowDown" })
    expect(shownTitle()).toBe("架空のベータ の本文")

    fireEvent.keyDown(list, { key: "ArrowDown" })
    expect(shownTitle()).toBe("架空の覚え書き の本文")

    fireEvent.keyDown(list, { key: "ArrowUp" })
    expect(shownTitle()).toBe("架空のベータ の本文")
  })

  it("狭い幅では記憶の概要の行を押すと、サイドシートを開かず一覧モードがその1件を選んで開く", async () => {
    stubPhoneWidth(true)
    renderScreen()

    fireEvent.click(await screen.findByRole("button", { name: /架空のベータ/ }))

    expect(board().hasAttribute("open")).toBe(true)
    expect(await screen.findByRole("option", { selected: true })).toBe(
      document.getElementById("auto-memory-option-beta.md"),
    )
    expect(shownTitle()).toBe("架空のベータ の本文")
    expect(useSideSheet.getState().sheet).toEqual({ kind: "closed" })
  })

  it("閉じると「一覧を見る」へフォーカスが戻る", async () => {
    renderScreen()
    await openBoard()

    fireEvent.click(within(board()).getByRole("button", { name: "閉じる" }))

    await waitFor(() => {
      expect(document.activeElement).toBe(listOpen())
    })
  })
})

describe("記憶の読み込み中", () => {
  it("区画と一覧モードは、幅の違う3本の帯を読み上げ名つきで出す", async () => {
    fetchStub = stubRpcFetch(() => ({ kind: "pending" }))
    putSession(INITIAL_SESSION_STATE)
    render(
      <>
        <AutoMemorySection />
        <RequestedAutoMemoryBoard />
      </>,
      { wrapper: queryClientWrapper() },
    )
    const widthsOf = (status: HTMLElement) =>
      [...status.querySelectorAll<HTMLElement>("[aria-hidden='true']")].map(
        (bar) => bar.style.width,
      )

    expect(widthsOf(screen.getByRole("status", { name: "記憶を読み込み中" }))).toEqual([
      "88%",
      "72%",
      "80%",
    ])

    fireEvent.click(listOpen())
    const dialog = await screen.findByRole("dialog", { name: "記憶" })
    expect(widthsOf(within(dialog).getByRole("status", { name: "記憶を読み込み中" }))).toEqual([
      "88%",
      "72%",
      "80%",
    ])
  })
})

describe("記憶の探す欄", () => {
  it("「×」は語があるときだけ Tab で止まり、押すと欄のフォーカスを奪わずに語を消す", async () => {
    renderScreen()
    const input = typedElement(
      await screen.findByRole("combobox", { name: "記憶を探す" }),
      HTMLInputElement,
      "記憶を探す欄",
    )
    const clear = screen.getByRole("button", { name: "語を消す" })
    expect(clear.getAttribute("tabindex")).toBe("-1")

    fireEvent.change(input, { target: { value: "ベータ" } })
    expect(clear.getAttribute("tabindex")).toBe("0")
    // false は preventDefault されたことを表す。欄のフォーカスが移らない。
    expect(fireEvent.mouseDown(clear)).toBe(false)
    fireEvent.click(clear)

    expect(input.value).toBe("")
    expect(clear.getAttribute("tabindex")).toBe("-1")
  })
})
