import { fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { AutoMemorySection } from "../../../../src/browser/components/frame/sidebar/components/auto-memory-section.tsx"
import { TaskSection } from "../../../../src/browser/components/frame/sidebar/components/task-section.tsx"
import { RequestedSideSheet } from "../../../../src/browser/components/page/conversation/components/requested-task-board/requested-task-board.tsx"
import { AUTO_MEMORY_SHEET_DOM_ID } from "../../../../src/browser/features/auto-memory/domain/auto-memory-row-dom-id.ts"
import { loadTaskBody } from "../../../../src/browser/features/task-board/deferred-task-body.tsx"
import { tabbableIn } from "../../../../src/browser/utils/tab-order.ts"
import type {
  AutoMemoryEntry,
  AutoMemoryReport,
} from "../../../../src/shared/auto-memory/auto-memory.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import { entry } from "../../../fixture/auto-memory-entry.ts"
import { fakeTaskItem, knownTaskSummary } from "../../../fixture/session-state.ts"
import { queryClientWrapper } from "../../query-client.tsx"
import { rpcError, rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../rpc-fetch-stub.ts"
import { putSession } from "../../session-store.ts"

// 記憶はすべて手で書いた架空の中身。サイドバーの区画と会話の画面のサイドシートの配置先を並べて描く。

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
    body: "関連: [架空のベータ](beta.md)",
  }),
  entry("beta.md", { title: "架空のベータ", body: "ベータの架空の本文" }),
]

function ready(entries: readonly AutoMemoryEntry[]): AutoMemoryReport {
  return { kind: "ready", directory: "/架空/memory", entries }
}

function renderScreen(report: AutoMemoryReport): void {
  fetchStub = stubRpcFetch((call) =>
    call.procedure === "autoMemory/read" ? rpcOutput(report) : rpcError(500),
  )
  putSession({
    ...INITIAL_SESSION_STATE,
    tasks: knownTaskSummary([fakeTaskItem("X-001", { summary: "架空の課題" })]),
  })
  render(
    <>
      <TaskSection />
      <AutoMemorySection />
      <RequestedSideSheet listModeAvailable={false} />
    </>,
    { wrapper: queryClientWrapper() },
  )
}

/** 開いているサイドシートの `aria-labelledby` が指す題。閉じていれば無い。 */
function sheetTitle(): string | undefined {
  const id = document.querySelector("aside[aria-labelledby]")?.getAttribute("aria-labelledby")
  return id === undefined || id === null
    ? undefined
    : (document.getElementById(id)?.textContent ?? undefined)
}

