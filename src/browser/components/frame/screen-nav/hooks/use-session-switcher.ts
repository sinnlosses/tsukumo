// 帯の左上の部屋の名前のラベルと、押すと開く切り替え画面のロジック。
// 札と切り替え画面が同じ開閉の状態（`useSessionSwitcherRequest`）を読む。
//
// 一覧（`SessionState.sessions`）は軽いもの（ID・見出し・時刻）だけで、要約ややり取りの並びは右の欄が、選んだ1件ぶんだけ取りに行く。

import type { ReportArchiveId } from "../../../../../shared/session/report-archive.ts"
import type { SessionId } from "../../../../../shared/session/session-id.ts"
import type { SessionListRow } from "../../../../features/session-switcher/session-switcher-row.ts"
import { useSessionReports } from "../../../../features/session-switcher/use-session-report-list.ts"
import { useSessionRows } from "../../../../features/session-switcher/use-session-row-list.ts"
import { useSessionSwitch } from "../../../../features/session-switcher/use-session-switch.ts"
import { useExternalSync } from "../../../../hooks/use-external-sync.ts"
import { startNewSession } from "../../../../stores/new-session-return.ts"
import { selectArchivedReport } from "../../../../stores/screen.tsx"
import { useSessionSwitcherRequest } from "../../../../stores/session-switcher-request.ts"
import { monthDayTime, nowEpochMilliseconds, zonedDateTime } from "../../../../utils/clock.ts"
import { returnFocus } from "../../../../utils/focus-return.ts"
import { SESSION_TAG_DOM_ID } from "../domain/session-tag-dom-id.ts"
import { useCloseOnScreenChange } from "./use-close-on-screen-change.ts"

/** 帯の札に出す、いまのセッションの識別情報。ID が分かる前（新規に起こして最初の依頼を送る前）は短縮IDを出せない。 */
export type ScreenNavSessionIdentity =
  | {
      readonly kind: "known"
      readonly sessionId: SessionId
      readonly shortId: string
      /** 一覧に載っていれば始まった時刻（`9/27 09:12〜`）。載っていなければ空。 */
      readonly startedLabel: string
    }
  | { readonly kind: "unknown" }

/**
 * 札の主の字。プロジェクト名が分かるまで（取れなかったときも）は部屋の名前が主になる。
 * `named-by-row` は、横に並べたサイドバーの行が名乗っているあいだで、帯には出さない。
 */
export type ScreenNavSessionTitle =
  | { readonly kind: "project"; readonly project: string; readonly room: string }
  | { readonly kind: "room-only"; readonly room: string }
  | { readonly kind: "named-by-row"; readonly room: string }

export type ScreenNavSessionTag = {
  readonly title: ScreenNavSessionTitle
  readonly identity: ScreenNavSessionIdentity
  readonly open: boolean
  readonly onOpen: () => void
}

export type ScreenNavSessionSwitcher = {
  readonly open: boolean
  readonly onClose: () => void
  readonly rows: readonly SessionListRow[]
  /** 開いた時刻（エポックミリ秒）。ピンの残り日数をここから数える。 */
  readonly openedAt: number
  /** 開いた直後に選んでおく会話（会話の更新の一覧の行から開いたとき）。無ければ既定の選び。 */
  readonly chosen?: SessionId
  /** `restartRefused` の間は切り替えも新しいセッションも送らない（起こし直しなので）。 */
  readonly blocked: boolean
  /** `blocked` のときだけ理由を持つ。 */
  readonly blockedTitle?: string
  readonly onSwitch: (sessionId: SessionId) => void
  /** レポートの画面でその1件を開く。 */
  readonly onOpenReport: (id: ReportArchiveId) => void
  readonly onStartNew: () => void
}

type SessionSwitcherView = {
  readonly tag: ScreenNavSessionTag
  readonly switcher: ScreenNavSessionSwitcher
}

export function useSessionSwitcher(naming: {
  readonly room: string
  readonly project: string
  readonly namedByRow: boolean
}): SessionSwitcherView {
  const surface = useSessionSwitcherRequest((state) =>
    state.surface.kind === "browser" ? state.surface : undefined,
  )
  const open = surface !== undefined
  const openedAt = surface?.openedAt ?? 0
  const opener = surface?.opener
  const openSwitcher = useSessionSwitcherRequest((state) => state.openSwitcher)
  const close = useSessionSwitcherRequest((state) => state.close)
  useExternalSync(() => {
    if (!open) {
      return
    }
    return () => {
      returnFocus(SESSION_TAG_DOM_ID, opener)
    }
  }, [open, opener])
  const onOpen = (): void => {
    openSwitcher(nowEpochMilliseconds())
  }
  const onClose = (): void => {
    close("browser")
  }
  useCloseOnScreenChange(open, onClose)
  const { rows, shortIds, currentSessionId, currentChoice, timeZone } = useSessionRows(
    open,
    openedAt,
    useSessionReports(open),
  )
  const switching = useSessionSwitch(rows.filter((row) => row.kind === "session"))

  return {
    tag: {
      title: titleOf(naming),
      identity:
        currentSessionId === undefined
          ? { kind: "unknown" }
          : {
              kind: "known",
              sessionId: currentSessionId,
              shortId: shortIds.get(currentSessionId) ?? "",
              startedLabel:
                currentChoice === undefined
                  ? ""
                  : `${monthDayTime(zonedDateTime(currentChoice.startedAt, timeZone))}〜`,
            },
      open,
      onOpen,
    },
    switcher: {
      open,
      onClose,
      rows,
      openedAt,
      chosen: surface?.chosen,
      blocked: switching.blocked,
      blockedTitle: switching.blockedTitle,
      onSwitch: (sessionId) => {
        switching.switchSession(sessionId, onClose)
      },
      onOpenReport: (id) => {
        // レポートの画面の上で開いているときは画面が替わらず `useCloseOnScreenChange` が働かないので、ここで閉じる。
        onClose()
        selectArchivedReport(id, "")
      },
      onStartNew: () => {
        if (switching.blocked) {
          return
        }
        onClose()
        startNewSession({ focusBand: false })
      },
    },
  }
}

function titleOf({
  room,
  project,
  namedByRow,
}: Parameters<typeof useSessionSwitcher>[0]): ScreenNavSessionTitle {
  if (namedByRow) {
    return { kind: "named-by-row", room }
  }
  return project === "" ? { kind: "room-only", room } : { kind: "project", project, room }
}
