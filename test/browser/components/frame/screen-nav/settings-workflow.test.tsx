import { fireEvent, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { WorkflowSettingChange } from "../../../../../src/shared/workflow-setting/workflow-setting.ts"
import { typedElement } from "../../../../typed-element.ts"
import { rpcError, rpcOutput } from "../../../rpc-fetch-stub.ts"
import {
  bandButton,
  dialog,
  menuItem,
  openMenu,
  openSettingsFace,
  readCalls,
  REPOSITORY,
  renderWorkflowFace,
  setCommands,
  stepList,
  stepsView,
  tearDownWorkflowFace,
} from "./workflow-face.tsx"

// 設定のダイアログの「ワークフロー」の面（docs/architecture/screen-design.md「設定の歯車」、
// docs/architecture/workflow-contract.md「設定コマンド」）。
// 欄は `workflowSetting.read` が返した形だけから描き、操作は下書きだけを変え、保存で `workflowSetting.set` を送って返った面に替える。

afterEach(tearDownWorkflowFace)

const MOVE_LABEL = {
  top: "いちばん上へ",
  up: "ひとつ上へ",
  down: "ひとつ下へ",
  bottom: "いちばん下へ",
} as const

function moveStep(title: string, to: keyof typeof MOVE_LABEL): void {
  fireEvent.click(menuItem(title, MOVE_LABEL[to]))
}

function removeStep(title: string): void {
  fireEvent.click(menuItem(title, "並びから外す"))
}

function addStep(title: string): void {
  fireEvent.click(within(dialog()).getByRole("button", { name: `${title} を並びの最後に足す` }))
}

function stepTexts(list: HTMLElement): (string | null)[] {
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.textContent)
}

