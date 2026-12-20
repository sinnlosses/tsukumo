// 部屋の追加の本文から cwd を決める境界の parse を検証する。ファイルの有無は引数の関数で決める。

import { describe, expect, test } from "vitest"

import { parseAddRoomBody } from "../../../scripts/hub/room-operation.ts"

const HOME = "/架空/ホーム"
const DIRECTORIES = [`${HOME}/作業場`, "/架空/作業-2", "/架空/外/場所"]
const CONTEXT = {
  worktrees: [{ path: "/架空/作業-2", branch: "作業-2" }],
  home: HOME,
  isDirectory: (path: string) => DIRECTORIES.includes(path),
}

describe("parseAddRoomBody", () => {
  test.each([
    [
      "部屋の無い作業ツリーの一覧にあるパス",
      { place: "worktree", path: "/架空/作業-2" },
      "/架空/作業-2",
    ],
    [
      "絶対パスの実在するディレクトリ",
      { place: "directory", path: "/架空/外/場所" },
      "/架空/外/場所",
    ],
    [
      "~/ で始まるパスはホームに展開する",
      { place: "directory", path: "~/作業場" },
      `${HOME}/作業場`,
    ],
    [
      ".. を含む絶対パスは畳んでから確かめる",
      { place: "directory", path: "/架空/外/x/../場所" },
      "/架空/外/場所",
    ],
  ])("%s は受ける", (_name, request, cwd) => {
    expect(parseAddRoomBody(JSON.stringify(request), CONTEXT)).toEqual({ kind: "ok", cwd })
  })

  test.each([
    [
      "一覧に無い作業ツリーのパス",
      { place: "worktree", path: "/架空/外/場所" },
      "部屋の無い作業ツリーでない",
    ],
    ["相対パス", { place: "directory", path: "作業場" }, "絶対パスか ~/ で始まるパスで入れる"],
    [
      "~ のあとに / の無いパス",
      { place: "directory", path: "~作業場" },
      "絶対パスか ~/ で始まるパスで入れる",
    ],
    ["実在しないパス", { place: "directory", path: "/架空/無い" }, "実在するディレクトリでない"],
    [
      "ディレクトリでないパス（ファイル）",
      { place: "directory", path: "/架空/外/場所/a.txt" },
      "実在するディレクトリでない",
    ],
    ["場所の種類が無い", { path: "/架空/外/場所" }, "本文の形が違う"],
  ])("%s は理由つきで断る", (_name, request, reason) => {
    expect(parseAddRoomBody(JSON.stringify(request), CONTEXT)).toMatchObject({
      kind: "invalid",
      reason: expect.stringContaining(reason),
    })
  })

  test.each([
    ["大きすぎる本文", undefined, "本文が大きすぎる"],
    ["JSON でない本文", "place=directory", "本文の形が違う"],
  ])("%s は断る", (_name, body, reason) => {
    expect(parseAddRoomBody(body, CONTEXT)).toEqual({ kind: "invalid", reason })
  })
})
