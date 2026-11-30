// 吊り下げのカードの開くリストを持つ選択の口（`RunSettingSelect`）。選択肢の描画・`onChange`・disabled の
// 絞り込みをここで測る。地・枠・角などの見た目は目視で確かめる（`docs/architecture/testing.md`）。

import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ComponentProps } from "react"
import { afterEach, describe, expect, it } from "vitest"

import { RunSettingSelect } from "../../../../src/browser/features/run-setting/run-setting-select.tsx"
import { typedElement } from "../../../typed-element.ts"

afterEach(() => {
  cleanup()
})

function select(): HTMLSelectElement {
  return typedElement(
    screen.getByLabelText("架空のラベル"),
    HTMLSelectElement,
    "吊り下げのカードの <select>",
  )
}

const OPTION_A = { value: "a", disabled: false, icon: "A", row: "A の行" }
const OPTION_B = { value: "b", disabled: false, icon: "B", row: "B の行" }

function renderSelect(patch: Partial<ComponentProps<typeof RunSettingSelect>> = {}): void {
  render(
    <RunSettingSelect
      id="run-setting-select-fixture"
      ariaLabel="架空のラベル"
      heading="架空の見出し"
      value="a"
      options={[OPTION_A, OPTION_B]}
      disabled={false}
      danger={false}
      layout="list"
      mouth="icon"
      title={undefined}
      dot="none"
      onChange={() => {}}
      {...patch}
    />,
  )
}

describe("RunSettingSelect", () => {
  it("選択肢を出し、いまの値を選択する", () => {
    renderSelect({ value: "b" })

    expect(select().value).toBe("b")
    expect(select().options).toHaveLength(2)
    expect(screen.getByText("架空の見出し")).toBeDefined()
    expect(screen.getByText("A の行")).toBeDefined()
    expect(screen.getByText("B の行")).toBeDefined()
  })

  it("変更で onChange に選ばれた値を渡す", () => {
    const calls: string[] = []
    renderSelect({ onChange: (value) => calls.push(value) })

    fireEvent.change(select(), { target: { value: "b" } })

    expect(calls).toEqual(["b"])
  })

  it("選択肢ごとの disabled がその行だけに効く", () => {
    renderSelect({ options: [OPTION_A, { ...OPTION_B, disabled: true }] })

    const options = select().options
    expect(options[0]?.disabled).toBe(false)
    expect(options[1]?.disabled).toBe(true)
  })

  it("disabled のとき <select> 自身も選べなくなり、title が理由を見せる", () => {
    renderSelect({ options: [OPTION_A], disabled: true, title: "架空の理由" })

    expect(select().disabled).toBe(true)
    expect(select().title).toBe("架空の理由")
  })

  it("field の口だけ、閉じた口に開閉の矢印を置く", () => {
    const rendered = (mouth: "icon" | "field"): number => {
      cleanup()
      renderSelect({ options: [OPTION_A], mouth })
      return select().querySelectorAll("button > svg").length
    }

    expect(rendered("icon")).toBe(0)
    expect(rendered("field")).toBe(1)
  })
})
