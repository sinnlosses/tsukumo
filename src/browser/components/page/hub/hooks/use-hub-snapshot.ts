// ハブのページの表示の形を、開いたときにハブのサーバから読む。

import { useQuery } from "@tanstack/react-query"

import type { HubSnapshot } from "../domain/hub-snapshot.ts"
import { fetchHubSnapshot } from "../stores/hub-request.ts"

export type HubSnapshotState =
  | { readonly kind: "loading" }
  | { readonly kind: "failed"; readonly reason: string }
  | { readonly kind: "ready"; readonly snapshot: HubSnapshot }

export function useHubSnapshot(): HubSnapshotState {
  const query = useQuery({
    queryKey: ["hub-snapshot"],
    queryFn: () => fetchHubSnapshot(window.location.href),
  })
  if (query.data !== undefined) {
    return { kind: "ready", snapshot: query.data }
  }
  return query.error === null
    ? { kind: "loading" }
    : { kind: "failed", reason: query.error.message }
}
