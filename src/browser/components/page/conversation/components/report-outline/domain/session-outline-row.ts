// 左の札のセッション側に並べる行。
// この作業ツリーのピンの行と、ピンでない今日・昨日の行を3群で出す。ピンの行は日付によらず出し、日付の群には重ねない。
// いまのセッションは一覧に無くても「いま」の行で出し、ピンならピン留めの群の先頭、ピンでなければ今日の群の先頭に置く。

import type { SessionPin } from "../../../../../../../shared/session/session-choice.ts"
import type { SessionId } from "../../../../../../../shared/session/session-id.ts"
import {
  NO_HEADING_LABEL,
  SESSION_SWITCHER_GROUP_LABELS,
  type SessionSwitcherRow,
} from "../../../../../../features/session-switcher/session-switcher-row.ts"

type SessionOutlineGroup = "pinned" | "today" | "yesterday"

export const SESSION_OUTLINE_GROUP_LABELS = {
  pinned: "ピン留め",
  today: SESSION_SWITCHER_GROUP_LABELS.today,
  yesterday: SESSION_SWITCHER_GROUP_LABELS.yesterday,
} as const satisfies Record<SessionOutlineGroup, string>

export type SessionOutlineRow = {
  /** 選びの鍵。ID がまだ無いいまの行は固定の鍵。 */
  readonly key: string
  /** 切り替え先として押せるか（ID が無い・別のウィンドウが使用中は押せない）。 */
  readonly sessionId?: SessionId
  readonly heading: string
  /** 右端の字。いまの行は「いま」。 */
  readonly timeLabel: string
  readonly current: boolean
  readonly occupiedElsewhere: boolean
  /** ピンの行だけが持つ。 */
  readonly pin?: SessionOutlinePin
}

type SessionOutlinePin = {
  /** 行に出す残り日数。消えるまで7日以下のときだけ。 */
  readonly label?: string
  /** 行の `title` に添える残り日数の文。 */
  readonly title: string
}

export type SessionOutlineSection = {
  readonly group: SessionOutlineGroup
  readonly rows: readonly SessionOutlineRow[]
}

type SessionOutline = {
  readonly sections: readonly SessionOutlineSection[]
  /** 出す行の数（いまの行を含む）。 */
  readonly count: number
  /** 詳細へ渡す行。札の並びと同じ順で、ID がまだ無いいまの行は含まない。 */
  readonly detailRows: readonly SessionSwitcherRow[]
}

type SessionOutlineInput = {
  readonly rows: readonly SessionSwitcherRow[]
  /** ID が分かる前（新規に起こして最初の依頼を送る前）は無い。 */
  readonly currentSessionId?: SessionId
  /**
   * 一覧のいまのセッションの、畳む前の見出し（`SessionChoice.heading`）。一覧に無い・見出しが無いときは無い。
   * 畳んだ行の見出しは見出しの無い行も「（題なし）」で埋まるので、最初のやり取りの題へ落とす判断はこちらで見る。
   */
  readonly currentHeading?: string
  /** いまのセッションの一覧の見出しが無いときの見出しの元（最初のやり取りの題）。 */
  readonly firstTurnTitle?: string
  /** 一覧にいまのセッションが無いときの詳細の短縮ID。 */
  readonly currentShortId?: string
  /** セッション側を出した時刻（エポックミリ秒）。ピンの残り日数をここから数える。 */
  readonly at: number
}

/** 札に出す行と、その行の詳細（ID がまだ無いいまの行は詳細を持たない）。 */
type PlacedRow = {
  readonly row: SessionOutlineRow
  readonly detail?: SessionSwitcherRow
}

type PinnedSwitcherRow = SessionSwitcherRow & { readonly pin: SessionPin }

const SESSION_OUTLINE_GROUPS = [
  "pinned",
  "today",
  "yesterday",
] as const satisfies readonly SessionOutlineGroup[]
const NOW_LABEL = "いま"
const STARTING_KEY = "starting"
const DAY_MS = 86_400_000
const EXPIRY_LABEL_DAYS = 7
const EXPIRY_CAUSE = "（Claude Code が transcript を消す）"
const EXPIRING_LABEL = "まもなく消える"

