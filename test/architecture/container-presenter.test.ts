import { describe, expect, it } from "vitest"

import { listSourceFiles, SRC_ROOT } from "./source-file.ts"

const PRESENTER_FILE = /\/presentational-([^/]+\.tsx)$/

const UNPAIRED_PRESENTERS = {} as const satisfies Record<string, string>

describe("container / presenter の分担", () => {
  it("presentational-<名前>.tsx の隣に <名前>.tsx がある（許可表を除く）", () => {
    const files = new Set(browserFiles())
    const unpaired = presenterFiles().filter((relPath) => !hasContainer(relPath, files))

    expect(frozenDiff(unpaired, UNPAIRED_PRESENTERS)).toEqual({ added: [], stale: [] })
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

function hasContainer(relPath: string, files: ReadonlySet<string>): boolean {
  return files.has(relPath.replace(PRESENTER_FILE, "/$1"))
}

function browserFiles(): readonly string[] {
  return listSourceFiles(SRC_ROOT).filter((relPath) => relPath.startsWith("browser/"))
}
