import type { LintNode, LintRule } from "./lint-rule.ts"

type VariableDeclarator = Extract<LintNode, { type: "VariableDeclarator" }>
type LintType = Extract<LintNode, { type: "TSTypeAnnotation" }>["typeAnnotation"]

const RECORD_WRAPPERS = new Set(["Readonly", "Partial"]) satisfies ReadonlySet<string>
const PLAIN_KEYS = new Set(["TSStringKeyword", "TSNumberKeyword"]) satisfies ReadonlySet<string>
const READONLY_CONTAINERS = new Set([
  "ReadonlySet",
  "ReadonlyArray",
  "ReadonlyMap",
]) satisfies ReadonlySet<string>

export const recordAnnotation = {
  meta: {
    type: "problem",
    messages: {
      recordAnnotation:
        "キーが string・number でない Record を定数の型注釈に書かない。`satisfies` で検査する（docs/coding-standards/typescript-writing.md「型注釈より `satisfies`」）",
    },
    schema: [],
  },
  create(context) {
    return {
      VariableDeclaration(node) {
        if (node.kind !== "const") {
          return
        }
        for (const declarator of node.declarations) {
          if (isAnnotatedWithLooseRecord(declarator)) {
            context.report({ node: declarator, messageId: "recordAnnotation" })
          }
        }
      },
    }
  },
} satisfies LintRule

// 値の無い宣言（declare const）は satisfies を書けないので見ない。
function isAnnotatedWithLooseRecord({ id, init }: VariableDeclarator): boolean {
  return (
    id.type === "Identifier" && init !== null && isLooseRecord(id.typeAnnotation?.typeAnnotation)
  )
}

function isLooseRecord(type?: LintType): boolean {
  if (type?.type !== "TSTypeReference" || type.typeName.type !== "Identifier") {
    return false
  }
  const { name } = type.typeName
  const [first, second, ...rest] = type.typeArguments?.params ?? []
  if (RECORD_WRAPPERS.has(name)) {
    return isLooseRecord(first)
  }
  return (
    name === "Record" &&
    first !== undefined &&
    second !== undefined &&
    rest.length === 0 &&
    !isPlainKey(first) &&
    !isReadonlyContainer(second)
  )
}

function isPlainKey(key: LintType): boolean {
  return key.type === "TSUnionType" ? key.types.every(isPlainKey) : PLAIN_KEYS.has(key.type)
}

function isReadonlyContainer(value: LintType): boolean {
  return (
    (value.type === "TSTypeReference" &&
      value.typeName.type === "Identifier" &&
      READONLY_CONTAINERS.has(value.typeName.name)) ||
    (value.type === "TSTypeOperator" && value.operator === "readonly")
  )
}
