// リポジトリと作業ツリーの一覧と、作業ツリーの様子を読む。
// どちらもセッションの番号と cwd の組が変わるたびに読み直し、読めるまでは前の答えを残す。
// 行を出しているあいだは、出したときと、ページが見えているあいだ30秒おき（作っている作業ツリーがあれば一覧だけ1秒おき）にも読み直す。

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import type { SessionOverview } from "../../../../../shared/session/session-overview.ts"
import type { WorktreeList } from "../../../../../shared/worktree/worktree-list.ts"
import { SERVER_WIDE_QUERY } from "../../../../lib/query-client.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { type WorktreeStateReading, worktreeStateTextOf } from "../domain/worktree-state-text.ts"

const WORKTREE_REFRESH_MS = 30_000
/** 作っている最中の作業ツリーがあるあいだの、一覧の読み直し。 */
const CREATION_REFRESH_MS = 1_000

/** 一度も読めていないあいだは undefined。 */
export function useWorktreeList(
  overviews: readonly SessionOverview[],
  { enabled }: { readonly enabled: boolean },
): WorktreeList | undefined {
  return useQuery({ ...worktreeListQuery(overviews), enabled }).data
}

/** 行を出しているあいだだけ描く部品が呼ぶ。返す関数は、作業ツリーのパスから行に出す様子の字を引く（空なら出さない）。 */
export function useWorktreeRefresh(
  overviews: readonly SessionOverview[],
): (path?: string) => string {
  useQuery({
    ...worktreeListQuery(overviews),
    refetchInterval: ({ state }) =>
      isCreating(state.data) ? CREATION_REFRESH_MS : WORKTREE_REFRESH_MS,
  })
  const { data, error } = useQuery({
    ...rpc.worktree.states.queryOptions({
      queryKey: [...rpc.worktree.states.key(), placesOf(overviews)],
      placeholderData: keepPreviousData,
      meta: SERVER_WIDE_QUERY,
      retry: false,
    }),
    refetchInterval: WORKTREE_REFRESH_MS,
  })
  const reading: WorktreeStateReading =
    error === null ? { kind: "read", states: data ?? [] } : { kind: "unreadable" }
  return (path) => (path === undefined ? "" : worktreeStateTextOf(reading, path))
}

/** 作るのに失敗した記録を消して、一覧を読み直す。 */
export function useCreationDismissal(): (place: string) => void {
  const queryClient = useQueryClient()
  const { mutate } = useMutation(
    rpc.worktree.dismissCreation.mutationOptions({
      onSettled: () => queryClient.invalidateQueries({ queryKey: rpc.worktree.list.key() }),
    }),
  )
  return (place) => {
    mutate({ place })
  }
}

function isCreating(list?: WorktreeList): boolean {
  return (
    list?.repositories.some(({ creations }) =>
      creations.some(({ state }) => state.kind === "creating"),
    ) === true
  )
}

function worktreeListQuery(overviews: readonly SessionOverview[]) {
  return rpc.worktree.list.queryOptions({
    queryKey: [...rpc.worktree.list.key(), placesOf(overviews)],
    placeholderData: keepPreviousData,
    meta: SERVER_WIDE_QUERY,
    retry: false,
  })
}

function placesOf(overviews: readonly SessionOverview[]) {
  return overviews.map(({ slot, cwd }) => ({ slot, cwd }))
}
