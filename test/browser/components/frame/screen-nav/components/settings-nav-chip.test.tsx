import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { ScreenNav } from "../../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import { INITIAL_SESSION_STATE } from "../../../../../../src/shared/session/session-state.ts"
import type { WorkflowSettingChange } from "../../../../../../src/shared/workflow-setting/workflow-setting.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../../nav-drawer-slot.tsx"
import { stubMediaQuery, stubPhoneWidth } from "../../../../phone-width.ts"
import { queryClientWrapper } from "../../../../query-client.tsx"
import { rpcOutput } from "../../../../rpc-fetch-stub.ts"
import { putSession } from "../../../../session-store.ts"
import {
  dialog,
  menuItem,
  navChip,
  openSettingsFace,
  renderWorkflowFace,
  showSettingsFace,
  stepList,
  stepsView,
  tearDownWorkflowFace,
} from "../workflow-face.tsx"

// 狭い幅の設定のダイアログは、ナビを札に畳み、一覧は札に結んだ重なりに出す。

beforeEach(() => {
  stubPhoneWidth(true)
})

afterEach(() => {
  tearDownWorkflowFace()
  window.location.hash = ""
})

function renderWithChangedDefaults(): void {
  putSession(
    {
      ...INITIAL_SESSION_STATE,
      sessionDefault: {
        model: "sonnet",
        effort: "high",
        permissionMode: "auto",
        figurePreference: "chart",
        reportBodyForm: "sections",
      },
    },
    () => undefined,
  )
  render(<ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />, { wrapper: queryClientWrapper() })
}

describe("設定のナビの札（狭い幅）", () => {
  it("札は選んだページと、ほかのページの既定と違う件数の合計を出し、ナビは一覧を開くまで無い", () => {
    renderWithChangedDefaults()
    openSettingsFace()

    expect(navChip().textContent).toContain("あなた ›見た目")
    expect(within(navChip()).getByTitle(/^ほかのページ: /u).textContent).toBe("ほか2")
    expect(screen.queryByRole("navigation", { name: "設定の項目" })).toBeNull()
  })

  it("札は印の文まで含む名前を持ち、開閉で aria-expanded が替わり、Esc で閉じると焦点が戻る", () => {
    renderWithChangedDefaults()
    openSettingsFace()
    // jsdom は行内の枝の境目にも空白を入れるので、区切りの空白は問わない。
    const chip = screen.getByRole("button", { name: /^あなた ›\s*見た目\s*ほか$/u })
    expect(chip.getAttribute("aria-expanded")).toBe("false")

    fireEvent.click(chip)
    expect(chip.getAttribute("aria-expanded")).toBe("true")
    fireEvent.keyDown(screen.getByRole("navigation", { name: "設定の項目" }), { key: "Escape" })

    expect(chip.getAttribute("aria-expanded")).toBe("false")
    expect(document.activeElement).toBe(chip)
  })

  it("一覧を開いて別のページを選ぶと、一覧が閉じて札がそのページに替わる", () => {
    renderWithChangedDefaults()
    openSettingsFace()

    showSettingsFace("新しいセッション")

    expect(screen.queryByRole("navigation", { name: "設定の項目" })).toBeNull()
    expect(navChip().textContent).toContain("新しいセッション2")
    expect(within(dialog()).getByRole("region", { name: "新しいセッション" })).toBeDefined()
  })

  it("Esc は一覧だけを閉じ、ダイアログは閉じない", () => {
    renderWithChangedDefaults()
    openSettingsFace()
    fireEvent.click(navChip())
    const nav = screen.getByRole("navigation", { name: "設定の項目" })

    fireEvent.keyDown(nav, { key: "Escape" })

    expect(screen.queryByRole("navigation", { name: "設定の項目" })).toBeNull()
    expect(screen.queryByRole("dialog", { name: "設定" })).not.toBeNull()
  })

  it("ワークフローの下書きは札に点で出て、ほかのページを選ぶと確認が挟まる", async () => {
    // 手順の並びを動かすのは広い幅の操作なので、広い幅で下書きを作ってから狭くする。
    const media = stubMediaQuery(false)
    renderWorkflowFace(
      () => rpcOutput(stepsView(["架空:甲", "架空:乙"], 2)),
      (): WorkflowSettingChange => ({ kind: "view", view: stepsView(["架空:乙", "架空:甲"], 2) }),
    )
    await stepList()
    fireEvent.click(menuItem("架空の甲", "ひとつ下へ"))
    act(() => {
      media.change(true)
    })

    expect(within(navChip()).getByTitle("未保存の変更がある")).toBeDefined()
    expect(within(dialog()).getByRole("button", { name: "ワークフロー 未保存の変更がある" })).toBe(
      navChip(),
    )
    showSettingsFace("見た目")

    expect(screen.getByRole("alertdialog", { name: "未保存の変更" })).toBeDefined()
  })

  it("背の低い窓では札に群の名前を出さず、頭の虫眼鏡を押すと探す欄に替わり、空のまま外れると戻る", () => {
    stubPhoneWidth(true, true)
    renderWithChangedDefaults()
    openSettingsFace()

    expect(navChip().textContent).not.toContain("あなた")
    expect(screen.queryByRole("textbox", { name: "設定を探す" })).toBeNull()
    fireEvent.click(within(dialog()).getByRole("button", { name: "設定を探す" }))
    fireEvent.blur(screen.getByRole("textbox", { name: "設定を探す" }))

    expect(screen.queryByRole("textbox", { name: "設定を探す" })).toBeNull()
  })
})
