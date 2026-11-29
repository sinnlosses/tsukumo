// 作業ツリーの根が、環境変数、無ければ入力の cwd から、絶対パスのときだけ決まることを確かめる。

import { afterEach, describe, expect, test, vi } from "vitest"

import {
  findWorktreeShellWriteDenial,
  readWorkRoot,
} from "../../../../scripts/hook/lib/worktree-shell-write.ts"
import { bashCall } from "../../../fixture/bash-hook-call.ts"

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("findWorktreeShellWriteDenial の拒否文の1行目", () => {
  const firstLine = (command: string): string | undefined =>
    findWorktreeShellWriteDenial(bashCall(command), "/work")?.refusal.split("\n")[0]

  test.each([
    [
      "python-write",
      `python3 -c "open('/work/a.txt','w').write('x')"`,
      ["Edit ツール", "Write ツール", "rewrite-file.ts"],
    ],
    [
      "node-write",
      `node -e "require('fs').writeFileSync('/work/a.txt','x')"`,
      ["Edit ツール", "Write ツール", "rewrite-file.ts"],
    ],
    ["sed-in-place", "sed -i s/a/b/ /work/a.txt", ["Edit ツール", "rewrite-file.ts"]],
    ["perl-in-place", "perl -pi -e s/a/b/ /work/a.txt", ["Edit ツール", "rewrite-file.ts"]],
    ["redirect-write", "echo x > /work/a.txt", ["Write ツール", "rewrite-file.ts"]],
    ["tee-write", "echo x | tee /work/a.txt", ["Write ツール", "rewrite-file.ts"]],
    ["copy-write", "cp /tmp/a.txt /work/a.txt", ["Write ツール", "rewrite-file.ts"]],
  ])("%s は代わりの道具を名指す", (_rule, command, tools) => {
    const line = firstLine(command)
    for (const tool of tools) {
      expect(line).toContain(tool)
    }
  })

  test("未解決の書き先も同じ系統の1行目", () => {
    const line = firstLine("echo x > $TARGET")
    expect(line).toContain("Write ツール")
    expect(line).toContain("rewrite-file.ts")
  })
})

describe("readWorkRoot", () => {
  test("環境変数が絶対パスならその値", () => {
    vi.stubEnv("CLAUDE_PROJECT_DIR", "/work/a")
    expect(readWorkRoot(bashCall("ls", { cwd: "/work/b" }))).toBe("/work/a")
  })

  test("環境変数が空なら入力の cwd", () => {
    vi.stubEnv("CLAUDE_PROJECT_DIR", "")
    expect(readWorkRoot(bashCall("ls", { cwd: "/work/b" }))).toBe("/work/b")
  })

  test("環境変数が相対パスなら cwd へ回らず決まらない", () => {
    vi.stubEnv("CLAUDE_PROJECT_DIR", "relative/dir")
    expect(readWorkRoot(bashCall("ls", { cwd: "/work/b" }))).toBeUndefined()
  })

  test("環境変数が空で cwd が無い、または相対パスなら決まらない", () => {
    vi.stubEnv("CLAUDE_PROJECT_DIR", "")
    expect(readWorkRoot(bashCall("ls"))).toBeUndefined()
    expect(readWorkRoot(bashCall("ls", { cwd: "b" }))).toBeUndefined()
  })
})
