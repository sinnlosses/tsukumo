// ハブのページの表示の形を、開いたときと「↻」でハブのサーバから読む。
// 読み直しのあいだは前の形を出したままにする（部屋の iframe は port を鍵に描くので、変わらない部屋は読み直されない）。

import { useQuery, type UseQueryResult } from "@tanstack/react-query"

import type { HubSnapshot } from "../domain/hub-snapshot.ts"
import { fetchHubSnapshot } from "../stores/hub-request.ts"

export type HubSnapshotState =
  | { readonly kind: "loading" }
  | { readonly kind: "failed"; readonly reason: string }
  | { readonly kind: "ready"; readonly snapshot: HubSnapshot }

export type HubSnapshotModel = {
  readonly state: HubSnapshotState
  readonly onReload: () => void
}

export function useHubSnapshot(): HubSnapshotModel {
  const query = useQuery({
    queryKey: ["hub-snapshot"],
    queryFn: () => fetchHubSnapshot(window.location.href),
  })
  return {
    state: snapshotStateOf(query),
    onReload: () => {
      void query.refetch()
    },
  }
}

function snapshotStateOf(query: UseQueryResult<HubSnapshot>): HubSnapshotState {
  if (query.data !== undefined) {
    return { kind: "ready", snapshot: query.data }
  }
  return query.error === null
    ? { kind: "loading" }
    : { kind: "failed", reason: query.error.message }
}
