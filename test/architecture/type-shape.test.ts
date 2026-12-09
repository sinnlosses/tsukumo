import { describe, expect, it } from "vitest"

import {
  arrayField,
  descendants,
  objectField,
  stringField,
  type AstNode,
} from "../../scripts/dev/lib/ast-node.ts"
import { lintedFiles } from "./linted-file.ts"
import { parseSourceProgram } from "./source-file.ts"

const TYPESCRIPT_EXTENSIONS = [".ts", ".tsx"] as const satisfies readonly string[]

/** src / scripts 全体の `| undefined` の合併型の上限。5 の倍数に丸めてあり、減らしても下げなくてよい。 */
const UNDEFINED_UNION_CEILING = 720

const HOW_TO_FIX =
  "docs/coding-standards.md「「無いかもしれない」値」: 判別可能な合併型にするか、入口で畳んで「ある」ときだけ内側を呼ぶ。上限は 5 の倍数に丸めてあり、減らしても下げなくてよい"

describe("`| undefined` の合併型の合計の上限", () => {
  it("src / scripts の `| undefined` の合併型の実数の合計が上限を超えない", () => {
    const actual = undefinedUnionTotal()
    expect(
      actual <= UNDEFINED_UNION_CEILING
        ? ""
        : `実数 ${actual} / 上限 ${UNDEFINED_UNION_CEILING}\n${HOW_TO_FIX}`,
    ).toBe("")
  })

  it("戻り値・変数・型引数・入れ子・括弧つき・TS1016 の引数の `| undefined` を数え、`?:`・`Promise<undefined>`・`T | null` は数えない", () => {
    const source = [
      "function a(x: string | undefined, y: string): string | undefined {",
      "  const v: number | undefined = undefined",
      "  return v === undefined ? undefined : String(x) + y",
      "}",
      "const b = useState<string | undefined>(undefined)",
      "type C = Record<string, (number | undefined)[]>",
      "type D = (string | number) | (undefined)",
      "type E = { f?: string; g: Promise<undefined>; h: string | null }",
    ].join("\n")

    expect(undefinedUnionCountsIn(parseSourceProgram(source, "source.ts"))).toBe(6)
  })
})

// 全ファイルの構文解析は重いので、テスト間で1回だけ行って使い回す（常駐でないキャッシュ）
let parsedFiles: readonly { readonly path: string; readonly program: AstNode }[] | undefined

function parsedSourceFiles(): NonNullable<typeof parsedFiles> {
  parsedFiles ??= lintedFiles(TYPESCRIPT_EXTENSIONS)
    .filter(({ path }) => !path.endsWith(".d.ts"))
    .map(({ path, lines }) => ({ path, program: parseSourceProgram(lines.join("\n"), path) }))
  return parsedFiles
}

function undefinedUnionCountsIn(program: AstNode): number {
  return descendants(program).filter(
    (node) =>
      stringField(node, "type") === "TSUnionType" &&
      arrayField(node, "types").some(
        (member) => stringField(unparenthesized(member), "type") === "TSUndefinedKeyword",
      ),
  ).length
}

function undefinedUnionTotal(): number {
  return parsedSourceFiles()
    .filter(({ path }) => path.startsWith("src/") || path.startsWith("scripts/"))
    .reduce((total, { program }) => total + undefinedUnionCountsIn(program), 0)
}

function unparenthesized(typeNode: AstNode): AstNode {
  const inner = objectField(typeNode, "typeAnnotation")
  return stringField(typeNode, "type") === "TSParenthesizedType" && inner !== undefined
    ? unparenthesized(inner)
    : typeNode
}
