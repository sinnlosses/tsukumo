// 切り替え画面のテストが共有する下ごしらえ（架空の一覧・手続きの応答・描画・一覧の引き方）。

import { QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach } from "vitest"

import { ScreenNav } from "../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import { useSessionSwitcherRequest } from "../../src/browser/stores/session-switcher-request.ts"
import type { SessionChoice } from "../../src/shared/session/session-choice.ts"
import { INITIAL_SESSION_STATE, type SessionState } from "../../src/shared/session/session-state.ts"
import { setPageUrl } from "../dom-setup.ts"
import { checkedSessionId } from "../fixture/session-id.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "./nav-drawer-slot.tsx"
import { stubPhoneWidth } from "./phone-width.ts"
import { createTestQueryClient } from "./query-client.tsx"
import {
  rpcOutput,
  stubRpcFetch,
  type RpcCall,
  type RpcFetchStub,
  type RpcStubReply,
} from "./rpc-fetch-stub.ts"
import { type CommandSpy, putSession } from "./session-store.ts"

export const HOUR_MS = 3_600_000
export const DAY_MS = 24 * HOUR_MS

let fetchStub: RpcFetchStub | undefined = undefined

/** ファイルの最上位で呼ぶ。 */
export function useSessionSwitcherHarness(width: "phone" | "wide"): void {
  beforeEach(() => {
    stubPhoneWidth(width === "phone")
  })

  afterEach(() => {
    fetchStub?.restore()
    fetchStub = undefined
    setPageUrl("http://127.0.0.1/")
  })
}

export function session(
  sessionId: string,
  heading: string,
  ageMs: number,
  over: Partial<SessionChoice> = {},
): SessionChoice {
  const lastModified = Temporal.Now.instant().epochMilliseconds - ageMs
  return {
    markNumber: 1,
    sessionId: checkedSessionId(sessionId),
    lastModified,
    startedAt: lastModified - HOUR_MS,
    heading,
    worktree: "fictional-tree",
    inCurrentWorktree: true,
    ...over,
  }
}

/** 先頭がいま出しているセッション。 */
export const SESSIONS = [
  session("fa000000-0000", "架空のいまの作業", 0),
  session("7b000000-0000", "架空の昨日の作業 課題101", DAY_MS),
  session("c3000000-0000", "架空の古い作業", 5 * DAY_MS),
] as const

const DEFAULT_ANSWERS = {
  "repository/projectName": rpcOutput("fictional-project"),
  "sessionClaim/occupied": rpcOutput([]),
  "sessionReport/list": rpcOutput({ kind: "unreadable" }),
  "sessionDigest/read": rpcOutput({
    kind: "known",
    requestCount: 4,
    summary: "架空の要約の一段落目。",
    remaining: "架空の残り。",
    lastLine: "架空の締めのセリフ",
  }),
} satisfies Readonly<Record<string, RpcStubReply>>

type Answer = RpcStubReply | ((call: RpcCall) => RpcStubReply)

export function renderNav(
  state: Partial<SessionState>,
  given: {
    readonly spy?: CommandSpy
    /** 手続きの名前から応答への表。書かなかった手続きは既定の応答を返す。 */
    readonly answers?: Readonly<Record<string, Answer>>
  } = {},
): void {
  setPageUrl("http://127.0.0.1:7327/")
  const answers: Readonly<Record<string, Answer>> = { ...DEFAULT_ANSWERS, ...given.answers }
  fetchStub = stubRpcFetch((call) => {
    const answer = answers[call.procedure] ?? { kind: "pending" }
    return typeof answer === "function" ? answer(call) : answer
  })
  putSession(
    {
      ...INITIAL_SESSION_STATE,
      session: { kind: "identified", sessionId: checkedSessionId("fa000000-0000") },
      sessions: SESSIONS,
      ...state,
    },
    given.spy ?? (() => {}),
  )
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />
    </QueryClientProvider>,
  )
}

/** ここまでに呼ばれた手続きのうち、名前が `procedure` のもの。 */
export function callsOf(procedure: string): readonly RpcCall[] {
  return fetchStub?.calls().filter((call) => call.procedure === procedure) ?? []
}

export function switcherOpen(): boolean {
  return (
    screen.queryByRole("dialog", { name: "セッションを切り替える" })?.hasAttribute("open") === true
  )
}

export function openSwitcher(chosen?: string): void {
  act(() => {
    useSessionSwitcherRequest
      .getState()
      .openSwitcher(
        Temporal.Now.instant().epochMilliseconds,
        undefined,
        chosen === undefined ? undefined : checkedSessionId(chosen),
      )
  })
}

export function searchBox(): HTMLElement {
  return screen.getByRole("combobox", { name: "セッションを探す" })
}

export function pressInSearch(key: string): void {
  fireEvent.keyDown(searchBox(), { key })
}

export function sessionList(): HTMLElement {
  return screen.getByRole("grid", { name: "セッション" })
}

export function sessionRow(name: RegExp): HTMLElement {
  return within(sessionList()).getByRole("row", { name })
}

export function findSessionRow(name: RegExp): Promise<HTMLElement> {
  return within(sessionList()).findByRole("row", { name })
}

/** 押すと行を選ぶ、行の本文。隣のセルはピン。 */
export function rowBody(row: HTMLElement): HTMLElement {
  const [body] = within(row).getAllByRole("gridcell")
  if (body === undefined) {
    throw new Error("行の本文が無い")
  }
  return body
}

export function rowTexts(): readonly string[] {
  return within(sessionList())
    .getAllByRole("row")
    .map((row) => row.textContent ?? "")
}

export function groupLabels(): readonly (string | null)[] {
  return within(sessionList())
    .getAllByRole("rowgroup")
    .map((group) => group.getAttribute("aria-label"))
}

/** 選んでいる行の字。無ければ空。 */
export function selectedRowText(): string {
  return (
    within(sessionList())
      .getAllByRole("row")
      .find((row) => row.getAttribute("aria-selected") === "true")?.textContent ?? ""
  )
}
