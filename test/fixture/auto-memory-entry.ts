// 架空の記憶の1件の作り手。

import type { AutoMemoryEntry } from "../../src/shared/auto-memory/auto-memory.ts"

export function entry(fileName: string, overrides: Partial<AutoMemoryEntry> = {}): AutoMemoryEntry {
  return {
    fileName,
    title: fileName,
    type: { kind: "known", value: "feedback" },
    updatedAtEpochMilliseconds: 0,
    indexed: true,
    body: "架空の本文",
    ...overrides,
  }
}
