// 下端の帯の目盛り1つを指す鍵。詳しい面で示す札・枠の行もこの鍵で引く。

export type UsageMeterId = "context" | "five-hour" | "seven-day" | `model:${string}`

export function modelMeterId(name: string): UsageMeterId {
  return `model:${name}`
}
