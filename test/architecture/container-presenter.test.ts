import { describe, expect, it } from "vitest"

import { descendants, objectField, stringField } from "../../scripts/dev/lib/ast-node.ts"
import { exportedSymbols } from "../../scripts/dev/lib/export-symbol.ts"
import { listSourceFiles, parseSourceProgram, readSourceFile, SRC_ROOT } from "./source-file.ts"

const HOOK_NAME = /^use([A-Z]|$)/
const PRESENTER_FILE = /\/presentational-([^/]+\.tsx)$/

const HOOK_CALLING_PRESENTERS = {} as const satisfies Record<string, string>

const UNPAIRED_PRESENTERS = {} as const satisfies Record<string, string>

const HOOKLESS_HOOK_FILES = {} as const satisfies Record<string, string>

describe("container / presenter の分担", () => {
  it("presentational-*.tsx はフックを呼ばない（許可表を除く）", () => {
    expect(frozenDiff(presenterFiles().filter(callsHook), HOOK_CALLING_PRESENTERS)).toEqual({
      added: [],
      stale: [],
    })
  })

  it("presentational-<名前>.tsx の隣に <名前>.tsx がある（許可表を除く）", () => {
    const files = new Set(browserFiles())
    const unpaired = presenterFiles().filter((relPath) => !hasContainer(relPath, files))

    expect(frozenDiff(unpaired, UNPAIRED_PRESENTERS)).toEqual({ added: [], stale: [] })
  })

  it("hooks/ のファイルはフックを1つ以上公開する（許可表を除く）", () => {
    const hookless = hookDirectoryFiles().filter((relPath) => !exportsHook(relPath))

    expect(frozenDiff(hookless, HOOKLESS_HOOK_FILES)).toEqual({ added: [], stale: [] })
  })
})

function frozenDiff(
  violations: readonly string[],
  allowed: Readonly<Record<string, string>>,
): { readonly added: readonly string[]; readonly stale: readonly string[] } {
  const found = new Set(violations)
  return {
    added: violations.filter((relPath) => !Object.hasOwn(allowed, relPath)),
    stale: Object.keys(allowed).filter((relPath) => !found.has(relPath)),
  }
}

function presenterFiles(): readonly string[] {
  return browserFiles().filter((relPath) => PRESENTER_FILE.test(relPath))
}

function callsHook(relPath: string): boolean {
  return descendants(parseSourceProgram(readSourceFile(relPath), relPath)).some((node) => {
    const callee = objectField(node, "callee")
    return (
      stringField(node, "type") === "CallExpression" &&
      stringField(callee, "type") === "Identifier" &&
      HOOK_NAME.test(stringField(callee, "name") ?? "")
    )
  })
}

function hasContainer(relPath: string, files: ReadonlySet<string>): boolean {
  return files.has(relPath.replace(PRESENTER_FILE, "/$1"))
}

function hookDirectoryFiles(): readonly string[] {
  return browserFiles().filter((relPath) => relPath.split("/").slice(0, -1).includes("hooks"))
}

function exportsHook(relPath: string): boolean {
  return exportedSymbols(parseSourceProgram(readSourceFile(relPath), relPath)).some(({ name }) =>
    HOOK_NAME.test(name),
  )
}

function browserFiles(): readonly string[] {
  return listSourceFiles(SRC_ROOT).filter((relPath) => relPath.startsWith("browser/"))
}