export function sessionOutline(input: SessionOutlineInput): SessionOutline {
  const listed = input.rows.find((row) => row.current)
  const heading = input.currentHeading ?? input.firstTurnTitle ?? NO_HEADING_LABEL
  const current: PlacedRow = {
    row: {
      key: input.currentSessionId ?? STARTING_KEY,
      ...(input.currentSessionId === undefined ? {} : { sessionId: input.currentSessionId }),
      heading,
      timeLabel: NOW_LABEL,
      current: true,
      occupiedElsewhere: false,
      ...(listed?.pin === undefined ? {} : { pin: outlinePin(listed.pin, input.at) }),
    },
    ...(input.currentSessionId !== undefined && {
      detail: {
        ...(listed ?? startedNowRow(input.currentSessionId, input.currentShortId ?? "")),
        heading,
      },
    }),
  }
  const others = input.rows.filter((row) => !row.current && row.inCurrentWorktree)
  const place = (row: SessionSwitcherRow): PlacedRow => ({
    row: outlineRow(row, input.at),
    detail: row,
  })
  const pinned = others.filter(isPinned).toSorted((a, b) => b.pin.pinnedAt - a.pin.pinnedAt)
  const dated = others.filter((row) => row.pin === undefined)
  const currentPinned = current.row.pin !== undefined
  const groups = {
    pinned: [...(currentPinned ? [current] : []), ...pinned.map(place)],
    today: [
      ...(currentPinned ? [] : [current]),
      ...dated.filter((row) => row.group === "today").map(place),
    ],
    yesterday: dated.filter((row) => row.group === "yesterday").map(place),
  } satisfies Record<SessionOutlineGroup, readonly PlacedRow[]>
  const shown = SESSION_OUTLINE_GROUPS.filter((group) => groups[group].length > 0)
  return {
    sections: shown.map((group) => ({ group, rows: groups[group].map((placed) => placed.row) })),
    count: shown.reduce((sum, group) => sum + groups[group].length, 0),
    detailRows: shown.flatMap((group) =>
      groups[group].flatMap((placed) => (placed.detail === undefined ? [] : [placed.detail])),
    ),
  }
}

/** 一覧にまだ載らない（始めたばかりの）いまのセッションの、詳細に出す行。 */
function startedNowRow(sessionId: SessionId, shortId: string): SessionSwitcherRow {
  return {
    sessionId,
    shortId,
    heading: NO_HEADING_LABEL,
    group: "today",
    timeLabel: NOW_LABEL,
    rangeLabel: NOW_LABEL,
    current: true,
    worktree: "",
    inCurrentWorktree: true,
    occupiedElsewhere: false,
  }
}

function isPinned(row: SessionSwitcherRow): row is PinnedSwitcherRow {
  return row.pin !== undefined
}

function outlineRow(row: SessionSwitcherRow, at: number): SessionOutlineRow {
  return {
    key: row.sessionId,
    sessionId: row.sessionId,
    heading: row.heading,
    timeLabel: row.timeLabel,
    current: false,
    occupiedElsewhere: row.occupiedElsewhere,
    ...(row.pin === undefined ? {} : { pin: outlinePin(row.pin, at) }),
  }
}

function outlinePin(pin: SessionPin, at: number): SessionOutlinePin {
  const days = Math.ceil((pin.expiresAt - at) / DAY_MS)
  if (days <= 0) {
    return { label: EXPIRING_LABEL, title: `${EXPIRING_LABEL}${EXPIRY_CAUSE}` }
  }
  return {
    ...(days <= EXPIRY_LABEL_DAYS && { label: `あと ${String(days)} 日` }),
    title: `あと ${String(days)} 日で消える${EXPIRY_CAUSE}`,
  }
}
