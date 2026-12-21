import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { RunSettingGroup } from "../../../../src/browser/features/run-setting/run-setting-group.tsx"
import { nowEpochMilliseconds } from "../../../../src/browser/utils/clock.ts"
import { INITIAL_SESSION_STATE } from "../../../../src/shared/session/session-state.ts"
import type { SettingMark, SettingMarks } from "../../../../src/shared/session/setting-mark.ts"
import { checkedSessionId } from "../../../fixture/session-id.ts"
import { putSession, putState } from "../../session-store.ts"

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const OPUS_SUPPORT = {
  model: "opus",
  resolvedModel: "claude-opus-5",
  supportsEffort: true,
  effortLevels: ["low", "medium", "high", "xhigh", "max"],
} as const

function renderGroup(): void {
  putSession({
    ...INITIAL_SESSION_STATE,
    model: "claude-opus-5",
    modelEffortSupport: [OPUS_SUPPORT],
    effort: "high",
  })
  render(<RunSettingGroup />)
}

function optionsOf(label: RegExp): readonly HTMLOptionElement[] {
  const select = screen.getByRole("combobox", { name: label })
  return [...select.querySelectorAll("option")]
}

describe("RunSettingGroup（吊り下げのカードの行）", () => {
  it("effort の行は、いまの段までの棒だけが灯る", () => {
    renderGroup()

    expect(
      optionsOf(/^effort /).map((option) => [
        option.value,
        option.querySelector(".run-setting-effort-bar-row")?.classList.contains("is-lit"),
      ]),
    ).toEqual([
      ["low", true],
      ["medium", true],
      ["high", true],
      ["xhigh", false],
      ["max", false],
    ])
  })

  it("選択肢の名前は、狭い画面の札の短い語を足さず1つの語で読まれる", () => {
    renderGroup()
    const model = screen.getByRole("combobox", { name: /^モデル / })
    const effort = screen.getByRole("combobox", { name: /^effort / })

    expect(
      within(model)
        .getByRole("option", { name: "Fable いちばん難しい判断に" })
        .getAttribute("value"),
    ).toBe("fable")
    expect(within(effort).getByRole("option", { name: "Medium" }).getAttribute("value")).toBe(
      "medium",
    )
  })

  it("許可モードの行は、盾の塗りで段を見せる", () => {
    renderGroup()

    expect(
      optionsOf(/^許可モード /).map((option) => [
        option.value,
        option.querySelector("[data-fill]")?.getAttribute("data-fill"),
      ]),
    ).toEqual([
      ["default", "empty"],
      ["acceptEdits", "dashed"],
      ["auto", "dashed"],
      ["plan", "dashed"],
      ["bypassPermissions", "filled"],
    ])
  })
})

const NO_MARK = { kind: "none" } satisfies SettingMark
const NO_ORIGIN = { kind: "unknown" } as const

function marksWith(patch: Partial<SettingMarks>): SettingMarks {
  return { model: NO_MARK, effort: NO_MARK, permissionMode: NO_MARK, ...patch }
}

function stateWithMarks(settingMarks: SettingMarks): typeof INITIAL_SESSION_STATE {
  return { ...INITIAL_SESSION_STATE, model: "claude-opus-5", effort: "high", settingMarks }
}

function dotOf(label: RegExp): string | undefined {
  const select = screen.getByRole("combobox", { name: label })
  return select.parentElement?.querySelector("[data-dot]")?.getAttribute("data-dot") ?? undefined
}

describe("RunSettingGroup（入力欄の札）", () => {
  it("札の口は名前と開く印を持ち、選ぶとモデルの値がセッションへ渡る", () => {
    const commands: unknown[] = []
    putSession(
      { ...INITIAL_SESSION_STATE, model: "claude-opus-5", modelEffortSupport: [OPUS_SUPPORT] },
      (command) => commands.push(command),
    )
    render(<RunSettingGroup />)

    const model = screen.getByRole("combobox", { name: /^モデル / })
    expect(model.querySelector("[data-part='name']")).toBeTruthy()

    fireEvent.change(model, { target: { value: "sonnet" } })
    expect(commands).toHaveLength(1)
  })
})

describe("RunSettingGroup（モデルの版）", () => {
  it("名前は SDK の表示名で版つきに出し、選択肢は別名の4つのままで、狭い画面の札の短い語は版を付けない", () => {
    putSession({
      ...INITIAL_SESSION_STATE,
      model: "claude-opus-5",
      modelEffortSupport: [{ ...OPUS_SUPPORT, displayName: "Opus 5.5" }],
    })
    render(<RunSettingGroup />)

    const model = screen.getByRole("combobox", { name: "モデル Opus 5.5" })
    const opus = within(model).getByRole("option", { name: "Opus 5.5 難しい判断に" })

    expect(optionsOf(/^モデル /).map((option) => option.value)).toEqual([
      "fable",
      "opus",
      "sonnet",
      "haiku",
    ])
    expect(opus.querySelector("[data-part='short']")?.textContent).toBe("Opus")
  })
})

describe("RunSettingGroup（知らないモデル）", () => {
  it("既定のモデルに畳まず、届いた名前をボタンの名前と吊り下げのカードの行にする", () => {
    putSession({
      ...INITIAL_SESSION_STATE,
      model: "claude-opus-4-8",
      modelEffortSupport: [OPUS_SUPPORT],
    })
    render(<RunSettingGroup />)

    expect(screen.getByRole("combobox", { name: "モデル claude-opus-4-8" })).toBeTruthy()
    expect(optionsOf(/^モデル /).map((option) => option.value)).toContain("claude-opus-4-8")
  })
})

