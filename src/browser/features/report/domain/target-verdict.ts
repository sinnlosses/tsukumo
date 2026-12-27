// 目標に対する達否の判定と、達否ごとの語・状態の対応。

export const TARGET_VERDICTS = {
  met: { status: "ok", label: "達成" },
  missed: { status: "ng", label: "未達" },
} as const

export type TargetVerdict = keyof typeof TARGET_VERDICTS

/** `up` は目標以上、`down` は目標以下で達成。等しければどちらも達成。 */
export function targetVerdictOf(
  actual: number,
  goal: number,
  better: "up" | "down",
): TargetVerdict {
  const met = better === "up" ? actual >= goal : actual <= goal
  return met ? "met" : "missed"
}
