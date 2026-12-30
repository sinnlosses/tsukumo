// セッションのサイドバーを、サーバに繋がずに描いて行を操作する口。

import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { onTestFinished } from "vitest"

import { ScreenNavSettingsGear } from "../../src/browser/components/frame/screen-nav/components/screen-nav-settings-gear.tsx"
import { SessionSidebar } from "../../src/browser/components/frame/session-sidebar/session-sidebar.tsx"
import { queryClient } from "../../src/browser/lib/query-client.ts"
import { useSessionOverview } from "../../src/browser/stores/session-overview.ts"
import { useSessionSidebar } from "../../src/browser/stores/session-sidebar.ts"
import { useSession } from "../../src/browser/stores/session.ts"
import type { SessionOverview } from "../../src/shared/session/session-overview.ts"
import type { SessionRestoration } from "../../src/shared/session/session-restoration.ts"
import type { SessionSlot } from "../../src/shared/session/session-slot.ts"
import type { WorktreeCreation } from "../../src/shared/worktree/worktree-creation.ts"
import { fakeSessionOverview, shownProgress } from "../fixture/session-overview.ts"
import { checkedSessionSlot } from "../fixture/session-slot.ts"
import { queryClientWrapper } from "./query-client.tsx"
import { type RpcCall, rpcOutput, type RpcStubReply, stubRpcFetch } from "./rpc-fetch-stub.ts"

/** サイドバーを会話の画面と並べて出す幅。 */
const BESIDE_WIDTH = 1920

type SentToSlot = {
  readonly procedure: string
  /** 宛先を明示した送りだけが持つ。 */
  readonly slot?: SessionSlot
  readonly input: unknown
}

export type RenderedSidebar = {
  /** 選んだ番号（選んだ順）。 */
  readonly selected: readonly SessionSlot[]
  readonly sent: readonly SentToSlot[]
  /** ここまでに呼んだ `/rpc` の手続き（古い順）。 */
  readonly rpcCalls: () => readonly RpcCall[]
}

/**
 * 概況が届いて1件目を描いている画面。`reply` は送ったコマンドの結果で、`rpcReply` は `/rpc` の答え。
 * `rpcReply` を渡さなければ作業ツリーの一覧は届かず、行は概況の順に並ぶ。
 */
export function renderSessionSidebar(
  overviews: readonly SessionOverview[],
  {
    viewportWidth = BESIDE_WIDTH,
    reply = () => Promise.resolve(undefined),
    rpcReply = () => ({ kind: "pending" }),
  }: {
    readonly viewportWidth?: number
    readonly reply?: () => Promise<unknown>
    readonly rpcReply?: (call: RpcCall) => RpcStubReply
  } = {},
): RenderedSidebar {
  const rpcStub = stubRpcFetch(rpcReply)
  onTestFinished(() => {
    rpcStub.restore()
    queryClient.clear()
  })
  const selected: SessionSlot[] = []
  const sent: SentToSlot[] = []
  act(() => {
    useSession.getState().attachSocket({
      selectSlot: (slot) => {
        selected.push(slot)
      },
      commandLink: {
        call: (path, input, { context }) => {
          sent.push({ procedure: path.join("."), slot: context.slot, input })
          return reply()
        },
      },
    })
    useSession.getState().setConnection("open")
    useSessionOverview.getState().putOverviews(overviews)
    useSessionOverview.getState().showSlot(checkedSessionSlot(1))
    useSessionSidebar.getState().follow({ viewportWidth })
  })
  render(<SessionSidebar renderSettingsEntry={(form) => <ScreenNavSettingsGear {...form} />} />, {
    wrapper: queryClientWrapper(queryClient),
  })
  return { selected, sent, rpcCalls: rpcStub.calls }
}

/** 概況が替わって届く。 */
export function putOverviews(overviews: readonly SessionOverview[]): void {
  act(() => {
    useSessionOverview.getState().putOverviews(overviews)
  })
}

