import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"

import { countBy, keys, unique } from "remeda"
import { describe, expect, it } from "vitest"

import {
  arrayField,
  descendants,
  literalString,
  objectField,
  stringField,
  type AstNode,
} from "../../scripts/shared/ast-node.ts"
import { REPOSITORY_ROOT } from "../../scripts/shared/repository-root.ts"
import { listSourceFiles, parseSourceProgram, SRC_ROOT } from "./source-file.ts"

// 差し替えてよい src のモジュールと、差し替える呼び出しの数の上限。今の件数で固定し、増やさない。減らしたら上限も下げる。
const OWN_MODULE_MOCKS = {
  "browser/features/report/report.tsx": {
    sites: 8,
    reason: "応答の枠のテストが、レポートを本文の字だけを出す器に替えて枠の振る舞いを見る",
  },
  "browser/stores/browser-error-report.ts": {
    sites: 6,
    reason: "診断ログへの送信の境界",
  },
  "browser/features/report/renderer/theme-color.ts": {
    sites: 4,
    reason: "happy-dom は色のトークンの実効値を算出しない",
  },
  "browser/features/report/renderer/vendor-script.ts": {
    sites: 3,
    reason: "外部ライブラリを <script> で読み込む境界",
  },
  "browser/features/report/markdown.tsx": {
    sites: 2,
    reason:
      "happy-dom に canvas が無く、図の札の手続きと評価後の設定を観測できないので、FigureFence だけを共有の代役に替える",
  },
  "server/repository/adapter/beads/beads.ts": {
    sites: 2,
    reason: "bd の子プロセスの境界",
  },
  "server/diary/adapter/diary.ts": {
    sites: 2,
    reason: "日記のファイルの読み書きの境界",
  },
  "server/repository/adapter/git.ts": {
    sites: 1,
    reason: "git の子プロセスの境界",
  },
  "browser/lib/socket.ts": {
    sites: 1,
    reason: "サーバとの WebSocket の境界",
  },
  "browser/features/report/report-export-copy.ts": {
    sites: 1,
    reason: "応答の枠のテストはレポートを器に替えて描くので、書き出しの写しの中身を固定する",
  },
  "browser/components/page/conversation/components/dispatch/markdown-editor-surface.tsx": {
    sites: 1,
    reason: "遅延で読むモジュールが読まれた回数を数える",
  },
  "browser/components/page/conversation/domain/report-heading.ts": {
    sites: 1,
    reason: "happy-dom は寸法を持たないので、見出しの上端を差し替える",
  },
  "browser/features/report/renderer/markdown-renderer.tsx": {
    sites: 1,
    reason: "描画一式のチャンクの読み込みの失敗を起こす",
  },
} satisfies Record<string, OwnModuleMockAllowance>

const MOCK_METHODS = new Set(["mock", "doMock"])

const SAMPLE_TEST_FILE = "browser/sample.test.tsx"

type OwnModuleMockAllowance = { readonly sites: number; readonly reason: string }
type Allowances = Readonly<Record<string, OwnModuleMockAllowance>>

type MockSite = { readonly kind: "own"; readonly module: string } | { readonly kind: "unresolved" }
type LocatedMockSite = MockSite & { readonly file: string }

describe("自分たちのモジュールの差し替え", () => {
  it("src のモジュールを差し替える vi.mock・vi.doMock の数が、モジュールごとの許可表と一致する", () => {
    expect(ownModuleMockProblems(ownModuleMockSites(), OWN_MODULE_MOCKS)).toEqual([])
  })

  it.each([
    [
      "文字列リテラル",
      'vi.mock("../../src/browser/a.ts", () => ({}))',
      [{ kind: "own", module: "browser/a.ts" }],
    ],
    [
      "複数行",
      'vi.mock(\n  "../../src/browser/a.ts",\n  () => ({}),\n)',
      [{ kind: "own", module: "browser/a.ts" }],
    ],
    [
      "vi.doMock",
      'vi.doMock("../../src/browser/a.ts", () => ({}))',
      [{ kind: "own", module: "browser/a.ts" }],
    ],
    [
      "同じファイルの const",
      'const path = "../../src/browser/a.ts"\nvi.doMock(path, () => ({}))',
      [{ kind: "own", module: "browser/a.ts" }],
    ],
    ["外部のパッケージ", 'vi.mock("node:fs")\nvi.mock("zustand", () => ({}))', []],
    ["test の中のモジュール", 'vi.mock("../fixture/a.ts", () => ({}))', []],
    ["解けない引数", "vi.mock(`../../src/${name}.ts`, () => ({}))", [{ kind: "unresolved" }]],
  ])("見本の差し替え先: %s", (_name, source, sites) => {
    expect(mockSitesIn(source, SAMPLE_TEST_FILE)).toEqual(sites)
  })

  it.each([
    ["上限どおり", [own("browser/a.ts"), own("browser/a.ts")], []],
    [
      "表に無いモジュール",
      [own("browser/a.ts"), own("browser/a.ts"), own("browser/b.ts")],
      ["browser/b.ts"],
    ],
    [
      "上限を超えた",
      [own("browser/a.ts"), own("browser/a.ts"), own("browser/a.ts")],
      ["browser/a.ts"],
    ],
    ["減ったのに上限が残る", [own("browser/a.ts")], ["browser/a.ts"]],
    [
      "解けない引数",
      [own("browser/a.ts"), own("browser/a.ts"), { kind: "unresolved", file: SAMPLE_TEST_FILE }],
      [SAMPLE_TEST_FILE],
    ],
  ] satisfies readonly [string, readonly LocatedMockSite[], readonly string[]][])(
    "許可表との照合: %s",
    (_name, sites, offenders) => {
      const allowances = { "browser/a.ts": { sites: 2, reason: "架空の境界" } }
      expect(ownModuleMockProblems(sites, allowances).map((line) => line.split(" ")[0])).toEqual(
        offenders,
      )
    },
  )
})

