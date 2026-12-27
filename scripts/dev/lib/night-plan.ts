// 夜の引き渡しのブランチに入れる `plan.json` の形。

import { z } from "zod"

const nightPlanChainSchema = z.object({
  branch: z.string(),
  tasks: z.array(z.object({ id: z.string(), summary: z.string() })),
})

export const nightPlanSchema = z.object({
  date: z.string(),
  /** 全チェーンが分岐する `main` のコミット。 */
  base: z.string(),
  chains: z.array(nightPlanChainSchema),
})

export type NightPlan = z.infer<typeof nightPlanSchema>
export type NightPlanChain = z.infer<typeof nightPlanChainSchema>
