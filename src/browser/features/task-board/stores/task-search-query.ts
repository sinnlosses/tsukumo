// サイドバーの探す欄の語と、絞るエピック。保存しない。一覧モードで変えた語はここへ戻さない。

import { create } from "zustand"

type TaskSearchQueryState = {
  readonly query: string
  /** 絞るエピックの ID。空なら絞らない。 */
  readonly epicId: string
  readonly setQuery: (query: string) => void
  /** 絞っているエピックを渡すと外れる。 */
  readonly toggleEpic: (epicId: string) => void
  readonly clearEpic: () => void
}

export const useTaskSearchQuery = create<TaskSearchQueryState>()((set) => ({
  query: "",
  epicId: "",
  setQuery: (query) => {
    set({ query })
  },
  toggleEpic: (epicId) => {
    set((state) => ({ epicId: state.epicId === epicId ? "" : epicId }))
  },
  clearEpic: () => {
    set({ epicId: "" })
  },
}))