describe("記憶の面", () => {
  it("記憶の行を押すとサイドシートに本文とパスが開き、タスクの面とは同時に開かない", async () => {
    renderScreen(ready(ENTRIES))
    fireEvent.click(screen.getByRole("button", { name: /架空の課題/ }))
    expect(sheetTitle()).toContain("架空の課題")

    fireEvent.click(await screen.findByRole("button", { name: /架空のアルファ/ }))

    expect(document.querySelectorAll("aside[aria-labelledby]")).toHaveLength(1)
    expect(sheetTitle()).toBe("架空のアルファ")
    const sheet = within(screen.getByRole("region", { name: "架空のアルファ の本文" }))
    expect(sheet.getByText("閲覧のみ")).toBeTruthy()
    expect(sheet.getByText("架空の説明")).toBeTruthy()
    expect(sheet.getByText("/架空/memory/alpha.md")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: /架空の課題/ }))
    expect(document.querySelectorAll("aside[aria-labelledby]")).toHaveLength(1)
    expect(sheetTitle()).toContain("架空の課題")
  })

  it("行は閉じているあいだ aria-controls を持たず、開くと開いた面を指す", async () => {
    renderScreen(ready(ENTRIES))
    const row = await screen.findByRole("button", { name: /架空のアルファ/ })
    expect(row.getAttribute("aria-expanded")).toBe("false")
    expect(row.hasAttribute("aria-controls")).toBe(false)

    fireEvent.click(row)

    expect(row.getAttribute("aria-expanded")).toBe("true")
    expect(row.getAttribute("aria-controls")).toBe(AUTO_MEMORY_SHEET_DOM_ID)
    expect(document.getElementById(AUTO_MEMORY_SHEET_DOM_ID)).not.toBeNull()
  })

  it("探す欄の ↓ で選んだ行だけが aria-selected を持つ", async () => {
    renderScreen(ready(ENTRIES))
    await screen.findByRole("button", { name: /架空のアルファ/ })

    fireEvent.keyDown(screen.getByLabelText("記憶を探す"), { key: "ArrowDown" })

    expect(memoryRow("alpha.md").getAttribute("aria-selected")).toBe("true")
    expect(memoryRow("beta.md").hasAttribute("aria-selected")).toBe(false)
  })

  it("探す欄の、Safari が変換の確定で送る Enter（keyCode 229）では記憶が開かない", async () => {
    renderScreen(ready(ENTRIES))
    await screen.findByRole("button", { name: /架空のアルファ/ })
    const input = screen.getByLabelText("記憶を探す")
    fireEvent.change(input, { target: { value: "架空" } })

    fireEvent.keyDown(input, { key: "Enter", isComposing: false, keyCode: 229 })
    expect(sheetTitle()).toBeUndefined()

    fireEvent.keyDown(input, { key: "Enter" })
    expect(sheetTitle()).toBe("架空のアルファ")
  })

  it("本文の .md へのリンクでその記憶へ移り、パンくずで戻る", async () => {
    renderScreen(ready(ENTRIES))
    fireEvent.click(await screen.findByRole("button", { name: /架空のアルファ/ }))

    fireEvent.click(await screen.findByRole("link", { name: "架空のベータ" }))
    expect(sheetTitle()).toBe("架空のベータ")
    expect(screen.getByText("ベータの架空の本文")).toBeTruthy()

    fireEvent.click(screen.getByRole("button", { name: "架空のアルファ に戻る" }))
    expect(sheetTitle()).toBe("架空のアルファ")
  })

  it.each([
    [
      "読み込まれていない",
      { kind: "not-loaded" },
      "このセッションでは自動の記憶が読み込まれていない",
    ],
    ["空", { kind: "ready", directory: "/架空/memory", entries: [] }, "まだ記憶は無い"],
  ] as const)("写しが%sときは、そのことの1行を出す", async (_, report, text) => {
    renderScreen(report)

    expect(await screen.findByText(text)).toBeTruthy()
  })

  it("索引に無いファイルは畳んであり、畳みを開くと行が出て、閉じると開いていた面も閉じる", async () => {
    renderScreen(
      ready([...ENTRIES, entry("loose.md", { title: "架空の覚え書き", indexed: false })]),
    )
    const fold = await screen.findByRole("button", { name: "索引に無いファイル 1" })
    expect(screen.queryByRole("button", { name: /架空の覚え書き/ })).toBeNull()
    expect(fold.getAttribute("aria-expanded")).toBe("false")

    fireEvent.click(fold)
    expect(fold.getAttribute("aria-expanded")).toBe("true")
    fireEvent.click(screen.getByRole("button", { name: /架空の覚え書き/ }))
    expect(sheetTitle()).toBe("架空の覚え書き")
    fireEvent.click(fold)

    expect(sheetTitle()).toBeUndefined()
  })
})

