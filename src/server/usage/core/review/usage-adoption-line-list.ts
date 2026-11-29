// 採用の控えを、`usage_review_stage` の戻り値に足す行へ並べる。
// 並べるのは識別子・検証指標の名前と単位・採用時の期間の日数だけで、採用時の値・時刻・口は渡さない。
// 受け付けた効果の読みには、採用時の値などを控えから添える（スキルが書いた値は読まない）。

import { usageProposalKey } from "../../../../shared/usage/usage-proposal.ts"
import type {
  UsageProposalEffect,
  UsageProposalEffectReading,
} from "../../../../shared/usage/usage-review.ts"
import type { UsageProposalAdoption } from "./usage-proposal-adoption-record.ts"

/** 効果の読みに控えの採用時の値・検証指標・時刻・口を添える。控えに無い識別子の読みは落とす。 */
export function buildUsageProposalEffects(
  readings: readonly UsageProposalEffectReading[],
  adoptions: readonly UsageProposalAdoption[],
): readonly UsageProposalEffect[] {
  return readings.flatMap((reading) => {
    const adoption = adoptions.find(
      (entry) => usageProposalKey(entry) === usageProposalKey(reading),
    )
    return adoption === undefined
      ? []
      : [
          {
            ...reading,
            adoption: {
              value: adoption.value,
              metric: adoption.metric,
              adoptedAt: adoption.adoptedAt,
              via: adoption.via,
            },
          },
        ]
  })
}

/** 控えが無ければ空。あれば頭の1行（効果の書き方の断り書き）と控えごとの1行。 */
export function usageAdoptionLines(adoptions: readonly UsageProposalAdoption[]): readonly string[] {
  if (adoptions.length === 0) {
    return []
  }
  return [
    "採用した提案（種類:対象）。前後を測って usage_review_result の effects に入れ、同じ提案は proposals に入れない:",
    ...adoptions.map(
      (adoption) =>
        `- ${usageProposalKey(adoption)}（${adoption.metric.label}〔${adoption.metric.unit}〕・採用時の期間 ${adoption.days} 日）`,
    ),
  ]
}
