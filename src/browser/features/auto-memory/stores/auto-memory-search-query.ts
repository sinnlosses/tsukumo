// 記憶の概要の探す欄の語。タブを離れても残す。保存しない。

import { create } from "zustand"

type AutoMemorySearchQueryState = {
  readonly query: string
  readonly setQuery: (query: string) => void
}

export const useAutoMemorySearchQuery = create<AutoMemorySearchQueryState>()((set) => ({
  query: "",
  setQuery: (query) => {
    set({ query })
  },
}))