describe("設定のダイアログの「ワークフロー」の面（スキルの並び）", () => {
  it("行に番号・名前・識別子を出し、候補に無い名前も残して印を付け、足せる候補を札に出す", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:乙", "架空:消えた"])))

    const list = await stepList()

    expect(stepTexts(list)).toEqual(["1架空の乙乙", "2架空:消えた候補に無い"])
    expect(
      within(dialog())
        .getAllByRole("button", { name: /を並びの最後に足す$/u })
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual(["架空の甲 を並びの最後に足す", "架空の丙 を並びの最後に足す"])
    expect(within(dialog()).queryByRole("combobox")).toBeNull()
  })

  it("「…」は並べ替え4つと「並びから外す」を持ち、先頭は上へ・末尾は下へが押せない", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲", "架空:乙"])))
    const list = await stepList()

    const firstMenu = openMenu("架空の甲")
    expect(
      within(firstMenu)
        .getAllByRole("menuitem")
        .map((item) => [item.textContent, item.getAttribute("aria-disabled") === "true"]),
    ).toEqual([
      ["いちばん上へ", true],
      ["ひとつ上へ", true],
      ["ひとつ下へ", false],
      ["いちばん下へ", false],
      ["並びから外す", false],
    ])
    fireEvent.click(within(firstMenu).getByRole("menuitem", { name: "ひとつ上へ" }))
    fireEvent.keyDown(firstMenu, { key: "Escape" })
    expect(stepTexts(list)).toEqual(["1架空の甲甲", "2架空の乙乙"])

    const lastMenu = openMenu("架空の乙")
    expect(
      ["ひとつ下へ", "いちばん下へ"].map((label) =>
        within(lastMenu).getByRole("menuitem", { name: label }).getAttribute("aria-disabled"),
      ),
    ).toEqual(["true", "true"])
  })

  it("いちばん上へ・いちばん下へで端まで動かす", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲", "架空:乙", "架空:丙"])))
    const list = await stepList()

    moveStep("架空の丙", "top")
    expect(stepTexts(list)).toEqual([
      "1架空の丙丙● 並びを変えた",
      "2架空の甲甲● 並びを変えた",
      "3架空の乙乙● 並びを変えた",
    ])
    moveStep("架空の丙", "bottom")

    expect(stepTexts(list)).toEqual(["1架空の甲甲", "2架空の乙乙", "3架空の丙丙"])
  })

  it("外すと「並びに入っていないスキル」の札に出て、押すと並びの最後に戻る", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲", "架空:乙", "架空:丙"])))
    const list = await stepList()
    expect(dialog().textContent).toContain("足せるスキルはない（3つとも並んでいる）")

    removeStep("架空の甲")

    expect(stepTexts(list)).toEqual(["1架空の乙乙● 並びを変えた", "2架空の丙丙● 並びを変えた"])
    expect(dialog().textContent).not.toContain("足せるスキルはない")
    addStep("架空の甲")
    expect(stepTexts(list)).toEqual([
      "1架空の乙乙● 並びを変えた",
      "2架空の丙丙● 並びを変えた",
      "3架空の甲甲● 並びを変えた",
    ])
  })

  it("外して位置が繰り上がった行にだけ「並びを変えた」の印を付ける", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲", "架空:乙", "架空:丙"])))
    const list = await stepList()

    removeStep("架空の乙")

    expect(stepTexts(list)).toEqual(["1架空の甲甲", "2架空の丙丙● 並びを変えた"])
  })

  it.each([
    ["ひとつ下へ", () => moveStep("架空の甲", "down"), ["架空:乙", "架空:甲", "架空:丙"]],
    ["ひとつ上へ", () => moveStep("架空の丙", "up"), ["架空:甲", "架空:丙", "架空:乙"]],
    ["並びから外す", () => removeStep("架空の乙"), ["架空:甲", "架空:丙"]],
  ])(
    "%s は下書きだけを変えて書かず、保存で並び全体を1回だけ書く",
    async (_operation, operate, expected) => {
      const sent = renderWorkflowFace(
        () => rpcOutput(stepsView(["架空:甲", "架空:乙", "架空:丙"])),
        (): WorkflowSettingChange => ({ kind: "view", view: stepsView(expected) }),
      )
      const list = await stepList()

      operate()

      expect(stepTexts(list)).toHaveLength(expected.length)
      expect(setCommands(sent)).toEqual([])
      fireEvent.click(bandButton("保存"))
      await waitFor(() => {
        expect(setCommands(sent)).toEqual([
          { procedure: "workflowSetting.set", key: "steps", value: JSON.stringify(expected) },
        ])
      })
    },
  )

  it("札から足すと下書きの並びの末尾に加わり、まだ書かない", async () => {
    const sent = renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲"])))
    const list = await stepList()

    addStep("架空の丙")

    expect(stepTexts(list)).toEqual(["1架空の甲甲", "2架空の丙丙● 並びを変えた"])
    expect(setCommands(sent)).toEqual([])
  })

  it("最後の1つは外せない", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲"])))
    const list = await stepList()

    const menu = openMenu("架空の甲")
    const remove = within(menu).getByRole("menuitem", { name: "並びから外す" })
    expect(remove.getAttribute("aria-disabled")).toBe("true")
    fireEvent.click(remove)
    fireEvent.keyDown(menu, { key: "Escape" })

    expect(stepTexts(list)).toEqual(["1架空の甲甲"])
  })
})

function grip(title: string): HTMLElement {
  return within(dialog()).getByRole("button", { name: `${title} を動かす（↑↓ キーでも）` })
}

function announcement(): string | null {
  // Astryx のボタンが置く空の `status`（読み上げ用の領域）は数えない。
  const notice = within(dialog())
    .getAllByRole("status")
    .find((live) => live.textContent !== "")
  return notice?.textContent ?? null
}

/** 行を高さ 40・間 10 で縦に並べた矩形に差し替える（中点は 20・70・120…）。 */
function layOutRows(list: HTMLElement): void {
  within(list)
    .getAllByRole("listitem")
    .forEach((item, index) => {
      const top = index * 50
      item.getBoundingClientRect = () => ({
        top,
        bottom: top + 40,
        left: 0,
        right: 400,
        width: 400,
        height: 40,
        x: 0,
        y: top,
        toJSON: () => ({}),
      })
    })
}

function rowClasses(list: HTMLElement): string[] {
  return within(list)
    .getAllByRole("listitem")
    .map((item) => item.className)
}

