import { QueryClientProvider } from "@tanstack/react-query"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeAll, describe, expect, it } from "vitest"

import { Conversation } from "../../../../../src/browser/components/page/conversation/conversation.tsx"
import { loadMarkdown } from "../../../../../src/browser/features/report/markdown.tsx"
import type { StampedPendingAsk } from "../../../../../src/shared/session-driver/pending-ask.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { question, questionPending } from "../../../../fixture/inquiry-pending.ts"
import { stubMediaQuery } from "../../../phone-width.ts"
import { createTestQueryClient } from "../../../query-client.tsx"
import { putSession } from "../../../session-store.ts"

beforeAll(async () => {
  await loadMarkdown()
})

const PENDING = [questionPending([question()])]

type Situation = {
  readonly phone: boolean
  readonly chatMode: boolean
  readonly pending: readonly StampedPendingAsk[]
}

function renderConversation(situation: Situation): ReturnType<typeof stubMediaQuery> {
  const media = stubMediaQuery(situation.phone)
  putSession({ ...INITIAL_SESSION_STATE, chatMode: situation.chatMode, pending: situation.pending })
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <Conversation />
    </QueryClientProvider>,
  )
  return media
}

/** 器に印が立っているかと、答え待ちのカードが描かれているか。 */
function shown(): { readonly marked: boolean; readonly card: boolean } {
  return {
    marked:
      screen.getByRole("main", { name: "メインビュー" }).closest('[data-inquiry-shown="true"]') !==
      null,
    card: screen.queryByRole("region", { name: "答え待ち" }) !== null,
  }
}

describe("Conversation（答え待ちのカードと器の印）", () => {
  it.each([
    ["仕事・狭い画面・答え待ちあり", { phone: true, chatMode: false, pending: PENDING }, true],
    ["広い画面", { phone: false, chatMode: false, pending: PENDING }, false],
    ["答え待ち無し", { phone: true, chatMode: false, pending: [] }, false],
    ["雑談モード", { phone: true, chatMode: true, pending: PENDING }, false],
  ] satisfies ReadonlyArray<readonly [string, Situation, boolean]>)(
    "%s: 器の印とカードの有無がそろう",
    (_, situation, expected) => {
      renderConversation(situation)

      expect(shown()).toEqual({ marked: expected, card: expected })
    },
  )

  it("狭い画面から広い画面へ替えると印とカードがそろって消え、狭い画面へ戻すとそろって出る", () => {
    const media = renderConversation({ phone: true, chatMode: false, pending: PENDING })

    act(() => {
      media.change(false)
    })
    expect(shown()).toEqual({ marked: false, card: false })

    act(() => {
      media.change(true)
    })
    expect(shown()).toEqual({ marked: true, card: true })
  })
})

describe("Conversation（入力欄の枠の外へ持ってきたもの）", () => {
  const IN_HAND = {
    files: { types: ["Files"], files: [new File(["架空の画像"], "fictional.png")] },
    text: { types: ["text/plain"], files: [] },
  }

  it.each([
    ["ファイルの dragover", fireEvent.dragOver, IN_HAND.files, false],
    ["ファイルの drop", fireEvent.drop, IN_HAND.files, false],
    ["字の drop", fireEvent.drop, IN_HAND.text, true],
  ] as const)(
    "%s: 既定の動作（ファイルを開いて画面を離れる）を止めるのはファイルだけ",
    (_, fire, dataTransfer, kept) => {
      renderConversation({ phone: false, chatMode: false, pending: [] })

      expect(fire(document.body, { dataTransfer })).toBe(kept)
    },
  )
})
