import type { RuleTester } from "oxlint/plugins-dev"

// oxlint は JS プラグインの規則の型を export しないので、RuleTester が受ける引数の型から導く。
export type LintRule = Parameters<RuleTester["run"]>[1]

// 構文木のノードの型も export しないので、規則の context が持つ構文木の型から導く。
type LintProgram = Parameters<NonNullable<LintRule["create"]>>[0]["sourceCode"]["ast"]
export type LintStatement = LintProgram["body"][number]
export type LintNode = LintStatement["parent"]
export type LintExpression = Extract<LintStatement, { type: "ExpressionStatement" }>["expression"]
