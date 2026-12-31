import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { useSessionSidebar } from "../../../../../src/browser/stores/session-sidebar.ts"
import { FRAME_ERROR_REASON } from "../../../../../src/shared/frame-error-reason.ts"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import { characterInfo, characterPackEntry } from "../../../../fixture/character.ts"
import { typedElement } from "../../../../typed-element.ts"
import { rpcOutput, stubRpcFetch, type RpcFetchStub } from "../../../rpc-fetch-stub.ts"
import {
  renderScreenNav,
  FIXTURE_PENDING,
  useScreenNavHarness,
} from "../../../screen-nav-harness.tsx"
import { drawSlot } from "../../../session-sidebar-harness.tsx"
import { putSession, type SentCommand } from "../../../session-store.ts"

useScreenNavHarness()

/** 狭い画面の頭の右上の ≡。 */
function drawerToggle(): HTMLElement {
  return screen.getByRole("button", { name: "やり取りとタスクを開く" })
}

function openedDrawer(): HTMLElement {
  return screen.getByRole("dialog", { name: "引き出し" })
}

function closeDrawerDialog(): void {
  fireEvent.keyDown(document, { key: "Escape" })
}

/** 帯の顔を押して選択メニューを開き、顔を返す。 */
function openCharacterPicker(): HTMLElement {
  const [face] = screen.getAllByRole("button", { name: /キャラクターを選ぶ/u })
  if (face === undefined) {
    throw new Error("顔の口が無い")
  }
  fireEvent.click(face)
  return face
}

/** 覆い（`<dialog>` 自身）を押す。 */
function pressDrawerBackdrop(): void {
  const dialog = openedDrawer()
  fireEvent.pointerDown(dialog)
  fireEvent.pointerUp(dialog)
  fireEvent.click(dialog)
}

