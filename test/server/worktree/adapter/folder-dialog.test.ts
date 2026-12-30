import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { createFolderDialog } from "../../../../src/server/worktree/adapter/folder-dialog.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const tempDir = useTempDir("folder-dialog")

/**
 * `osascript` の代わりに `body` を走らせるシェルのスクリプトを置き、それだけが引ける `PATH` のダイアログを返す。
 * 本物の `osascript` は `PATH` に入らないので、利用者の画面には何も開かない。
 */
function dialogWith(body: string) {
  const directory = tempDir()
  writeFileSync(join(directory, "osascript"), `#!/bin/sh\n${body}\n`, { mode: 0o755 })
  return createFolderDialog({ env: { PATH: directory }, signal: new AbortController().signal })
}

describe("フォルダを選ぶダイアログ", () => {
  it("選んだフォルダを、末尾の / を除いたパスで返す", async () => {
    const choose = dialogWith("printf '/架空/選んだ フォルダ/\\n'")

    expect(await choose()).toEqual({ kind: "chosen", path: "/架空/選んだ フォルダ" })
  })

  it("取り消しは、理由の文の言語によらず失敗と区別する", async () => {
    const choose = dialogWith(
      "printf '0:60: execution error: 架空の取り消しの文 (-128)\\n' >&2; exit 1",
    )

    expect(await choose()).toEqual({ kind: "cancelled" })
  })

  it("開けなければ、定型文の理由を返す", async () => {
    const choose = dialogWith("printf '0:60: execution error: 架空の失敗 (-1713)\\n' >&2; exit 1")

    expect(await choose()).toEqual({
      kind: "unavailable",
      reason: "フォルダを選ぶダイアログを開けなかった。場所の欄にパスを入力する",
    })
  })

  it("開いているあいだに呼ばれても、起こすのは1回で、同じ結果を返す", async () => {
    const launches = join(tempDir(), "launches")
    const release = join(tempDir(), "release")
    const choose = dialogWith(
      [
        `echo launched >> "${launches}"`,
        `while [ ! -e "${release}" ]; do /bin/sleep 0.01; done`,
        "echo /架空/選んだ/",
      ].join("\n"),
    )

    const first = choose()
    const second = choose()
    writeFileSync(release, "")

    const chosen = { kind: "chosen", path: "/架空/選んだ" }
    expect(await Promise.all([first, second])).toEqual([chosen, chosen])
    expect(existsSync(launches) && readFileSync(launches, "utf8")).toBe("launched\n")
  })
})
