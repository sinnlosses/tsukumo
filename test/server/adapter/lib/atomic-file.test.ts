import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import {
  sweepStaleTempFiles,
  tempPathOf,
  writeFileAtomic,
} from "../../../../src/server/adapter/lib/atomic-file.ts"

const TWO_MINUTES_MS = 120_000

function nowMs(): number {
  return Temporal.Now.instant().epochMilliseconds
}
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("atomic-file")

describe("writeFileAtomic", () => {
  it("書いた中身をそのまま読める", () => {
    const path = join(dir(), "value.json")
    writeFileAtomic(path, "架空の中身")
    expect(readFileSync(path, "utf8")).toBe("架空の中身")
  })

  it("既存のファイルを置き換え、一時ファイルを残さない", () => {
    const path = join(dir(), "value.json")
    writeFileSync(path, "古い中身")
    writeFileAtomic(path, "新しい中身")
    expect(readFileSync(path, "utf8")).toBe("新しい中身")
    expect(readdirSync(dir())).toEqual(["value.json"])
  })

  it("置き換えに失敗したら例外を投げ、一時ファイルを残さず元も変えない", () => {
    const path = join(dir(), "occupied")
    mkdirSync(path)
    writeFileSync(join(path, "inner.txt"), "元の中身")
    expect(() => writeFileAtomic(path, "新しい中身")).toThrow("EISDIR")
    expect(readdirSync(dir())).toEqual(["occupied"])
    expect(readFileSync(join(path, "inner.txt"), "utf8")).toBe("元の中身")
  })

  it("書き込み先が symlink なら symlink を残してリンク先を置き換える", () => {
    const real = join(dir(), "real.json")
    const link = join(dir(), "link.json")
    writeFileSync(real, "古い中身")
    symlinkSync(real, link)
    writeFileAtomic(link, "新しい中身")
    expect(lstatSync(link).isSymbolicLink()).toBe(true)
    expect(readFileSync(real, "utf8")).toBe("新しい中身")
    expect(readdirSync(dir()).toSorted()).toEqual(["link.json", "real.json"])
  })

  it("書けない場所では例外を投げる", () => {
    expect(() => writeFileAtomic(join(dir(), "no-such-dir", "value.json"), "中身")).toThrow(
      "ENOENT",
    )
  })
})

describe("sweepStaleTempFiles", () => {
  it("古い一時ファイルは消し、新しいものと本体は残す（下のディレクトリも見る）", () => {
    const sub = join(dir(), "diary")
    mkdirSync(sub)
    const stale = join(sub, "value.json.0123456789ab.tmp")
    const body = join(sub, "value.json")
    writeFileSync(stale, "途中")
    writeFileSync(body, "本体")
    const fresh = join(dir(), "state.json.ba9876543210.tmp")
    writeFileSync(fresh, "書き込み中")
    const later = nowMs() + TWO_MINUTES_MS

    sweepStaleTempFiles(dir(), later)
    expect(existsSync(stale)).toBe(false)
    expect(existsSync(body)).toBe(true)
    expect(existsSync(fresh)).toBe(false)

    writeFileSync(fresh, "書き込み中")
    sweepStaleTempFiles(dir(), nowMs())
    expect(existsSync(fresh)).toBe(true)
  })

  it("一時の名前のディレクトリも、古ければ中身ごと消し、新しければ残す", () => {
    const dated = join(dir(), "report-archive", "2026-01-02")
    const building = tempPathOf(join(dated, "030405-toolu_1"))
    const placed = join(dated, "040506-toolu_2")
    mkdirSync(join(building, "images"), { recursive: true })
    writeFileSync(join(building, "images", "1.png"), "途中")
    mkdirSync(placed)

    sweepStaleTempFiles(dir(), nowMs())
    expect(existsSync(join(building, "images", "1.png"))).toBe(true)

    sweepStaleTempFiles(dir(), nowMs() + TWO_MINUTES_MS)
    expect(readdirSync(dated)).toEqual(["040506-toolu_2"])
  })

  it("一時ファイルの形でない名前は古くても消さない", () => {
    const other = join(dir(), "notes.tmp")
    writeFileSync(other, "利用者のファイル")
    sweepStaleTempFiles(dir(), nowMs() + TWO_MINUTES_MS)
    expect(existsSync(other)).toBe(true)
  })

  it("無いディレクトリでは何もしない", () => {
    expect(() => sweepStaleTempFiles(join(dir(), "none"), nowMs())).not.toThrow()
  })
})
