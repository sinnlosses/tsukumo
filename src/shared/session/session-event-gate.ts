// セッションの出来事（`SessionEvent`）のうち、関所の差し戻し・拒否・上限で通した回に関するものの型。

/** 差し戻し・拒否・上限で通した回を出した関所。 */
export const GATE_REFUSAL_SOURCES = [
  "work-plan",
  "phase-result",
  "speak",
  "question-brief",
  "pre-tool-use",
  "stop",
  "report",
] as const

export type GateRefusalSource = (typeof GATE_REFUSAL_SOURCES)[number]

/** 関所に当たった呼び手。 */
export const GATE_REFUSAL_ROLES = ["main", "delegate"] as const

export type GateRefusalRole = (typeof GATE_REFUSAL_ROLES)[number]

/** `reject` は差し戻し・拒否、`pass-by-cap` は1ターン1回の上限で通した回。 */
export const GATE_REFUSAL_MODES = ["reject", "pass-by-cap"] as const

export type GateRefusalMode = (typeof GATE_REFUSAL_MODES)[number]

/**
 * 関所が差し戻した・拒否した・上限で通した記録。サーバの中だけで流れる。
 * 使用記録の口なので、畳み込みの姿は変えず、ブラウザへも配らず、復元では出さない。
 * 理由の名前だけを持ち、本文・コマンド・セリフの文面は持たない。
 */
export type GateRefusedEvent = {
  readonly kind: "gate-refused"
  readonly source: GateRefusalSource
  readonly reason: string
  readonly role: GateRefusalRole
  readonly mode: GateRefusalMode
}
