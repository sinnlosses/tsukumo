import { describe, expect, it } from "vitest"

import { findSupersededAdrReferences } from "../../../scripts/document/superseded-adr-reference.ts"

const COLOR = "docs/architecture/screen-design/color.md"

const ADRS = [
  { fileName: "0057-stage-and-paper-layout.md", text: adr("舞台と紙", "置き換え済み（→ 0058）") },
  { fileName: "0058-three-column-single-stream.md", text: adr("3列と1本の流れ", "採用") },
  { fileName: "0001-abolished.md", text: adr("やめた決定", "廃止") },
  { fileName: "0002-partial.md", text: adr("一部を上書きされた決定", "一部置き換え（→ 0058）") },
  { fileName: "0003-moved.md", text: adr("正典へ移した決定", `置き換え済み（→ \`${COLOR}\`）`) },
]

function adr(title: string, status: string): string {
  return `# ${title}\n\nステータス: ${status}\n\n本文\n`
}

function find(text: string) {
  return findSupersededAdrReferences(ADRS, [{ path: "sample.md", text }])
}

describe("findSupersededAdrReferences", () => {
  it("置き換え済みの ADR だけを指すファイルを、置き換え先と一緒に返す", () => {
    expect(find("`docs/architecture/adr/0057-stage-and-paper-layout.md` に決めた")).toEqual([
      { path: "sample.md", adr: "0057", replacement: "0058" },
    ])
  })

  it.each([
    "ADR 0057 を `docs/architecture/adr/0058-three-column-single-stream.md` が置き換えた",
    "ADR 0057（→ 0058）に決めた",
  ])("置き換え先を併記したファイルは返さない: %s", (text) => {
    expect(find(text)).toEqual([])
  })

  it("正典のパスへ移した ADR だけを指すファイルを、そのパスと一緒に返す", () => {
    expect(find("ADR 0003 に決めた")).toEqual([
      { path: "sample.md", adr: "0003", replacement: COLOR },
    ])
  })

  it("移した先の正典のパスを併記したファイルと、移した先の正典そのものは返さない", () => {
    expect(find(`ADR 0003（今の形は \`${COLOR}\`）`)).toEqual([])
    expect(findSupersededAdrReferences(ADRS, [{ path: COLOR, text: "ADR 0003 に決めた" }])).toEqual(
      [],
    )
  })

  it("廃止の ADR を指すファイルは、置き換え先なしで返す", () => {
    expect(find("ADR 0001 に決めた")).toEqual([{ path: "sample.md", adr: "0001" }])
  })

  it.each([
    ["一部置き換えの ADR", "ADR 0002 に決めた"],
    ["採用の ADR", "ADR 0058 に決めた"],
    ["ADR への参照が無い", "本文だけ"],
  ])("%sは返さない", (_, text) => {
    expect(find(text)).toEqual([])
  })
})
