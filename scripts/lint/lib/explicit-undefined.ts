import type { LintNode, LintRule } from "./lint-rule.ts"

type LintType = Extract<LintNode, { type: "TSTypeAnnotation" }>["typeAnnotation"]
type Parameter = Extract<LintNode, { type: "ArrowFunctionExpression" }>["params"][number]
type ParameterSlot = {
  readonly node: LintNode
  readonly omittable: boolean
  readonly explicitUndefined: boolean
}

export const explicitUndefined = {
  meta: {
    type: "problem",
    messages: {
      explicitUndefined:
        "プロパティと引数の「無い」は `名前?: 型` で書き、型の最上位に `| undefined` を書かない（docs/coding-standards/error-input-and-absent-value.md「「無いかもしれない」値」）",
    },
    schema: [],
  },
  create(context) {
    const reportParameters = ({ params }: { readonly params: readonly Parameter[] }): void => {
      for (const { node } of replaceableSlots(params.map(slotOf))) {
        context.report({ node, messageId: "explicitUndefined" })
      }
    }
    return {
      TSPropertySignature(node) {
        if (hasTopLevelUndefined(node.typeAnnotation?.typeAnnotation)) {
          context.report({ node, messageId: "explicitUndefined" })
        }
      },
      PropertyDefinition(node) {
        if (hasTopLevelUndefined(node.typeAnnotation?.typeAnnotation)) {
          context.report({ node, messageId: "explicitUndefined" })
        }
      },
      FunctionDeclaration(node) {
        reportParameters(node)
      },
      FunctionExpression(node) {
        reportParameters(node)
      },
      ArrowFunctionExpression(node) {
        reportParameters(node)
      },
      TSDeclareFunction(node) {
        reportParameters(node)
      },
      TSEmptyBodyFunctionExpression(node) {
        reportParameters(node)
      },
      TSFunctionType(node) {
        reportParameters(node)
      },
      TSConstructorType(node) {
        reportParameters(node)
      },
      TSMethodSignature(node) {
        reportParameters(node)
      },
      TSCallSignatureDeclaration(node) {
        reportParameters(node)
      },
      TSConstructSignatureDeclaration(node) {
        reportParameters(node)
      },
    }
  },
} satisfies LintRule

function slotOf(raw: Parameter): ParameterSlot {
  const parameter = raw.type === "TSParameterProperty" ? raw.parameter : raw
  const node = parameter.type === "AssignmentPattern" ? parameter.left : parameter
  return {
    node,
    omittable:
      parameter.type === "AssignmentPattern" ||
      parameter.type === "RestElement" ||
      // oxlint の型は識別子と分割代入の optional を false に固定しているが、`?:` の引数では true が入る
      node.optional === true,
    explicitUndefined: hasTopLevelUndefined(node.typeAnnotation?.typeAnnotation),
  }
}

// 後ろに必須の引数が続く引数は `?:` にすると TS1016 になるので拾わない。
// 後ろの `T | undefined` の引数も一緒に `?:` にできるなら、それは必須に数えない。
function replaceableSlots(slots: readonly ParameterSlot[]): readonly ParameterSlot[] {
  return slots.reduceRight<{
    readonly replaceable: readonly ParameterSlot[]
    readonly tailIsOptional: boolean
  }>(
    ({ replaceable, tailIsOptional }, slot) =>
      slot.explicitUndefined && (slot.omittable || tailIsOptional)
        ? { replaceable: [...replaceable, slot], tailIsOptional }
        : { replaceable, tailIsOptional: tailIsOptional && slot.omittable },
    { replaceable: [], tailIsOptional: true },
  ).replaceable
}

function hasTopLevelUndefined(type?: LintType): boolean {
  if (type === undefined) {
    return false
  }
  const bare = unparenthesized(type)
  return (
    bare.type === "TSUnionType" &&
    bare.types.some((member) => unparenthesized(member).type === "TSUndefinedKeyword")
  )
}

function unparenthesized(type: LintType): LintType {
  return type.type === "TSParenthesizedType" ? unparenthesized(type.typeAnnotation) : type
}