describe("記憶の行の止まり場所の群", () => {
  const WITH_LOOSE = [...ENTRIES, entry("loose.md", { title: "架空の覚え書き", indexed: false })]

  it("行と畳みの口は Tab で1つだけ止まり、閉じていれば先頭、開いていれば開いている行に止まる", async () => {
    renderScreen(ready(WITH_LOOSE))
    await screen.findByRole("button", { name: /架空のアルファ/ })

    expect(memoryTabStopIds()).toEqual(["auto-memory-row-alpha.md"])

    fireEvent.click(memoryRow("beta.md"))
    leaveGroup()
    expect(memoryTabStopIds()).toEqual(["auto-memory-row-beta.md"])
  })

  it("閉じていても ↑↓ で畳みの口まで移り、畳みを開けばその行へ進み、シートは開かない", async () => {
    renderScreen(ready(WITH_LOOSE))
    await screen.findByRole("button", { name: /架空のアルファ/ })
    const fold = screen.getByRole("button", { name: /索引に無いファイル/ })

    memoryRow("alpha.md").focus()
    fireEvent.keyDown(memoryRow("alpha.md"), { key: "ArrowDown" })
    fireEvent.keyDown(memoryRow("beta.md"), { key: "ArrowDown" })
    expect(document.activeElement).toBe(fold)
    fireEvent.keyDown(fold, { key: "ArrowDown" })
    expect(document.activeElement).toBe(fold)

    fireEvent.click(fold)
    fireEvent.keyDown(fold, { key: "ArrowDown" })
    expect(document.activeElement).toBe(memoryRow("loose.md"))
    expect(memoryTabStopIds()).toEqual(["auto-memory-row-loose.md"])
    expect(sheetTitle()).toBeUndefined()
  })

  it("開いているあいだの ↑↓ は移り先の行を開き、畳みの口ではシートを替えない", async () => {
    renderScreen(ready(WITH_LOOSE))
    fireEvent.click(await screen.findByRole("button", { name: /架空のアルファ/ }))

    fireEvent.keyDown(memoryRow("alpha.md"), { key: "ArrowDown" })
    expect(sheetTitle()).toBe("架空のベータ")

    fireEvent.keyDown(memoryRow("beta.md"), { key: "ArrowDown" })
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /索引に無いファイル/ }))
    expect(sheetTitle()).toBe("架空のベータ")
  })
})

describe("記憶の面への近道", () => {
  it("開いている行の Tab は面の最初の口へ、面の最後の口の Tab は概要の次の口へ、最初の口の Shift+Tab は開いている行へ移る", async () => {
    fetchStub = stubRpcFetch((call) =>
      call.procedure === "autoMemory/read" ? rpcOutput(ready(ENTRIES)) : rpcError(500),
    )
    putSession(INITIAL_SESSION_STATE)
    render(
      <>
        <RequestedSideSheet listModeAvailable={false} />
        <AutoMemorySection />
        <button type="button">架空の使用量</button>
      </>,
      { wrapper: queryClientWrapper() },
    )
    fireEvent.click(await screen.findByRole("button", { name: /架空のアルファ/ }))

    expect(fireEvent.keyDown(memoryRow("beta.md"), { key: "Tab" })).toBe(true)
    fireEvent.keyDown(memoryRow("alpha.md"), { key: "Tab" })
    const sheet = document.querySelector("aside[aria-labelledby]")
    if (sheet === null) {
      throw new Error("記憶の面が開いているはず")
    }
    const stops = tabbableIn(sheet)
    expect(document.activeElement).toBe(stops[0])

    fireEvent.keyDown(stops.at(-1) ?? document, { key: "Tab" })
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "架空の使用量" }))

    fireEvent.keyDown(stops[0] ?? document, { key: "Tab", shiftKey: true })
    expect(document.activeElement).toBe(memoryRow("alpha.md"))
  })
})

/** 記憶の行と畳みの口のうち、Tab で止まる（tabIndex 0 の）口の id。 */
function memoryTabStopIds(): readonly string[] {
  return [...document.querySelectorAll<HTMLElement>("button[id]")]
    .filter((button) => /^auto-memory-(?:row-|unindexed-head$)/.test(button.id))
    .filter((button) => button.tabIndex === 0)
    .map((button) => button.id)
}

function memoryRow(fileName: string): HTMLElement {
  const element = document.getElementById(`auto-memory-row-${fileName}`)
  if (element === null) {
    throw new Error(`${fileName} の行が無い`)
  }
  return element
}

/** 群の外へフォーカスを出す。 */
function leaveGroup(): void {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur()
  }
}
