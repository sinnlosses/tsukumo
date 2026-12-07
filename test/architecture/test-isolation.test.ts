import { readFileSync } from "node:fs"

import { keys, mapValues } from "remeda"
import { describe, expect, it } from "vitest"

import {
  arrayField,
  descendants,
  literalString,
  objectField,
  stringField,
  type AstNode,
} from "../../scripts/dev/lib/ast-node.ts"
import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import config from "../../vitest.config.ts"
import { listSourceFiles, parseSourceProgram } from "./source-file.ts"

// marker は構文木を読む前の絞り込みに使う文字列。
const TEARDOWN_KINDS = {
  rtlCleanup: {
    marker: "@testing-library/react",
    sharedBy: "描画の後始末は共通の準備（test/dom-setup.ts）の afterEach が行う",
    matches: isRtlCleanupImport,
  },
  storeReset: {
    marker: "getInitialState",
    sharedBy: "zustand の store の初期化は共通の準備（test/dom-setup.ts）の afterEach が行う",
    matches: isStoreReset,
  },
  restoreAllMocks: {
    marker: "restoreAllMocks",
    sharedBy: "vi.spyOn の差し替えは設定の restoreMocks が戻す",
    matches: isRestoreAllMocks,
  },
} satisfies Record<string, TeardownKindRule>

// 手書きの後始末を書いている test/ のファイルの数。種類ごとに今の件数を上限に固定し、増やさない。減らしたら上限も下げる。
const HAND_WRITTEN_TEARDOWN_FILES = {
  rtlCleanup: 301,
  storeReset: 77,
  restoreAllMocks: 50,
} satisfies TeardownCounts

const SHARED_TEARDOWN_FILE = "dom-setup.ts"

type TeardownKindRule = {
  readonly marker: string
  readonly sharedBy: string
  readonly matches: (node: AstNode) => boolean
}
type TeardownKind = keyof typeof TEARDOWN_KINDS
type TeardownCounts = Readonly<Record<TeardownKind, number>>

describe("単体テストの後始末", () => {
  it("vi.spyOn の差し替えを it のたびに戻す restoreMocks が設定で有効", () => {
    expect(config.test?.restoreMocks).toBe(true)
  })

  it("手書きの後始末を書いた test/ のファイルの数が、種類ごとの上限と一致する", () => {
    expect(teardownProblems(handWrittenTeardownCounts(), HAND_WRITTEN_TEARDOWN_FILES)).toEqual([])
  })

  it.each([
    [
      "RTL の cleanup の import",
      'import { cleanup, render } from "@testing-library/react"',
      ["rtlCleanup"],
    ],
    [
      "act の中の store の初期化",
      "act(() => {\n  useX.setState(\n    useX.getInitialState(),\n    true,\n  )\n})",
      ["storeReset"],
    ],
    ["vi.restoreAllMocks", "afterEach(() => {\n  vi.restoreAllMocks()\n})", ["restoreAllMocks"]],
    ["RTL の cleanup 以外の import", 'import { render } from "@testing-library/react"', []],
    ["RTL 以外の cleanup", 'import { cleanup } from "./room-fixture.ts"\ncleanup()', []],
    ["初期状態ではない setState", "useX.setState({ open: true })", []],
  ])("見本の種類: %s", (_name, source, kinds) => {
    expect(teardownKindsIn(source, "sample.ts")).toEqual(kinds)
  })

  it.each([
    ["上限どおり", { rtlCleanup: 2, storeReset: 1, restoreAllMocks: 1 }, []],
    ["増えた", { rtlCleanup: 3, storeReset: 1, restoreAllMocks: 1 }, ["rtlCleanup"]],
    ["減ったのに上限が残る", { rtlCleanup: 2, storeReset: 0, restoreAllMocks: 1 }, ["storeReset"]],
  ])("上限との照合: %s", (_name, counts, kinds) => {
    const limits = { rtlCleanup: 2, storeReset: 1, restoreAllMocks: 1 }
    expect(teardownProblems(counts, limits).map((line) => line.split(" ")[0])).toEqual(kinds)
  })
})

function handWrittenTeardownCounts(): TeardownCounts {
  const testRoot = `${REPOSITORY_ROOT}/test`
  const kindsPerFile = listSourceFiles(testRoot)
    .filter((relPath) => relPath !== SHARED_TEARDOWN_FILE)
    .map((relPath) => teardownKindsIn(readFileSync(`${testRoot}/${relPath}`, "utf8"), relPath))
  return mapValues(
    TEARDOWN_KINDS,
    (_rule, kind) => kindsPerFile.filter((kinds) => kinds.includes(kind)).length,
  )
}

function teardownProblems(counts: TeardownCounts, limits: TeardownCounts): readonly string[] {
  return keys(limits).flatMap((kind) => {
    const actual = counts[kind]
    const limit = limits[kind]
    if (actual > limit) {
      return [
        `${kind} の手書きの後始末を書いた test/ のファイルが ${String(actual)} 件で、上限 ${String(limit)} を超える。${TEARDOWN_KINDS[kind].sharedBy}ので、テストファイルには書かない（docs/coding-standards/test.md「置き場所とモック」）`,
      ]
    }
    return actual < limit
      ? [
          `${kind} の手書きの後始末を書いた test/ のファイルが ${String(actual)} 件に減った。HAND_WRITTEN_TEARDOWN_FILES の ${kind} を ${String(limit)} から ${String(actual)} に下げる`,
        ]
      : []
  })
}

function teardownKindsIn(source: string, fileName: string): readonly TeardownKind[] {
  const candidates = keys(TEARDOWN_KINDS).filter((kind) =>
    source.includes(TEARDOWN_KINDS[kind].marker),
  )
  if (candidates.length === 0) {
    return []
  }
  const nodes = descendants(parseSourceProgram(source, fileName))
  return candidates.filter((kind) => nodes.some((node) => TEARDOWN_KINDS[kind].matches(node)))
}

function isRtlCleanupImport(node: AstNode): boolean {
  return (
    stringField(node, "type") === "ImportDeclaration" &&
    literalString(objectField(node, "source")) === "@testing-library/react" &&
    arrayField(node, "specifiers").some(
      (specifier) => stringField(objectField(specifier, "imported"), "name") === "cleanup",
    )
  )
}

function isStoreReset(node: AstNode): boolean {
  return (
    isMethodCall(node, "setState") &&
    isMethodCall(arrayField(node, "arguments")[0], "getInitialState")
  )
}

function isRestoreAllMocks(node: AstNode): boolean {
  return (
    isMethodCall(node, "restoreAllMocks") &&
    stringField(objectField(objectField(node, "callee"), "object"), "name") === "vi"
  )
}

function isMethodCall(node: AstNode | undefined, name: string): boolean {
  const callee = objectField(node, "callee")
  return (
    stringField(node, "type") === "CallExpression" &&
    stringField(callee, "type") === "MemberExpression" &&
    stringField(objectField(callee, "property"), "name") === name
  )
}