/** 保存から戻す件が替わって届く。 */
export function putRestorations(restorations: readonly SessionRestoration[]): void {
  act(() => {
    useSessionOverview.getState().putRestorations(restorations)
  })
}

/** 会話の画面が `slot` の件へ描き替わる。 */
export function drawSlot(slot: number): void {
  act(() => {
    useSessionOverview.getState().showSlot(checkedSessionSlot(slot))
  })
}

/** 「空き n」を開いて、畳んだ作業ツリーの行を出す。 */
export async function openVacantRows(): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: /のセッションの無い作業ツリー/u }))
}

/** 上から `index` 番目（0 から）の行。 */
export function sidebarRowAt(index: number): HTMLElement {
  const row = screen.getAllByRole("listitem")[index]
  if (row === undefined) {
    throw new Error(`${String(index + 1)} 行目が無い`)
  }
  return row
}

/** 行いっぱいに敷いた押せる面。 */
export function rowSurfaceAt(index: number): HTMLElement {
  const [surface] = within(sidebarRowAt(index)).getAllByRole("button")
  if (surface === undefined) {
    throw new Error("行に押せる面が無い")
  }
  return surface
}

/** 上から `index` 番目（0 から）の行の「⋯」を開いて、`name` の項目を返す。 */
export function openedMenuItem(index: number, name: string): HTMLElement {
  const trigger = within(sidebarRowAt(index)).getByRole("button", { name: /の操作$/u })
  fireEvent.click(trigger)
  const menu = document.getElementById(trigger.getAttribute("aria-controls") ?? "")
  if (menu === null) {
    throw new Error("⋯ の一覧が無い")
  }
  return within(menu).getByRole("menuitem", { name })
}

export function openedCloseItem(index: number): HTMLElement {
  return openedMenuItem(index, "閉じる")
}

/** `name` のボタンで一覧を開いて、その一覧を返す。 */
export function openedMenu(name: string): HTMLElement {
  const trigger = screen.getByRole("button", { name })
  fireEvent.click(trigger)
  const menu = document.getElementById(trigger.getAttribute("aria-controls") ?? "")
  if (menu === null) {
    throw new Error("一覧が無い")
  }
  return menu
}

/** 本体と作業-2 のある架空のリポジトリ1つ。番号の件をその順の作業ツリーに置く。 */
export function worktreeReply(
  placements: Readonly<Record<number, string>>,
  states: () => RpcStubReply = () => rpcOutput([]),
  creations: readonly WorktreeCreation[] = [],
) {
  return ({ procedure }: RpcCall): RpcStubReply =>
    procedure === "worktree/states"
      ? states()
      : rpcOutput({
          home: "/架空",
          repositories: [
            {
              name: "架空のリポジトリ",
              path: "/架空/本体",
              worktrees: [
                { path: "/架空/本体", branch: "main", removable: false },
                { path: "/架空/作業-2", branch: "架空の枝", removable: true },
              ],
              lanesReadable: true,
              creations,
            },
          ],
          placements: Object.entries(placements).map(([slot, worktree]) => ({
            slot: Number(slot),
            worktree,
          })),
        })
}

/** `procedure` を呼んだ回数。 */
export function callCountOf(sidebar: RenderedSidebar, procedure: string): number {
  return sidebar.rpcCalls().filter((call) => call.procedure === procedure).length
}

export function completedOverview(slot: number, settledAt: number): SessionOverview {
  return fakeSessionOverview(slot, {
    status: "done",
    progress: shownProgress({ origin: { kind: "settled", startedAt: 0, settledAt } }),
    latestSpeech: "架空の締め",
  })
}

/** Bash の許可を待っている件。 */
export function permissionOverview(slot: number): SessionOverview {
  return fakeSessionOverview(slot, {
    status: "awaiting-answer",
    inquiries: [
      {
        kind: "permission",
        id: "ask-permission",
        askedAt: 0,
        toolName: "Bash",
        target: "echo 架空の確認",
      },
    ],
  })
}
