import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, describe, expect, it } from "vitest"

import { useInquiryDraft } from "../../../../../../../src/browser/components/page/conversation/stores/inquiry-draft.ts"
import { loadMarkdown } from "../../../../../../../src/browser/features/report/markdown.tsx"
import type { SessionEvent } from "../../../../../../../src/shared/session/session-event.ts"
import type { SessionRecord } from "../../../../../../../src/shared/session/session-record.ts"
import type { SessionState } from "../../../../../../../src/shared/session/session-state.ts"
import {
  chooseOutlineOpen,
  OUTLINE_PANEL_STORAGE_KEY,
  press,
  renderMainView,
  renderMainViewBeforeHello,
  renderMainViewOf,
  stepTurn,
  threeTurns,
  title,
} from "../../../../../../fixture/main-view.tsx"
import { requestEvent } from "../../../../../../fixture/session-event.ts"
import { detailRecord, requestRecord } from "../../../../../../fixture/session-record.ts"
import { apply } from "../../../../../../fixture/session-state.ts"

beforeAll(async () => {
  await loadMarkdown()
})

afterEach(() => {
  cleanup()
  // 組み立て中の答えはモジュール単位で残るので、次のテストへ持ち越さない。
  useInquiryDraft.setState(useInquiryDraft.getInitialState(), true)
  // 過去のターンを選ぶと hash に乗る（`useTurnSelection`）ので、次のテストへ持ち越さない。
  window.location.hash = ""
})

function outlineNav(): HTMLElement {
  return screen.getByRole("navigation", { name: "やり取り" })
}

/** やり取りの列のやり取りの行（古い順）。 */
function outlineTurnRows(): readonly HTMLButtonElement[] {
  return [...document.querySelectorAll<HTMLButtonElement>("[data-outline-turn]")]
}

/** やり取りの列の行（やり取りの行と見出しの行）の字。やり取りの行は印 + 1行目。 */
function outlineRowTexts(): readonly string[] {
  return [...outlineNav().querySelectorAll("button[data-outline-turn], button[data-level]")].map(
    (row) => row.textContent,
  )
}

/** 列の先頭の2つのボタン（題と、畳むか開く）の名前。 */
function headNames(): readonly (string | null)[] {
  return within(outlineNav())
    .getAllByRole("button")
    .slice(0, 2)
    .map((button) => button.getAttribute("aria-label"))
}

