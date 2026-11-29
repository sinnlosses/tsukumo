// 見直しの結果の1件である提案の形と語彙。
// 入るのはスキルがツールに渡した欄だけで、依頼の文面も本文も入らない。

/**
 * 提案の種類。提案の識別子の半分（{@link usageProposalKey}）なので、言い回しで揺れない固定の列挙にする。
 * 列挙に無い種類はツールの境界で断る（黙って別の種類に寄せない）。
 * スキル `token-usage-diet` の対応表（practice-table.md「`kind` と `target`」）に揃える。
 */
export const USAGE_PROPOSAL_KINDS = [
  "unused-mcp",
  "memory-file",
  "skill-definition",
  "subagent-share",
  "tool-result",
  "cache-reuse",
  "session-length",
  "model-choice",
  "deferred-tool",
  "parallel-calls",
  "auto-mode-denial",
  "speak-only-step",
] as const

export type UsageProposalKind = (typeof USAGE_PROPOSAL_KINDS)[number]

/** 種類ごとに `target` に何を入れるか。ツールの説明文に載せる。 */
export const USAGE_PROPOSAL_KIND_TARGETS = {
  "unused-mcp": "使っていない MCP サーバの名前",
  "memory-file": "メモリファイルのパス",
  "skill-definition": "スキルの名前（定義全体なら空）",
  "subagent-share": "空",
  "tool-result": "ツールの名前",
  "cache-reuse": "空",
  "session-length": "空",
  "model-choice": "移す先のモデル（決めないなら空）",
  "deferred-tool": "ツールの名前",
  "parallel-calls": "持ち場（main・agent・workflow のどれか）",
  "auto-mode-denial": "拒否の種類",
  "speak-only-step": "空",
} as const satisfies Record<UsageProposalKind, string>

/** 検証指標の名前と単位。スキルは値だけを書き、名前と単位はこの表で決まる（次の見直しで同じ数を比べるため）。 */
export type UsageProposalMetric = {
  readonly label: string
  readonly unit: string
}

/** 種類ごとの検証指標。中身はスキルの対応表（practice-table.md「信号の読み場所」）の数。 */
export const USAGE_PROPOSAL_KIND_METRICS = {
  "unused-mcp": { label: "呼び出しが0回のツールの数", unit: "件" },
  "memory-file": { label: "メモリファイルの大きさ", unit: "トークン" },
  "skill-definition": { label: "呼び出しが0回のスキルの数", unit: "件" },
  "subagent-share": { label: "エージェントの読みに占める常駐文書の割合", unit: "%" },
  "tool-result": { label: "そのツールの結果のバイト数の合計", unit: "バイト" },
  "cache-reuse": { label: "キャッシュ読み÷キャッシュ作成の倍率", unit: "倍" },
  "session-length": { label: "20万を超えたステップの超過分の割合", unit: "%" },
  "model-choice": { label: "移す先のモデルのトークンの割合", unit: "%" },
  "deferred-tool": { label: "名前を指した ToolSearch の回数", unit: "回" },
  "parallel-calls": { label: "読み取りの連続区間の2ステップ目以降の割合", unit: "%" },
  "auto-mode-denial": { label: "入力を変えた拒否と巻き添えの回数", unit: "回" },
  "speak-only-step": { label: "speak だけのステップの数", unit: "回" },
} as const satisfies Record<UsageProposalKind, UsageProposalMetric>

/** 分類。`setting` は設定1行、`habit` は使い方、`design` は設計の変更。 */
export const USAGE_PROPOSAL_CATEGORIES = ["setting", "habit", "design"] as const

export type UsageProposalCategory = (typeof USAGE_PROPOSAL_CATEGORIES)[number]

/** 効きめ（大 / 中 / 小）。 */
export const USAGE_PROPOSAL_IMPACTS = ["large", "medium", "small"] as const

export type UsageProposalImpact = (typeof USAGE_PROPOSAL_IMPACTS)[number]

/** ボタン。`delegate` は「tsukumo に頼む」、`task` は「タスクにする」、`self` は「自分でやった」。 */
export const USAGE_PROPOSAL_FOLLOW_UPS = ["delegate", "task", "self"] as const

export type UsageProposalFollowUp = (typeof USAGE_PROPOSAL_FOLLOW_UPS)[number]

