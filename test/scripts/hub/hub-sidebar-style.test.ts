// ハブのサイドバーの CSS（頭の折り返し・作業ツリーの行・レーンの行・下端の字）を検証する。

import { describe, expect, test } from "vitest"

import { hubSidebarCss } from "../../../scripts/hub/hub-sidebar-style.ts"

describe("hubSidebarCss", () => {
  test("サイドバーが 270px 以下なら語だけを隠し、頭を1行のままにする", () => {
    const css = hubSidebarCss()

    expect(css).toMatch(
      /@container sidebar \(max-width: 270px\) \{[^}]*\.jump-label \{ display: none; \}/,
    )
    expect(css).toMatch(/\.sidebar-head \{[^}]*flex-wrap: nowrap/)
    expect(css).not.toContain(`content: "?"`)
  })

  test("部屋の無い作業ツリーの行は高さ 24px で枠を持たず、様子から先に省略する", () => {
    const css = hubSidebarCss()

    expect(css).toMatch(/\.roomless-row \{[^}]*height: 24px[^}]*border: 0/)
    expect(css).toMatch(/\.roomless-row \.worktree-state \{[^}]*text-overflow: ellipsis/)
  })

  test("レーンの行の字は 9px で、左端を部屋の行の本文（顔の右）にそろえる", () => {
    expect(hubSidebarCss()).toMatch(
      /\.lane-row \{[^}]*padding: 1px 6px 3px 40px[^}]*font-size: 9px/,
    )
  })

  test("下端の字は 10px", () => {
    expect(hubSidebarCss()).toMatch(/\.sidebar-foot \{[^}]*font-size: 10px/)
  })
})
