// 診断・拒否・使用量の知らせのイベントを畳む表。

import { keepState, type SessionEventFoldsOf } from "./session-advance-fold-table.ts"

export const DIAGNOSTIC_FOLDS = {
  "speech-rejected": keepState,
  "gate-refused": keepState,
  "report-malformed": keepState,
  "report-rejected": keepState,
  // 駆動が送り出す手前で捨てる。
  "progress-nudged": keepState,
  "permission-denied": (state, event, at) => ({
    ...state,
    permissionDenials: [
      ...state.permissionDenials.filter((denial) => denial.toolUseId !== event.denial.toolUseId),
      { ...event.denial, deniedAt: at },
    ],
  }),
  "permission-denial-settled": (state, event) => ({
    ...state,
    permissionDenials: state.permissionDenials.filter(
      (denial) => denial.toolUseId !== event.toolUseId,
    ),
  }),
  "project-settings-skipped": (state) => ({ ...state, projectSettingsSkipped: true }),
  "driver-dormancy-changed": (state, event) => ({ ...state, driverDormant: event.dormant }),
  "scheduled-wakeups-changed": (state, event) => ({ ...state, scheduledWakeups: event.count }),
  "api-retry": (state, event, at) => ({
    ...state,
    apiTrouble: { kind: "retrying", at, ...event.retry },
  }),
  "api-error": (state, event) => ({
    ...state,
    apiTrouble: { kind: "errored", error: event.error },
  }),
  "rate-limit-changed": (state, event) => ({ ...state, rateLimit: event.rateLimit }),
  // 画面に出すものが何も無い（数の記録は `~/.tsukumo/token-usage/` へ書くだけ）。ここで畳むとブラウザ側にも同じ数を持たせることになるので、姿は変えない。
  "token-usage": keepState,
  "compact-boundary": (state) => ({
    ...state,
    records: [...state.records, { kind: "compact-boundary" }],
  }),
} satisfies SessionEventFoldsOf<
  | "speech-rejected"
  | "gate-refused"
  | "report-malformed"
  | "report-rejected"
  | "progress-nudged"
  | "permission-denied"
  | "permission-denial-settled"
  | "project-settings-skipped"
  | "driver-dormancy-changed"
  | "scheduled-wakeups-changed"
  | "api-retry"
  | "api-error"
  | "rate-limit-changed"
  | "token-usage"
  | "compact-boundary"
>
