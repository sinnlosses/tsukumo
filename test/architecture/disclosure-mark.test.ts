// 開閉の印を字形の三角で書かず、`ui/` の `DisclosureMark`（右向きの山形が開くと下向きに回る）で描くことの検査。
// 字形の三角は箇条書きの点と見分けにくく、押せるとも、押すと何が出るかとも読めない。
// 並べ替えの向き（▲▼）と差の印（▲▼）は開閉ではないので対象の外。

import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

import { listSourceFiles, SRC_ROOT } from "./source-file.ts"

const DISCLOSURE_GLYPHS = /[▸▹▾▿▴▵◂◃►▻▶▷◀◁]/u

describe("開閉の印", () => {
  it("src/browser/ の .ts・.tsx に、開閉の印に使う字形の三角が無い", () => {
    const offenders = listSourceFiles(SRC_ROOT)
      .filter((relPath) => relPath.startsWith("browser/"))
      .flatMap((relPath) =>
        readFileSync(`${SRC_ROOT}/${relPath}`, "utf8")
          .split("\n")
          .flatMap((line, index) =>
            DISCLOSURE_GLYPHS.test(line) ? [`src/${relPath}:${String(index + 1)}`] : [],
          ),
      )

    expect(offenders.join("\n"), "開閉の印は ui/disclosure の DisclosureMark で描く").toBe("")
  })
})
