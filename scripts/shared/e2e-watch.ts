// E2E の見張りの表。ブラウザだけが読むファイルを変えたとき、どの E2E を流すかを決める。
// 根から import で届くファイルはその領域に入るので、部品を足してもこの表は直さない。

/** 画面の領域 → その領域の根の部品ファイル（リポジトリ直下からの相対パス）。 */
export const E2E_REGION_ROOTS = {
  main: [
    "src/browser/components/page/conversation/components/main-view/main-view.tsx",
    "src/browser/components/page/conversation/components/report-outline/report-outline.tsx",
  ],
  character: [
    "src/browser/components/page/conversation/components/character-view/character-view.tsx",
  ],
  chat: ["src/browser/components/page/conversation/components/chat-view/chat-view.tsx"],
  dispatch: ["src/browser/components/page/conversation/components/dispatch/dispatch.tsx"],
  sidebar: [
    "src/browser/components/frame/sidebar/sidebar.tsx",
    "src/browser/features/run-setting/run-setting-group.tsx",
    "src/browser/components/frame/sidebar/components/task-doing-count.tsx",
  ],
  "task-board": [
    "src/browser/components/page/conversation/components/requested-task-board/requested-task-board.tsx",
  ],
  "screen-nav": ["src/browser/components/frame/screen-nav/screen-nav.tsx"],
  // 会話の画面を開いたままでも、隠した `<Activity>` の中や画面の切り替えで DOM に入りうる。
  "other-screens": [
    "src/browser/components/page/achievement/achievement.tsx",
    "src/browser/components/page/achievement/components/diary-notice/diary-notice.tsx",
    "src/browser/components/page/character/character.tsx",
    "src/browser/components/page/token-usage/token-usage.tsx",
    "src/browser/components/app/design/design.tsx",
  ],
} as const satisfies Record<string, readonly string[]>

type E2eRegion = keyof typeof E2E_REGION_ROOTS

/** E2E ファイル → 見ている領域。`"every"` はページ全体を見る（どの領域を変えても流す）。 */
export const E2E_WATCHED_REGIONS = {
  "test/e2e/appearance-adjust.test.ts": ["screen-nav"],
  "test/e2e/architecture-map.test.ts": ["sidebar", "main", "dispatch"],
  "test/e2e/motion-preference.test.ts": ["screen-nav", "character"],
  "test/e2e/aside-thread.test.ts": ["main", "dispatch"],
  "test/e2e/away-seam.test.ts": ["main"],
  "test/e2e/background-task.test.ts": ["main", "dispatch"],
  "test/e2e/body-fence.test.ts": ["main"],
  "test/e2e/character-reaction.test.ts": ["character"],
  "test/e2e/chat-compact-boundary.test.ts": "every",
  "test/e2e/chat-remembered-line-list.test.ts": ["sidebar", "chat"],
  "test/e2e/chat-restored-history.test.ts": ["main", "chat"],
  "test/e2e/chat-speech-gap.test.ts": ["main", "chat"],
  "test/e2e/composer-undo-chromium.test.ts": ["dispatch"],
  "test/e2e/composer-undo-webkit.test.ts": ["dispatch"],
  "test/e2e/conversation-moment.test.ts": "every",
  "test/e2e/conversation-tier.test.ts": "every",
  "test/e2e/design-gallery.test.ts": ["other-screens", "main"],
  "test/e2e/image-layout.test.ts": ["main"],
  "test/e2e/input-dispatch.test.ts": ["main", "dispatch"],
  "test/e2e/inquiry.test.ts": ["main", "dispatch"],
  "test/e2e/live-region-focus.test.ts": "every",
  "test/e2e/markdown-composer.test.ts": ["dispatch"],
  "test/e2e/phone-composer.test.ts": ["dispatch", "character"],
  "test/e2e/phone-inquiry.test.ts": ["main", "dispatch", "character"],
  "test/e2e/report-main-view.test.ts": ["main", "dispatch"],
  "test/e2e/report-draft-position.test.ts": ["main"],
  "test/e2e/report-draft-width.test.ts": ["main"],
  "test/e2e/report-export.test.ts": ["main"],
  "test/e2e/report-spacing.test.ts": ["main"],
  "test/e2e/report-task.test.ts": ["main"],
  "test/e2e/run-setting.test.ts": ["sidebar"],
  "test/e2e/session-ended.test.ts": ["main", "dispatch"],
  "test/e2e/session-switch.test.ts": "every",
  "test/e2e/silent-server.test.ts": ["dispatch"],
  "test/e2e/speech-pin.test.ts": ["main", "character"],
  "test/e2e/target-size.test.ts": "every",
  "test/e2e/task-board.test.ts": ["task-board", "sidebar"],
  "test/e2e/task-list.test.ts": ["sidebar", "task-board"],
  "test/e2e/turn-failure.test.ts": ["main", "dispatch"],
  "test/e2e/turn-flow.test.ts": "every",
  "test/e2e/usage-review-own-session.test.ts": ["main", "other-screens"],
  "test/e2e/welcome.test.ts": ["main"],
  "test/e2e/work-strip-phase-jump.test.ts": ["main", "dispatch"],
  "test/e2e/work-strip.test.ts": ["main", "dispatch"],
  "test/e2e/workflow-setting.test.ts": ["screen-nav"],
} as const satisfies Record<string, readonly E2eRegion[] | "every">