describe("設定のダイアログの「ワークフロー」の面（つかんで並べ替える）", () => {
  it("つかむ点を押して動かすと配置先の線が出て、離すと下書きの並びが変わり、まだ書かない", async () => {
    const sent = renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲", "架空:乙", "架空:丙"])))
    const list = await stepList()
    layOutRows(list)
    const handle = grip("架空の甲")
    handle.setPointerCapture = () => {}

    fireEvent.pointerDown(handle, { clientY: 20, pointerId: 1, button: 0 })
    fireEvent.pointerMove(handle, { clientY: 125, pointerId: 1 })

    expect(stepTexts(list)).toEqual(["1架空の甲甲", "2架空の乙乙", "3架空の丙丙"])
    expect(rowClasses(list).map((name) => name.includes("step-drop-after"))).toEqual([
      false,
      false,
      true,
    ])
    expect(rowClasses(list)[0]).toContain("step-grabbed")

    fireEvent.pointerUp(handle, { clientY: 125, pointerId: 1 })

    expect(stepTexts(list)).toEqual([
      "1架空の乙乙● 並びを変えた",
      "2架空の丙丙● 並びを変えた",
      "3架空の甲甲● 並びを変えた",
    ])
    expect(rowClasses(list).some((name) => name.includes("step-drop"))).toBe(false)
    expect(announcement()).toBe("架空の甲 を 3 番目へ置いた")
    expect(typedElement(dialog().querySelector("footer"), HTMLElement, "下の帯").textContent).toBe(
      "● 並びを変えた未保存の変更 1件キャンセル保存",
    )
    expect(setCommands(sent)).toEqual([])
  })

  it("つかんだ行の上で離すと並びは変わらない", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲", "架空:乙"])))
    const list = await stepList()
    layOutRows(list)
    const handle = grip("架空の乙")
    handle.setPointerCapture = () => {}

    fireEvent.pointerDown(handle, { clientY: 70, pointerId: 1, button: 0 })
    fireEvent.pointerMove(handle, { clientY: 60, pointerId: 1 })
    fireEvent.pointerUp(handle, { clientY: 60, pointerId: 1 })

    expect(stepTexts(list)).toEqual(["1架空の甲甲", "2架空の乙乙"])
    expect(bandButton("保存").getAttribute("aria-disabled")).toBe("true")
  })

  it("Space でつかみ ↑↓ で動かし Space で置くと並びが変わり、各段で読み上げの1文が替わる", async () => {
    const sent = renderWorkflowFace(
      () => rpcOutput(stepsView(["架空:甲", "架空:乙", "架空:丙"])),
      (): WorkflowSettingChange => ({
        kind: "view",
        view: stepsView(["架空:乙", "架空:丙", "架空:甲"]),
      }),
    )
    const list = await stepList()
    const handle = grip("架空の甲")

    fireEvent.keyDown(handle, { key: " " })
    expect(announcement()).toBe(
      "架空の甲 をつかんだ（1 番目）。↑↓ で動かし、Space で置く。Esc で戻す",
    )
    fireEvent.keyDown(handle, { key: "ArrowDown" })
    fireEvent.keyDown(handle, { key: "ArrowDown" })
    expect(announcement()).toBe("架空の甲 を 3 番目へ")
    expect(rowClasses(list)[2]).toContain("step-drop-after")
    expect(stepTexts(list)).toEqual(["1架空の甲甲", "2架空の乙乙", "3架空の丙丙"])

    fireEvent.keyDown(handle, { key: " " })

    expect(stepTexts(list)).toEqual([
      "1架空の乙乙● 並びを変えた",
      "2架空の丙丙● 並びを変えた",
      "3架空の甲甲● 並びを変えた",
    ])
    expect(announcement()).toBe("架空の甲 を 3 番目へ置いた")
    expect(setCommands(sent)).toEqual([])
    fireEvent.click(bandButton("保存"))
    await waitFor(() => {
      expect(setCommands(sent)).toEqual([
        {
          procedure: "workflowSetting.set",
          key: "steps",
          value: JSON.stringify(["架空:乙", "架空:丙", "架空:甲"]),
        },
      ])
    })
  })

  it("Esc でつかむ前の並びに戻り、ダイアログは閉じない", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲", "架空:乙", "架空:丙"])))
    const list = await stepList()
    const handle = grip("架空の乙")

    fireEvent.keyDown(handle, { key: " " })
    fireEvent.keyDown(handle, { key: "ArrowUp" })
    fireEvent.keyDown(handle, { key: "Escape" })

    expect(stepTexts(list)).toEqual(["1架空の甲甲", "2架空の乙乙", "3架空の丙丙"])
    expect(rowClasses(list).some((name) => name.includes("step-grabbed"))).toBe(false)
    expect(announcement()).toBe("架空の乙 を 2 番目へ戻した")
    expect(dialog()).toBeTruthy()
  })

  it("並びが1つだけなら、つかむ点は押せない", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲"])))
    await stepList()

    const handle = grip("架空の甲")
    expect(handle.hasAttribute("disabled")).toBe(true)
  })
})

