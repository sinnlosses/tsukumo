// tsukumo が自分の持ち物を置くホームのディレクトリ（既定は `~/.tsukumo/`）。ホームの場所を組み立てるのはここだけ。
// cwd には依存させない。どのプロジェクトから起こしても同じものを読む（相対パスを渡したときだけ cwd 相対で解く）。
//
// `process.env` を読む2箇所めをここに置いている（`docs/coding-standards.md`「外部の入力を読む場所を1つにする」の例外）。
// ホームの下の保存先は `TSUKUMO_HOME_PLACES` の表から `tsukumoHomePath` で引く。adapter の複数ファイルが既定引数の中で呼ぶので、配線層から設定を渡す道が無い。
// 配って回るとホームの下に保存先が1つ増えるたびに配線を足すことになり、足し忘れが黙って効かない形で残る。
// 読み取り箇所が2つを超えないことは検査が見張る。

import { homedir } from "node:os"
import { join, resolve } from "node:path"
import process from "node:process"

import { tildePath } from "../../shared/utils/tilde-path.ts"
import { ENV_NAMES } from "../core/config.ts"
import { sweepStaleTempFiles } from "./lib/atomic-file.ts"

const HOME_DIR_NAME = ".tsukumo"
const CLAUDE_CONFIG_DIR_NAME = ".claude"

/**
 * ホームのディレクトリ。`TSUKUMO_HOME` を渡すとホームごとそこへ移る（`state.json`・あらすじと会話のアーカイブ・トークンの記録・画面から作ったパックのすべて）。
 * セッション単位で自動には分けない。
 *
 * 未設定・空文字は既定の `~/.tsukumo`。相対パスは cwd 相対、絶対パスはそのまま。
 * `~` は展開しない。自前で展開すると `TSUKUMO_CHARACTER` と規則が食い違う。
 */
export function tsukumoHomeDir(): string {
  const raw = process.env[ENV_NAMES.home.name]?.trim()
  return raw === undefined || raw === "" ? join(userHomeDir(), HOME_DIR_NAME) : resolve(raw)
}

/** ホームの下の保存先（ディレクトリかファイルの名前）。値は利用者のデータの実名で、重複しない。 */
export const TSUKUMO_HOME_PLACES = {
  rememberedDefault: "state.json",
  recommendationCache: "recommendation.json",
  recommendationRunning: "recommendation-running.json",
  welcomeGreeting: "welcome-greeting",
  sessionClaim: "session-claim",
  sessionPin: "session-pin",
  inputLedger: "input-ledger",
  taskSummary: "task-summary.json",
  beadsIssueShare: "beads-issue-share",
  architectureMapViewed: "architecture-map-viewed.json",
  previousUsageReview: "usage-review.json",
  dismissedUsageProposal: "usage-review-dismissed.json",
  usageProposalAdoption: "usage-proposal-adoptions.json",
  chatSummary: "chat-summary",
  chatArchive: "chat-archive",
  diagnostic: "diagnostic",
  experienceMetric: "experience-metric",
  instanceLocation: "instance-location",
  characters: "characters",
  items: "items",
  contextUsage: "context-usage",
  reportUsage: "report-usage",
  diary: "diary",
  tokenUsage: "token-usage",
  throwawayQuery: "throwaway-query",
  hubLog: "hub-log",
  /** 旧名の置き場。掃除だけが読む。 */
  legacyGridLog: "grid-log",
  hubLocation: "hub-location.json",
  fakeReportExport: "fake-report-export",
  reportArchive: "report-archive",
  fakeReportArchive: "fake-report-archive",
  userPlainWords: "user-plain-words.jsonl",
  fakeUserPlainWords: "fake-user-plain-words.jsonl",
  serverLocation: "server-location.json",
  serverLocationLock: "server-location.lock",
  serverLog: "server-log",
  /** 開発用のインスタンスのホームの置き場。 */
  dev: "dev",
} as const satisfies Record<string, string>

export type TsukumoHomePlace = keyof typeof TSUKUMO_HOME_PLACES

/** 保存先のパス。`home` を渡すとそれを根にし、省くと {@link tsukumoHomeDir}。 */
export function tsukumoHomePath(place: TsukumoHomePlace, home: string = tsukumoHomeDir()): string {
  return join(home, TSUKUMO_HOME_PLACES[place])
}

/** 専用のホームを渡されていない開発用のインスタンスのホームと、その写し元の本体のホーム。 */
export function devHomePlaces(checkoutName: string): {
  readonly baseHome: string
  readonly home: string
} {
  const baseHome = tsukumoHomeDir()
  return { baseHome, home: join(tsukumoHomePath("dev", baseHome), checkoutName) }
}

/** パスを、ホーム（省くと利用者のホーム）の下なら `~` で縮めた表示にする。 */
export function homeShortenedPath(path: string, userHome: string = userHomeDir()): string {
  return tildePath(path, userHome)
}

/** ホームの下に残った古い一時ファイルを消す（起動時に1回）。 */
export function sweepHomeTempFiles(nowMs: number): void {
  sweepStaleTempFiles(tsukumoHomeDir(), nowMs)
}

/** 利用者のホームディレクトリ（`~`）。`homedir()` を読むのはこのファイルだけ。 */
export function userHomeDir(): string {
  return homedir()
}

/** Claude Code の設定ディレクトリの既定（`~/.claude`）。 */
export function defaultClaudeConfigDir(): string {
  return join(userHomeDir(), CLAUDE_CONFIG_DIR_NAME)
}
