// 狭い画面の引き出しを開いているか、どのタブを出しているか。
// 引き出しの中に差し込まれた中身（やり取りの行など）からも閉じられるように、開閉はここを通す。
//
// 選んだタブはページを開いているあいだだけ覚え、閉じても戻さない。
// 選んだタブがいまの並びに無い（雑談中の記憶）ときに出すタブは、引き出しの側が導く。

import { create } from "zustand"

export type NavDrawerTab = "turns" | "tasks" | "memory" | "usage"

type NavDrawerState = {
  readonly open: boolean
  readonly tab: NavDrawerTab
  readonly openDrawer: () => void
  readonly close: () => void
  readonly selectTab: (tab: NavDrawerTab) => void
}

export const useNavDrawer = create<NavDrawerState>()((set) => ({
  open: false,
  tab: "turns",
  openDrawer: () => {
    set({ open: true })
  },
  close: () => {
    set({ open: false })
  },
  selectTab: (tab) => {
    set({ tab })
  },
}))
