// 作業ツリーの様子を、開いたとき・ページが見えているあいだ30秒おき・見えるようになったときに読む。
// 見えるようになったときの読み直しと、隠れているあいだ止まることは TanStack Query の既定に任せる。
// 打ち直さず、落ちたら次の読みまで全部「読めない」にする。

import { useQuery } from "@tanstack/react-query"

import type { HubWorktreeStates } from "../domain/hub-worktree-state.ts"
import { fetchWorktreeStates } from "../stores/hub-request.ts"

const WORKTREE_STATE_REFRESH_MS = 30_000

export function useWorktreeStates(): HubWorktreeStates {
  const query = useQuery({
    queryKey: ["hub-worktree-states"],
    queryFn: () => fetchWorktreeStates(window.location.href),
    refetchInterval: WORKTREE_STATE_REFRESH_MS,
    retry: false,
  })
  if (query.error !== null) {
    return { kind: "unreadable" }
  }
  return query.data === undefined ? { kind: "loading" } : { kind: "read", readings: query.data }
}
