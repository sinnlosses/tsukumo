// 会話の画面（hash が空のときの既定の画面）の入口。いま雑談モードかをストアから読み、答え待ちのカードが出るかと合わせて器に渡す。
// 入力欄の枠の外に落としたファイルで、ブラウザがそのファイルを開いて画面を離れないようにする。

import type { ReactElement } from "react"

import { useEventListener } from "../../../hooks/use-event-listener.ts"
import { useSession } from "../../../stores/session.ts"
import { carriesFiles } from "./domain/file-drag.ts"
import { usePendingAskCardInquiry } from "./hooks/use-pending-ask-card-inquiry.ts"
import { PresentationalConversation } from "./presentational-conversation.tsx"

export function Conversation(): ReactElement {
  const chatMode = useSession((session) => session.state.chatMode)
  const inquiry = usePendingAskCardInquiry()
  useEventListener(window, "dragover", keepFilesOnPage)
  useEventListener(window, "drop", keepFilesOnPage)
  return (
    <PresentationalConversation chatMode={chatMode} pendingAskCardShown={inquiry.kind !== "none"} />
  )
}

function keepFilesOnPage(event: DragEvent): void {
  if (carriesFiles(event.dataTransfer ?? undefined)) {
    event.preventDefault()
  }
}
