// 画面をまたいで日記帳の見開きを開く一回限りの合図。
// 見開きの開閉そのもの（`BookState`）は `useDiaryBook` に残したまま。
// 成果の画面は離れるとアンマウントされるので、常駐する書き終わりの知らせが「この日を開いて」と呼びかけても、見開きの側がまだ生きているとは限らない。
// React の木の上で親子になっていない2箇所のあいだで合図を運ぶので、部品の state ではなく store に持つ。
// 合図は見開きが受け取るまで残り、受け取ったら消す（画面を開き直しても同じ合図で開き直さない）。

import { useEffectEvent } from "react"
import { create } from "zustand"

import type { DateKey } from "../../../../../shared/diary/date-key.ts"
import { useExternalSync } from "../../../../hooks/use-external-sync.ts"

/** 見開きに「この日を開いて」と頼む。 */
export function requestDiaryBookOpen(date: DateKey): void {
  useDiaryBookOpenRequestStore.setState({ pendingDate: date })
}

/** まだ受け取っていない合図があれば、消してからその日で `onRequest` を呼ぶ。 */
export function useDiaryBookOpenRequest(onRequest: (date: DateKey) => void): void {
  const pendingDate = useDiaryBookOpenRequestStore((state) => state.pendingDate)
  const receive = useEffectEvent(onRequest)
  useExternalSync(() => {
    if (pendingDate === undefined) {
      return
    }
    clearPendingDate(pendingDate)
    receive(pendingDate)
  }, [pendingDate])
}

type DiaryBookOpenRequestState = {
  readonly pendingDate?: DateKey
}

const useDiaryBookOpenRequestStore = create<DiaryBookOpenRequestState>()(() => ({
  pendingDate: undefined,
}))

/** 受け取るまでに別の日の合図が来ていたら、そちらは残す。 */
function clearPendingDate(date: DateKey): void {
  useDiaryBookOpenRequestStore.setState((state) =>
    state.pendingDate === date ? { pendingDate: undefined } : state,
  )
}
