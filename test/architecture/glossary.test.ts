import { readdirSync, readFileSync, statSync } from "node:fs"

import { describe, expect, it } from "vitest"

import {
  appearsIn,
  continuationOf,
  partiallyAppearingPlanned,
  promotePlannedIdentifiers,
  sourceCorpusOf,
  wordsOfIdentifierText,
} from "../../scripts/document/glossary-status.ts"
import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { readSourceTable } from "../../scripts/shared/source-table.ts"

const GLOSSARY_DIR = `${REPOSITORY_ROOT}/docs/glossary`

const OLD_NAME_TARGET_DIRS = ["docs", ".claude", "characters", "plugin", "src", "test"] as const
const OLD_NAME_TARGET_FILES = ["AGENTS.md", "README.md"] as const
const OLD_NAME_EXTENSIONS = [".ts", ".tsx", ".css", ".md", ".py", ".json"] as const
const OLD_NAME_SKIPPED_DIRS: ReadonlySet<string> = new Set([
  "docs/history",
  "docs/research",
  "node_modules",
])

describe("用語集", () => {
  it("確定の英語識別子は、どれも src/ に当たる", () => {
    const words = identifierWords("confirmed")
    const corpus = sourceCorpus()

    expect(words.length).toBeGreaterThan(0)
    expect(words.filter((word) => !appearsIn(corpus, word))).toEqual([])
  })

  it("（予定）の英語識別子が src/ に入った項目は、生成で確定へ上がっている（直すのは pnpm run format）", () => {
    const corpus = sourceCorpus()
    const stale = readdirSync(GLOSSARY_DIR)
      .filter((name) => name.endsWith(".md"))
      .filter((name) => {
        const text = readFileSync(`${GLOSSARY_DIR}/${name}`, "utf8")
        return promotePlannedIdentifiers(text, corpus) !== text
      })

    expect(stale).toEqual([])
  })

  it("（予定）の英語識別子は、一部だけが src/ に入った状態で残っていない（全部入れるか、項目を直す）", () => {
    const corpus = sourceCorpus()
    const partial = readdirSync(GLOSSARY_DIR)
      .filter((name) => name.endsWith(".md"))
      .flatMap((name) =>
        partiallyAppearingPlanned(readFileSync(`${GLOSSARY_DIR}/${name}`, "utf8"), corpus).map(
          (line) => `${name}: ${line}`,
        ),
      )

    expect(partial).toEqual([])
  })

  it("（旧称）の語は、用語集の避ける言い方の項の外に出ない", () => {
    const words = oldNames()
    const files = oldNameTargetFiles()
    const avoidLines = avoidLineKeys()

    expect(words.length).toBeGreaterThan(0)
    expect(files.length).toBeGreaterThan(0)
    expect(
      files.flatMap((file) =>
        textLinesOf(file, avoidLines).flatMap(({ lineNumber, text }) =>
          words
            .filter((word) => text.includes(word))
            .map((word) => `${file.relPath}:${lineNumber} に旧称「${word}」が残っている`),
        ),
      ),
    ).toEqual([])
  })
})

type GlossaryEntryLine = {
  readonly kind: "confirmed" | "planned" | "avoid"
  readonly file: string
  readonly lineNumber: number
  readonly continuationCount: number
  readonly text: string
}

type TargetFile = {
  readonly relPath: string
  readonly fullPath: string
}

function identifierWords(kind: "confirmed"): readonly string[] {
  return [
    ...new Set(
      glossaryEntryLines()
        .filter((line) => line.kind === kind)
        .flatMap((line) => wordsOfIdentifierText(line.text)),
    ),
  ]
}

function oldNames(): readonly string[] {
  return [
    ...new Set(
      glossaryEntryLines()
        .filter((line) => line.kind === "avoid")
        .flatMap((line) =>
          [...line.text.matchAll(/([^、，（）\s]+)（旧称）/g)].flatMap((match) =>
            (match[1] ?? "").split("・").filter((word) => word !== ""),
          ),
        ),
    ),
  ]
}

// 項目の先頭の行（英語識別子・避ける言い方）と、続く2スペースのインデントの行を1つの項目の文字列にまとめる。
function glossaryEntryLines(): readonly GlossaryEntryLine[] {
  return readdirSync(GLOSSARY_DIR)
    .filter((name) => name.endsWith(".md"))
    .flatMap((name) => {
      const lines = readFileSync(`${GLOSSARY_DIR}/${name}`, "utf8").split("\n")
      return lines.flatMap((line, index): readonly GlossaryEntryLine[] => {
        const head = /^- \*\*(英語識別子（予定）|英語識別子|避ける言い方)\*\*: (.*)$/.exec(line)
        if (head === null) {
          return []
        }
        const kind =
          head[1] === "避ける言い方" ? "avoid" : head[1] === "英語識別子" ? "confirmed" : "planned"
        const continuation = continuationOf(lines, index)
        return [
          {
            kind,
            file: name,
            lineNumber: index + 1,
            continuationCount: continuation.length,
            text: [head[2] ?? "", ...continuation.map((next) => next.trim())].join(" "),
          },
        ]
      })
    })
}

function sourceCorpus(): string {
  return sourceCorpusOf(readSourceTable())
}

function oldNameTargetFiles(): readonly TargetFile[] {
  return [
    ...OLD_NAME_TARGET_FILES.map((name) => ({
      relPath: name,
      fullPath: `${REPOSITORY_ROOT}/${name}`,
    })),
    ...OLD_NAME_TARGET_DIRS.flatMap((dir) => walk(dir)),
  ]
}

function walk(relDir: string): readonly TargetFile[] {
  if (OLD_NAME_SKIPPED_DIRS.has(relDir)) {
    return []
  }
  return readdirSync(`${REPOSITORY_ROOT}/${relDir}`).flatMap((name) => {
    const relPath = `${relDir}/${name}`
    if (OLD_NAME_SKIPPED_DIRS.has(name)) {
      return []
    }
    if (statSync(`${REPOSITORY_ROOT}/${relPath}`).isDirectory()) {
      return walk(relPath)
    }
    return OLD_NAME_EXTENSIONS.some((extension) => name.endsWith(extension))
      ? [{ relPath, fullPath: `${REPOSITORY_ROOT}/${relPath}` }]
      : []
  })
}

// 用語集の避ける言い方の項（先頭の行とインデントの続き）は、旧称を書く場所なので読まない。
function textLinesOf(
  file: TargetFile,
  avoidLines: ReadonlySet<string>,
): readonly { lineNumber: number; text: string }[] {
  return readFileSync(file.fullPath, "utf8")
    .split("\n")
    .flatMap((text, index) =>
      avoidLines.has(`${file.relPath}:${index + 1}`) ? [] : [{ lineNumber: index + 1, text }],
    )
}

function avoidLineKeys(): ReadonlySet<string> {
  return new Set(
    glossaryEntryLines()
      .filter((line) => line.kind === "avoid")
      .flatMap((head) =>
        Array.from(
          { length: head.continuationCount + 1 },
          (_, offset) => `docs/glossary/${head.file}:${head.lineNumber + offset}`,
        ),
      ),
  )
}
