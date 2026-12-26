// 許可の要求と自動判定の拒否に答える、選択肢2つのラベル。

/** 許可する側と拒む側の選択肢のラベル。並びがそのまま番号になる。 */
export type AllowOrDenyLabels = readonly [allow: string, deny: string]

export const PERMISSION_LABELS = ["許可", "拒否"] as const satisfies AllowOrDenyLabels
export const DENIAL_LABELS = ["一度だけ許可", "断る"] as const satisfies AllowOrDenyLabels
