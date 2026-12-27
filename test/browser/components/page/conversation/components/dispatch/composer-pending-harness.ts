// Composer のテストが共有する、答え待ちの素材。

import type { StampedPendingAsk } from "../../../../../../../src/shared/session-driver/pending-ask.ts"

// 架空の許可要求（答え待ち。入力欄はふつうの下書きのまま）。
export const PERMISSION_PENDING = {
  kind: "permission",
  id: "ask-1",
  toolName: "Bash",
  input: {},
  askedAt: 0,
} satisfies StampedPendingAsk

// 架空の質問（答え待ち。入力欄は「答えを書く場所」に変わる）。
export const QUESTION_PENDING = {
  kind: "question",
  id: "ask-question",
  questions: [
    {
      header: "架空の選択",
      text: "架空の質問",
      multiSelect: false,
      options: [{ label: "A案", description: "架空の説明A", preview: undefined }],
    },
  ],
  briefs: [],
  imageSizes: [],
  unshelvedImages: [],
  askedAt: 0,
} satisfies StampedPendingAsk
