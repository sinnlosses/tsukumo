import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { useComposerDraft } from "../../../../../src/browser/components/page/conversation/stores/composer-draft.ts"
import type { MainViewSurfaceHead } from "../../../../../src/browser/domain/main-view/main-view-surface-shape.ts"
import {
  FavorRegion,
  HeadRegion,
} from "../../../../../src/browser/features/report/leaf/report-head-region.tsx"
import { ReplyPortContext } from "../../../../../src/browser/features/report/reply-port.ts"
import { acquireOverlay } from "../../../../../src/browser/lib/open-overlay.ts"
import { useSession } from "../../../../../src/browser/stores/session.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { putSession, putState } from "../../../session-store.ts"

beforeEach(() => {
  putSession(INITIAL_SESSION_STATE)
})

afterEach(() => {
  cleanup()
  useComposerDraft.setState(useComposerDraft.getInitialState(), true)
})

const FIRST = { name: "甲の案", draft: "甲でお願いします", result: "架空の結果", recommended: true }
const SECOND = { name: "乙の案", draft: "乙でお願いします" }
const OPTIONS = [FIRST, SECOND]

/** 押された状態を持つボタンは、幅を予約する見えない写しにも同じ字を持つ。 */
const VISIBLE = { ignore: '[aria-hidden="true"] *' }

function renderFavor(options: Parameters<typeof FavorRegion>[0]["options"], pressable: boolean) {
  const port = {
    appendDraft: useComposerDraft.getState().appendParagraphToDraft,
    prependDraft: useComposerDraft.getState().prependToDraft,
  }
  return render(
    <ReplyPortContext value={{ kind: "open", port }}>
      <FavorRegion
        id="f"
        text="どちらにするか選んでください。"
        options={options}
        pressable={pressable}
      />
    </ReplyPortContext>,
  )
}

describe("FavorRegion の札", () => {
  it("札の数だけ並び、勧める印のある札にだけ「おすすめ」が付く", () => {
    renderFavor(OPTIONS, true)

    expect(screen.getAllByRole("button")).toHaveLength(2)
    expect(screen.getAllByText("おすすめ", VISIBLE)).toHaveLength(1)
    expect(screen.getByText("架空の結果", VISIBLE)).toBeTruthy()
  })

  it("札の読み上げ名は、名前・「おすすめ」・結果のうち見えるものを並べる", () => {
    renderFavor(OPTIONS, true)

    expect(screen.getByRole("button", { name: "甲の案 おすすめ 架空の結果" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "乙の案" })).toBeTruthy()
  })

  it("戻せない印があっても、札の上に注意の行は立たない", () => {
    renderFavor([FIRST, { ...SECOND, irreversible: true }], true)
    expect(screen.queryAllByRole("note")).toHaveLength(0)
  })

  it.each([true, false])("戻せない印のある札にだけ「⚠ 戻せない」が付く（%s）", (pressable) => {
    renderFavor([FIRST, { ...SECOND, irreversible: true }], pressable)

    const badges = screen.getAllByText("⚠ 戻せない", VISIBLE)
    expect(badges).toHaveLength(1)
    expect(badges[0]?.closest("li")?.textContent).toContain("乙の案")
  })

  it("戻せない札の読み上げ名は印の字を含む", () => {
    renderFavor([FIRST, { ...SECOND, irreversible: true }], true)

    expect(screen.getByRole("button", { name: "乙の案 ⚠ 戻せない" })).toBeTruthy()
  })

  it("押すと下書きが入り、押した札が分かる", () => {
    renderFavor(OPTIONS, true)

    fireEvent.click(screen.getByRole("button", { name: /乙の案/ }))

    expect(useComposerDraft.getState().draft.text).toContain("乙でお願いします")
    expect(screen.getByRole("button", { name: /乙の案/ }).getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("button", { name: /甲の案/ }).getAttribute("aria-pressed")).toBe(
      "false",
    )
  })

  it("pressable でなければボタンにならず、名前と結果だけを出す", () => {
    renderFavor(OPTIONS, false)

    expect(screen.queryAllByRole("button")).toHaveLength(0)
    expect(screen.getByText("甲の案")).toBeTruthy()
    expect(screen.getByText("架空の結果")).toBeTruthy()
  })
})

/** 番号の印。押せるボタンの、幅を予約する見えない写しの中は数えない。 */
function numberMarks(): string[] {
  return screen
    .queryAllByRole("img")
    .filter((mark) => mark.closest('[aria-hidden="true"]') === null)
    .map((mark) => mark.getAttribute("aria-label") ?? "")
}

function pressDigit(
  key: string,
  target: Element = document.body,
  modifiers: KeyboardEventInit = {},
): void {
  act(() => {
    fireEvent.keyDown(target, { key, ...modifiers })
  })
}

function draftText(): string {
  return useComposerDraft.getState().draft.text
}

