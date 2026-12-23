import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it, vi } from "vitest"

import {
  createSkippedPackWarner,
  listCharacterPacks,
} from "../../../../src/server/character-pack/adapter/character-pack-list.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("character-pack-list")

function writePack(root: string, name: string): void {
  const packDir = join(root, name)
  mkdirSync(packDir, { recursive: true })
  writeFileSync(
    join(packDir, "character.json"),
    JSON.stringify({ portraits: { default: "a.svg" } }),
  )
}

describe("listCharacterPacks の名前の検査", () => {
  it("名前がパックの名前として通らないディレクトリは、定義があっても一覧に出ない", () => {
    const roots = { bundled: join(dir(), "bundled"), home: join(dir(), "home") }
    writePack(roots.bundled, "spirit")
    writePack(roots.home, "日本語の名前")
    writePack(roots.home, "with space")

    expect(listCharacterPacks(join(dir(), "cwd"), roots).map((pack) => pack.name)).toEqual([
      "spirit",
    ])
  })

  it("同じ関数を持ち回って引き直しても、同じ名前の警告は1回だけ出る", () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true)
    const roots = { bundled: join(dir(), "bundled"), home: join(dir(), "home") }
    writePack(roots.home, "with space")
    const warnSkipped = createSkippedPackWarner()

    listCharacterPacks(join(dir(), "cwd"), roots, warnSkipped)
    listCharacterPacks(join(dir(), "cwd"), roots, warnSkipped)

    expect(stderr).toHaveBeenCalledTimes(1)
  })

  it("落とした名前の警告は、名前と一覧に載せない理由を1行で出す", () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true)
    const roots = { bundled: join(dir(), "bundled"), home: join(dir(), "home") }
    writePack(roots.home, "with space")

    listCharacterPacks(join(dir(), "cwd"), roots)

    expect(stderr).toHaveBeenCalledWith(
      "tsukumo: キャラクターパック「with space」は名前が半角英数字と . _ - だけではないので、一覧に載せません\n",
    )
  })
})
