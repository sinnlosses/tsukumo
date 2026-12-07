// 会話の画面（hash が空のときの既定の画面）の入口。いま雑談モードかをストアから読み、答え待ちのカードが出るかと合わせて器に渡す。

import type { ReactElement } from "react"

import { useSession } from "../../../stores/session.ts"
import { usePendingAskCardInquiry } from "./hooks/use-pending-ask-card-inquiry.ts"
import { PresentationalConversation } from "./presentational-conversation.tsx"

export function Conversation(): ReactElement {
  const chatMode = useSession((session) => session.state.chatMode)
  const inquiry = usePendingAskCardInquiry()
  return (
    <PresentationalConversation chatMode={chatMode} pendingAskCardShown={inquiry.kind !== "none"} />
  )
}
