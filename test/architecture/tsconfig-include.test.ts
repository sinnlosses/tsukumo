import { globSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"
import { z } from "zod"

import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { listSourceFiles } from "./source-file.ts"

const SOURCE_ROOTS = ["src", "test", "scripts"] as const

const CONFIG_FILES = ["vite.config.ts", "playwright.config.ts"] as const

const rootConfigSchema = z.object({
  references: z.array(z.object({ path: z.string() })),
})

const scopeConfigSchema = z.object({
  include: z.array(z.string()),
  exclude: z.array(z.string()).default([]),
})

describe("tsconfig の読み込みの範囲", () => {
  it("src・test・scripts の .ts・.tsx と設定ファイルは、どれかの references の include に入る", () => {
    const { references } = rootConfigSchema.parse(readJson("tsconfig.json"))
    const covered = new Set(references.flatMap(({ path }) => scopeFiles(path)))

    const expected = [
      ...SOURCE_ROOTS.flatMap((root) =>
        listSourceFiles(`${REPOSITORY_ROOT}/${root}`).map((relPath) => `${root}/${relPath}`),
      ),
      ...CONFIG_FILES,
    ]
    const missing = expected
      .filter((file) => !covered.has(file))
      .map(
        (file) =>
          `${file} は tsconfig.json の references（${references.map(({ path }) => path).join("・")}）のどの include にも入らない`,
      )

    expect(missing).toEqual([])
  })
})

function scopeFiles(configPath: string): readonly string[] {
  const { include, exclude } = scopeConfigSchema.parse(readJson(configPath))
  const excluded = new Set(globSync(exclude, { cwd: REPOSITORY_ROOT }))
  return globSync(include, { cwd: REPOSITORY_ROOT }).filter((file) => !excluded.has(file))
}

function readJson(relPath: string): unknown {
  return JSON.parse(readFileSync(join(REPOSITORY_ROOT, relPath), "utf8"))
}