describe("RunSettingGroup（知らない許可モード）", () => {
  it("既定の字に倒さず、届いた語を許可モードの口の名前にする", () => {
    putSession({
      ...INITIAL_SESSION_STATE,
      session: {
        kind: "running",
        sessionId: checkedSessionId("s-fixture"),
        permissionMode: { kind: "unknown", raw: "dontAsk" },
      },
    })
    render(<RunSettingGroup />)

    expect(screen.getByRole("combobox", { name: "許可モード dontAsk" })).toBeTruthy()
  })
})

describe("RunSettingGroup（見届ける前の許可モード）", () => {
  it("受け付けた印があれば、init の値を待たずに印の値を口の名前にする", () => {
    putSession({
      ...INITIAL_SESSION_STATE,
      session: {
        kind: "running",
        sessionId: checkedSessionId("s-fixture"),
        permissionMode: "auto",
      },
      settingMarks: marksWith({
        permissionMode: {
          kind: "accepted",
          value: "plan",
          at: nowEpochMilliseconds(),
          from: { kind: "known", value: "auto" },
        },
      }),
    })
    render(<RunSettingGroup />)

    expect(screen.getByRole("combobox", { name: /^許可モード プラン/u })).toBeTruthy()
  })
})

describe("RunSettingGroup（口の右肩の点）", () => {
  it("印が無ければ点を出さない", () => {
    putSession(stateWithMarks(marksWith({})))
    render(<RunSettingGroup />)

    expect([dotOf(/^モデル /), dotOf(/^effort /), dotOf(/^許可モード /)]).toEqual([
      undefined,
      undefined,
      undefined,
    ])
  })

  it("受け付けた印はその口にだけ空洞の点を出し、title が「受け付けた」と言う（モデル・effort・許可モードとも）", () => {
    const at = nowEpochMilliseconds()
    for (const setting of ["model", "effort", "permissionMode"] as const) {
      cleanup()
      putSession(
        stateWithMarks(
          marksWith({ [setting]: { kind: "accepted", value: "x", at, from: NO_ORIGIN } }),
        ),
      )
      render(<RunSettingGroup />)

      const dots = {
        model: dotOf(/^モデル /),
        effort: dotOf(/^effort /),
        permissionMode: dotOf(/^許可モード /),
      }
      expect(dots).toEqual({
        model: undefined,
        effort: undefined,
        permissionMode: undefined,
        [setting]: "accepted",
      })
      const label = { model: /^モデル /, effort: /^effort /, permissionMode: /^許可モード / }[
        setting
      ]
      expect(screen.getByRole("combobox", { name: label }).title).toMatch(/・ 受け付けた$/)
    }
  })

  it("見届けた印は塗りの点を出し、title が「効いた」と言う", () => {
    putSession(
      stateWithMarks(
        marksWith({ model: { kind: "confirmed", value: "opus", at: nowEpochMilliseconds() } }),
      ),
    )
    render(<RunSettingGroup />)

    expect(dotOf(/^モデル /)).toBe("confirmed")
    expect(screen.getByRole("combobox", { name: /^モデル / }).title).toMatch(/・ 効いた$/)
  })

  it("見届けた点は3秒で消え、空洞の点は見届けるまで残る", () => {
    vi.useFakeTimers()
    const at = nowEpochMilliseconds()
    putSession(
      stateWithMarks(
        marksWith({
          model: { kind: "confirmed", value: "opus", at },
          effort: { kind: "accepted", value: "high", at, from: NO_ORIGIN },
        }),
      ),
    )
    render(<RunSettingGroup />)

    act(() => {
      vi.advanceTimersByTime(3100)
    })
    expect([dotOf(/^モデル /), dotOf(/^effort /)]).toEqual([undefined, "accepted"])

    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(dotOf(/^effort /)).toBe("accepted")
  })

  it("空洞の点が見届けられて塗りになり、消えたあとに別の時刻で付け直された印は、また点を出す", () => {
    vi.useFakeTimers()
    const at = nowEpochMilliseconds()
    putSession(
      stateWithMarks(
        marksWith({ model: { kind: "accepted", value: "opus", at, from: NO_ORIGIN } }),
      ),
    )
    render(<RunSettingGroup />)

    act(() => {
      putState(stateWithMarks(marksWith({ model: { kind: "confirmed", value: "opus", at } })))
    })
    expect(dotOf(/^モデル /)).toBe("confirmed")
    act(() => {
      vi.advanceTimersByTime(3100)
    })
    expect(dotOf(/^モデル /)).toBeUndefined()

    act(() => {
      putState(
        stateWithMarks(
          marksWith({
            model: { kind: "accepted", value: "sonnet", at: at + 3100, from: NO_ORIGIN },
          }),
        ),
      )
    })

    expect(dotOf(/^モデル /)).toBe("accepted")
  })

  it("開いた時点で寿命を過ぎている見届けた印は点を出さない", () => {
    const old = nowEpochMilliseconds() - 60_000
    putSession(
      stateWithMarks(marksWith({ permissionMode: { kind: "confirmed", value: "plan", at: old } })),
    )
    render(<RunSettingGroup />)

    expect(dotOf(/^許可モード /)).toBeUndefined()
  })
})