function faceText(): string {
  return within(dialog()).getByRole("region").textContent ?? ""
}

describe("設定のダイアログの「ワークフロー」の面（保存先と書き込みの結果）", () => {
  it("面の頭に範囲の札と保存先の絶対パスを1行で1つずつ出し、リポジトリの名前の行は出さない", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲"])))

    await stepList()

    expect(faceText()).toContain(`ワークフローこのリポジトリ保存先 ${REPOSITORY.configPath}`)
    expect(faceText().split(REPOSITORY.configPath)).toHaveLength(2)
    expect(faceText()).not.toContain(REPOSITORY.worktreeName)
  })

  it("変更が無いあいだは「保存」「キャンセル」が押せず、変更中の印も出ない", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲"])))
    await stepList()

    expect(bandButton("保存").getAttribute("aria-disabled")).toBe("true")
    expect(bandButton("キャンセル").getAttribute("aria-disabled")).toBe("true")
    expect(dialog().textContent).not.toContain("並びを変えた")
  })

  it.each([
    ["外しただけなら、外したものの名前を言う", () => removeStep("架空の乙"), "架空の乙を外した"],
    ["並べ替えたら、並びを変えたと言う", () => moveStep("架空の甲", "down"), "並びを変えた"],
    ["足したら、並びを変えたと言う", () => addStep("架空の丙"), "並びを変えた"],
  ])("%s", async (_case, operate, text) => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲", "架空:乙"])))
    await stepList()

    operate()

    expect(typedElement(dialog().querySelector("footer"), HTMLElement, "下の帯").textContent).toBe(
      `● ${text}未保存の変更 1件キャンセル保存`,
    )
    expect(bandButton("保存").getAttribute("aria-disabled")).toBeNull()
  })

  it("保存すると返った面の並びを出し、「保存」がまた押せなくなる", async () => {
    renderWorkflowFace(
      () => rpcOutput(stepsView(["架空:甲"])),
      (): WorkflowSettingChange => ({ kind: "view", view: stepsView(["架空:甲", "架空:丙"]) }),
    )
    const list = await stepList()

    addStep("架空の丙")
    fireEvent.click(bandButton("保存"))

    await waitFor(() => {
      expect(bandButton("保存").getAttribute("aria-disabled")).toBe("true")
    })
    expect(stepTexts(list)).toEqual(["1架空の甲甲", "2架空の丙丙"])
  })

  it("ワークフローが値を断ったら、その欄の下に理由を出して下書きを残す", async () => {
    renderWorkflowFace(
      () => rpcOutput(stepsView(["架空:甲"])),
      (): WorkflowSettingChange => ({
        kind: "failed",
        key: "steps",
        message: "架空の断りの理由",
      }),
    )
    const list = await stepList()

    addStep("架空の丙")
    fireEvent.click(bandButton("保存"))

    expect(await within(dialog()).findByText("架空の断りの理由")).toBeTruthy()
    expect(stepTexts(list)).toHaveLength(2)
    expect(bandButton("保存").getAttribute("aria-disabled")).toBeNull()
  })

  it("「キャンセル」で今の値の並びに戻り、断りの理由も消える", async () => {
    renderWorkflowFace(
      () => rpcOutput(stepsView(["架空:甲", "架空:乙"])),
      (): WorkflowSettingChange => ({
        kind: "failed",
        key: "steps",
        message: "架空の断りの理由",
      }),
    )
    const list = await stepList()
    removeStep("架空の甲")
    fireEvent.click(bandButton("保存"))
    await within(dialog()).findByText("架空の断りの理由")

    fireEvent.click(bandButton("キャンセル"))

    expect(stepTexts(list)).toEqual(["1架空の甲甲", "2架空の乙乙"])
    expect(within(dialog()).queryByText("架空の断りの理由")).toBeNull()
    expect(bandButton("保存").getAttribute("aria-disabled")).toBe("true")
  })

  it.each([
    ["tw-missing", "/架空/bin/tw", "tw コマンドが見つからない（/架空/bin/tw）"],
    [
      "schema-failed",
      "終了コード 1: 架空の異常",
      "tw config --schema が失敗した（終了コード 1: 架空の異常）",
    ],
    ["schema-outdated", "", "ワークフローを新しくする"],
    ["schema-newer", "", "tsukumo を新しくする"],
    ["schema-unreadable", "", "tw config --schema の出力を読めなかった"],
    ["timeout", "", "時間内に返らなかった"],
    ["config-missing", "", "このリポジトリに .tw/config.toml が無い"],
    ["config-unreadable", "架空の読めない理由", ".tw/config.toml を読めない: 架空の読めない理由"],
  ] as const)("%s のときは欄を出さず、何が無いかを言う", async (reason, detail, text) => {
    renderWorkflowFace(() =>
      rpcOutput({ kind: "unavailable", repository: REPOSITORY, reason, detail }),
    )

    expect(await within(dialog()).findByText(text, { exact: false })).toBeTruthy()
    expect(faceText()).toContain(`このリポジトリ保存先 ${REPOSITORY.configPath}`)
    expect(within(dialog()).queryAllByRole("combobox")).toHaveLength(0)
    expect(
      within(dialog()).getByRole("button", { name: "ワークフロー" }).getAttribute("aria-current"),
    ).toBe("page")
  })

  it("読める欄が1つも無い面は、設定が無いと1文で言い、保存の帯を出さない", async () => {
    renderWorkflowFace(() => rpcOutput({ kind: "available", repository: REPOSITORY, sections: [] }))

    expect(
      await within(dialog()).findByText("画面から変えられる設定をワークフローが配っていない", {
        exact: false,
      }),
    ).toBeTruthy()
    expect(within(dialog()).queryByRole("button", { name: "保存" })).toBeNull()
  })

  it("手続きが返らなければ、読めなかったことを言う", async () => {
    renderWorkflowFace(() => rpcError(500))

    expect(
      await within(dialog()).findByText("ワークフローの設定を読めなかった", { exact: false }),
    ).toBeTruthy()
    expect(within(dialog()).queryAllByRole("combobox")).toHaveLength(0)
  })
})

