// ほかの画面から会話の入力欄の頭に1行を足す依頼。受け取る入力欄が拾って、依頼を消す。

import { create } from "zustand"

type DraftLineRequest = {
  readonly line?: string
  readonly request: (line: string) => void
  readonly clear: () => void
}

export const useDraftLineRequest = create<DraftLineRequest>()((set) => ({
  request: (line) => set({ line }),
  clear: () => set({ line: undefined }),
}))
