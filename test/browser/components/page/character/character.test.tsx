import { QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { Character } from "../../../../../src/browser/components/page/character/character.tsx"
import { useSession } from "../../../../../src/browser/stores/session.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../src/shared/session/session-state.ts"
import {
  characterInfo,
  characterPackEntry,
  characterPackName,
  shownPortraits,
} from "../../../../fixture/character.ts"
import { typedElement } from "../../../../typed-element.ts"
import { createTestQueryClient } from "../../../query-client.tsx"
import { type CommandSpy, putState, putSession, type SentCommand } from "../../../session-store.ts"

// 使用中の `fictional` と、使用中ではない `other`。
const FIXTURE_CHARACTER: NonNullable<SessionState["character"]> = characterInfo({
  tagline: "架空のひとこと",
  ...shownPortraits({ default: "/character/fictional/default.png?v=1" }),
})

const OTHER_CHARACTER: NonNullable<SessionState["character"]> = characterInfo({
  pack: characterPackName("other"),
  name: "別の精霊",
  expressions: [
    { name: "default", role: "通常", label: "ふつう" },
    { name: "proud", role: "得意気", label: "得意" },
  ],
  ...shownPortraits({
    default: "/character/other/default.png?v=1",
    proud: "/character/other/proud.png?v=1",
  }),
})

const FIXTURE_PACKS = [
  characterPackEntry("fictional", "架空の精霊", { character: FIXTURE_CHARACTER, inUse: true }),
  characterPackEntry("other", "別の精霊", { character: OTHER_CHARACTER }),
]

let themeStyleElement: HTMLStyleElement | undefined

// 差し色の `<input type="color">` は差し色が定義に無いパックの初期値を `--accent` から読む
// （`readAccentColor`）ので、`:root` を疑似的に用意する。
beforeEach(() => {
  themeStyleElement = document.createElement("style")
  themeStyleElement.textContent =
    ":root { --ground: #191720; --surface: #221f2b; --ink: #e8e3ea; --accent: #f2b0a0; }"
  document.head.appendChild(themeStyleElement)
  window.location.hash = "#character"
})

afterEach(() => {
  cleanup()
  themeStyleElement?.remove()
  themeStyleElement = undefined
  window.location.hash = ""
})

function renderCharacter(state: Partial<SessionState> = {}, spy: CommandSpy = () => {}): void {
  putSession(
    {
      ...INITIAL_SESSION_STATE,
      character: FIXTURE_CHARACTER,
      characterPacks: FIXTURE_PACKS,
      ...state,
    },
    spy,
  )
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <Character />
    </QueryClientProvider>,
  )
}

/**
 * 一覧の行を押す。行は `<a href>` で、happy-dom が押したリンクの hash を書くか・`hashchange` を
 * 出すかは実装依存なので、href の hash をこのテストが書いて流す（本物のブラウザは必ず出す）。
 */
function clickListRow(name: string): void {
  const row = screen.getByRole("link", { name: new RegExp(name) })
  act(() => {
    window.location.hash = row.getAttribute("href") ?? ""
    window.dispatchEvent(new Event("hashchange"))
  })
}

/** 開いたとき・繋がったときに送る一覧の読み直しを除き、操作で送ったコマンドだけを `calls` に溜める送り先。 */
function recordActions(calls: unknown[]): CommandSpy {
  return (command) => {
    if (command.procedure !== "characterPack.refreshList") {
      calls.push(command)
    }
  }
}

function profileName(): string | null | undefined {
  return document.querySelector(".character-profile-name")?.textContent
}

