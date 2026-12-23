import { mkdirSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"

import { describe, expect, it, vi } from "vitest"

import { bundledFilePath } from "../../../../src/server/adapter/bundled-path.ts"
import {
  characterChangedEvent,
  listCharacterPacks,
} from "../../../../src/server/character-pack/adapter/character-pack-list.ts"
import { isEditableCharacterPack } from "../../../../src/server/character-pack/adapter/character-pack-permission.ts"
import { readStartupCharacterPack } from "../../../../src/server/character-pack/adapter/character-pack.ts"
import { DEFINITION_JSON } from "../../../fixture/bundled-character-pack.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("character-pack-unreadable")

const TRAILING_COMMA = `${DEFINITION_JSON.slice(0, -1)},}`

function roots(): { readonly bundled: string; readonly home: string } {
  return { bundled: join(dir(), "bundled"), home: join(dir(), "home") }
}

function cwd(): string {
  return join(dir(), "cwd")
}

function writePack(root: string, name: string, definition: string): string {
  const packDir = join(root, name)
  mkdirSync(packDir, { recursive: true })
  writeFileSync(join(packDir, "character.json"), definition)
  return packDir
}

describe("listCharacterPacks（読めない定義）", () => {
  it("ホームの読めない版は同名の同梱の版を隠さず、同梱の版にホームが読めない知らせを付ける", () => {
    const bundled = writePack(roots().bundled, "kureha", DEFINITION_JSON)
    writePack(roots().home, "kureha", TRAILING_COMMA)

    const [kureha] = listCharacterPacks(cwd(), roots())

    expect(kureha?.dir).toBe(bundled)
    expect(kureha?.definition?.name).toBe("架空の精霊")
    expect(kureha?.unreadableDefinition).toEqual({ problem: "unreadable", place: "home" })
  })

  it("読める版が無ければ最優先の版を出し、最上位がオブジェクトでなければ not-object を知らせる", () => {
    const home = writePack(roots().home, "kureha", "[]")

    const [kureha] = listCharacterPacks(cwd(), roots())

    expect(kureha?.dir).toBe(home)
    expect(kureha?.definition).toBeUndefined()
    expect(kureha?.unreadableDefinition).toEqual({ problem: "not-object", place: "home" })
  })

  it("読めるホームの版に上書きされた同梱の版が読めなくても、知らせない", () => {
    writePack(roots().bundled, "kureha", TRAILING_COMMA)
    const home = writePack(roots().home, "kureha", DEFINITION_JSON)

    const [kureha] = listCharacterPacks(cwd(), roots())

    expect(kureha?.dir).toBe(home)
    expect(kureha?.unreadableDefinition).toBeUndefined()
  })

  it("読めない知らせのあるパックは画面から変えられず、一覧の1件にも知らせが載る", () => {
    writePack(roots().bundled, "kureha", DEFINITION_JSON)
    writePack(roots().home, "kureha", TRAILING_COMMA)
    const [kureha] = listCharacterPacks(cwd(), roots())
    if (kureha === undefined) {
      throw new Error("一覧が空")
    }

    const event = characterChangedEvent(kureha, [kureha], cwd(), roots())

    expect(isEditableCharacterPack(kureha, cwd())).toBe(false)
    expect(event.kind === "character-changed" ? event.packs[0] : undefined).toMatchObject({
      character: { editable: false },
      unreadableDefinition: { problem: "unreadable", place: "home" },
    })
  })
})

describe("readStartupCharacterPack（読めないパックの指定）", () => {
  const DEFAULT_DIR = bundledFilePath("characters", "tsukumo-spirit")

  it.each([
    ["存在しないディレクトリ", (): string => join(dir(), "no-such-pack"), "が無い"],
    ["末尾カンマの定義", (): string => writePack(dir(), "kureha", TRAILING_COMMA), "が読めない"],
    ["配列の定義", (): string => writePack(dir(), "kureha", "[]"), "の形が違う"],
  ])("%s を指すと、警告を1行出して同梱の既定で起動する", (_, place, reason) => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true)
    const specified = place()

    const pack = readStartupCharacterPack(cwd(), { kind: "directory", path: specified })

    expect(pack.dir).toBe(DEFAULT_DIR)
    expect(pack.definition).toBeDefined()
    expect(stderr).toHaveBeenCalledTimes(1)
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(`「${basename(specified)}」は定義（character.json）${reason}ので`),
    )
  })

  it("読めるパックを指せば、警告せずにそのパックで起動する", () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true)
    const packDir = writePack(dir(), "kureha", DEFINITION_JSON)

    const pack = readStartupCharacterPack(cwd(), { kind: "directory", path: packDir })

    expect(pack.dir).toBe(packDir)
    expect(stderr).not.toHaveBeenCalled()
  })
})
