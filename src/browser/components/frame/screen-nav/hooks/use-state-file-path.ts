// 設定の面の頭に出す、設定の保存先（`state.json`）。ホームの場所はサーバの環境で決まり、ページの一生で変わらないので一度だけ引く。

import { useQuery } from "@tanstack/react-query"

import { rpc } from "../../../../stores/rpc.ts"

/** 届く前・取れなかったときは空文字（保存先の欄はパスの無い形になる）。 */
export function useStateFilePath(): string {
  const { data } = useQuery(
    rpc.repository.stateFilePath.queryOptions({ retry: false, staleTime: Infinity }),
  )
  return data ?? ""
}
