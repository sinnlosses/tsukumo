// 起動中の行があるあいだだけ子の版を1秒おきに読み、表示の形の版と違えば表示の形を読み直す。
// ダイアログを開いているあいだは読まずに待つ（読み直しで欄の選択肢が替わらないようにする）。

import { useQuery, useQueryClient } from "@tanstack/react-query"

import { useExternalSync } from "../../../../hooks/use-external-sync.ts"
import type { HubSnapshot } from "../domain/hub-snapshot.ts"
import { fetchHubRevision } from "../stores/hub-request.ts"

const REVISION_WATCH_MS = 1_000

export function useRevisionWatch(snapshot: HubSnapshot | "none", dialogOpen: boolean): void {
  const queryClient = useQueryClient()
  const watching =
    snapshot !== "none" &&
    !dialogOpen &&
    snapshot.groups.some((group) => group.rows.some((row) => row.kind === "starting"))
  const query = useQuery({
    queryKey: ["hub-revision"],
    queryFn: () => fetchHubRevision(window.location.href),
    enabled: watching,
    refetchInterval: REVISION_WATCH_MS,
    retry: false,
  })
  const read = query.data
  const shown = snapshot === "none" ? "none" : snapshot.revision
  useExternalSync(() => {
    if (watching && read !== undefined && read !== shown) {
      void queryClient.invalidateQueries({ queryKey: ["hub-snapshot"] })
    }
  }, [queryClient, watching, read, shown])
}
