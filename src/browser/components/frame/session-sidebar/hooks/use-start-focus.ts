// プロジェクトや作業ツリーを加えたあと、一覧に現れた行の「始める」へフォーカスを移すまでの待ち。

import { useState } from "react"

import type { WorktreeList } from "../../../../../shared/worktree/worktree-list.ts"
import { useExternalSync } from "../../../../hooks/use-external-sync.ts"

/**
 * `shown` は行の並びを描いているか。`idOf` はパスから「始める」の DOM の id を引く。
 * 利用者が字を打っている最中はフォーカスを奪わない。行が並んでも「始める」が無ければ待つのをやめる。
 */
export function useStartFocus(options: {
  readonly list?: WorktreeList
  readonly shown: boolean
  readonly idOf: (path: string) => string
}): (path: string) => void {
  const { list, shown, idOf } = options
  const [awaited, setAwaited] = useState<string>()

  useExternalSync(() => {
    if (awaited === undefined || !shown) {
      return
    }
    const button = document.getElementById(idOf(awaited))
    if (button !== null) {
      if (!isTyping(document.activeElement)) {
        button.focus()
      }
      setAwaited(undefined)
    } else if (list !== undefined && isSettled(list, awaited)) {
      setAwaited(undefined)
    }
  }, [awaited, list, shown, idOf])

  return setAwaited
}

/** 作成が終わって作業ツリーが並んだか、作成に失敗した。 */
function isSettled(list: WorktreeList, path: string): boolean {
  return list.repositories.some(({ worktrees, creations }) => {
    const creation = creations.find(({ place }) => place === path)
    return creation === undefined
      ? worktrees.some((worktree) => worktree.path === path)
      : creation.state.kind === "creation-failed"
  })
}

function isTyping(element: Element | null): boolean {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLElement && element.isContentEditable)
  )
}
