// `report` の `a2ui` の書き手の出力から部品の配列を取り出し、本番の検査と同じ順で判定する。
// 外のプロセスを起こさない純粋な部分だけを持つ。

import type { z } from "zod"

import { REPORT_TOOL_NAME } from "../../../src/server/core/tsukumo-tool-name.ts"
import { a2uiValidationFailedText } from "../../../src/server/report/core/rules/report-violation.ts"
import { a2uiStructureFaults } from "../../../src/server/report/core/rules/structure.ts"
import { a2uiReportComponentSchema } from "../../../src/shared/report/a2ui-report-catalog.ts"

/** 判定で落ちた理由 1 つ。`source` は SDK の入力検査に当たる層（schema）か構造の検査（structure）。 */
type Fault = { readonly source: "schema" | "structure"; readonly code: string }

type Judgement = {
  readonly faults: readonly Fault[]
  readonly retryText: string
}

/** 書き手の出力の全文を判定する。JSON の配列が取れなければ入力検査の層で落ちる。 */
export function judgeOutput(text: string): Judgement {
  const components = extractComponents(text)
  if (components === undefined) {
    return {
      faults: [{ source: "schema", code: "not-a-json-array" }],
      retryText: `Input validation error: Invalid arguments for tool ${REPORT_TOOL_NAME}: components が JSON の配列になっていない`,
    }
  }
  return judgeComponents(components)
}

/** 出力から JSON の配列を取り出す。コードフェンスや前後の説明は読み飛ばす。無ければ undefined。 */
export function extractComponents(text: string): readonly unknown[] | undefined {
  const start = text.indexOf("[")
  const end = text.lastIndexOf("]")
  if (start < 0 || end <= start) {
    return undefined
  }
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end + 1))
    return Array.isArray(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/** 本番の `report` の検査と同じ順で判定する。入力検査（部品ごとの形）が先で、通ったら構造の検査。 */
function judgeComponents(components: readonly unknown[]): Judgement {
  const issues = components.flatMap((component, index) => {
    const parsed = a2uiReportComponentSchema.safeParse(component)
    return parsed.success
      ? []
      : parsed.error.issues.map((issue) => ({
          ...issue,
          path: ["components", index, ...issue.path],
        }))
  })
  if (issues.length > 0) {
    return {
      faults: issues.map((issue) => ({ source: "schema", code: schemaCodeOf(issue) })),
      retryText: `Input validation error: Invalid arguments for tool ${REPORT_TOOL_NAME}: ${JSON.stringify(issues)}`,
    }
  }
  const structure = a2uiStructureFaults(components, "sections")
  return {
    faults: structure.map((fault) => ({ source: "structure", code: fault.kind })),
    retryText: structure.length === 0 ? "" : a2uiValidationFailedText(structure),
  }
}

function schemaCodeOf(issue: z.core.$ZodIssue): string {
  return issue.code === "invalid_union"
    ? "invalid_union"
    : `${issue.code}:${issue.path.slice(2).join(".")}`
}
