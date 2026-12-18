// Composer のテストが共有する、許可の答え待ちの素材。

import type { StampedPendingAsk } from "../../../../../../../src/shared/session-driver/pending-ask.ts"

// 架空の許可要求（答え待ち。入力欄はふつうの下書きのまま）。
export const PERMISSION_PENDING = {
  kind: "permission",
  id: "ask-1",
  toolName: "Bash",
  input: {},
  askedAt: 0,
} satisfies StampedPendingAsk
