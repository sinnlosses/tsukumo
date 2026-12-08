import { fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { AutoMemorySection } from "../../../../src/browser/components/frame/sidebar/components/auto-memory-section.tsx"
import { TaskSection } from "../../../../src/browser/components/frame/sidebar/components/task-section.tsx"
import { RequestedSideSheet } from "../../../../src/browser/components/page/conversation/components/requested-task-board/requested-task-board.tsx"
import { loadTaskBody } from "../../../../src/browser/features/task-board/deferred-task-body.tsx"
import type {
  AutoMemoryEntry,
  AutoMemoryReport,
} from "../../../../src/shared/auto-memory/auto-memory.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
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

function entry(fileName: string, overrides: Partial<AutoMemoryEntry> = {}): AutoMemoryEntry {
  return {
    fileName,
    title: fileName,
    type: { kind: "known", value: "feedback" },
    updatedAtEpochMilliseconds: 0,
    indexed: true,
    body: "架空の本文",
    ...overrides,
  }
}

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
    const fold = await screen.findByRole("button", { name: /索引に無いファイル/ })
    expect(screen.queryByRole("button", { name: /架空の覚え書き/ })).toBeNull()

    fireEvent.click(fold)
    fireEvent.click(screen.getByRole("button", { name: /架空の覚え書き/ }))
    expect(sheetTitle()).toBe("架空の覚え書き")
    fireEvent.click(fold)

    expect(sheetTitle()).toBeUndefined()
  })
})
