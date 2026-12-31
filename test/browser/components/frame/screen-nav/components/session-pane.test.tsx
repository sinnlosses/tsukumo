// 切り替え画面の右の欄（1件のまとめ・やり取りの並び・レポートだけの行）と、一覧の行のピン。

import { fireEvent, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import type { SessionReportListing } from "../../../../../../src/shared/session/session-report-index.ts"
import {
  checkedReportArchiveId,
  reportArchiveEntry,
} from "../../../../../fixture/report-archive.ts"
import { checkedSessionId } from "../../../../../fixture/session-id.ts"
import { rpcOutput } from "../../../../rpc-fetch-stub.ts"
import type { SentCommand } from "../../../../session-store.ts"
import {
  callsOf,
  findSessionRow,
  openSwitcher,
  pressInSearch,
  renderNav,
  rowBody,
  selectedRowText,
  sessionRow,
  switcherOpen,
  useSessionSwitcherHarness,
} from "../../../../session-switcher-harness.tsx"

useSessionSwitcherHarness("wide")

const TURNS = rpcOutput({
  kind: "known",
  turns: [
    { request: "架空の一つ目の依頼", conclusion: "架空の一つ目の結論" },
    { request: "", conclusion: "架空の二つ目の結論" },
    { request: "架空の三つ目の依頼" },
  ],
  omittedCount: 12,
})

describe("切り替え画面の右の欄の、セッションの行", () => {
  it("選んでいるセッションの要約・残り・最後のひとことが出る", async () => {
    renderNav({})
    openSwitcher()

    expect(
      (await screen.findByText("架空の要約の一段落目。")).getAttribute("data-remaining"),
    ).toBeNull()
    expect((await screen.findByText("残り：架空の残り。")).getAttribute("data-remaining")).toBe(
      "true",
    )
    expect(await screen.findByText(/架空の締めのセリフ/u)).toBeDefined()
  })

  it("進行中でも、選んだ1件だけのやり取りを要求して並べ、省いた件数を先頭に出す", async () => {
    renderNav(
      { turn: { kind: "running", startedAt: 0 } },
      { answers: { "sessionDigest/turns": TURNS } },
    )
    openSwitcher()
    await screen.findByText("架空の一つ目の結論")
    expect(callsOf("sessionDigest/turns").map((call) => call.input)).toEqual([
      { sessionId: "7b000000-0000" },
    ])

    fireEvent.click(rowBody(sessionRow(/架空の古い作業/u)))
    await screen.findByText("架空の一つ目の結論")

    expect(callsOf("sessionDigest/turns").map((call) => call.input)).toEqual([
      { sessionId: "7b000000-0000" },
      { sessionId: "c3000000-0000" },
    ])
    expect(screen.getByText("これより前の 12 件は表示していない")).toBeDefined()
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "架空の一つ目の依頼架空の一つ目の結論",
      "（文面なし）架空の二つ目の結論",
      "架空の三つ目の依頼",
    ])
    expect(
      screen.getByRole("button", { name: "C3 に切り替える" }).getAttribute("aria-disabled"),
    ).toBe("true")
  })

  it("やり取りを読めなければ、その旨を出し、まとめは残す", async () => {
    renderNav({}, { answers: { "sessionDigest/turns": rpcOutput({ kind: "unavailable" }) } })
    openSwitcher()

    expect(await screen.findByText("やり取りは読めなかった")).toBeDefined()
    expect(await screen.findByText("架空の要約の一段落目。")).toBeDefined()
  })
})

const GONE_ID = "e9000000-0000"
const NEWER = checkedReportArchiveId("2026-01-11-090000-tool-2")
const OLDER = checkedReportArchiveId("2026-01-10-090000-tool-1")

const INDEX = rpcOutput({
  kind: "listed",
  reports: [
    {
      sessionId: checkedSessionId(GONE_ID),
      standing: "unlisted",
      lastSavedAt: Temporal.Now.instant().epochMilliseconds,
      taskIds: ["T-3"],
      lastTaskName: "架空の消えた作業",
      lastReportId: NEWER,
      reportCount: 2,
    },
  ],
} satisfies SessionReportListing)

