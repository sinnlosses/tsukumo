// 本番の画面の登録表。実物の画面の部品はここで import し、`<Layout>` へ渡す。
// 画面どうしの import を避けるため、すべての画面を知ってよいこのディレクトリが持つ。

import { CommandPalette } from "../frame/command-palette/command-palette.tsx"
import { ScreenNav } from "../frame/screen-nav/screen-nav.tsx"
import { SessionSidebarOpener } from "../frame/session-sidebar/components/session-sidebar-opener.tsx"
import { SessionSidebar } from "../frame/session-sidebar/session-sidebar.tsx"
import { SidebarMemoryPane } from "../frame/sidebar/components/sidebar-memory-pane.tsx"
import { SidebarTaskPane } from "../frame/sidebar/components/sidebar-task-pane.tsx"
import { UsageCard } from "../frame/sidebar/components/usage-card.tsx"
import { UsagePane } from "../frame/sidebar/components/usage-pane.tsx"
import { SkipLink } from "../frame/skip-link.tsx"
import { DiaryNotice } from "../page/achievement/components/diary-notice/diary-notice.tsx"
import { TurnList } from "../page/conversation/components/main-view/turn-list.tsx"
import { WorkStrip } from "../page/conversation/components/work-strip/work-strip.tsx"
import { Conversation } from "../page/conversation/conversation.tsx"
import { deferredScreen } from "./deferred-screen.tsx"
import type { LayoutScreens } from "./layout.tsx"

const Character = deferredScreen(
  async () => (await import("../page/character/character.tsx")).Character,
)
const TokenUsage = deferredScreen(
  async () => (await import("../page/token-usage/token-usage.tsx")).TokenUsage,
)
const Achievement = deferredScreen(
  async () => (await import("../page/achievement/achievement.tsx")).Achievement,
)
const Design = deferredScreen(async () => (await import("./design/design.tsx")).Design)

/** 狭い画面の引き出しに差し込む中身は、サイドバーと会話の画面の部品を含むので、ここで渡す。 */
export const LAYOUT_SCREENS = {
  skipLink: <SkipLink />,
  sessionSidebar: <SessionSidebar />,
  nav: (
    <ScreenNav
      sidebarOpener={<SessionSidebarOpener />}
      drawer={{
        turns: <TurnList />,
        tasks: <SidebarTaskPane />,
        memory: <SidebarMemoryPane />,
        usage: <UsagePane />,
      }}
      workStrip={<WorkStrip stepsOpener="sheet" />}
      usageCard={<UsageCard />}
    />
  ),
  commandPalette: <CommandPalette />,
  diaryNotice: <DiaryNotice />,
  conversation: <Conversation />,
  overlay: {
    character: <Character />,
    "token-usage": <TokenUsage />,
    achievement: <Achievement />,
    design: <Design />,
  },
} satisfies LayoutScreens
