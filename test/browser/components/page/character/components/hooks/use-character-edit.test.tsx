import { act, cleanup, renderHook } from "@testing-library/react"
import type { ReactElement, ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { useCharacterEdit } from "../../../../../../../src/browser/components/page/character/components/hooks/use-character-edit.ts"
import type { CharacterEditModel } from "../../../../../../../src/browser/components/page/character/domain/character-edit-model.ts"
import type { CharacterPackEntry } from "../../../../../../../src/shared/character-pack/character.ts"
import {
  INITIAL_SESSION_STATE,
  type SessionState,
} from "../../../../../../../src/shared/session/session-state.ts"
import {
  characterInfo,
  characterPackEntry,
  characterPackName,
  shownPortraits,
} from "../../../../../../fixture/character.ts"
import { type CommandSpy, putSession, putState } from "../../../../../session-store.ts"

/**
 * 立ち絵の並び（`<CharacterEdit>`）を描かずに、差し色の送り方と、部品の単体が通さない分岐だけを
 * 測る（docs/architecture.md「機能の中を分ける」）。
 */

const FIXTURE_CHARACTER: NonNullable<SessionState["character"]> = characterInfo({
  expressions: [
    { name: "default", role: "通常", label: "通常" },
    { name: "proud", role: "得意気", label: "どや顔" },
  ],
  ...shownPortraits({
    default: "/character/default.png?v=fictional@1",
    proud: "/character/proud.png?v=fictional@1",
  }),
})

let themeStyleElement: HTMLStyleElement | undefined

beforeEach(() => {
  // `--accent` は差し色が定義に無いパックの初期値として読まれる（theme.css の代役）。
  themeStyleElement = document.createElement("style")
  themeStyleElement.textContent = ":root { --accent: #f2b0a0; }"
  document.head.appendChild(themeStyleElement)
})

afterEach(() => {
  cleanup()
  themeStyleElement?.remove()
  themeStyleElement = undefined
  window.location.hash = ""
})

function wrapperFor(
  character: SessionState["character"],
  spy: CommandSpy,
): (props: { readonly children: ReactNode }) => ReactElement {
  putSession({ ...INITIAL_SESSION_STATE, character }, spy)
  return function Wrapper({ children }: { readonly children: ReactNode }): ReactElement {
    return <>{children}</>
  }
}

/**
 * `removal` を読ませたいテストのための wrapper。`useSelectedPack` は使用中の姿の `removal` を
 * 一覧（`characterPacks`）の同じ名前の1件から引くので、`wrapperFor` と違い一覧も渡す。
 */
function wrapperWithPacks(
  character: SessionState["character"],
  packs: readonly CharacterPackEntry[],
  spy: CommandSpy,
): (props: { readonly children: ReactNode }) => ReactElement {
  putSession({ ...INITIAL_SESSION_STATE, character, characterPacks: packs }, spy)
  return function Wrapper({ children }: { readonly children: ReactNode }): ReactElement {
    return <>{children}</>
  }
}

/** 書き換わった定義が `character-changed` で届いたのと同じ姿にする。 */
function deliver(character: SessionState["character"]): void {
  act(() => {
    putState({ ...INITIAL_SESSION_STATE, character })
  })
}

function ready(model: CharacterEditModel): Extract<CharacterEditModel, { kind: "ready" }> {
  if (model.kind !== "ready") {
    throw new Error("口がまだ決まっていない")
  }
  return model
}

describe("useCharacterEdit", () => {
  it("差し色は見た目だけ先に進め、送るのは少し待ってから1回", async () => {
    const calls: unknown[] = []
    const { result } = renderHook(() => useCharacterEdit(), {
      wrapper: wrapperFor(FIXTURE_CHARACTER, (command) => calls.push(command)),
    })
    const work = () => ready(result.current).workAccent

    act(() => {
      work().onChange("#111111")
    })
    act(() => {
      work().onChange("#123456")
    })
    expect(work().value).toBe("#123456")
    expect(calls).toEqual([])

    await vi.waitFor(() => {
      expect(calls).toEqual([
        {
          procedure: "characterPack.setAccent",
          pack: "fictional",
          target: "work",
          color: "#123456",
        },
      ])
    })
  })

  it("画面の差し色（仕事）は見た目だけ先に進める", () => {
    const { result } = renderHook(() => useCharacterEdit(), {
      wrapper: wrapperFor({ ...FIXTURE_CHARACTER, accent: "#f2b0a0" }, () => {}),
    })
    expect(ready(result.current).workAccent.value).toBe("#f2b0a0")

    act(() => {
      ready(result.current).workAccent.onChange("#123456")
    })

    expect(ready(result.current).workAccent.value).toBe("#123456")
  })

  it.each([
    { target: "work", swatch: "workAccent", field: "accent" },
    { target: "chat", swatch: "chatAccent", field: "chatAccent" },
  ] as const)(
    "保存が定義に届いたら上書きを外し、同梱に戻した定義の色を出す（$target）",
    async ({ swatch, field }) => {
      const bundled = { ...FIXTURE_CHARACTER, [field]: "#aaaaaa" }
      const calls: unknown[] = []
      const { result } = renderHook(() => useCharacterEdit(), {
        wrapper: wrapperFor(bundled, (command) => calls.push(command)),
      })

      act(() => {
        ready(result.current)[swatch].onChange("#123456")
      })
      await vi.waitFor(() => {
        expect(calls).toHaveLength(1)
      })
      await act(async () => {})
      deliver({ ...bundled, [field]: "#123456" })
      expect(ready(result.current)[swatch].value).toBe("#123456")

      deliver(bundled)
      expect(ready(result.current)[swatch].value).toBe("#aaaaaa")
    },
  )

  it.each([
    { target: "work", swatch: "workAccent", field: "accent" },
    { target: "chat", swatch: "chatAccent", field: "chatAccent" },
  ] as const)("保存を断られたら定義の色へ戻る（$target）", async ({ swatch, field }) => {
    const { result } = renderHook(() => useCharacterEdit(), {
      wrapper: wrapperFor({ ...FIXTURE_CHARACTER, [field]: "#aaaaaa" }, () =>
        Promise.reject(new Error("REFUSED")),
      ),
    })

    act(() => {
      ready(result.current)[swatch].onChange("#123456")
    })
    expect(ready(result.current)[swatch].value).toBe("#123456")

    await vi.waitFor(() => {
      expect(ready(result.current)[swatch].value).toBe("#aaaaaa")
    })
  })

  it("色を続けて動かしている間は、先に送った色の定義が届いても前の色へ戻らない", async () => {
    const saved = { ...FIXTURE_CHARACTER, accent: "#aaaaaa" }
    const calls: unknown[] = []
    const { result } = renderHook(() => useCharacterEdit(), {
      wrapper: wrapperFor(saved, (command) => calls.push(command)),
    })
    const work = () => ready(result.current).workAccent

    act(() => {
      work().onChange("#111111")
    })
    await vi.waitFor(() => {
      expect(calls).toHaveLength(1)
    })
    // 元の色へ戻す動きは、定義がまだ元の色でも、先の送りの反映より新しい。
    act(() => {
      work().onChange("#aaaaaa")
    })
    await act(async () => {})
    deliver({ ...saved, accent: "#111111" })
    expect(work().value).toBe("#aaaaaa")

    await vi.waitFor(() => {
      expect(calls).toHaveLength(2)
    })
    await act(async () => {})
    expect(work().value).toBe("#aaaaaa")
    deliver(saved)
    expect(work().value).toBe("#aaaaaa")
  })

  it("雑談の差し色を変えると、少し待ってから characterPack.setAccent（target: chat）を送る", async () => {
    const calls: unknown[] = []
    const { result } = renderHook(() => useCharacterEdit(), {
      wrapper: wrapperFor(FIXTURE_CHARACTER, (command) => calls.push(command)),
    })

    act(() => {
      ready(result.current).chatAccent.onChange("#f2984a")
    })
    await vi.waitFor(() => {
      expect(calls).toEqual([
        {
          procedure: "characterPack.setAccent",
          pack: "fictional",
          target: "chat",
          color: "#f2984a",
        },
      ])
    })
  })

  it("背景の書き込みを断られたら、背景の欄にだけ一言を出し、選び直すと消す", async () => {
    let refuse = true
    const { result } = renderHook(() => useCharacterEdit(), {
      wrapper: wrapperFor(FIXTURE_CHARACTER, () =>
        refuse ? Promise.reject(new Error("REFUSED")) : undefined,
      ),
    })
    const pickBackground = (): void => {
      const input = document.createElement("input")
      Object.defineProperty(input, "files", {
        value: [new File(["x"], "background.png", { type: "image/png" })],
      })
      ready(result.current).background.onPick(input)
    }

    act(pickBackground)
    await vi.waitFor(() => {
      expect(ready(result.current).background.rejection.kind).toBe("shown")
    })
    expect(ready(result.current).face.rejection).toEqual({ kind: "none" })
    expect(ready(result.current).portraitRejection).toEqual({ kind: "none" })

    refuse = false
    act(pickBackground)
    await vi.waitFor(() => {
      expect(ready(result.current).background.rejection).toEqual({ kind: "none" })
    })
  })

  it("表情の書き込みを断られたら、どの表情かを格子の上の一言で言う", async () => {
    const { result } = renderHook(() => useCharacterEdit(), {
      wrapper: wrapperFor(FIXTURE_CHARACTER, () => Promise.reject(new Error("REFUSED"))),
    })
    const proud = ready(result.current).cards.find((card) => card.expression === "proud")
    if (proud === undefined) {
      throw new Error("proud のカードが無い")
    }

    act(() => {
      proud.onDropFile(new File(["x"], "proud.png", { type: "image/png" }))
    })

    await vi.waitFor(() => {
      const note = ready(result.current).portraitRejection
      expect(note.kind === "shown" && note.text.startsWith("得意気（どや顔）を")).toBe(true)
    })
  })

  // 名前と自己紹介文を設定するダイアログの種（`CharacterProfileEdit`）。
  it("名前・ひとこと無しのパックでは editProfile の種が空文字になる（補った表示名は種に入れない）", () => {
    const { result } = renderHook(() => useCharacterEdit(), {
      wrapper: wrapperFor(
        { ...FIXTURE_CHARACTER, definedName: undefined, tagline: undefined },
        () => {},
      ),
    })

    const edit = ready(result.current).profile.editProfile
    if (edit.kind !== "shown") {
      throw new Error("編集の口が出ていない")
    }
    expect(edit.name).toBe("")
    expect(edit.tagline).toBe("")
  })

  it("editPersona の種は一覧の personaBody で、変えられないパックでは出ない", () => {
    const packs = [characterPackEntry("fictional", "架空の精霊", { personaBody: "本文" })]
    const editable = renderHook(() => useCharacterEdit(), {
      wrapper: wrapperWithPacks(FIXTURE_CHARACTER, packs, () => {}),
    })
    const shown = ready(editable.result.current).profile.editPersona
    expect(shown.kind === "shown" && shown.persona).toBe("本文")

    const locked = renderHook(() => useCharacterEdit(), {
      wrapper: wrapperWithPacks({ ...FIXTURE_CHARACTER, editable: false }, packs, () => {}),
    })
    expect(ready(locked.result.current).profile.editPersona.kind).toBe("hidden")
  })

  // 使用中以外のパックを詳しい設定に出すには、一覧にもう1件（`other`）を足し、hash でそれを
  // 選ぶ（`docs/architecture/screen-design/character-screen.md`「選んでいるパックは hash に持つ」）。
  it("同梱を直したパックは「同梱に戻す」の文言になる", () => {
    window.location.hash = "#character?pack=other"
    const { result } = renderHook(() => useCharacterEdit(), {
      wrapper: wrapperWithPacks(
        FIXTURE_CHARACTER,
        [
          characterPackEntry("fictional", "架空の精霊", { inUse: true, removal: "none" }),
          characterPackEntry("other", "別の精霊", {
            character: characterInfo({ pack: characterPackName("other"), name: "別の精霊" }),
            inUse: false,
            removal: "revert-to-bundled",
          }),
        ],
        () => {},
      ),
    })

    const band = ready(result.current).deleteBand
    if (band.kind !== "shown") {
      throw new Error("帯が出ていない")
    }
    expect(band.heading).toBe("同梱に戻す")
    expect(band.okLabel).toBe("同梱に戻す")
    expect(band.dialogHeading).toContain("同梱に戻しますか？")
  })
})