function archived(id: string, sessionId: string, conclusion: string): object {
  return {
    ...reportArchiveEntry(id, { sessionId: checkedSessionId(sessionId), conclusion }),
    kind: "readable",
  }
}

const ARCHIVE = rpcOutput({
  kind: "listed",
  rows: [
    archived(NEWER, GONE_ID, "架空の新しい結論"),
    archived("2026-01-10-120000-tool-3", "7b000000-0000", "架空の別のセッションの結論"),
    archived(OLDER, GONE_ID, "架空の古い結論"),
  ],
})

describe("切り替え画面の右の欄の、レポートだけの行", () => {
  async function pickGone(archive: ReturnType<typeof rpcOutput>): Promise<SentCommand[]> {
    const sent: SentCommand[] = []
    renderNav(
      {},
      {
        spy: (command) => sent.push(command),
        answers: { "sessionReport/list": INDEX, "reportArchive/list": archive },
      },
    )
    openSwitcher()
    fireEvent.click(rowBody(await findSessionRow(/架空の消えた作業/u)))
    await screen.findByText("会話の記録が一覧に無い")
    return sent
  }

  it("保存したレポートだけを並べ、「レポートを開く」でその1件へ移って閉じる", async () => {
    await pickGone(ARCHIVE)

    expect(await screen.findByText("架空の新しい結論")).toBeDefined()
    expect(screen.queryByText("架空の別のセッションの結論")).toBeNull()
    const [, older] = screen.getAllByRole("listitem")
    if (older === undefined) {
      throw new Error("2件目のレポートが無い")
    }
    fireEvent.click(within(older).getByRole("button", { name: /レポートを開く/u }))

    expect(window.location.hash).toBe(`#report?open=${OLDER}`)
    expect(switcherOpen()).toBe(false)
  })

  it("切り替え・題の付け直し・ピンは出ず、Enter と2回押しでも切り替えず、セッションの中身も要求しない", async () => {
    const sent = await pickGone(ARCHIVE)
    const requested = callsOf("sessionDigest/turns").length
    const row = sessionRow(/架空の消えた作業/u)

    expect(screen.queryByRole("button", { name: /に切り替える/u })).toBeNull()
    expect(screen.queryByRole("button", { name: "題を付け直す" })).toBeNull()
    expect(within(row).queryByRole("button")).toBeNull()
    pressInSearch("Enter")
    fireEvent.doubleClick(rowBody(row))

    expect(sent).toEqual([])
    expect(switcherOpen()).toBe(true)
    expect(callsOf("sessionDigest/turns")).toHaveLength(requested)
  })

  it.each([
    ["一覧を読めない", { kind: "unreadable" }, "保存したレポートの一覧は読めなかった"],
    ["該当する行が無い", { kind: "listed", rows: [] }, "保存したレポートが一覧に見つからない"],
  ])("%sときも、最後のレポートは開ける", async (_name, listing, notice) => {
    await pickGone(rpcOutput(listing))

    expect(await screen.findByText(notice)).toBeDefined()
    fireEvent.click(screen.getByRole("button", { name: "レポートを開く" }))

    expect(window.location.hash).toBe(`#report?open=${NEWER}`)
  })
})

describe("一覧の行のピン", () => {
  it("押すとピンだけを送り、選びも切り替えも動かさない。Tab で止まるのは選んだ行のピンだけ", () => {
    const sent: SentCommand[] = []
    renderNav({}, { spy: (command) => sent.push(command) })
    openSwitcher()
    const pin = within(sessionRow(/架空の古い作業/u)).getByRole("button", {
      name: "ピン留めする",
    })
    const selected = selectedRowText()

    fireEvent.click(pin)
    fireEvent.doubleClick(pin)

    expect(sent).toEqual([
      { procedure: "session.setSessionPin", sessionId: "c3000000-0000", pinned: true },
    ])
    expect(selectedRowText()).toBe(selected)
    expect(
      screen
        .getAllByRole("button", { name: "ピン留めする" })
        .map((button) => button.getAttribute("tabindex")),
    ).toEqual(["-1", "0", "-1"])
  })
})