describe("Character", () => {
  it("左に一覧（件数・行・新しく作る）、右に使用中のパックの詳しい設定を出す", () => {
    renderCharacter()

    const list = screen.getByRole("navigation", { name: "キャラクター一覧" })
    expect(list.querySelector(".character-list-heading")?.textContent).toBe("キャラクター2")
    expect(screen.getByRole("button", { name: "新しく作る" })).toBeDefined()
    // 使用中の行は表情の枚数と「使用中」を添え、選ばれている（aria-current）。
    const inUseRow = screen.getByRole("link", { name: /架空の精霊/ })
    expect(inUseRow.textContent).toContain("使用中")
    expect(inUseRow.getAttribute("aria-current")).toBe("page")
    expect(inUseRow.getAttribute("href")).toBe("#character?pack=fictional")

    expect(profileName()).toBe("架空の精霊")
    expect(document.querySelector(".character-profile-id")?.textContent).toBe("id: fictional")
    expect(document.querySelector(".character-in-use")?.textContent).toBe("使用中")
    expect(screen.getByText("架空のひとこと")).toBeDefined()
    // 使用中のパックには切り替える口を出さない。
    expect(screen.queryByRole("button", { name: /このキャラクターに切り替える/ })).toBeNull()
  })

  // 完了条件: 「新しく作る」がダイアログを開き、作れたら閉じて一覧で新しいパックが選ばれる。
  // id・名前・立ち絵・差し色を持つ characterPack.create の組み立てそのものは
  // 別のテストが持つので、ここでは
  // 送られた id（次の選択に効く）だけを見る。
  it("新しく作るはダイアログを開き、作れたら閉じて一覧でそのパックを選ぶ", async () => {
    const calls: unknown[] = []
    putSession(
      { ...INITIAL_SESSION_STATE, character: FIXTURE_CHARACTER, characterPacks: FIXTURE_PACKS },
      recordActions(calls),
    )
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <Character />
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByRole("button", { name: "新しく作る" }))
    expect(screen.getByRole("heading", { name: "新しいキャラクター" })).toBeDefined()

    fireEvent.change(screen.getByLabelText("ID"), { target: { value: "fictional-3" } })
    fireEvent.change(screen.getByLabelText("いつもの顔の立ち絵を選ぶ"), {
      target: { files: [new File(["<svg/>"], "picked.svg", { type: "image/svg+xml" })] },
    })
    // FileReader は非同期なので、立ち絵が読み込めて「作る」が押せるようになるまでポーリングで待つ。
    const submitButton = screen.getByRole("button", { name: "作る" })
    await waitFor(() => {
      expect(submitButton.getAttribute("aria-disabled")).toBeNull()
    })

    fireEvent.click(submitButton)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ procedure: "characterPack.create", id: "fictional-3" })
    // 作れたと結果が返った時点で閉じる（一覧に現れるのを待たない）。
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "新しいキャラクター" })).toBeNull()
    })

    // 選択肢の増えた character-changed（`hello` で丸ごと入れ替え）が届いたあと。
    act(() => {
      putState({
        ...INITIAL_SESSION_STATE,
        character: FIXTURE_CHARACTER,
        characterPacks: [...FIXTURE_PACKS, characterPackEntry("fictional-3", "fictional-3")],
      })
    })

    expect(screen.getByRole("link", { name: /fictional-3/ }).getAttribute("aria-current")).toBe(
      "page",
    )
  })

  // 完了条件: 一覧で別のパックを選ぶと右側がそのパックの中身に替わり、そこで差し替えた立ち絵が
  // そのパックに書かれる。
  it("一覧で別のパックを選ぶと右側がそのパックに替わり、差し替えた立ち絵はそのパックへ書く", async () => {
    const calls: unknown[] = []
    renderCharacter({}, recordActions(calls))

    clickListRow("別の精霊")

    expect(profileName()).toBe("別の精霊")
    expect(document.querySelector(".character-profile-id")?.textContent).toBe("id: other")
    expect(document.querySelector(".character-in-use")).toBeNull()
    expect(screen.getByRole("link", { name: /別の精霊/ }).getAttribute("aria-current")).toBe("page")
    // 表情のラベルも選んだパックの言葉になる。
    const input = typedElement(
      screen.getByLabelText("得意気（得意）を差し替える"),
      HTMLInputElement,
      "得意気（得意）を差し替えるの入力欄",
    )
    fireEvent.change(input, {
      target: { files: [new File(["png"], "picked.png", { type: "image/png" })] },
    })

    // FileReader は非同期なので、dispatch されるまでポーリングで待つ。
    await waitFor(() => {
      expect(calls).toEqual([
        {
          procedure: "characterPack.setPortrait",
          pack: characterPackName("other"),
          expression: "proud",
          image: `data:image/png;base64,${Buffer.from("png").toString("base64")}`,
        },
      ])
    })
  })

  it("選んでいるパックは hash に残るので、開き直しても同じパックが出る", () => {
    window.location.hash = "#character?pack=other"
    renderCharacter()

    expect(profileName()).toBe("別の精霊")
  })

  it("一覧に無い名前が hash に残っていたら、使用中のパックに落ちる", () => {
    window.location.hash = "#character?pack=gone"
    renderCharacter()

    expect(profileName()).toBe("架空の精霊")
  })

  it("定義の読めないパックは、一覧の行に字を添え、詳しい設定に直すファイルと理由を出す", () => {
    window.location.hash = "#character?pack=other"
    renderCharacter({
      characterPacks: [
        characterPackEntry("fictional", "架空の精霊", {
          character: FIXTURE_CHARACTER,
          inUse: true,
        }),
        characterPackEntry("other", "別の精霊", {
          character: { ...OTHER_CHARACTER, editable: false },
          unreadableDefinition: { problem: "unreadable", place: "home" },
        }),
      ],
    })

    expect(screen.getByRole("link", { name: /別の精霊/ }).textContent).toContain("定義が読めない")
    expect(screen.getByRole("link", { name: /架空の精霊/ }).textContent).not.toContain("定義")
    expect(
      screen.getByText(
        "~/.tsukumo/characters/other/character.json が JSON として読めない（BOM・末尾のカンマ・空のファイルなど）ので、画面からは変えられない。ファイルを手で直してほしい",
      ),
    ).toBeDefined()
  })

  it("使用中以外のパックでは「このキャラクターに切り替える」が session.switchCharacter を送る", () => {
    const calls: unknown[] = []
    window.location.hash = "#character?pack=other"
    renderCharacter({}, recordActions(calls))

    fireEvent.click(screen.getByRole("button", { name: /このキャラクターに切り替える/ }))

    expect(calls).toEqual([{ procedure: "session.switchCharacter", name: "other" }])
  })

  // 切り替えは起こし直しなので、ターン進行中は押せない（サイドバーの `<select>` と同じ規則）。
  it("ターン進行中は「このキャラクターに切り替える」を押せない", () => {
    window.location.hash = "#character?pack=other"
    renderCharacter({ turn: { kind: "running", startedAt: 1 } })

    const button = screen.getByRole("button", { name: /このキャラクターに切り替える/ })
    expect(button.getAttribute("aria-disabled")).toBe("true")
    expect(button.getAttribute("title")).toContain("ターン進行中")
  })

  // 地・領域・字の色は帯の歯車へ移り（13.6 の表）、パックの持ち物である差し色だけが残る。
  it("パックの持ち物である差し色の節を出す", () => {
    renderCharacter()

    const headings = [...document.querySelectorAll("h2")].map((node) => node.textContent)
    expect(headings).toContain("画面の差し色")
  })

  // キャラクターが届く前でも行き止まりにしない（作る口だけは出す。会話へ戻る口は帯にある）。
  it("キャラクターが届く前でも作る口を出す", () => {
    renderCharacter({ character: undefined, characterPacks: [] })

    expect(screen.getByRole("button", { name: "新しく作る" })).toBeDefined()
  })

  it("繋がっているときに開くと、一覧の読み直しを1回送る", () => {
    const calls: SentCommand[] = []
    renderCharacter({}, (command) => calls.push(command))

    expect(calls).toEqual([{ procedure: "characterPack.refreshList" }])
  })

  it("繋がる前に開いたときは送らず、繋がった時点で1回送る", () => {
    const calls: SentCommand[] = []
    putSession(
      { ...INITIAL_SESSION_STATE, character: FIXTURE_CHARACTER, characterPacks: FIXTURE_PACKS },
      (command) => calls.push(command),
    )
    act(() => {
      useSession.getState().setConnection("connecting")
    })
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <Character />
      </QueryClientProvider>,
    )
    expect(calls).toEqual([])

    act(() => {
      useSession.getState().setConnection("open")
    })
    expect(calls).toEqual([{ procedure: "characterPack.refreshList" }])
  })
})
