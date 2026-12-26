import { mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { countBySource } from "../../../scripts/document/hub-reference.ts"
import { describeLedgerDrifts } from "../../../scripts/document/ledger-drift.ts"
import {
  collectHistoryFileReferences,
  collectHubReferences,
  collectMissingFileReferences,
  collectMissingSourcePathReferences,
  collectStrayReferences,
} from "../../../scripts/document/lib/repository-reference.ts"
import {
  formatMissingFileReference,
  formatStrayReference,
  type StrayReference,
} from "../../../scripts/document/section-reference.ts"
import { REPOSITORY_ROOT } from "../../../scripts/shared/repository-root.ts"
import { useTempDir } from "../../fixture/temp-dir.ts"
import { FROZEN_HUB_REFERENCE_COUNTS } from "./lib/frozen-hub-reference.ts"
import { FROZEN_STRAY_REFERENCES, FROZEN_STRAY_TARGET } from "./lib/frozen-stray-reference.ts"

type FrozenStray = (typeof FROZEN_STRAY_REFERENCES)[number]

function isFrozenStrayOf(frozen: FrozenStray, stray: StrayReference): boolean {
  return (
    stray.targetPath === FROZEN_STRAY_TARGET &&
    frozen.source === stray.sourcePath &&
    frozen.line === stray.line &&
    frozen.phrase === stray.phrase
  )
}

// 正典の節を「ファイル名＋番号＋「句」」で引いている参照が、参照先に残っているかを0件に保つ。
// `docs/` の節を削る・移したときに、引かれていた句が消えたことをここで知る（拾う形と照合の
// 強さは `findSectionReferences` に書いてある）。「」の無い素のパスは、指すファイルがあるかを0件に保つ。一覧を見るだけなら
// `node scripts/document/find-stray-reference.ts`。

describe("節の参照", () => {
  it("引いている句はすべて参照先のファイルに残っている", () => {
    expect(
      collectStrayReferences(REPOSITORY_ROOT)
        .filter(
          (stray) => !FROZEN_STRAY_REFERENCES.some((frozen) => isFrozenStrayOf(frozen, stray)),
        )
        .map(formatStrayReference),
    ).toEqual([])
  })

  it("凍結した迷子の例外リストの行は、すべて今も迷子である", () => {
    const strays = collectStrayReferences(REPOSITORY_ROOT)
    const resolved = FROZEN_STRAY_REFERENCES.filter(
      (frozen) => !strays.some((stray) => isFrozenStrayOf(frozen, stray)),
    )
    expect(resolved).toEqual([])
  })

  it("docs/ 以下の .md を指すパスはすべて実在する", () => {
    expect(collectMissingFileReferences(REPOSITORY_ROOT).map(formatMissingFileReference)).toEqual(
      [],
    )
  })

  it("ハブを句付きで指す参照は、凍結した一覧の件数を超えない", () => {
    const actual = countBySource(collectHubReferences(REPOSITORY_ROOT))
    expect(
      describeLedgerDrifts(actual, FROZEN_HUB_REFERENCE_COUNTS, {
        increased: "ハブを句付きで指す参照が増えた。子のファイルを直接指す",
      }),
    ).toEqual([])
  })

  it("文書が指す test/・scripts/・src/ のパスはすべて実在する", () => {
    expect(
      collectMissingSourcePathReferences(REPOSITORY_ROOT).map(formatMissingFileReference),
      "これから置くファイルは、ディレクトリとファイル名を分けて書く（`scripts/shared/` に置く `x.ts` のように、パス全体をバッククォートで囲まない。拾う書き方は `scripts/document/source-path-reference.ts` の冒頭）",
    ).toEqual([])
  })
})

// このファイル自身も拾われる側なので、`docs/` で始まる `.md` のパスは定数から組み立てて書く。
const DOCS = "docs"

const HISTORY = `${DOCS}/history`

describe("作業ツリーから外した記録への参照", () => {
  const tempDir = useTempDir("history-reference")

  it("src/・scripts/・docs/ に tasks.md・progress.md を指す参照が無い", () => {
    expect(collectHistoryFileReferences(REPOSITORY_ROOT)).toEqual([])
  })

  it("src/・scripts/・docs/ の中の参照を拾い、残す記録・ディレクトリ名だけ・history 自身・test/ は拾わない", () => {
    const root = tempDir()
    const files: Record<string, string> = {
      "src/a.ts": `// ${HISTORY}/tasks.md\n`,
      [`${DOCS}/x.md`]: `ok\n${HISTORY}/progress.md\n`,
      [`${DOCS}/keep.md`]: `${HISTORY}/decision.md ${HISTORY}/ ${DOCS}/research/tasks.md\n`,
      [`${HISTORY}/inner.md`]: `${HISTORY}/tasks.md\n`,
      "test/t.ts": `${HISTORY}/tasks.md\n`,
    }
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(join(root, file, ".."), { recursive: true })
      writeFileSync(join(root, file), text)
    }
    expect(
      collectHistoryFileReferences(root).map(({ sourcePath, line }) => `${sourcePath}:${line}`),
    ).toEqual([`${DOCS}/x.md:2`, "src/a.ts:1"])
  })
})

describe("読む対象の集め方", () => {
  const tempDir = useTempDir("reference-scan")

  it("依存物・vendor・シンボリックリンクは読まず、ドットで始まるディレクトリの中は読む", () => {
    const root = tempDir()
    const files: Record<string, string> = {
      [`${DOCS}/index.md`]: `${DOCS}/missing-plain.md\n`,
      ".claude/rules/rule.md": `${DOCS}/missing-dot.md\n`,
      "node_modules/pkg/readme.md": `${DOCS}/missing-skipped.md\n`,
      "vendor/lib/readme.md": `${DOCS}/missing-vendor.md\n`,
      "external/x.md": `${DOCS}/missing-ext.md\n`,
      "external/vendor/y.md": `${DOCS}/missing-normal-vendor.md\n`,
      ".claude/node_modules/p/readme.md": `${DOCS}/missing-dot-parent.md\n`,
      ".claude/x/.m/vendor/w.md": `${DOCS}/missing-nested-vendor.md\n`,
      ".claude/.git/g.md": `${DOCS}/missing-dot-git.md\n`,
      [`${DOCS}/.m/dist/z.md`]: `${DOCS}/missing-dot-dist.md\n`,
    }
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(join(root, file, ".."), { recursive: true })
      writeFileSync(join(root, file), text)
    }
    symlinkSync(join(root, "external/x.md"), join(root, DOCS, "linked.md"))
    symlinkSync(join(root, "external"), join(root, DOCS, "linkdir"))
    expect(
      collectMissingFileReferences(root)
        .map(({ targetPath }) => targetPath)
        .toSorted(),
    ).toEqual([`${DOCS}/missing-dot.md`, `${DOCS}/missing-ext.md`, `${DOCS}/missing-plain.md`])
  })

  it("test/ のパスは、実在するものを通し、無いものを落とす", () => {
    const root = tempDir()
    mkdirSync(join(root, DOCS), { recursive: true })
    mkdirSync(join(root, "test/scripts/hook"), { recursive: true })
    writeFileSync(join(root, "test/scripts/hook/new-name.test.ts"), "")
    writeFileSync(
      join(root, DOCS, "index.md"),
      "`test/scripts/hook/new-name.test.ts` `test/scripts/hook/old-name.test.ts`\n",
    )
    expect(collectMissingSourcePathReferences(root).map(({ targetPath }) => targetPath)).toEqual([
      "test/scripts/hook/old-name.test.ts",
    ])
  })
})
