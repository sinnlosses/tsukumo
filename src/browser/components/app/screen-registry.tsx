// 本番の画面の登録表。実物の画面の部品はここで import し、`<Layout>` へ渡す。
// 画面どうしの import を避けるため、すべての画面を知ってよいこのディレクトリが持つ。

import type { ReactElement } from "react"

import { CommandPalette } from "../frame/command-palette/command-palette.tsx"
import { ScreenNavSettingsDialog } from "../frame/screen-nav/components/screen-nav-settings-dialog.tsx"
import { ScreenNavSettingsGear } from "../frame/screen-nav/components/screen-nav-settings-gear.tsx"
import { ScreenNav } from "../frame/screen-nav/screen-nav.tsx"
import { SessionSidebarOpener } from "../frame/session-sidebar/components/session-sidebar-opener.tsx"
import { SessionSidebar } from "../frame/session-sidebar/session-sidebar.tsx"
import { SidebarMemoryPane } from "../frame/sidebar/components/sidebar-memory-pane.tsx"
import { SidebarTaskPane } from "../frame/sidebar/components/sidebar-task-pane.tsx"
import { UsageCard } from "../frame/sidebar/components/usage-card.tsx"
import { UsagePane } from "../frame/sidebar/components/usage-pane.tsx"
import { SkipLink } from "../frame/skip-link.tsx"
import { DiaryNotice } from "../page/achievement/components/diary-notice/diary-notice.tsx"
import { ReportHead } from "../page/conversation/components/main-view/report-head.tsx"
import { StepFace } from "../page/conversation/components/main-view/step-face.tsx"
import { StreamAim } from "../page/conversation/components/main-view/stream-aim.tsx"
import { TurnList } from "../page/conversation/components/main-view/turn-list.tsx"
import { StreamSpeechRow } from "../page/conversation/components/stream-row/stream-row.tsx"
import { WorkStrip } from "../page/conversation/components/work-strip/work-strip.tsx"
import { Conversation } from "../page/conversation/conversation.tsx"
import type { RenderArchiveSheet } from "../page/report-archive/components/archive-paper/archive-paper.tsx"
import type { RenderArchiveSpeech } from "../page/report-archive/report-archive.tsx"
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
// 見直しの紙は、会話の画面の最終レポートの顔と頭の行を使う。
const renderArchiveSheet: RenderArchiveSheet = (task, body) => (
  <StepFace>
    <ReportHead label="final" task={task} phase={{ kind: "none" }} latest={false} plainTaskId />
    {body}
  </StepFace>
)
// 締めのひとことは、会話の画面と同じ吹き出しと尾で出す。
const renderArchiveSpeech: RenderArchiveSpeech = (text, speakerName) => (
  <StreamSpeechRow
    text={text}
    mapBadges={false}
    time={{ kind: "unknown" }}
    selected={false}
    pop={false}
    liveness="plain"
    aim={<StreamAim />}
    speakerName={speakerName}
  />
)
const ReportArchive = deferredScreen(async () => {
  const { ReportArchive: Page } = await import("../page/report-archive/report-archive.tsx")
  return function ReportArchiveScreen(): ReactElement {
    return <Page renderSheet={renderArchiveSheet} renderSpeech={renderArchiveSpeech} />
  }
})
const Design = deferredScreen(async () => (await import("./design/design.tsx")).Design)

/** 狭い画面の引き出しに差し込む中身は、サイドバーと会話の画面の部品を含むので、ここで渡す。 */
export const LAYOUT_SCREENS = {
  skipLink: <SkipLink />,
  sessionSidebar: (
    <SessionSidebar renderSettingsEntry={(form) => <ScreenNavSettingsGear {...form} />} />
  ),
  settingsDialog: <ScreenNavSettingsDialog />,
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
    report: <ReportArchive />,
    design: <Design />,
  },
} satisfies LayoutScreens
