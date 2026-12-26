// セッションのサイドバーを、サーバに繋がずに描いて行を操作する口。

import { act, render, screen, within } from "@testing-library/react"

import { SessionSidebar } from "../../src/browser/components/frame/session-sidebar/session-sidebar.tsx"
import { useSessionOverview } from "../../src/browser/stores/session-overview.ts"
import { useSessionSidebar } from "../../src/browser/stores/session-sidebar.ts"
import { useSession } from "../../src/browser/stores/session.ts"
import type { SessionOverview } from "../../src/shared/session/session-overview.ts"
import type { SessionSlot } from "../../src/shared/session/session-slot.ts"
import { fakeSessionOverview } from "../fixture/session-overview.ts"
import { checkedSessionSlot } from "../fixture/session-slot.ts"

/** サイドバーを会話の画面と並べて出す幅。 */
const BESIDE_WIDTH = 1440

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
}

/** 一覧が届いて1件目を描いている画面。`reply` は送ったコマンドの結果。 */
export function renderSessionSidebar(
  overviews: readonly SessionOverview[],
  {
    viewportWidth = BESIDE_WIDTH,
    reply = () => Promise.resolve(undefined),
  }: { readonly viewportWidth?: number; readonly reply?: () => Promise<unknown> } = {},
): RenderedSidebar {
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
    useSessionSidebar.getState().follow({ overviewsArrived: true, viewportWidth })
  })
  render(<SessionSidebar />)
  return { selected, sent }
}

/** 会話の画面が `slot` の件へ描き替わる。 */
export function drawSlot(slot: number): void {
  act(() => {
    useSessionOverview.getState().showSlot(checkedSessionSlot(slot))
  })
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
