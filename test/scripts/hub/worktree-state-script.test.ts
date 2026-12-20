// 作業ツリーの様子の読み直しの断片を `node:vm` で評価し、描き込みと読み直しの契機を確かめる。

import { createContext, runInContext } from "node:vm"

import { describe, expect, it } from "vitest"

import { worktreeStateScript } from "../../../scripts/hub/worktree-state-script.ts"

type FakeRow = {
  readonly dataset: { readonly worktreePath: string }
  readonly label: { textContent: string; hidden: boolean }
  readonly querySelector: () => FakeRow["label"]
}

function fakeRow(path: string): FakeRow {
  const label = { textContent: "", hidden: true }
  return { dataset: { worktreePath: path }, label, querySelector: () => label }
}

function load(options: { readonly rows: readonly FakeRow[]; readonly body?: unknown }) {
  const intervals: { readonly run: () => void; readonly ms: number }[] = []
  const listeners: Record<string, () => void> = {}
  const fetched: string[] = []
  const document = {
    visibilityState: "visible",
    querySelectorAll: () => options.rows,
    addEventListener: (name: string, run: () => void) => {
      listeners[name] = run
    },
  }
  const context = createContext({
    document,
    location: { href: "http://127.0.0.1:1/room-grid" },
    URL,
    setInterval: (run: () => void, ms: number) => intervals.push({ run, ms }),
    fetch: (url: URL) => {
      fetched.push(url.pathname)
      return options.body === undefined
        ? Promise.reject(new Error("届かない"))
        : Promise.resolve({ json: () => Promise.resolve(options.body) })
    },
  })
  runInContext(worktreeStateScript("fakegridkey0000111122223333444455"), context)
  return { document, intervals, listeners, fetched }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("worktreeStateScript", () => {
  it("読めた字は行の置き場に出し、空なら隠し、返らなかった作業ツリーの置き場も隠す", async () => {
    const rows = [fakeRow("/架空/a"), fakeRow("/架空/b"), fakeRow("/架空/c")]
    load({
      rows,
      body: {
        states: [
          { path: "/架空/a", kind: "ok", text: "↑3 ↓1" },
          { path: "/架空/b", kind: "ok", text: "" },
        ],
      },
    })
    await settle()

    expect(rows.map(({ label }) => [label.textContent, label.hidden])).toEqual([
      ["↑3 ↓1", false],
      ["", true],
      ["", true],
    ])
  })

  it("読めなかった作業ツリーと、口に届かないときは「読めない」を出す", async () => {
    const unreadable = [fakeRow("/架空/a")]
    load({ rows: unreadable, body: { states: [{ path: "/架空/a", kind: "unreadable" }] } })
    const unreached = [fakeRow("/架空/a")]
    load({ rows: unreached })
    await settle()

    expect(unreadable[0]?.label.textContent).toBe("読めない")
    expect(unreached[0]?.label.textContent).toBe("読めない")
  })

  it("開いたとき読み、30 秒おきと見えるようになったときに、見えているあいだだけ読み直す", async () => {
    const page = load({ rows: [], body: { states: [] } })
    await settle()
    const [interval] = page.intervals

    expect(page.fetched).toHaveLength(1)
    expect(interval?.ms).toBe(30_000)

    interval?.run()
    await settle()
    expect(page.fetched).toHaveLength(2)

    page.document.visibilityState = "hidden"
    interval?.run()
    page.listeners["visibilitychange"]?.()
    await settle()
    expect(page.fetched).toHaveLength(2)

    page.document.visibilityState = "visible"
    page.listeners["visibilitychange"]?.()
    await settle()
    expect(page.fetched).toHaveLength(3)
  })
})
