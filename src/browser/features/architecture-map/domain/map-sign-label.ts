// 兆候の種類と対処の語を、画面に出す言い方にする。知らない語は字のまま出す。

const KIND_LABEL: Readonly<Record<string, string>> = {
  cycle: "循環依存",
  "hidden-coupling": "隠れた結合",
  "unstable-base": "不安定な基盤",
  "reason-gap": "理由の網羅",
  outcome: "成果",
}

const REMEDY_LABEL: Readonly<Record<string, string>> = {
  "split-boundary": "境界の分割",
  "invert-dependency": "依存の逆転",
  "fix-definition": "地図の定義の修正",
  "declare-contract": "契約の明示",
  "merge-boxes": "統合",
  "separate-stable-part": "安定した部分と変わる部分の分離",
  "link-adr": "決定の記録へのリンクの追加",
  "investigate-cause": "原因の調査",
  "add-verification": "検証の手段の追加",
}

export function remedyLabelOf(remedy: string): string {
  return REMEDY_LABEL[remedy] ?? remedy
}

export function signKindLabelOf(kind: string): string {
  return KIND_LABEL[kind] ?? kind
}
