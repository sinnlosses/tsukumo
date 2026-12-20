// `tw status --lanes` の読み方と、作業ツリーの並びへの入れ子の当て方を検証する。

import { describe, expect, test } from "vitest"

import { attachLanes, parseLanes } from "../../../scripts/hub/lane-list.ts"

const line = (task: string, state: string, worktree: string, origin: string): string =>
  ["LANE", task, state, worktree, origin].join("\t")

describe("parseLanes", () => {
  test("LANE の行を列で読む", () => {
    expect(parseLanes(`${line("架空甲", "ACTIVE", "/架空/lane-1", "/架空/本体")}\n`)).toEqual([
      { task: "架空甲", state: "ACTIVE", worktree: "/架空/lane-1", origin: "/架空/本体" },
    ])
  })

  test("形が違う行・列が足りない行・知らない状態は落とす", () => {
    const output = [
      "MISSING",
      ["LANE", "架空乙", "ACTIVE", "/架空/lane-2"].join("\t"),
      line("架空丙", "UNKNOWN", "/架空/lane-3", "/架空/本体"),
      ["OTHER", "架空丁", "ACTIVE", "/架空/lane-4", "/架空/本体"].join("\t"),
      line("架空戊", "GONE", "/架空/lane-5", "/架空/本体"),
    ].join("\n")

    expect(parseLanes(output).map(({ task }) => task)).toEqual(["架空戊"])
  })
})

describe("attachLanes", () => {
  const worktrees = [
    { path: "/架空/本体" },
    { path: "/架空/lane-1" },
    { path: "/架空/別" },
    { path: "/架空/lane-2" },
  ]

  test("ACTIVE・LEFTOVER のレーンを起点の直後へ移し、レーンの印をつける", () => {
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

  test("GONE と、起点か作業ツリーが並びに無いレーンは入れ子にせず、並びのまま", () => {
    const lanes = parseLanes(
      [
        line("架空甲", "GONE", "/架空/lane-1", "/架空/本体"),
        line("架空乙", "ACTIVE", "/架空/lane-2", "/架空/無い"),
        line("架空丙", "ACTIVE", "/架空/無い-2", "/架空/本体"),
      ].join("\n"),
    )

    expect(attachLanes(worktrees, lanes)).toEqual(worktrees)
  })

  test("読めなかった（レーンが空）ときは並びのまま", () => {
    expect(attachLanes(worktrees, [])).toEqual(worktrees)
  })

  test("起点が別のレーンの作業ツリーなら、そのレーンは入れ子にしない", () => {
    const lanes = parseLanes(
      [
        line("架空甲", "ACTIVE", "/架空/lane-1", "/架空/本体"),
        line("架空乙", "ACTIVE", "/架空/lane-2", "/架空/lane-1"),
      ].join("\n"),
    )

    expect(attachLanes(worktrees, lanes).map(({ path }) => path)).toEqual([
      "/架空/本体",
      "/架空/lane-1",
      "/架空/別",
      "/架空/lane-2",
    ])
  })
})
