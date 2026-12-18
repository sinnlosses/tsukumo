// 旧い `Decisions` の部品（採った案を文字列の `decision` で持つ形）を読む受け口。
// 項目の `decision` を `adopted: { name }` に書き換えた生の値にして、`shared` の parse に渡す。`shared` は `adopted` だけを知る。
//
// 会話の内容がここを通る。ログにもファイルにも書かない。

import { isPlainObject } from "remeda"

/**
 * 旧い部品 `{component: "Decisions", …}` の項目の文字列の `decision` を `adopted: { name }` にする。
 * `adopted` を持つ項目と、旧い形に合わない値はそのまま返す（後ろの parse が落とす）。
 */
export function decisionsOfLegacyComponent(raw: unknown): unknown {
  if (!isPlainObject(raw) || raw.component !== "Decisions" || !Array.isArray(raw.items)) {
    return raw
  }
  return { ...raw, items: raw.items.map(adoptedOfLegacyItem) }
}

function adoptedOfLegacyItem(item: unknown): unknown {
  if (!isPlainObject(item) || "adopted" in item || typeof item.decision !== "string") {
    return item
  }
  const { decision, ...rest } = item
  return { ...rest, adopted: { name: decision } }
}