/** 問い合わせを起こすボタン。`self` は問い合わせを起こさない。 */
export type UsageProposalRunFollowUp = Exclude<UsageProposalFollowUp, "self">

/** 見積もりの `bound`・`confidence` の語。スキルの集計の見積もりの節（estimates-format.md）と同じ。 */
export const USAGE_PROPOSAL_ESTIMATE_BOUNDS = ["estimate", "upper"] as const

export const USAGE_PROPOSAL_ESTIMATE_CONFIDENCES = ["high", "medium", "low"] as const

/** 見積もり。割合は単発の大口を除いた恒常の消費を分母にした 0〜100。`sharePctByPrice` は API 単価換算で、換算できなければ無い。 */
export type UsageProposalEstimate =
  | {
      readonly kind: "estimated"
      readonly tokens: number
      readonly sharePct: number
      readonly sharePctByPrice?: number
      readonly bound: (typeof USAGE_PROPOSAL_ESTIMATE_BOUNDS)[number]
      readonly confidence: (typeof USAGE_PROPOSAL_ESTIMATE_CONFIDENCES)[number]
    }
  | { readonly kind: "not-estimated"; readonly reason: string }

/** 根拠の件数を数える単位。 */
export const USAGE_PROPOSAL_EVIDENCE_UNITS = ["turn", "session", "launch", "call"] as const

export type UsageProposalEvidence = {
  readonly count: number
  readonly unit: (typeof USAGE_PROPOSAL_EVIDENCE_UNITS)[number]
  readonly days: number
}

/** 出典の種別。`value` は公式の URL・リポジトリの文書のパス・実測なら集計スクリプトの名前。 */
export const USAGE_PROPOSAL_SOURCE_KINDS = ["official", "repository", "measured"] as const

export type UsageProposalSource = {
  readonly kind: (typeof USAGE_PROPOSAL_SOURCE_KINDS)[number]
  readonly value: string
}

/**
 * 提案。`target` と `change` の「無い」は空の文字列。
 * `basis` は見積もりの仮定と言い分の文だけで、数と決まった語は構造の欄が持つ。
 * `metricValue` は検証指標（{@link USAGE_PROPOSAL_KIND_METRICS}）のこの期間での値で、測れなければ無い。
 */
export type UsageProposal = {
  readonly kind: UsageProposalKind
  readonly target: string
  readonly category: UsageProposalCategory
  readonly impact: UsageProposalImpact
  readonly title: string
  readonly change: string
  readonly estimate: UsageProposalEstimate
  readonly loss: string
  readonly evidence: UsageProposalEvidence
  readonly source: UsageProposalSource
  readonly metricValue?: number
  readonly basis: string
  readonly action: string
  readonly followUp: UsageProposalFollowUp
}

/** 問い合わせを起こせる提案（ボタンが `self` でないもの）。 */
export type RunnableUsageProposal = UsageProposal & { readonly followUp: UsageProposalRunFollowUp }

/**
 * 提案の識別子。種類と対象の組で、見出しや根拠の言い回しが変わっても同じ提案を指す
 * （見送った提案を次の見直しで出さないための照合に使う）。
 */
export function usageProposalKey(proposal: Pick<UsageProposal, "kind" | "target">): string {
  return `${proposal.kind}:${proposal.target.trim()}`
}

/** 提案が問い合わせを起こせるか（ボタンが `self` でないか）。 */
export function isRunnableUsageProposal(
  proposal: UsageProposal,
): proposal is RunnableUsageProposal {
  return proposal.followUp !== "self"
}

/**
 * ボタンを押したときに提案の実行の問い合わせへ渡す依頼文。提案に依頼文を持たせないのは、
 * ボタンごとの頼み方を1箇所で揃えるため。
 */
export function usageProposalRequestText(proposal: RunnableUsageProposal): string {
  return [
    `トークン消費の減らし方の提案「${proposal.title}」を${FOLLOW_UP_REQUESTS[proposal.followUp]}`,
    `やること: ${proposal.action}`,
    ...(proposal.change.trim() === "" ? [] : [`変えるもの: ${proposal.change}`]),
    `失うもの: ${proposal.loss}`,
    `根拠: ${proposal.basis}`,
  ].join("\n")
}

const FOLLOW_UP_REQUESTS = {
  delegate: "やってほしい。",
  task: "あとでやるタスクとして登録してほしい（いまは手を付けない）。",
} as const satisfies Record<UsageProposalRunFollowUp, string>
