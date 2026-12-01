import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { ScreenNav } from "../../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import { useReadingSection } from "../../../../../../src/browser/stores/reading-section.ts"
import type { StampedPendingAsk } from "../../../../../../src/shared/session-driver/pending-ask.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../src/shared/session/session-state.ts"
import { setPageUrl } from "../../../../../dom-setup.ts"
import { characterInfo } from "../../../../../fixture/character.ts"
import {
  detailRecord,
  requestRecord,
  workPlanRecord,
} from "../../../../../fixture/session-record.ts"
import { typedElement } from "../../../../../typed-element.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../../nav-drawer-slot.tsx"
import { stubPhoneWidth } from "../../../../phone-width.ts"
import { queryClientWrapper } from "../../../../query-client.tsx"
import { putSession } from "../../../../session-store.ts"

// 狭い画面の頭（広い画面では描かない。ここでは DOM の出し分けだけを見る）。

const PENDING: StampedPendingAsk = {
  kind: "permission",
  id: "ask-1",
  toolName: "Read",
  input: {},
  askedAt: 0,
}

const STRIP_LABEL = "架空のプログレスバー"

beforeEach(() => {
  stubPhoneWidth(true)
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  setPageUrl("http://127.0.0.1/")
  window.location.hash = ""
})

function renderHead(state: Partial<SessionState> = {}): HTMLElement {
  putSession({
    ...INITIAL_SESSION_STATE,
    character: characterInfo({ face: "/character/face.png" }),
    ...state,
  })
  render(
    <ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} workStrip={<section aria-label={STRIP_LABEL} />} />,
    { wrapper: queryClientWrapper() },
  )
  return typedElement(document.querySelector(".phone-head"), HTMLElement, "頭")
}

function word(): string | null | undefined {
  return document.querySelector(".phone-head-word")?.textContent
}

function title(): string | null | undefined {
  return document.querySelector(".phone-head-title")?.textContent
}

describe("PhoneHead（幅）", () => {
  it("広い画面では頭を描かない", () => {
    stubPhoneWidth(false)
    putSession({
      ...INITIAL_SESSION_STATE,
      character: characterInfo({ face: "/character/face.png" }),
    })

    render(<ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />, { wrapper: queryClientWrapper() })

    expect(document.querySelector(".phone-head")).toBeNull()
  })
})

describe("PhoneHead（仕事の画面）", () => {
  it("作業中は差し込まれたプログレスバーと ≡ だけを出し、顔・状態の語・題を出さない", () => {
    const head = renderHead({
      turn: { kind: "running", startedAt: 0 },
      records: [requestRecord({ text: "架空の依頼" }), workPlanRecord()],
    })

    expect(within(head).getByRole("region", { name: STRIP_LABEL })).toBeDefined()
    expect(within(head).getByRole("button", { name: "やり取りとタスクを開く" })).toBeDefined()
    expect(within(head).queryByRole("img")).toBeNull()
    expect(word()).toBeUndefined()
    expect(title()).toBeUndefined()
    expect(within(head).queryByRole("link", { name: "‹ 会話へ" })).toBeNull()
  })

  it("過去のやり取りを見ているあいだは、プログレスバーの前に、いちばん新しいやり取りへ戻る「‹ 会話へ」を出す", () => {
    window.location.hash = "#?turn=0"
    const head = renderHead({
      records: [
        requestRecord({ turnId: 0, text: "架空の依頼0" }),
        detailRecord("架空のレポート0"),
        requestRecord({ turnId: 1, text: "架空の依頼1" }),
        detailRecord("架空のレポート1"),
      ],
    })

    const back = within(head).getByRole("link", { name: "‹ 会話へ" })
    expect(back.getAttribute("href")).toBe("#")
    const strip = within(head).getByRole("region", { name: STRIP_LABEL })
    expect(back.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
  })
})

describe("PhoneHead（雑談）", () => {
  afterEach(() => {
    useReadingSection.getState().clear()
  })

  it("雑談中の依頼待ちは「<名前> とおしゃべり中」と ≡ だけを出し、顔・題・プログレスバーを置かない", () => {
    const head = renderHead({
      chatMode: true,
      character: characterInfo({ name: "架空の精霊", face: "/character/face.png" }),
      records: [requestRecord()],
    })

    expect(word()).toBe("架空の精霊 とおしゃべり中")
    expect(title()).toBeUndefined()
    expect(within(head).queryByRole("img")).toBeNull()
    expect(within(head).queryByRole("region", { name: STRIP_LABEL })).toBeNull()
    expect(within(head).getByRole("button", { name: "やり取りとタスクを開く" })).toBeDefined()
  })

  it("読んでいる節があれば状態の語の並びに「いま: <節>」を出す", () => {
    useReadingSection.setState({
      headings: [{ level: "section", text: "確かめたこと" }],
      activeIndex: 0,
      reached: true,
    })

    const head = renderHead({ chatMode: true, records: [requestRecord()] })

    expect(head.querySelector(".phone-head-reading")?.textContent).toBe("いま: 確かめたこと")
  })
})

describe("PhoneHead（ほかの画面）", () => {
  it("会話の画面でないときは「‹ 会話へ」と画面の名前を出し、答え待ちでなければ状態の語もプログレスバーも出さない", () => {
    window.location.hash = "#token-usage"
    const head = renderHead({
      turn: { kind: "running", startedAt: 0 },
      records: [requestRecord(), workPlanRecord()],
    })

    expect(within(head).getByRole("link", { name: "‹ 会話へ" })).toBeDefined()
    expect(title()).toBe("トークン")
    expect(word()).toBeUndefined()
    expect(within(head).queryByRole("region", { name: STRIP_LABEL })).toBeNull()
  })

  it("会話の画面でなくても、答え待ちが来たら状態の語が頭に出る", () => {
    window.location.hash = "#character"
    renderHead({ turn: { kind: "running", startedAt: 0 }, pending: [PENDING] })

    expect(word()).toBe("答え待ち")
    expect(screen.queryByRole("link", { name: "‹ 会話へ" })).not.toBeNull()
  })
})
