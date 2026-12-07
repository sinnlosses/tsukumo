// 会話の画面の4領域のレイアウトの入口。
//
// 領域の中身（`<MainView>` / `<Sidebar>` / `<CharacterView>` / `<Dispatch>`）は props で受け取る。
// ここから他の機能を import しない（構造の検査「browser/ の機能どうしの import」が落とす）。

import type { ReactElement, ReactNode } from "react"

import { useConversationLayout } from "./hooks/use-conversation-layout.ts"
import { PresentationalConversationLayout } from "./presentational-conversation-layout.tsx"

type ConversationLayoutProps = {
  readonly main: ReactNode
  readonly sidebar: ReactNode
  readonly character: ReactNode
  readonly dispatch: ReactNode
  readonly outline: ReactNode
  readonly inquiry: ReactNode
  readonly inquiryShown: boolean
  readonly voice: ReactNode
  readonly sheet: ReactNode
  readonly map: ReactNode
  readonly rail: { readonly badge: ReactNode }
  readonly narrowGround: boolean
  readonly collapseCharacter: boolean
}

export function ConversationLayout(props: ConversationLayoutProps): ReactElement {
  return <PresentationalConversationLayout {...props} {...useConversationLayout()} />
}