function own(module: string): LocatedMockSite {
  return { kind: "own", module, file: SAMPLE_TEST_FILE }
}

function ownModuleMockSites(): readonly LocatedMockSite[] {
  const testRoot = `${REPOSITORY_ROOT}/test`
  return listSourceFiles(testRoot).flatMap((file) =>
    mockSitesIn(readFileSync(`${testRoot}/${file}`, "utf8"), file).map((site) => ({
      ...site,
      file,
    })),
  )
}

function ownModuleMockProblems(
  sites: readonly LocatedMockSite[],
  allowances: Allowances,
): readonly string[] {
  const unresolved = sites.flatMap((site) =>
    site.kind === "unresolved"
      ? [
          `${site.file} の vi.mock・vi.doMock の第1引数を解けない。文字列リテラルか、同じファイルの const の文字列リテラルで渡す`,
        ]
      : [],
  )
  const counts = countBy(
    sites.flatMap((site) => (site.kind === "own" ? [site.module] : [])),
    (module) => module,
  )
  const modules = unique([...keys(counts), ...keys(allowances)]).toSorted()
  return [
    ...unresolved,
    ...modules.flatMap((module) =>
      allowanceProblems(module, counts[module] ?? 0, allowances[module]),
    ),
  ]
}

function allowanceProblems(
  module: string,
  actual: number,
  allowance?: OwnModuleMockAllowance,
): readonly string[] {
  if (allowance === undefined) {
    return [
      `${module} を差し替える vi.mock が ${String(actual)} か所ある。自分たちのモジュール同士はモックしない（docs/coding-standards/test.md「置き場所とモック」）。システム境界なら OWN_MODULE_MOCKS に件数と理由を足す`,
    ]
  }
  if (actual > allowance.sites) {
    return [
      `${module} を差し替える vi.mock が ${String(actual)} か所で、上限 ${String(allowance.sites)} を超える。自分たちのモジュール同士はモックしない（docs/coding-standards/test.md「置き場所とモック」）`,
    ]
  }
  return actual < allowance.sites
    ? [
        `${module} を差し替える vi.mock が ${String(actual)} か所に減った。OWN_MODULE_MOCKS の上限を ${String(allowance.sites)} から ${String(actual)} に下げる（0 なら行を消す）`,
      ]
    : []
}

function mockSitesIn(source: string, testFile: string): readonly MockSite[] {
  if (!source.includes("vi.mock") && !source.includes("vi.doMock")) {
    return []
  }
  const nodes = descendants(parseSourceProgram(source, testFile))
  const constants = constantStrings(nodes)
  return nodes
    .filter(isMockCall)
    .flatMap((call) => siteOf(arrayField(call, "arguments")[0], constants, testFile))
}

function siteOf(
  argument: AstNode | undefined,
  constants: ReadonlyMap<string, string>,
  testFile: string,
): readonly MockSite[] {
  const specifier =
    literalString(argument) ??
    (stringField(argument, "type") === "Identifier"
      ? constants.get(stringField(argument, "name") ?? "")
      : undefined)
  if (specifier === undefined) {
    return [{ kind: "unresolved" }]
  }
  if (!specifier.startsWith(".")) {
    return []
  }
  const target = resolve(dirname(`${REPOSITORY_ROOT}/test/${testFile}`), specifier)
  return target.startsWith(`${SRC_ROOT}/`)
    ? [{ kind: "own", module: target.slice(SRC_ROOT.length + 1) }]
    : []
}

function constantStrings(nodes: readonly AstNode[]): ReadonlyMap<string, string> {
  return new Map(
    nodes
      .filter(
        (node) =>
          stringField(node, "type") === "VariableDeclaration" &&
          stringField(node, "kind") === "const",
      )
      .flatMap((declaration) => arrayField(declaration, "declarations"))
      .flatMap((declarator) => {
        const name = stringField(objectField(declarator, "id"), "name")
        const value = literalString(objectField(declarator, "init"))
        return name === undefined || value === undefined ? [] : [[name, value] as const]
      }),
  )
}

function isMockCall(node: AstNode): boolean {
  const callee = objectField(node, "callee")
  return (
    stringField(node, "type") === "CallExpression" &&
    stringField(callee, "type") === "MemberExpression" &&
    stringField(objectField(callee, "object"), "name") === "vi" &&
    MOCK_METHODS.has(stringField(objectField(callee, "property"), "name") ?? "")
  )
}
