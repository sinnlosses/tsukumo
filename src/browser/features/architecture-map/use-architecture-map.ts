// 地図の全体の図（縮尺が大）を引く。サイドバーのタブの出し分けと、地図のタブの中身が同じ問い合わせを共有する。

import { useQuery, useQueryClient } from "@tanstack/react-query"

import type { MapChangesResponse } from "../../../shared/architecture-map/map-change-since-viewed.ts"
import type {
  MapBoxIndexResponse,
  MapViewResponse,
} from "../../../shared/architecture-map/map-view.ts"
import { rpc } from "../../stores/rpc.ts"
import { type MapSinceViewed, mapSinceViewedOf } from "./domain/map-since-viewed.ts"

/** 大・中・小の全部の箱の索引。届く前・取れなかったときは `pending`。 */
export function useArchitectureMapBoxes(): MapBoxIndexResponse | { readonly kind: "pending" } {
  const { data } = useQuery(rpc.architectureMap.boxes.queryOptions({ retry: false }))
  return data ?? { kind: "pending" }
}

/** 届く前・取れなかったときは `pending`。 */
export function useArchitectureMapOverview(): MapViewResponse | { readonly kind: "pending" } {
  const { data } = useQuery(
    rpc.architectureMap.view.queryOptions({
      input: { kind: "level", level: 1 },
      retry: false,
    }),
  )
  return data ?? { kind: "pending" }
}

/** 変化のレイヤーが読む、前回の閲覧からの変更。 */
export function useMapSinceViewed(): MapSinceViewed {
  return mapSinceViewedOf(useArchitectureMapChanges())
}

/** 前回の閲覧の基準を今に進める。表示を閉じる操作のハンドラから呼ぶ。 */
export function useMarkMapViewed(): () => void {
  const queryClient = useQueryClient()
  const markViewed = async () => {
    try {
      await rpc.architectureMap.markViewed.call()
    } catch {
      // 基準が進まないだけで、次も同じ差分が出る
    }
    queryClient.removeQueries({ queryKey: rpc.architectureMap.changesSinceViewed.key() })
  }
  return () => {
    void markViewed()
  }
}

/**
 * 前回の閲覧からの変更。地図のタブか広げた地図を開いているあいだだけ呼ぶ。
 * 開いているあいだは引き直さず差分を出し続け、基準を進めたあとに捨てて、次に開いたときに引き直す。
 */
function useArchitectureMapChanges(): MapChangesResponse | { readonly kind: "pending" } {
  const { data } = useQuery(
    rpc.architectureMap.changesSinceViewed.queryOptions({
      retry: false,
      staleTime: Infinity,
      refetchOnWindowFocus: false,
    }),
  )
  return data ?? { kind: "pending" }
}
