// 1ターンに1回だけ差し戻す関門の名前。

/** ターンの頭で空に戻る。フェーズの閉じ方の4つの名前は `closing` の1つの枠を共有する。 */
export type TurnRejection =
  | "violation"
  | "resend"
  | "nothing-new"
  | "unanswered-work-plan"
  | "lane-running"
  | "closing"
  | "finished-with-ng"
  | "background-running"
  | "unrun-check-command"
  | "a2ui-structure"
