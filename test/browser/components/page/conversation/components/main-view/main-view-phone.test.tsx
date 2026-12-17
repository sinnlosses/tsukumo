import { act, cleanup, fireEvent, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { LATEST_VIEWED_SPEECH } from "../../../../../../../src/browser/components/page/conversation/domain/pinned-speech.ts"
import { useViewedSpeech } from "../../../../../../../src/browser/components/page/conversation/stores/viewed-speech.ts"
import { useWorkStripSteps } from "../../../../../../../src/browser/components/page/conversation/stores/work-strip-step-list.ts"
import { loadMarkdown } from "../../../../../../../src/browser/features/report/markdown.tsx"
import { useSession } from "../../../../../../../src/browser/stores/session.ts"
import type { StampedPendingAsk } from "../../../../../../../src/shared/session-driver/pending-ask.ts"
import { renderMainView, stepTurn } from "../../../../../../fixture/main-view.tsx"
import {
  detailRecord,
  finishedToolStatus,
  reportRecord,
  requestRecord,
  speechRecord,
  toolRecord,
  workPlanRecord,
} from "../../../../../../fixture/session-record.ts"
import { typedElement } from "../../../../../../typed-element.ts"
import { stubMediaQuery, stubPhoneWidth } from "../../../../../phone-width.ts"
import { putState } from "../../../../../session-store.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  // 過去のターンを選ぶと hash に乗る（`useTurnSelection`）ので、次のテストへ持ち越さない。
  window.location.hash = ""
})

describe("MainView（狭い画面の依頼）", () => {
  it("依頼は流れの先頭の組に1回だけ出る", () => {
    stubPhoneWidth(true)

    renderMainView(
      [
        requestRecord({ text: "架空の依頼", turnId: 0 }),
        speechRecord({ text: "架空の一言目" }),
        reportRecord("架空の中間レポート"),
        toolRecord({
          toolUseId: "fake-write",
          name: "Write",
          input: { file_path: "src/a.ts" },
          status: finishedToolStatus(),
        }),
      ],
      { kind: "running", startedAt: 0 },
    )

    const requests = screen.getAllByRole("heading", { level: 2, name: "依頼" })
    expect(requests).toHaveLength(1)
    const firstGroup = document.querySelector("[data-stream-group]")
    expect(firstGroup?.getAttribute("data-stream-group")).toBe("user")
    expect(firstGroup?.contains(requests[0] ?? null)).toBe(true)
  })
})

