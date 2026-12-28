// 夜の引き渡しのブランチに入れる `plan.json` の形。

import { z } from "zod"

const nightPlanChainSchema = z.object({
  branch: z.string(),
  tasks: z.array(
    z.object({
      id: z.string(),
      summary: z.string(),
      /** 同じチェーンの前にある、完了を待つ相手の ID。待つ相手が無ければ欄ごと無い。 */
      waitsFor: z.array(z.string()).optional(),
    }),
  ),
})

export const nightPlanSchema = z.object({
  date: z.string(),
  /** 全チェーンが分岐する `main` のコミット。 */
  base: z.string(),
  chains: z.array(nightPlanChainSchema),
})

export type NightPlan = z.infer<typeof nightPlanSchema>
export type NightPlanChain = z.infer<typeof nightPlanChainSchema>