describe("MainView（やり取りの列: やり取りと見出しの2段）", () => {
  /** 3件目のレポートだけが見出しを2つ持つ。 */
  function threeTurnsWithHeadings(): readonly SessionRecord[] {
    return [
      requestRecord({ text: "1つ目\n2行目は列に出さない", turnId: 0 }),
      detailRecord("1つ目のレポート"),
      requestRecord({ text: "2つ目", turnId: 1 }),
      detailRecord("2つ目のレポート"),
      requestRecord({ text: "3つ目", turnId: 2 }),
      detailRecord("## 節の一\n\n本文の一\n\n### 小節\n\n本文の二\n\n## 節の二\n\n本文の三"),
    ]
  }

  const RUNNING_TURN = { kind: "running", startedAt: 0 } as const satisfies SessionState["turn"]

  afterEach(() => {
    localStorage.removeItem(OUTLINE_PANEL_STORAGE_KEY)
  })

  it("上の段にやり取りが古い順に印と依頼の1行目で並び、見ているやり取りだけが ● でその見出しを子に持つ", () => {
    chooseOutlineOpen()
    renderMainView(threeTurnsWithHeadings())

    expect(outlineRowTexts()).toEqual([
      "✓1つ目",
      "✓2つ目",
      "●3つ目",
      // 題が先頭の見出し「節の一」と同じ字なので、その見出しの行はレポートの行が兼ねる。
      "最終節の一",
      "小節",
      "節の二",
    ])
    expect(outlineTurnRows().map((row) => row.getAttribute("aria-current"))).toEqual([
      null,
      null,
      "true",
    ])
    expect(outlineTurnRows()[0]?.getAttribute("aria-label")).toBe("完了: 1つ目")
  })

  it("働いている最中のいちばん新しいやり取りは「…」の印になる", () => {
    chooseOutlineOpen()
    renderMainView(threeTurnsWithHeadings(), RUNNING_TURN)

    stepTurn("[")

    expect(outlineTurnRows()[2]?.getAttribute("aria-label")).toBe("作業中: 3つ目")
    expect(outlineTurnRows()[2]?.textContent).toBe("…3つ目")
  })

  it("やり取りの行を押すとそのやり取りへ移り、見出しの子はそのやり取りのものに替わる", async () => {
    chooseOutlineOpen()
    renderMainView(threeTurnsWithHeadings())

    press("完了: 1つ目")

    expect(title()).toBe("1つ目")
    // 見出しは描いた本文の DOM の変化（`MutationObserver`）で拾い直すので、次のタスクで替わる。
    await waitFor(() => {
      expect(outlineRowTexts()).toEqual(["●1つ目", "最終1つ目のレポート", "✓2つ目", "✓3つ目"])
    })
  })

  // Enter で押せることは行が `<button>` であることで確かめる（happy-dom は Enter を click に変えない）。
  it("↑↓ でやり取りの行と見出しの行を区別なく移り、やり取りの行（Enter で押せる button）でそのやり取りへ移る", async () => {
    chooseOutlineOpen()
    renderMainView(threeTurnsWithHeadings())
    const nav = outlineNav()
    const [first, second] = outlineTurnRows()
    if (first === undefined || second === undefined) {
      throw new Error("やり取りの行が見つからない")
    }

    act(() => {
      second.focus()
    })
    fireEvent.keyDown(nav, { key: "ArrowDown" })
    expect(document.activeElement?.textContent).toBe("●3つ目")
    fireEvent.keyDown(nav, { key: "ArrowDown" })
    expect(document.activeElement?.textContent).toBe("最終節の一")
    fireEvent.keyDown(nav, { key: "ArrowUp" })
    fireEvent.keyDown(nav, { key: "ArrowUp" })
    fireEvent.keyDown(nav, { key: "ArrowUp" })
    expect(document.activeElement).toBe(first)
    expect(first.tagName).toBe("BUTTON")

    act(() => {
      fireEvent.click(first)
      window.dispatchEvent(new Event("hashchange"))
    })
    expect(title()).toBe("1つ目")
    await waitFor(() => {
      expect(outlineRowTexts()).toEqual(["●1つ目", "最終1つ目のレポート", "✓2つ目", "✓3つ目"])
    })
  })

  it("やり取りが1件で見出しも無くても、列は出る", () => {
    chooseOutlineOpen()
    renderMainView([requestRecord({ text: "1つ目", turnId: 0 }), detailRecord("本文")])

    expect(outlineNav()).toBeTruthy()
  })

  it("畳んだ列は題と開くボタンだけを残し、開くとやり取りの行が出る", () => {
    localStorage.setItem(OUTLINE_PANEL_STORAGE_KEY, JSON.stringify({ collapse: "collapsed" }))
    renderMainViewOf(apply(...["1つ目", "2つ目", "3つ目"].map((text) => requestEvent(text))))

    expect(outlineTurnRows()).toHaveLength(0)
    expect(headNames()).toEqual(["1つ目（セッションを選ぶ）", "やり取りを開く"])
    fireEvent.click(screen.getByRole("button", { name: "やり取りを開く" }))
    expect(outlineTurnRows()).toHaveLength(3)
    expect(headNames()).toEqual(["1つ目（セッションを選ぶ）", "やり取りを畳む"])
  })

  it("畳んだまま題を押すと、列を開かずに一覧だけが開く", () => {
    localStorage.setItem(OUTLINE_PANEL_STORAGE_KEY, JSON.stringify({ collapse: "collapsed" }))
    renderMainView(threeTurns())

    fireEvent.click(screen.getByRole("button", { name: /セッションを選ぶ/u }))

    expect(outlineTurnRows()).toHaveLength(0)
    expect(screen.getByRole("combobox", { name: "セッションを探す", hidden: true })).toBeTruthy()
  })

  describe("集計期間から外したやり取りがあるとき", () => {
    const HIDDEN_LINE = /^これより前の \d+ 件は表示していない$/u

    function requests(count: number): SessionEvent[] {
      return Array.from({ length: count }, (_, turn) => requestEvent(`架空の依頼${String(turn)}`))
    }

    function hiddenLine(): HTMLElement | null {
      return within(outlineNav()).queryByText(HIDDEN_LINE)
    }

    it("依頼が 21 件あると、一覧の先頭に外した数の1行が出る", () => {
      chooseOutlineOpen()
      renderMainViewOf(apply(...requests(21)))

      const line = hiddenLine()
      expect(line?.textContent).toBe("これより前の 1\u00a0件は表示していない")
      expect(line?.nextElementSibling?.querySelector("[data-outline-turn]")?.textContent).toContain(
        "架空の依頼1",
      )
      expect(outlineTurnRows()).toHaveLength(20)
    })

    it("依頼が 20 件までなら出ない", () => {
      chooseOutlineOpen()
      renderMainViewOf(apply(...requests(20)))

      expect(outlineTurnRows()).toHaveLength(20)
      expect(hiddenLine()).toBeNull()
    })
  })

  it("hello 待ちのあいだは、列が出ない", () => {
    renderMainViewBeforeHello()

    expect(screen.queryByRole("navigation", { name: "やり取り" })).toBeNull()
  })

  it.each([
    ["既定の開閉", () => {}],
    ["開くを選んでいても", chooseOutlineOpen],
  ] as const)(
    "%s、やり取りが無いあいだは「新しいセッション」と案内の1行だけが出る（畳むボタンも行も無い）",
    (_name, choose) => {
      choose()
      renderMainView([])

      expect(headNames()).toEqual(["新しいセッション（セッションを選ぶ）"])
      expect(within(outlineNav()).getByText("依頼を送ると、ここに並ぶ")).toBeTruthy()
    },
  )
})