describe("MainView（狭い画面のいまの行）", () => {
  const RUNNING_RECORDS = [
    requestRecord({ text: "架空の依頼", turnId: 0 }),
    workPlanRecord({ phases: ["架空のフェーズA", "架空のフェーズB"], current: 0 }),
    speechRecord({ text: "架空の一言目" }),
  ]
  const RUNNING_TURN = { kind: "running", startedAt: 0 } as const

  function nowLine(): HTMLElement | null {
    return screen.queryByRole("region", { name: "いまの手順" })
  }

  it.each([
    ["広い", false],
    ["狭い", true],
  ] as const)("%s画面の作業中、いまの行を出すのは狭いときだけ", (_name, narrow) => {
    stubPhoneWidth(narrow)

    renderMainView(RUNNING_RECORDS, RUNNING_TURN)

    expect(nowLine() !== null).toBe(narrow)
  })

  it("狭い画面のいまの行は流れの後ろに置き、「いまのフェーズ」の見出しは出さない", () => {
    stubPhoneWidth(true)

    renderMainView(RUNNING_RECORDS, RUNNING_TURN)

    const line = typedElement(nowLine(), HTMLElement, "いまの行")
    const groups = [...document.querySelectorAll("[data-stream-group]")]
    expect(groups.length).toBeGreaterThan(0)
    expect(
      groups.every(
        (group) => (group.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      ),
    ).toBe(true)
    expect(line.textContent).toBe("考えている")
    expect(screen.queryByRole("heading", { name: /^いまのフェーズ/u })).toBeNull()
  })

  it("過去のやり取りを見ているあいだは出さない", () => {
    stubPhoneWidth(true)

    renderMainView(
      [
        requestRecord({ text: "1つ目", turnId: 0 }),
        detailRecord("1つ目のレポート"),
        ...RUNNING_RECORDS.map((record) =>
          record.kind === "request" ? requestRecord({ text: "2つ目", turnId: 1 }) : record,
        ),
      ],
      RUNNING_TURN,
    )
    expect(nowLine()).not.toBeNull()

    stepTurn("[")

    expect(nowLine()).toBeNull()
  })
})

describe("MainView（狭い画面のお伺い）", () => {
  const PERMISSION_PENDING = {
    kind: "permission",
    id: "ask-perm",
    toolName: "Bash",
    input: { command: "echo 架空" },
    askedAt: 0,
  } satisfies StampedPendingAsk

  it.each([
    ["広い", false],
    ["狭い", true],
  ] as const)("%s画面で答え待ちがあるとき、本文に札を描くのは広いときだけ", (_name, narrow) => {
    stubPhoneWidth(narrow)

    renderMainView(
      [requestRecord({ text: "架空の依頼", turnId: 0 }), speechRecord({ text: "架空の一言目" })],
      { kind: "running", startedAt: 0 },
      [PERMISSION_PENDING],
    )

    expect(screen.queryByRole("region", { name: "お伺い" }) === null).toBe(narrow)
  })
})

describe("MainView（狭い画面の声の1件）", () => {
  const RUNNING_TURN = { kind: "running", startedAt: 0 } as const
  const THREE_SPEECHES = [
    requestRecord({ text: "架空の依頼", turnId: 0 }),
    speechRecord({ text: "架空の一言目" }),
    speechRecord({ text: "架空の二言目" }),
    speechRecord({ text: "架空の三言目" }),
  ]

  beforeEach(() => {
    stubPhoneWidth(true)
    useViewedSpeech.setState({ viewed: LATEST_VIEWED_SPEECH })
  })

  function bubble(): HTMLButtonElement | null {
    return document.querySelector<HTMLButtonElement>(".phone-balloon-bubble")
  }

  function bubbleTime(): string | undefined {
    return bubble()?.parentElement?.querySelector("time")?.textContent
  }

  function streamRow(text: string): HTMLElement | undefined {
    return [
      ...document.querySelectorAll<HTMLElement>('[data-main-view] [data-speaker="character"]'),
    ].find((row) => row.textContent.includes(text))
  }

  function textCount(text: string): number {
    return document.body.textContent.split(text).length - 1
  }

  it("直近のセリフ1件だけが吹き出しに出て流れの行には無く、それより前のセリフは流れの行に残る", () => {
    renderMainView(THREE_SPEECHES, RUNNING_TURN)

    expect(bubble()?.textContent).toBe("架空の三言目")
    expect(textCount("架空の三言目")).toBe(1)
    expect(streamRow("架空の三言目")).toBeUndefined()
    expect(streamRow("架空の一言目")).toBeDefined()
    expect(streamRow("架空の二言目")).toBeDefined()
    expect(document.querySelector("[data-voice-slot]")?.childElementCount).toBe(0)
  })

  it("次のセリフが届くと、吹き出しにあった1件は流れの記録の位置へ戻る", () => {
    renderMainView(THREE_SPEECHES, RUNNING_TURN)

    act(() => {
      putState({
        ...useSession.getState().state,
        records: [...THREE_SPEECHES, speechRecord({ text: "架空の四言目" })],
      })
    })

    expect(bubble()?.textContent).toBe("架空の四言目")
    const texts = ["架空の一言目", "架空の二言目", "架空の三言目", "架空の四言目"]
    const rows = [
      ...document.querySelectorAll<HTMLElement>('[data-main-view] [data-speaker="character"]'),
    ]
    expect(rows.map((row) => texts.find((text) => row.textContent.includes(text)))).toEqual([
      "架空の一言目",
      "架空の二言目",
      "架空の三言目",
    ])
  })

  it("吹き出しの下の時刻は、分かるときだけ出す", () => {
    renderMainView(THREE_SPEECHES, RUNNING_TURN)
    expect(bubbleTime()).toMatch(/^\d{2}:\d{2}$/u)

    cleanup()
    renderMainView(
      [...THREE_SPEECHES, speechRecord({ text: "架空の四言目", time: { kind: "restored" } })],
      RUNNING_TURN,
    )
    expect(bubble()?.textContent).toBe("架空の四言目")
    expect(bubbleTime()).toBeUndefined()
  })

  it("過去のやり取りを見ているあいだは吹き出しを出さずセリフを全部流れに出し、最新へ戻ると吹き出しに戻る", () => {
    renderMainView(
      [
        requestRecord({ text: "1つ目", turnId: 0 }),
        speechRecord({ text: "架空の過去の一言" }),
        speechRecord({ text: "架空の過去の締め" }),
        requestRecord({ text: "2つ目", turnId: 1 }),
        speechRecord({ text: "架空の最新の一言" }),
      ],
      RUNNING_TURN,
    )
    expect(bubble()?.textContent).toBe("架空の最新の一言")

    stepTurn("[")

    expect(bubble()).toBeNull()
    expect(streamRow("架空の過去の一言")).toBeDefined()
    expect(streamRow("架空の過去の締め")).toBeDefined()

    stepTurn("]")

    expect(bubble()?.textContent).toBe("架空の最新の一言")
  })

  it("送った直後から最初のセリフまでは吹き出しを出さない", () => {
    renderMainView([requestRecord({ text: "架空の依頼", turnId: 0 })], RUNNING_TURN)

    expect(bubble()).toBeNull()

    act(() => {
      putState({
        ...useSession.getState().state,
        records: [
          requestRecord({ text: "架空の依頼", turnId: 0 }),
          speechRecord({ text: "架空の着手" }),
        ],
      })
    })

    expect(bubble()?.textContent).toBe("架空の着手")
  })

  it("吹き出しを押すと帯の行と同じく、流れの別の行を留めていればそれを留め、もう一度で最新へ戻る", () => {
    renderMainView(THREE_SPEECHES, RUNNING_TURN)
    expect(bubble()?.getAttribute("aria-pressed")).toBe("false")

    act(() => {
      fireEvent.click(typedElement(streamRow("架空の一言目"), HTMLElement, "流れの行"))
    })
    expect(streamRow("架空の一言目")?.getAttribute("aria-pressed")).toBe("true")

    act(() => {
      fireEvent.click(typedElement(bubble(), HTMLButtonElement, "吹き出し"))
    })
    expect(bubble()?.getAttribute("aria-pressed")).toBe("true")
    expect(streamRow("架空の一言目")?.getAttribute("aria-pressed")).toBe("false")

    act(() => {
      fireEvent.click(typedElement(bubble(), HTMLButtonElement, "吹き出し"))
    })
    expect(bubble()?.getAttribute("aria-pressed")).toBe("false")
    expect(streamRow("架空の一言目")?.getAttribute("aria-pressed")).toBe("false")
  })

  it("吹き出しを押すと開いた印が付き、もう一度で外れ、次の声の1件では外れている", () => {
    renderMainView(THREE_SPEECHES, RUNNING_TURN)
    expect(bubble()?.hasAttribute("data-phone-open")).toBe(false)

    act(() => {
      fireEvent.click(typedElement(bubble(), HTMLButtonElement, "吹き出し"))
    })
    expect(bubble()?.hasAttribute("data-phone-open")).toBe(true)

    act(() => {
      fireEvent.click(typedElement(bubble(), HTMLButtonElement, "吹き出し"))
    })
    expect(bubble()?.hasAttribute("data-phone-open")).toBe(false)

    act(() => {
      fireEvent.click(typedElement(bubble(), HTMLButtonElement, "吹き出し"))
    })
    expect(bubble()?.hasAttribute("data-phone-open")).toBe(true)

    act(() => {
      putState({
        ...useSession.getState().state,
        records: [...THREE_SPEECHES, speechRecord({ text: "架空の四言目" })],
      })
    })
    expect(bubble()?.textContent).toBe("架空の四言目")
    expect(bubble()?.hasAttribute("data-phone-open")).toBe(false)
  })
})

describe("MainView（狭い画面の境をまたいだときの手順）", () => {
  afterEach(() => {
    useWorkStripSteps.setState(useWorkStripSteps.getInitialState(), true)
  })

  it("広い画面で開いた「手順」は、狭めて広げ戻すと閉じている", () => {
    const media = stubMediaQuery(false)
    renderMainView(
      [
        requestRecord({ text: "架空の依頼", turnId: 0 }),
        workPlanRecord({ phases: ["架空のフェーズA", "架空のフェーズB"], current: 0 }),
        toolRecord({ name: "Bash", input: { command: "架空のコマンド" } }),
      ],
      { kind: "running", startedAt: 0 },
    )
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "手順" }))
    })
    expect(screen.queryByRole("region", { name: "依頼の手順" })).not.toBeNull()

    act(() => {
      media.change(true)
    })
    act(() => {
      media.change(false)
    })

    expect(screen.queryByRole("region", { name: "依頼の手順" })).toBeNull()
    expect(screen.getByRole("button", { name: "手順" }).getAttribute("aria-expanded")).toBe("false")
  })
})