describe("ScreenNav", () => {
  // いまの画面の口には地と字の濃さを変える class が付く（docs/architecture/screen-design.md「画面のナビゲーション」）。
  it("いま出している画面の口に is-active が付く", () => {
    window.location.hash = "#token-usage"
    renderScreenNav()

    expect(screen.getByRole("link", { name: "トークン" }).className).toContain("is-active")
    expect(screen.getByRole("link", { name: /^仕事/ }).className).not.toContain("is-active")
    expect(screen.getByRole("link", { name: "トークン" }).getAttribute("aria-current")).toBe("page")
  })

  // 部屋の名前は帯の左端（docs/architecture/screen-design.md「画面のナビゲーション」）。レジストリの番号の順に割り当たる（`roomName`）ので、
  // 出ている名前でどの件を見ているかが分かる。
  it("帯の左端に、描いている件の部屋の名前を出す", () => {
    drawSlot(3)
    renderScreenNav()

    expect(document.querySelector(".screen-nav-identity .screen-nav-room")?.textContent).toBe(
      "菜の花の間",
    )
  })

  it("設定の入口を帯に出すのは、サイドバーが引き出しの幅だけ", () => {
    useSessionSidebar.getState().follow({ viewportWidth: 1000 })
    renderScreenNav()
    expect(screen.getAllByRole("button", { name: "設定" })).toHaveLength(1)

    act(() => {
      useSessionSidebar.getState().follow({ viewportWidth: 1440 })
    })

    expect(screen.queryByRole("button", { name: "設定" })).toBeNull()
  })

  it("セッションのサイドバーを並べているあいだは、行に出ている部屋の名前を帯に出さない", () => {
    drawSlot(3)
    useSessionSidebar.getState().follow({ viewportWidth: 1920 })
    renderScreenNav()
    expect(screen.queryAllByText("菜の花の間")).toEqual([])

    act(() => {
      useSessionSidebar.getState().toggle()
    })

    expect(screen.queryAllByText("菜の花の間")).not.toEqual([])
  })

  it("セッションのドックのあいだは、ドックが名前を出さないので帯に部屋の名前を出す", () => {
    drawSlot(3)
    useSessionSidebar.getState().follow({ viewportWidth: 1440 })
    renderScreenNav()

    expect(screen.queryAllByText("菜の花の間")).not.toEqual([])
  })

  describe("プロジェクト名", () => {
    let stub: RpcFetchStub | undefined = undefined
    afterEach(() => {
      stub?.restore()
      stub = undefined
    })

    it("届くと主の字に出て、部屋の名前は補足に下がり、title で両方読める", async () => {
      drawSlot(3)
      stub = stubRpcFetch(() => rpcOutput("fictional-project"))
      renderScreenNav()

      const title = await screen.findByTitle("fictional-project · 菜の花の間")
      expect(title.querySelector(".screen-nav-project")?.textContent).toBe("fictional-project")
      expect(title.querySelector(".screen-nav-room-note")?.textContent).toBe("菜の花の間")
    })

    it("届く前と、空で届いたときは、部屋の名前が主の字のまま", async () => {
      drawSlot(3)
      stub = stubRpcFetch(() => rpcOutput(""))
      renderScreenNav()

      await waitFor(() => expect(stub?.calls()).toHaveLength(1))
      expect(document.querySelector(".screen-nav-identity .screen-nav-room")?.textContent).toBe(
        "菜の花の間",
      )
      expect(document.querySelector(".screen-nav-project")).toBeNull()
    })
  })

  // 顔は帯の左端、部屋の名前の左（13.9「顔」）。
  describe("顔", () => {
    it.each([
      [
        "face が無いパックでは（mini や立ち絵からは補わない）",
        { character: characterInfo({ face: undefined }) },
      ],
      ["character が届く前（undefined）も", {}],
    ])("%s何も出さない", (_case, state) => {
      renderScreenNav(state)

      expect(document.querySelector(".screen-nav-identity .screen-nav-face")).toBeNull()
    })
  })

  // 顔を押して開く（13.9「キャラクターの選択メニュー」）。
  describe("キャラクターの選択メニュー", () => {
    const PACKS = [
      characterPackEntry("fictional", "架空の精霊"),
      characterPackEntry("local", "架空の同居人"),
    ]

    it("顔を押すと選択メニューが開き、ほかのキャラクターを選ぶと switchCharacter を送って閉じる", () => {
      const sent: SentCommand[] = []
      renderScreenNav(
        {
          character: characterInfo({ name: "架空の精霊" }),
          characterPacks: PACKS.map((pack) => ({ ...pack, inUse: pack.name === "fictional" })),
        },
        (command) => sent.push(command),
      )
      const [face] = screen.getAllByRole("button", {
        name: "キャラクターを選ぶ（いまは 架空の精霊）",
      })
      if (face === undefined) {
        throw new Error("顔の口が無い")
      }

      fireEvent.click(face)
      expect(face.getAttribute("aria-expanded")).toBe("true")
      fireEvent.click(screen.getByRole("button", { name: "架空の同居人" }))

      expect(sent).toEqual([{ procedure: "session.switchCharacter", name: "local" }])
      expect(face.getAttribute("aria-expanded")).toBe("false")
    })

    it("いまのキャラクターを選び直しても送らず、ターン中はほかのキャラクターを押せない", () => {
      const sent: SentCommand[] = []
      renderScreenNav(
        {
          character: characterInfo({ name: "架空の精霊" }),
          characterPacks: PACKS.map((pack) => ({ ...pack, inUse: pack.name === "fictional" })),
          turn: { kind: "running", startedAt: 0 },
        },
        (command) => sent.push(command),
      )
      const [face] = screen.getAllByRole("button", { name: /キャラクターを選ぶ/u })
      if (face === undefined) {
        throw new Error("顔の口が無い")
      }
      fireEvent.click(face)

      const other = screen.getByRole("button", { name: "架空の同居人" })
      const current = screen.getByRole("button", { name: /^架空の精霊/u })
      expect(other.getAttribute("aria-disabled")).toBe("true")
      expect(other.getAttribute("title")).toBe(FRAME_ERROR_REASON.switchDuringTurn)
      expect(other.getAttribute("aria-current")).toBe("false")
      expect(current.getAttribute("aria-current")).toBe("true")

      fireEvent.click(other)
      expect(screen.getByRole("list", { name: "キャラクター" })).toBeDefined()
      expect(sent).toEqual([])

      fireEvent.click(current)
      expect(sent).toEqual([])
    })

    // 帯から札を落とす幅では、部屋の名前と短縮IDをメニューの頭で読む（出し分けは CSS の @media。ここでは DOM と押した先だけを見る）。
    it("帯の選択メニューの頭に部屋の名前と短縮IDの1行があり、短縮IDを押すとメニューを閉じて切り替え画面を開く", () => {
      drawSlot(2)
      renderScreenNav({ character: characterInfo({ name: "架空の精霊" }), characterPacks: PACKS })
      const [face] = screen.getAllByRole("button", { name: /キャラクターを選ぶ/u })
      if (face === undefined) {
        throw new Error("顔の口が無い")
      }
      fireEvent.click(face)
      const panel = typedElement(
        screen.getByRole("list", { name: "キャラクター" }).parentElement,
        HTMLElement,
        "選択メニュー",
      )

      expect(within(panel).getByText("若葉の間")).toBeDefined()
      fireEvent.click(within(panel).getByRole("button", { name: /^記録前のセッション/u }))

      expect(face.getAttribute("aria-expanded")).toBe("false")
      expect(screen.getByRole("dialog", { name: "セッションを切り替える" })).toBeDefined()
    })

    it("開いたまま歯車を押すと、選択メニューが閉じて設定が開く", () => {
      renderScreenNav({ character: characterInfo({ name: "架空の精霊" }), characterPacks: PACKS })
      const face = openCharacterPicker()
      const gear = screen.getByRole("button", { name: "設定" })

      fireEvent.pointerDown(gear)
      fireEvent.click(gear)

      expect(face.getAttribute("aria-expanded")).toBe("false")
      expect(screen.getByRole("dialog", { name: "設定" })).toBeDefined()
    })

    it("一覧の行へフォーカスが移っても開いたままで、顔と一覧の外へ移ると閉じる", () => {
      renderScreenNav({ character: characterInfo({ name: "架空の精霊" }), characterPacks: PACKS })
      const face = openCharacterPicker()

      act(() => screen.getByRole("button", { name: "架空の同居人" }).focus())
      expect(face.getAttribute("aria-expanded")).toBe("true")
      act(() => screen.getByRole("link", { name: "トークン" }).focus())
      expect(face.getAttribute("aria-expanded")).toBe("false")
    })
  })

  // 狭い画面の ≡ と引き出し（広い画面では CSS が消す。ここでは DOM の有無だけを見る）。
  describe("引き出し", () => {
    // 名乗り・門・歯車は頭の1段目にあるので、引き出しには重ねて置かない（ADR 0105「引き出し」）。
    it("≡ を押すと、仕事中は4つのタブ・中身・「＋ 新しいやり取り」だけがこの順に出て、名乗り・門・歯車は出ない", () => {
      renderScreenNav({
        character: characterInfo({ name: "架空の精霊", face: "/character/face.png" }),
      })
      const toggle = drawerToggle()
      expect(screen.queryByRole("dialog", { name: "引き出し" })).toBeNull()

      fireEvent.click(toggle)

      const drawer = openedDrawer()
      expect(toggle.getAttribute("aria-expanded")).toBe("true")
      expect(
        ["やり取り", "タスク", "記憶", "使用量"].map((name) => screen.getByRole("tab", { name })),
      ).toEqual(screen.getAllByRole("tab"))
      const order = [
        within(drawer).getByRole("tablist"),
        within(drawer).getByRole("tabpanel"),
        within(drawer).getByRole("button", { name: "＋ 新しいやり取り" }),
      ]
      const all = [...drawer.querySelectorAll("*")]
      const positions = order.map((node) => all.indexOf(node))
      expect(positions).toEqual(positions.toSorted((a, b) => a - b))
      expect(within(drawer).queryByRole("img")).toBeNull()
      expect(within(drawer).queryAllByRole("link")).toEqual([])
      expect(within(drawer).queryByRole("button", { name: "設定" })).toBeNull()
      expect(within(drawer).queryByRole("button", { name: /キャラクターを選ぶ/u })).toBeNull()
    })

    it("タブを押すとその差し込み口の中身に入れ替わり、閉じて開き直しても選んだタブのまま", () => {
      renderScreenNav()
      fireEvent.click(drawerToggle())
      expect(openedDrawer().querySelector('[data-slot="turns"]')).not.toBeNull()

      fireEvent.click(within(openedDrawer()).getByRole("tab", { name: "使用量" }))
      expect(openedDrawer().querySelector('[data-slot="usage"]')).not.toBeNull()
      expect(openedDrawer().querySelector('[data-slot="turns"]')).toBeNull()
      expect(
        within(openedDrawer()).getByRole("tab", { name: "使用量" }).getAttribute("aria-selected"),
      ).toBe("true")

      closeDrawerDialog()
      fireEvent.click(drawerToggle())

      expect(openedDrawer().querySelector('[data-slot="usage"]')).not.toBeNull()
    })

    it("雑談中は記憶のタブが無く、「タスク」のタブの字が「話題」になる", () => {
      renderScreenNav({ chatMode: true })
      fireEvent.click(drawerToggle())

      expect(
        ["やり取り", "話題", "使用量"].map((name) => screen.getByRole("tab", { name })),
      ).toEqual(screen.getAllByRole("tab"))
    })

    it("記憶のタブで記憶の差し込み口を出し、雑談へ移ると「やり取り」を出す", () => {
      renderScreenNav()
      fireEvent.click(drawerToggle())

      fireEvent.click(within(openedDrawer()).getByRole("tab", { name: "記憶" }))
      expect(openedDrawer().querySelector('[data-slot="memory"]')).not.toBeNull()

      act(() => {
        putSession({ ...INITIAL_SESSION_STATE, chatMode: true })
      })

      expect(openedDrawer().querySelector('[data-slot="turns"]')).not.toBeNull()
      expect(
        within(openedDrawer()).getByRole("tab", { name: "やり取り" }).getAttribute("aria-selected"),
      ).toBe("true")
    })

    it("「＋ 新しいやり取り」で startNewSession を1回送って閉じる", () => {
      const sent: SentCommand[] = []
      renderScreenNav({}, (command) => sent.push(command))
      fireEvent.click(drawerToggle())

      fireEvent.click(within(openedDrawer()).getByRole("button", { name: "＋ 新しいやり取り" }))

      expect(sent).toEqual([{ procedure: "session.startNewSession" }])
      expect(screen.queryByRole("dialog", { name: "引き出し" })).toBeNull()
    })

    it("「やり取り」のタブの探すボタンを押すと、引き出しを閉じて切り替え画面を開き、閉じると ≡ へフォーカスが戻る", async () => {
      renderScreenNav()
      fireEvent.click(drawerToggle())

      fireEvent.click(
        within(openedDrawer()).getByRole("button", { name: "すべてのセッションから探す" }),
      )

      expect(screen.queryByRole("dialog", { name: "引き出し" })).toBeNull()
      expect(screen.getByRole("dialog", { name: "セッションを切り替える" })).toBeDefined()
      closeDrawerDialog()
      expect(screen.queryByRole("dialog", { name: "セッションを切り替える" })).toBeNull()
      await waitFor(() => {
        expect(document.activeElement).toBe(drawerToggle())
      })
    })

    it("ターン進行中は「＋ 新しいやり取り」が押せず、理由を title に出し、押しても何も送らない", () => {
      const sent: SentCommand[] = []
      renderScreenNav({ turn: { kind: "running", startedAt: 0 } }, (command) => sent.push(command))
      fireEvent.click(drawerToggle())
      const newSession = within(openedDrawer()).getByRole("button", { name: "＋ 新しいやり取り" })

      expect(newSession.getAttribute("aria-disabled")).toBe("true")
      expect(newSession.getAttribute("title")).toBe(FRAME_ERROR_REASON.sessionSwitchDuringTurn)
      fireEvent.click(newSession)

      expect(sent).toEqual([])
      expect(screen.getByRole("dialog", { name: "引き出し" })).toBeDefined()
    })

    // 覆いを押したときも Esc のときも、`<dialog>` の `close` が届いて閉じる。
    it.each([
      ["覆いを押す", pressDrawerBackdrop],
      ["Esc", closeDrawerDialog],
    ])("%s と引き出しが閉じ、≡ へフォーカスが戻る", (_how, close) => {
      renderScreenNav()
      const toggle = drawerToggle()
      expect(toggle.getAttribute("aria-haspopup")).toBe("dialog")
      toggle.focus()
      fireEvent.click(toggle)

      close()

      expect(screen.queryByRole("dialog", { name: "引き出し" })).toBeNull()
      expect(toggle.getAttribute("aria-expanded")).toBe("false")
      expect(document.activeElement).toBe(toggle)
    })

    it("答え待ちの間も ≡ の名前は変わらない", () => {
      renderScreenNav({ pending: [FIXTURE_PENDING] })

      expect(drawerToggle()).toBeDefined()
    })
  })

  it("会話以外の画面の帯に、いまの作業の札もモデル・effort・許可モードの操作子も出ない", () => {
    window.location.hash = "#character"
    renderScreenNav()

    expect(screen.queryByLabelText("モデル")).toBeNull()
    expect(screen.queryByLabelText("effort")).toBeNull()
    expect(screen.queryByLabelText("許可モード")).toBeNull()
  })
})
