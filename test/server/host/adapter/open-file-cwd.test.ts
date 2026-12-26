// ホストでファイルを開く操作が、相対パスを tsukumo の process.cwd() ではなく渡した cwd から解くことを、PATH の先頭に置いた偽のコマンドで見る。

import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { afterEach, describe, expect, test, vi } from "vitest"

import { createBrowserHost } from "../../../../src/server/host/adapter/browser-host.ts"
import { createCmuxHost } from "../../../../src/server/host/adapter/cmux-host.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("open-file-cwd")

/** セッションの作業先から見た相対パス。 */
const RELATIVE_PATH = "notes/fictional.txt"

afterEach(() => {
  vi.unstubAllEnvs()
})

/** 受けた作業ディレクトリと引数を1行ずつ書いて 0 で終わる偽の `command` を PATH の先頭に置き、書いた行を読む関数を返す。 */
function fakeCommand(command: string): () => readonly string[] {
  const bin = join(dir(), "bin")
  const record = join(dir(), "record.txt")
  mkdirSync(bin)
  writeFileSync(
    join(bin, command),
    `#!/bin/sh\n{ pwd -P; for arg in "$@"; do printf '%s\\n' "$arg"; done; } > '${record}'\n`,
  )
  chmodSync(join(bin, command), 0o755)
  vi.stubEnv("PATH", `${bin}:/usr/bin:/bin`)
  return () => readFileSync(record, "utf8").trimEnd().split("\n")
}

/** セッションの作業先。一時ディレクトリの下なので、tsukumo の process.cwd() とは違う。 */
function sessionCwd(): string {
  const cwd = join(dir(), "worktree")
  mkdirSync(cwd)
  return cwd
}

describe("ホストでファイルを開く操作の基点", () => {
  test("cmux は相対パスを渡した cwd から絶対パスにして `cmux open` に渡す", async () => {
    const recorded = fakeCommand("cmux")
    const cwd = sessionCwd()

    const result = await createCmuxHost({ env: process.env }).openFile({ path: RELATIVE_PATH, cwd })

    expect(result).toEqual({ kind: "ok" })
    expect(recorded().slice(1)).toEqual(["open", join(cwd, RELATIVE_PATH), "--focus", "true"])
  })

  test("cmux はサーバ自身の環境でなく、渡した環境で呼ぶ", async () => {
    const recorded = fakeCommand("cmux")
    const terminalEnv = { ...process.env }
    vi.unstubAllEnvs()

    const result = await createCmuxHost({ env: terminalEnv }).openFile({
      path: RELATIVE_PATH,
      cwd: sessionCwd(),
    })

    expect(result).toEqual({ kind: "ok" })
    expect(recorded()).toContain("open")
  })

  test("ブラウザは相対パスを渡した cwd から絶対パスにして `open` に渡す", async () => {
    const recorded = fakeCommand("open")
    const cwd = sessionCwd()

    const result = await createBrowserHost().openFile({ path: RELATIVE_PATH, cwd })

    expect(result).toEqual({ kind: "ok" })
    expect(recorded().slice(1)).toEqual(["--", join(cwd, RELATIVE_PATH)])
  })
})
