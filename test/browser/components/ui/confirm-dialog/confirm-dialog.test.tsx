import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import {
  ConfirmDialog,
  type ConfirmDialogAction,
} from "../../../../../src/browser/components/ui/confirm-dialog/confirm-dialog.tsx"

function renderConfirm(confirm: ConfirmDialogAction): void {
  render(
    <ConfirmDialog
      ariaLabel="架空の確認"
      heading="架空の操作をしますか"
      note="架空の説明"
      cancelLabel="キャンセル"
      confirm={confirm}
      onClose={() => {}}
    />,
  )
}

describe("ConfirmDialog", () => {
  it("開いたときのフォーカスはキャンセルにある", () => {
    renderConfirm({ label: "止める", tone: "danger", onPress: () => {} })
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "キャンセル" }))
  })

  it("tone の danger は押すボタンを危険の色にする", () => {
    renderConfirm({ label: "止める", tone: "danger", onPress: () => {} })
    expect(screen.getByRole("button", { name: "止める" }).dataset["variant"]).toBe("destructive")
  })

  it("tone の default は押すボタンを主の色にする", () => {
    renderConfirm({ label: "頼む", tone: "default", onPress: () => {} })
    expect(screen.getByRole("button", { name: "頼む" }).dataset["variant"]).toBe("primary")
  })

  it("押すボタンで onPress を呼ぶ", () => {
    const onPress = vi.fn<() => void>()
    renderConfirm({ label: "止める", tone: "danger", onPress })
    fireEvent.click(screen.getByRole("button", { name: "止める" }))
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
