// 新しいセッションの既定（モデル・effort・許可モード・図の既定・本文の組み方）。
// セッションを起こすたびに効く値で、帯で変えたその場の値とは別物（帯はセッション限り、ここは次に起こすときの初期値）。
//
// 許可モードの値の一覧そのものは `PERMISSION_MODES` が持ち、ここが持つのは「既定として選べるのはどれか」という別の問いへの答えだけ。
// effort は除外する値が無いので、`EFFORT_LEVELS` をそのまま選べる段の全体として使う。

import { keys } from "remeda"
import { z } from "zod"

import { EFFORT_LEVELS, MODEL_ALIASES, type PermissionMode } from "./run-setting-value.ts"

/**
 * 既定に選べる許可モード。「全部許す」（`bypassPermissions`）は入らない。
 * 全部許すのは起こしたあと帯からその都度選ぶもので、次に起こすたびに黙って全部許す状態から始まる形にはしない。
 */
export type SessionDefaultPermissionMode = Exclude<PermissionMode, "bypassPermissions">

/** 既定に選べる許可モードの表。{@link SessionDefaultPermissionMode} が増減すると、表の欠けか余りで型検査が落ちる。 */
const SESSION_DEFAULT_PERMISSION_MODE_SET = {
  default: true,
  acceptEdits: true,
  auto: true,
  plan: true,
} satisfies Record<SessionDefaultPermissionMode, true>

/** 既定に選べる許可モードの全体。 */
export const SESSION_DEFAULT_PERMISSION_MODES = keys(SESSION_DEFAULT_PERMISSION_MODE_SET)

/** `report` の図を置くかの既定。`chart` は図を置く側、`text` は文を主にして図は構造・前後・数がある節に限る側。 */
const FIGURE_PREFERENCES = ["chart", "text"] as const

export type FigurePreference = (typeof FIGURE_PREFERENCES)[number]

/** 外から届いた文字列が、図の既定として選べる値かどうか。 */
export function isFigurePreference(value: string): value is FigurePreference {
  return FIGURE_PREFERENCES.some((preference) => preference === value)
}

/** `report` の本文の組み方。`sections` はセクションで組む形、`slides` はスライドを縦に並べて組む形。 */
const REPORT_BODY_FORMS = ["sections", "slides"] as const

export type ReportBodyForm = (typeof REPORT_BODY_FORMS)[number]

/** 外から届いた文字列が、本文の組み方として選べる値かどうか。 */
export function isReportBodyForm(value: string): value is ReportBodyForm {
  return REPORT_BODY_FORMS.some((form) => form === value)
}

export const sessionDefaultSchema = z.object({
  model: z.enum(MODEL_ALIASES),
  effort: z.enum(EFFORT_LEVELS),
  permissionMode: z.enum(SESSION_DEFAULT_PERMISSION_MODES),
  figurePreference: z.enum(FIGURE_PREFERENCES),
  reportBodyForm: z.enum(REPORT_BODY_FORMS),
})

/** 新しいセッションを起こすときの既定。5つで1組（起こすときは5つとも値がある。覚え先に無い欄は同梱の既定に畳む）。 */
export type SessionDefault = Readonly<z.output<typeof sessionDefaultSchema>>

/**
 * 同梱の既定。覚えた値が無い・読めない・知らない値の欄だけ、ここへ畳むので、呼んだ側は「必ず値がある」型で受け取れる。
 * effort の同梱の既定は、駆動が起こすときの既定もこの1つを読む。
 */
export const BUILTIN_SESSION_DEFAULT = {
  model: "opus",
  effort: "medium",
  permissionMode: "auto",
  figurePreference: "chart",
  reportBodyForm: "sections",
} satisfies SessionDefault
/** 外から届いた文字列が、既定として選べる許可モードかどうか。 */
export function isSessionDefaultPermissionMode(
  value: string,
): value is SessionDefaultPermissionMode {
  return SESSION_DEFAULT_PERMISSION_MODES.some((mode) => mode === value)
}
