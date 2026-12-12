import type { LintNode, LintRule } from "./lint-rule.ts"

type LintContext = Parameters<NonNullable<LintRule["create"]>>[0]

/** `window.localStorage` のように、グローバルのオブジェクトの欄として同じ名前を読む経路。 */
const GLOBAL_OBJECTS = new Set(["window", "globalThis", "self"]) satisfies ReadonlySet<string>

/**
 * 宣言に解決されないグローバルの参照のうち、名前が `names` にあるものを `report` に渡す。
 * 同名のローカル束縛・プロパティ名・オブジェクトのキーは参照に数えない。
 * `names` の名前を `window.<名前>`・`globalThis.<名前>`・`self.<名前>` で読む経路も渡す。
 */
export function globalReferenceVisitors(
  context: LintContext,
  names: ReadonlySet<string>,
  report: (node: LintNode) => void,
) {
  return {
    "Program:exit"() {
      for (const reference of context.sourceCode.scopeManager.globalScope?.through ?? []) {
        const { identifier } = reference
        if (names.has(identifier.name)) {
          report(identifier)
        } else if (GLOBAL_OBJECTS.has(identifier.name)) {
          const member = identifier.parent
          if (
            member.type === "MemberExpression" &&
            member.object === identifier &&
            !member.computed &&
            member.property.type === "Identifier" &&
            names.has(member.property.name)
          ) {
            report(member)
          }
        }
      }
    },
  }
}
