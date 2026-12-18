// 記録の並びの畳み込みを、途中の記録までを畳んだ値を覚えて、新しい記録の分だけ畳む関数にする。

import type { SessionRecord } from "./session-record.ts"

/**
 * `step` で記録の並びを `end` の手前まで畳む関数。
 * 委譲中は記録が数千件に伸び、出来事のたびに先頭から畳むと1ターンの手間が記録の数の2乗になるので、記録ごとにその記録までを畳んだ値を覚え、覚えのある最後の記録の続きから畳む。
 * 覚えは並びの先頭の記録ごとに分け、同じ先頭の並びでは同じ記録の手前に、畳みが読む欄の同じ記録が同じ数だけ並ぶことを前提にする。
 */
export function rememberedFold<Value extends object>(
  initial: Value,
  step: (value: Value, record: SessionRecord) => Value,
): (records: readonly SessionRecord[], end?: number) => Value {
  const byHead = new WeakMap<SessionRecord, WeakMap<SessionRecord, Value>>()
  const rememberedFrom = (head: SessionRecord): WeakMap<SessionRecord, Value> => {
    const found = byHead.get(head)
    if (found !== undefined) {
      return found
    }
    const created = new WeakMap<SessionRecord, Value>()
    byHead.set(head, created)
    return created
  }
  return (records, end = records.length) => {
    const head = records[0]
    if (head === undefined || end === 0) {
      return initial
    }
    const remembered = rememberedFrom(head)
    const resumed = lastRemembered(remembered, records, end, initial)
    return records.slice(resumed.resumeAt, end).reduce((value, record) => {
      const folded = step(value, record)
      remembered.set(record, folded)
      return folded
    }, resumed.value)
  }
}

function lastRemembered<Value extends object>(
  remembered: WeakMap<SessionRecord, Value>,
  records: readonly SessionRecord[],
  end: number,
  initial: Value,
): { readonly resumeAt: number; readonly value: Value } {
  for (let index = end - 1; index >= 0; index -= 1) {
    const record = records[index]
    const value = record === undefined ? undefined : remembered.get(record)
    if (value !== undefined) {
      return { resumeAt: index + 1, value }
    }
  }
  return { resumeAt: 0, value: initial }
}
