import { describe, expect, it } from "vitest"

import {
  decideLaunchKind,
  worktreeRootsOf,
} from "../../../../src/server/checkout/core/launch-kind.ts"

const MAIN_ROOT = "/repo/main"

/** `tsukumo` を本体のチェックアウトの `bin/tsukumo` で打ったとき。 */
const MAIN_LAUNCH = {
  throughBin: true,
  driver: "sdk",
  devServer: false,
  ownRoot: MAIN_ROOT,
  mainRoot: MAIN_ROOT,
} as const

describe("decideLaunchKind", () => {
  it("本体のチェックアウトの bin/tsukumo だけが、常駐のサーバへの入口になる", () => {
    expect(decideLaunchKind(MAIN_LAUNCH)).toEqual({ kind: "resident-entry" })
  })

  it.each([
    ["src/cli.ts の直打ち", { throughBin: false }],
    ["疑似セッション", { driver: "fake" }],
    ["--dev", { devServer: true }],
    ["本体でないチェックアウト", { ownRoot: "/repo/wt" }],
  ] as const)("%s は開発用のインスタンスになる", (_name, change) => {
    expect(decideLaunchKind({ ...MAIN_LAUNCH, ...change })).toEqual({ kind: "development" })
  })

  it("本体の根を読めなければ、理由を添えて開発用のインスタンスになる", () => {
    const { mainRoot: _, ...launch } = MAIN_LAUNCH

    expect(decideLaunchKind(launch)).toEqual({
      kind: "development",
      notice: expect.stringContaining("git"),
    })
  })
})

describe("worktreeRootsOf", () => {
  it("worktree の行だけを拾い、空白や改行を含むパスもそのまま返す", () => {
    const porcelain = [
      "worktree /repo/main",
      "HEAD 0000000000000000000000000000000000000000",
      "branch refs/heads/main",
      "",
      "worktree /repo/a b\nc",
      "HEAD 0000000000000000000000000000000000000000",
      "detached",
      "locked",
      "",
    ].join("\0")

    expect(worktreeRootsOf(porcelain)).toEqual(["/repo/main", "/repo/a b\nc"])
  })

  it("空の出力からは何も拾わない", () => {
    expect(worktreeRootsOf("")).toEqual([])
  })
})
