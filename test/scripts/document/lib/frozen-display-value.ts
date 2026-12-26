// 表示のオーナーの外の分野にある値の記述を、文書ごとの件数で凍結した例外リスト。
// 記述をオーナーへ移すか、トークン名・定数名での参照に置き換えたら、そのぶん件数を減らす（0件の文書は行ごと消す）。
// 件数を増やして通すことはしない。

export const FROZEN_DISPLAY_VALUE_COUNTS = {
  "docs/architecture/display/block-criteria.md": 5,
  "docs/architecture/display/block-field.md": 2,
  "docs/architecture/display/block-table.md": 11,
  "docs/architecture/display/chart-block.md": 15,
  "docs/architecture/display/check-result.md": 3,
  "docs/architecture/display/figure-caption.md": 6,
  "docs/architecture/display/input-box.md": 17,
  "docs/architecture/display/main-view.md": 23,
  "docs/architecture/display/permission-and-question.md": 11,
  "docs/architecture/display/portrait-and-balloon.md": 3,
  "docs/architecture/display/rich-rendering.md": 4,
  "docs/architecture/display/section-and-block.md": 23,
  "docs/architecture/display/sidebar.md": 13,
  "docs/architecture/display/task-modal.md": 109,
  "docs/architecture/display/work-plan-timing.md": 4,
  "docs/architecture/display/work-plan.md": 3,
  "docs/glossary/block.md": 2,
  "docs/glossary/conversation-phase.md": 7,
  "docs/glossary/detail-and-report.md": 1,
  "docs/glossary/runtime-and-claude-code.md": 3,
  "docs/glossary/speech.md": 3,
  "docs/glossary/view.md": 15,
  "docs/requirements/file-attachment.md": 2,
  "docs/requirements/screen-layout.md": 8,
} as const satisfies Record<string, number>