describe("FavorRegion の札の足とキー", () => {
  it("押せる札にだけ番号の印が付き、押せないレポートの札には付かない", () => {
    renderFavor(OPTIONS, true)
    expect(numberMarks()).toEqual(["1", "2"])
    cleanup()

    renderFavor(OPTIONS, false)
    expect(numberMarks()).toEqual([])
  })

  it("数字キーで表示位置の札の下書きが入り、その札が押された形になる", () => {
    renderFavor(OPTIONS, true)

    pressDigit("2")

    expect(draftText()).toBe("乙でお願いします")
    expect(screen.getByRole("button", { name: /乙の案/ }).getAttribute("aria-pressed")).toBe("true")
  })

  it("札の数を超える数字は何もしない", () => {
    renderFavor(OPTIONS, true)

    pressDigit("3")

    expect(draftText()).toBe("")
  })

  it("書ける要素の上と修飾キー付きでは押さない", () => {
    renderFavor(OPTIONS, true)
    const textArea = document.body.appendChild(document.createElement("textarea"))

    pressDigit("1", textArea)
    pressDigit("1", document.body, { metaKey: true })
    textArea.remove()

    expect(draftText()).toBe("")
  })

  it("確認を出しているあいだと、ダイアログを開いているあいだは押さない", () => {
    putState({
      ...INITIAL_SESSION_STATE,
      pending: [{ kind: "permission", id: "ask-1", toolName: "Bash", input: {}, askedAt: 0 }],
    })
    renderFavor(OPTIONS, true)
    pressDigit("1")
    expect(draftText()).toBe("")

    act(() => {
      putState(INITIAL_SESSION_STATE)
    })
    const release = acquireOverlay()
    pressDigit("1")
    release()

    expect(draftText()).toBe("")
  })

  it("押せないレポートでは数字キーが効かない", () => {
    renderFavor(OPTIONS, false)

    pressDigit("1")

    expect(draftText()).toBe("")
  })

  it.each([
    {
      name: "切断",
      block: (): void => {
        useSession.getState().setConnection("closed")
      },
      reason: "サーバとつながっていません",
    },
    {
      name: "終了",
      block: (): void => {
        putState({ ...INITIAL_SESSION_STATE, endedReason: "架空の理由" })
      },
      reason: "会話が終了しました",
    },
  ])("$name のあいだは、数字キーでも押しても入らず、理由を持つ", ({ block, reason }) => {
    renderFavor(OPTIONS, true)
    act(block)
    const card = screen.getByRole("button", { name: /甲の案/ })

    fireEvent.click(card)
    pressDigit("1")

    expect(card.getAttribute("aria-disabled")).toBe("true")
    expect(card.getAttribute("title")).toBe(reason)
    expect(numberMarks()).toEqual(["1", "2"])
    expect(draftText()).toBe("")
  })
})

describe("HeadRegion の計測条件", () => {
  const NO_STATUS = {
    phaseTimes: { kind: "none" },
    changedFiles: { kind: "none" },
    verification: { kind: "none" },
  } as const
  const KEY_FIGURES = ["架空の中央値", "架空の最大", "架空の超えた回"].map((label, index) => ({
    before: "",
    value: String(index + 1),
    total: "",
    label,
    series: [],
    better: "" as const,
    target: "",
    targetGap: "",
    change: "",
  }))
  const CONDITIONS = {
    runs: 10,
    subject: "架空の起動",
    method: "`node 架空.ts`",
    at: "12月5日 21:40",
  }

  function renderHead(overrides: Partial<MainViewSurfaceHead>) {
    return render(
      <HeadRegion
        head={{
          lead: { kind: "conclusion", text: "架空の結論。" },
          keyFigures: KEY_FIGURES,
          workDone: "架空のしたこと。",
          notDone: { kind: "omitted" },
          checks: { kind: "none" },
          status: NO_STATUS,
          finalStatus: NO_STATUS,
          ...overrides,
        }}
      />,
    )
  }

  it("数のカードの直後、作業の記録より前に、計測条件・回数・対象・手段・時刻の順で1行に出す", async () => {
    const { container } = renderHead({ keyFigureConditions: CONDITIONS })
    const line = screen.getByText("計測条件").parentElement

    await waitFor(() => {
      expect(line?.textContent).toBe("計測条件10 回・架空の起動・node 架空.ts・12月5日 21:40")
    })
    expect(line?.querySelector("code")?.textContent).toBe("node 架空.ts")
    const text = container.textContent ?? ""
    expect(text.indexOf("架空の超えた回")).toBeLessThan(text.indexOf("計測条件"))
    expect(text.indexOf("計測条件")).toBeLessThan(text.indexOf("架空のしたこと。"))
  })

  it("時刻を省くと時刻も末尾の中黒も出ない", async () => {
    const { at: _at, ...withoutAt } = CONDITIONS
    renderHead({ keyFigureConditions: withoutAt })
    const line = screen.getByText("計測条件").parentElement

    await waitFor(() => {
      expect(line?.textContent).toBe("計測条件10 回・架空の起動・node 架空.ts")
    })
  })

  it("欄の無いレポートと、数のカードの無いレポートでは行が出ない", () => {
    renderHead({})
    expect(screen.queryByText("計測条件")).toBeNull()
    cleanup()

    renderHead({ keyFigures: [], keyFigureConditions: CONDITIONS })
    expect(screen.queryByText("計測条件")).toBeNull()
  })
})
