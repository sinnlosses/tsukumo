// いま出している画面（会話 / キャラクター / トークン消費 / 成果）を `location.hash` から読む。
// ルーターのライブラリは入れない（画面は数枚で、分岐は hook 1つで足りる）。
//
// Context ではなく `useSyncExternalStore` にしてあるのは、正典が React の外（`location.hash`）にあるため。
// リロードしても同じ画面に戻り、ブラウザの「戻る」が効き、開発中の再読み込みでもキャラクター画面に留まれる。
//
// 同じ hash の `turn` は見ているターンのもので、画面を移しても消さずに運ぶ。
//
// 画面を選ぶのは `<Layout>` で、機能の側は `useScreen` を読まない。
// 出る口・入る口は `<a href>` で書く。
// 移動を自分で書くときは、帯の口と同じ行き先なら `enterScreen`、パックと日も運ぶなら `navigateTo`。
//
// キャラクター画面で選んでいるパック（`#character?pack=<名前>`）と、成果の画面で見ている日（`#achievement?date=<日付>`）も hash に持つ。
// 前後の日の計算は呼ぶ側が持ち、ここは hash の読み書きだけ。

import type { CharacterPackName } from "../../shared/character-pack/character-pack-name.ts"
import type { DateKey } from "../../shared/diary/date-key.ts"
import { parseReportArchiveId, type ReportArchiveId } from "../../shared/session/report-archive.ts"
import {
  readHashRoute,
  useHashRoute,
  writeHashRoute,
  formatHash,
  type AchievementDateSelection,
  type HashRoute,
  type PackSelection,
  type ReportArchiveSelection,
  type Screen,
  type ViewedTurn,
} from "./location-hash.ts"

const IN_USE: PackSelection = { kind: "in-use" }
const TODAY: AchievementDateSelection = { kind: "today" }
const UNSPECIFIED: ReportArchiveSelection = { kind: "unspecified" }

/** 会話の画面のいちばん新しいやり取りへ入る `<a href>`（見ているやり取りを運ばない）。 */
export const LATEST_CONVERSATION_HREF = formatHash({
  screen: "conversation",
  turn: "newest",
  pack: IN_USE,
  achievementDate: TODAY,
  reportArchive: UNSPECIFIED,
})

export function useScreen(): Screen {
  return useHashRoute((route) => route.screen)
}

/** 画面を移す。見ているターンは hash に残したまま運ぶ。 */
export function navigateTo(screen: Screen): void {
  writeHashRoute({ ...readHashRoute(), screen })
}

/**
 * 画面へ入る `<a href>` を作る関数。見ているターンを hash に残すので、ターンが変わると描き直す（hook にしてあるのはそのため）。
 * 行き先は {@link enterScreen} が書く hash と同じ。
 */
export function useScreenHref(): (screen: Screen) => string {
  const turn = useHashRoute((route) => route.turn)
  return (screen) => formatHash(entranceRoute(screen, turn))
}

/** {@link useScreenHref} の `<a href>` と同じ hash を書いて、同じタブのまま画面へ入る。 */
export function enterScreen(screen: Screen): void {
  writeHashRoute(entranceRoute(screen, readHashRoute().turn))
}

/** キャラクター画面で選んでいるパック（hash の `pack`）。 */
export function usePackSelection(): PackSelection {
  // スナップショットはプリミティブに限るので名前だけを読む。
  const name = useHashRoute((route) => (route.pack.kind === "named" ? route.pack.name : ""))
  return name === "" ? IN_USE : { kind: "named", name }
}

/** キャラクター画面でそのパックを選ぶ `<a href>` を作る関数。見ているターンは運ぶ。 */
export function usePackHref(): (pack: CharacterPackName) => string {
  const turn = useHashRoute((route) => route.turn)
  return (pack) =>
    formatHash({
      screen: "character",
      turn,
      pack: { kind: "named", name: pack },
      achievementDate: TODAY,
      reportArchive: UNSPECIFIED,
    })
}

/**
 * 一覧でそのパックを選んだ状態にする（切り替えはしない）。作るダイアログで作れたパックを、閉じたあと一覧で選ぶために呼ぶ。
 * リンクではなく呼び出しなのは、作った直後というコマンドを送ったあとの合図で移すため。
 */
export function selectPack(pack: CharacterPackName): void {
  writeHashRoute({ ...readHashRoute(), screen: "character", pack: { kind: "named", name: pack } })
}

/** 成果の画面で見ている日（hash の `date`）。 */
export function useAchievementDateSelection(): AchievementDateSelection {
  // スナップショットはプリミティブに限るので日付だけを読む。空文字は「今日」（見た日の日付キーは空にならない）。
  const date = useHashRoute((route) =>
    route.achievementDate.kind === "chosen" ? route.achievementDate.date : "",
  )
  return date === "" ? TODAY : { kind: "chosen", date }
}

/** 成果の画面でその日を見る（hash の `date` を書き換える）。 */
export function selectAchievementDate(date: DateKey): void {
  writeHashRoute({
    ...readHashRoute(),
    screen: "achievement",
    achievementDate: { kind: "chosen", date },
  })
}

/** 成果の画面で今日を見る（hash の `date` を外す）。 */
export function selectAchievementToday(): void {
  writeHashRoute({ ...readHashRoute(), screen: "achievement", achievementDate: TODAY })
}

/** 見直しの画面で指定している1件（hash の `open`）。 */
export function useOpenReportId(): ReportArchiveId | "none" {
  const id = useHashRoute((route) =>
    route.reportArchive.kind === "chosen" ? route.reportArchive.id : "",
  )
  return parseReportArchiveId(id) ?? "none"
}

/** 見直しの画面で指定しているタスクの ID（hash の `task`）。指定が無ければ空文字。 */
export function useOpenReportTaskId(): string {
  return useHashRoute((route) =>
    route.reportArchive.kind === "chosen" ? (route.reportArchive.taskId ?? "") : "",
  )
}

/** 見直しの画面でその1件を開く（hash の `open` と `task` を書き換える）。`taskId` が空文字なら `task` は付けない。 */
export function selectArchivedReport(id: ReportArchiveId, taskId: string): void {
  writeHashRoute({
    ...readHashRoute(),
    screen: "report",
    reportArchive: taskId === "" ? { kind: "chosen", id } : { kind: "chosen", id, taskId },
  })
}

/** 見直しの画面の1件の指定を外す（狭い幅の「一覧へ戻る」）。 */
export function clearArchivedReport(): void {
  writeHashRoute({ ...readHashRoute(), screen: "report", reportArchive: UNSPECIFIED })
}

/**
 * 帯の口から画面へ入るときの行き先。見ているターンは運ぶ。
 * パック・成果の日・開いた1件は使用中/今日/指定なしに戻す（帯の口はどの画面からでも同じ場所へ移るための入口なので、前に選んでいたものへは戻さない）。
 */
function entranceRoute(screen: Screen, turn: ViewedTurn): HashRoute {
  return { screen, turn, pack: IN_USE, achievementDate: TODAY, reportArchive: UNSPECIFIED }
}
