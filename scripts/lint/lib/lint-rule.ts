import type { RuleTester } from "oxlint/plugins-dev"

// oxlint は JS プラグインの規則の型を export しないので、RuleTester が受ける引数の型から導く。
export type LintRule = Parameters<RuleTester["run"]>[1]
