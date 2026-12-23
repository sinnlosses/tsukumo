import { entries, omit } from "remeda"
import { describe, expect, it } from "vitest"

import { LEAF_COMPONENT_KINDS } from "../../../src/shared/report/a2ui-report-catalog.ts"
import { PART_EXAMPLES } from "../../../src/shared/report/part-example-list.ts"
import { namedWriterBlockSchema } from "../../../src/shared/report/report-block.ts"

describe("書き手向けの塊の合併", () => {
  it.each(entries(LEAF_COMPONENT_KINDS))(
    "カタログの内容部品 %s の例を塊にすると、kind %s の枝で受ける",
    (component, kind) => {
      const block = { kind, ...omit(PART_EXAMPLES[component][0], ["id", "component"]) }

      expect(namedWriterBlockSchema.safeParse(block).success).toBe(true)
    },
  )
})