function closeButton(): HTMLElement {
  return within(dialog()).getByRole("button", { name: "閉じる（Esc）" })
}

describe("設定のダイアログの「ワークフロー」の面（開き閉じと読み込み）", () => {
  it("読み込みが返らないうちに閉じても、読み込みを中断しない", async () => {
    renderWorkflowFace(() => ({ kind: "pending" }))
    await waitFor(() => {
      expect(readCalls()).toHaveLength(1)
    })

    fireEvent.click(closeButton())

    expect(readCalls().map((call) => call.signal.aborted)).toEqual([false])
  })

  it("閉じて開き直すと、設定を読み直す", async () => {
    renderWorkflowFace(() => rpcOutput(stepsView(["架空:甲"])))
    await stepList()
    expect(readCalls()).toHaveLength(1)

    fireEvent.click(closeButton())
    openSettingsFace("ワークフロー")

    await waitFor(() => {
      expect(readCalls()).toHaveLength(2)
    })
  })

  describe("開いたまま見える状態に戻ったとき", () => {
    function renderChanging(): { readonly setRemote: (next: readonly string[]) => void } {
      let remote: readonly string[] = ["架空:甲", "架空:乙"]
      renderWorkflowFace(() => rpcOutput(stepsView(remote)))
      return {
        setRemote: (next) => {
          remote = next
        },
      }
    }

    it("タブが見える状態に戻ると読み直し、下書きの無い欄は別の場所で書いた値になる", async () => {
      const { setRemote } = renderChanging()
      const list = await stepList()
      expect(stepTexts(list)).toEqual(["1架空の甲甲", "2架空の乙乙"])
      setRemote(["架空:丙", "架空:甲"])

      fireEvent(document, new Event("visibilitychange", { bubbles: true }))

      await waitFor(() => {
        expect(stepTexts(list)).toEqual(["1架空の丙丙", "2架空の甲甲"])
      })
      expect(readCalls()).toHaveLength(2)
    })

    it("窓にフォーカスが戻っても読み直す", async () => {
      const { setRemote } = renderChanging()
      const list = await stepList()
      setRemote(["架空:丙"])

      fireEvent.focus(window)

      await waitFor(() => {
        expect(stepTexts(list)).toEqual(["1架空の丙丙"])
      })
    })

    it("タブが隠れるときは読み直さない", async () => {
      renderChanging()
      await stepList()
      const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true)

      fireEvent(document, new Event("visibilitychange", { bubbles: true }))

      expect(readCalls()).toHaveLength(1)
      hidden.mockRestore()
    })
  })
})
