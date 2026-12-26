import { describe, expect, it } from "vitest"

import { attachLanes, parseLanes } from "../../../../src/server/worktree/core/worktree-lane.ts"

const line = (task: string, state: string, worktree: string, origin: string): string =>
  ["LANE", task, state, worktree, origin].join("\t")

describe("parseLanes", () => {
  it("LANE の行を列で読み、形の違う行・列の過不足・空の列・知らない状態は落とす", () => {
    const output = [
      "MISSING",
      line("架空甲", "ACTIVE", "/架空/lane-1", "/架空/本体"),
      ["LANE", "架空乙", "ACTIVE", "/架空/lane-2"].join("\t"),
      `${line("架空丙", "ACTIVE", "/架空/lane-3", "/架空/本体")}\t余り`,
      line("架空丁", "UNKNOWN", "/架空/lane-4", "/架空/本体"),
      line("", "ACTIVE", "/架空/lane-5", "/架空/本体"),
      "",
    ].join("\n")

    expect(parseLanes(output)).toEqual([
      { task: "架空甲", state: "ACTIVE", worktree: "/架空/lane-1", origin: "/架空/本体" },
    ])
  })
})

describe("attachLanes", () => {
  const worktrees = [
    { path: "/架空/本体" },
    { path: "/架空/lane-1" },
    { path: "/架空/別" },
    { path: "/架空/lane-2" },
  ]

  it("ACTIVE・LEFTOVER のレーンを起点の直後へ移し、レーンの印をつける", () => {
    const lanes = parseLanes(
      [
        line("架空乙", "LEFTOVER", "/架空/lane-2", "/架空/本体"),
        line("架空甲", "ACTIVE", "/架空/lane-1", "/架空/別"),
      ].join("\n"),
    )

    expect(attachLanes(worktrees, lanes)).toEqual([
      { path: "/架空/本体" },
      { path: "/架空/lane-2", lane: { task: "架空乙", state: "LEFTOVER" } },
      { path: "/架空/別" },
      { path: "/架空/lane-1", lane: { task: "架空甲", state: "ACTIVE" } },
    ])
  })

  it("起点が並びに無いレーンは、動かさずに印だけつける", () => {
    const lanes = parseLanes(line("架空乙", "ACTIVE", "/架空/lane-1", "/架空/無い"))

    expect(attachLanes(worktrees, lanes)).toEqual([
      { path: "/架空/本体" },
      { path: "/架空/lane-1", lane: { task: "架空乙", state: "ACTIVE" } },
      { path: "/架空/別" },
      { path: "/架空/lane-2" },
    ])
  })

  it("GONE と、作業ツリーが並びに無いレーンは無視する", () => {
    const lanes = parseLanes(
      [
        line("架空甲", "GONE", "/架空/lane-1", "/架空/本体"),
        line("架空丙", "ACTIVE", "/架空/無い-2", "/架空/本体"),
      ].join("\n"),
    )

    expect(attachLanes(worktrees, lanes)).toEqual(worktrees)
  })

  it("起点が別のレーンの作業ツリーのレーンは、動かさずに印だけつける", () => {
    const lanes = parseLanes(
      [
        line("架空甲", "ACTIVE", "/架空/lane-1", "/架空/本体"),
        line("架空乙", "ACTIVE", "/架空/lane-2", "/架空/lane-1"),
      ].join("\n"),
    )

    expect(attachLanes(worktrees, lanes)).toEqual([
      { path: "/架空/本体" },
      { path: "/架空/lane-1", lane: { task: "架空甲", state: "ACTIVE" } },
      { path: "/架空/別" },
      { path: "/架空/lane-2", lane: { task: "架空乙", state: "ACTIVE" } },
    ])
  })
})
