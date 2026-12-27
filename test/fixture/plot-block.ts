// 架空の plot 部品の作り手。

import { plotBlockSchema } from "../../src/shared/report/figure-grammar.ts"

export const plotOf = (relation: string, data: unknown[], form?: string) =>
  plotBlockSchema.parse({
    kind: "plot",
    question: "架空の題 3 件",
    data,
    relation,
    ...(form === undefined ? {} : { form }),
  })
