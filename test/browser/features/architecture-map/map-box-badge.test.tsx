import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { MapBoxBadge } from "../../../../src/browser/features/architecture-map/map-box-badge.tsx"

// フィクスチャは手で書いた架空の箱。

describe("箱のバッジ", () => {
  it("外す口があるとき、名前を持つボタンを押すと1回だけ呼ぶ", () => {
    let removed = 0
    render(
      <MapBoxBadge
        badge={{ id: "server", title: "架空の箱", level: 2 }}
        onRemove={() => {
          removed += 1
        }}
      />,
    )

    fireEvent.click(screen.getByRole("button", { name: "このモジュールのバッジを外す" }))

    expect(removed).toBe(1)
  })
})
