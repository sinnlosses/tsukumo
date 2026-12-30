import { ORPCError } from "@orpc/client"
import { act, fireEvent, waitFor, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useComposerFocus } from "../../../../../../src/browser/stores/composer-focus.ts"
import { useInquiryJump } from "../../../../../../src/browser/stores/inquiry-jump.ts"
import { useSession } from "../../../../../../src/browser/stores/session.ts"
import { FRAME_ERROR_REASON } from "../../../../../../src/shared/frame-error-reason.ts"
import type {
  SessionOverview,
  SessionOverviewInquiry,
} from "../../../../../../src/shared/session/session-overview.ts"
import { fakeSessionOverview } from "../../../../../fixture/session-overview.ts"
import {
  drawSlot,
  permissionOverview,
  renderSessionSidebar,
  rowSurfaceAt,
  sidebarRowAt,
} from "../../../../session-sidebar-harness.tsx"

type OverviewQuestion = Extract<
  SessionOverviewInquiry,
  { readonly kind: "question" }
>["questions"][number]

/** 2件目に置く、質問の答え待ち。書かない欄は、行の中で答えられる単一選択の問いにする。 */
function questionOverview(
  questions: readonly Partial<OverviewQuestion>[],
  latestSpeech?: string,
): SessionOverview {
  return fakeSessionOverview(2, {
    status: "awaiting-answer",
    latestSpeech,
    inquiries: [
      {
        kind: "question",
        id: "ask-question",
        askedAt: 0,
        questions: questions.map((question) => ({
          text: "架空の問い",
          multiSelect: false,
          optionLabels: ["A案", "B案"],
          hasIrreversibleOption: false,
          ...question,
        })),
      },
    ],
  })
}

const secondRow = () => within(sidebarRowAt(1))

function pressInSecondRow(name: string): void {
  fireEvent.click(secondRow().getByRole("button", { name }))
}

describe("選んでいない行の許可の要求", () => {
  it("答えると、その件を選ばずに番号を宛先にして送り、描き替わるまで押せない", async () => {
    const { selected, sent } = renderSessionSidebar([fakeSessionOverview(1), permissionOverview(2)])
    expect(sidebarRowAt(1).textContent).toContain("echo 架空の確認")

    await act(async () => {
      pressInSecondRow("許可")
      await Promise.resolve()
    })
    pressInSecondRow("拒否")

    expect(sent).toEqual([
      {
        procedure: "session.answer",
        slot: 2,
        input: { id: "ask-permission", answer: { kind: "allow" } },
      },
    ])
    expect(selected).toEqual([])
  })

  it("ポインタで押してもフォーカスを取らず、キーで答えたときだけ行へフォーカスを戻す", async () => {
    renderSessionSidebar([fakeSessionOverview(1), permissionOverview(2)])
    const allow = secondRow().getByRole("button", { name: "許可" })
    expect(fireEvent.mouseDown(allow)).toBe(false)

    allow.focus()
    await act(async () => {
      fireEvent.click(allow)
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(document.activeElement).toBe(rowSurfaceAt(1))
    })
  })

  it("選んだ件の行には、問いも答えのボタンも出さない", () => {
    renderSessionSidebar([permissionOverview(1), fakeSessionOverview(2)])

    expect(sidebarRowAt(0).textContent).toContain("答え待ち")
    expect(sidebarRowAt(0).textContent).not.toContain("echo 架空の確認")
    expect(within(sidebarRowAt(0)).queryByRole("button", { name: "許可" })).toBeNull()
  })

  it("断られたら理由を行に出し、もう一度答えられる", async () => {
    const reason = FRAME_ERROR_REASON.unresolvedAnswer
    const { sent } = renderSessionSidebar([fakeSessionOverview(1), permissionOverview(2)], {
      reply: () => Promise.reject(new ORPCError("REFUSED", { data: { reason } })),
    })

    pressInSecondRow("許可")
    await waitFor(() => {
      expect(sidebarRowAt(1).textContent).toContain(reason)
    })
    pressInSecondRow("拒否")

    expect(sent).toHaveLength(2)
  })

  it("サーバと切れているあいだは答えを送らない", () => {
    const { sent } = renderSessionSidebar([fakeSessionOverview(1), permissionOverview(2)])
    act(() => {
      useSession.getState().setConnection("closed")
    })

    pressInSecondRow("許可")

    expect(secondRow().getByRole("button", { name: "許可" }).getAttribute("aria-disabled")).toBe(
      "true",
    )
    expect(sent).toEqual([])
  })
})

describe("選んでいない行の質問", () => {
  it("単一選択の問いが2つあれば1問ずつ進め、戻って選び直せて、最後に全問を1回で送る", () => {
    const { sent } = renderSessionSidebar([
      fakeSessionOverview(1),
      questionOverview([
        { text: "1つ目の架空の問い" },
        { text: "2つ目の架空の問い", optionLabels: ["C案", "D案"] },
      ]),
    ])

    pressInSecondRow("A案")
    expect(sidebarRowAt(1).textContent).toContain("2つ目の架空の問い")
    pressInSecondRow("戻る")
    pressInSecondRow("B案")
    pressInSecondRow("C案")

    expect(sent).toEqual([
      {
        procedure: "session.answer",
        slot: 2,
        input: {
          id: "ask-question",
          answer: {
            kind: "answers",
            answers: [
              { kind: "chosen", labels: ["B案"] },
              { kind: "chosen", labels: ["C案"] },
            ],
          },
        },
      },
    ])
  })

  it("セリフがあるあいだは畳み、開くとセリフの代わりに問いを出す", () => {
    renderSessionSidebar([fakeSessionOverview(1), questionOverview([{}], "架空のセリフ")])
    expect(sidebarRowAt(1).textContent).toContain("架空のセリフ")
    expect(secondRow().queryByRole("button", { name: "A案" })).toBeNull()

    pressInSecondRow("質問を見る")

    expect(sidebarRowAt(1).textContent).toContain("架空の問い")
    expect(sidebarRowAt(1).textContent).not.toContain("架空のセリフ")
    expect(secondRow().getByRole("button", { name: "A案" })).toBeTruthy()
  })

  it("行で答えられない質問は選択肢を出さず、「開いて答える」でその件を選び、お伺いのカードへフォーカスを移す", () => {
    const { selected } = renderSessionSidebar([
      fakeSessionOverview(1),
      questionOverview([{ hasIrreversibleOption: true }]),
    ])
    expect(sidebarRowAt(1).textContent).toContain("架空の問い")
    expect(secondRow().queryByRole("button", { name: "A案" })).toBeNull()

    pressInSecondRow("開いて答える")
    drawSlot(2)

    expect(selected).toEqual([2])
    expect(useInquiryJump.getState().jump).toEqual({ signal: 1, focus: true })
    expect(useComposerFocus.getState().signal).toBe(0)
  })
})

describe("選んでいない行の失敗", () => {
  it("止まった理由を出し、「開く」でその件を選んで入力欄へフォーカスを移す", () => {
    const { selected } = renderSessionSidebar([
      fakeSessionOverview(1),
      fakeSessionOverview(2, { status: "failed", failure: { kind: "max-turns" } }),
    ])

    expect(sidebarRowAt(1).textContent).toContain("往復の上限に当たった")

    fireEvent.click(secondRow().getByRole("button", { name: /を開く$/u }))
    drawSlot(2)

    expect(selected).toEqual([2])
    expect(useComposerFocus.getState().signal).toBe(1)
  })
})
