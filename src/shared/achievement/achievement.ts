// 成果の画面が取りに行く応答の型と、見る日の決め方・振り返りの依頼文。
// 画面へ配る応答が運ぶのはタスクの ID・summary と数だけ。
// 依頼文の材料（閉じた時刻・区分の印・着手前の状況）は依頼文を組む経路だけが持ち、応答には載せない。
// どちらも会話の文面は入れない。

import { z } from "zod"

import {
  dateKeyOfPlainDate,
  dateKeySchema,
  plainDateOfDateKey,
  type DateKey,
} from "../diary/date-key.ts"
import { dailyDiaryStatusSchema, type DailyDiaryStatus } from "../diary/diary.ts"
import { clipText } from "../utils/clip-text.ts"
import { monthDayLabel } from "../utils/month-day-label.ts"

/**
 * 見る日の選び方（成果の手続きの入力）。
 * ブラウザは時計を読まないので「今日」を日付では送らない（`today`）。
 * `chosen` の `date` は実在の日の `YYYY-MM-DD`（読めない値は入口で今日に倒し、契約は `DateKey` でない値を拒む）。今日より先なら今日に倒す（{@link resolveAchievementDateKey}）。
 */
export const achievementDaySelectionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("today") }),
  z.object({ kind: z.literal("chosen"), date: dateKeySchema }),
])

export type AchievementDaySelection = z.infer<typeof achievementDaySelectionSchema>

/** 終えたタスク1件（ID と、画面・依頼に出す要約）。 */
export type AchievementTask = {
  readonly id: string
  readonly summary: string
}

/** 先輩タスクの卒業1件。登録から7日以上経っていた、その日に終えたタスクだけが対象。 */
export type AchievementGraduation = {
  readonly id: string
  readonly summary: string
  /** 登録日（`YYYY-MM-DD`）。Beads の課題を作った日。 */
  readonly registeredOn: string
  /** 登録から終えた日までの日数。 */
  readonly days: number
}

/**
 * 節目1件。通算の終えたタスクの数が刻みの倍数をその日にまたいだとき。
 * 1日に複数またいでも大きいほう1つだけ。
 */
export type AchievementMilestone = {
  readonly count: number
  readonly taskId: string
}

/**
 * 成果の手続き（1日ぶん）の応答。
 * Beads が読めない（`.beads` が無い・`bd` が無い）ときは画面ごと `unknown`。
 */
export type DailyAchievement =
  | { readonly kind: "unknown" }
  | {
      readonly kind: "known"
      /** 見た日（`YYYY-MM-DD`）。クエリが無い・読めない・今日より先なら今日に倒した結果。 */
      readonly date: DateKey
      /** サーバのローカル時刻の今日（`YYYY-MM-DD`）。ブラウザは時計を読まない。 */
      readonly today: DateKey
      /** その日に閉じた Beads の課題。 */
      readonly doneTasks: readonly AchievementTask[]
      /** 該当が無ければ空の並び。 */
      readonly graduations: readonly AchievementGraduation[]
      /** 該当が無ければ空の並び。 */
      readonly milestones: readonly AchievementMilestone[]
      /** その日の日記の状態。読めなくても成果そのものは配る（`unreadable`）。 */
      readonly diary: DailyDiaryStatus
    }

const achievementTaskSchema = z.object({ id: z.string(), summary: z.string() })

const achievementGraduationSchema = z.object({
  id: z.string(),
  summary: z.string(),
  registeredOn: z.string(),
  days: z.number(),
})

const achievementMilestoneSchema = z.object({ count: z.number(), taskId: z.string() })

/** 配る形そのもの。 */
export const dailyAchievementSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("unknown") }),
  z.object({
    kind: z.literal("known"),
    date: dateKeySchema,
    today: dateKeySchema,
    doneTasks: z.array(achievementTaskSchema).readonly(),
    graduations: z.array(achievementGraduationSchema).readonly(),
    milestones: z.array(achievementMilestoneSchema).readonly(),
    diary: dailyDiaryStatusSchema,
  }),
]) satisfies z.ZodType<DailyAchievement>

/**
 * 日記の依頼文を組む経路だけが使う、終えたタスク1件の材料。画面へ配る応答（{@link DailyAchievement}）には載せない。
 * 時刻の書式（ローカルの `HH:MM`）はサーバが作って持たせる。
 */
export type DiaryMaterialTask = {
  readonly id: string
  readonly summary: string
  readonly closedAtEpochMilliseconds: number
  /** 閉じた時刻のローカルの `HH:MM`。 */
  readonly closedAtLabel: string
  /** 着手前の状況の1文（課題の本文の最初の地の文）。取れない課題・本文を読めなかったときは無い。依頼文の中だけに載せる。 */
  readonly beforeState?: string
  /** 取り下げて閉じた。依頼文の行に［取り下げ］を付ける。 */
  readonly dropped: boolean
  /** 振り返り由来。依頼文の行に［振り返り由来］を付ける。 */
  readonly fromDraft: boolean
}

/** その日の成果と、依頼文の材料（終えたタスクを閉じた時刻の順に並べたもの）。 */
export type DiaryDayRead = {
  readonly achievement: DailyAchievement
  readonly materialTasks: readonly DiaryMaterialTask[]
  /** 対象の日より前のいちばん新しい日記の最後の段落の本文（字数は切らない）。依頼文の組み立てが切る。無ければ無い。 */
  readonly recentDiaryParagraph?: string
  /** 直近の日記の日に利用者がその日記へ返したひとこと（字数は切らない）。依頼文では利用者の文と分かる見出しで渡す。無ければ無い。 */
  readonly recentDiaryReply?: string
}

/** 依頼文の一覧に並べるタスクの上限（保険。超えた分だけ「ほか n 件」に畳む）。 */
const MAX_LISTED_REQUEST_TASKS = 200

/** 空の日か（その日に終えたタスクが0）。空の日は振り返れない。 */
export function isEmptyAchievementDay(doneTasks: readonly AchievementTask[]): boolean {
  return doneTasks.length === 0
}

/**
 * 振り返りのボタンを押したときに、会話とは別の使い捨ての問い合わせへ送る依頼文。
 * 画面に出している数だけから組み立て、会話の文面は入れない。
 * 会話のモードに関わらず同じ問い合わせに渡すので、モードでは文面を変えない。
 * 空の日（{@link isEmptyAchievementDay}）には呼ばない。
 */
export function achievementReflectionRequestText(params: {
  readonly date: DateKey
  readonly today: DateKey
  /** その日に終えたタスク。閉じた時刻の順。 */
  readonly materialTasks: readonly DiaryMaterialTask[]
  /** 該当が無ければ空の並び。 */
  readonly graduations: readonly AchievementGraduation[]
  /** 該当が無ければ空の並び。 */
  readonly milestones: readonly AchievementMilestone[]
  /** その日の既にある段落の本文（古い順）。あれば続きとして書き足す頼みと一緒に載せる。無ければ空の並び。 */
  readonly sameDayParagraphs: readonly string[]
  /** 対象の日より前のいちばん新しい日記の最後の段落。あれば繰り返しを避けるために見せる。 */
  readonly recentDiaryParagraph?: string
  /** 直近の日記の日に利用者が返したひとこと。全文を、利用者の文と分かる見出しで見せる。 */
  readonly recentDiaryReply?: string
}): string {
  const dayPhrase = achievementRequestDayPhrase(params.date, params.today)
  const lines = [
    `${dayPhrase}の成果を一緒に振り返って、この日の日記を書いてほしい。終えたタスクは ${String(params.materialTasks.length)} 件。`,
    "終えたタスク（閉じた順。行頭は閉じた時刻）:",
    ...achievementTaskListLines(params.materialTasks),
  ]
  const surpriseLines = achievementSurpriseLines(params.graduations, params.milestones)
  if (surpriseLines.length > 0) {
    lines.push("小さな驚き:", ...surpriseLines)
  }
  if (params.sameDayParagraphs.length > 0) {
    lines.push(
      "この日の日記は既にあるので、続きとして書き足す。同じ中身を繰り返さず、続きを書く。",
      "この日の既にある段落:",
      newestSide(params.sameDayParagraphs.join("\n\n"), SAME_DAY_PARAGRAPHS_MAX_CHARS),
    )
  }
  if (params.recentDiaryParagraph !== undefined) {
    lines.push(
      "直近の日記の最後の段落（同じ書き出し・言い回し・締め方を繰り返さないために見せる。中身に触れなくてよい）:",
      clipText(params.recentDiaryParagraph, RECENT_DIARY_PARAGRAPH_MAX_CHARS).head,
    )
  }
  if (params.recentDiaryReply !== undefined) {
    lines.push(
      "直近の日記の日に、利用者がその日記に返したひとこと（利用者が書いた文。日記のどこかで一度、受け止めて触れる。ここに無いことを利用者が言った・したことにしない）:",
      params.recentDiaryReply,
    )
  }
  lines.push(
    "日記は diary ツールで1回書いて。この日の名前（dayName）は14字までで改行なし。",
    "できるようになったこと（abilities）は1〜3件で、各40字まで、叶えたタスクの ID と一緒に書く。［取り下げ］のタスクは選ばない。",
    "本文は次のとおりに書く。",
    "- 件数から書き始めない（終えたタスクの一覧は日記帳の左ページにある）。",
    "- この日のタスクから1つを選び、その仕事の前に何に困っていて、今は何ができるかを具体的に書く。",
    "- 心が動いた所をひとつ、その訳と一緒に書く。",
    "- 材料に無い出来事・会話・場面を作らない。材料に書かれていないことを、利用者が言った・決めた・気づいたことにしない。",
    "- この頼みの言い回しを、本文でそのまま使わない。",
    "- 記法（*・#・バッククォート）を使わず、段落は空行で区切る。",
    `- ${String(DIARY_REQUEST_BODY_CHARS)}字までにする。`,
    "一覧の［取り下げ］は終えずに閉じたタスク、［振り返り由来］はエージェントが振り返りで見つけて登録したタスク。",
    "しおりには終えたタスクから1件を選び、選んだ理由を添える。ファイルやログは読みに行かず、この一覧だけで書いてほしい。次にやることの提案はいらない。",
  )
  return lines.join("\n")
}

/** 書き足しの日に見せる、その日の既にある段落の字数の上限（コードポイント）。 */
const SAME_DAY_PARAGRAPHS_MAX_CHARS = 600

/** 直近の日記の最後の段落を見せる字数の上限（コードポイント）。 */
const RECENT_DIARY_PARAGRAPH_MAX_CHARS = 300

/** 依頼文で頼む本文の字数（受け付けの上限とは別）。 */
const DIARY_REQUEST_BODY_CHARS = 400

/** 前の日の日付キー（`Temporal.PlainDate` の引き算。時計は読まない）。 */
export function previousDateKey(dateKey: DateKey): DateKey {
  return dateKeyOfPlainDate(plainDateOfDateKey(dateKey).subtract({ days: 1 }))
}

/** 次の日の日付キー（`Temporal.PlainDate` の足し算。時計は読まない）。 */
export function nextDateKey(dateKey: DateKey): DateKey {
  return dateKeyOfPlainDate(plainDateOfDateKey(dateKey).add({ days: 1 }))
}

/**
 * 見る日を日付キーに決める。
 * 今日を選んだ・`today` より先のときは `today` に倒す（呼ぶ側が書き間違えても画面は出る）。
 * 「今日」を決めるのは呼ぶ側（サーバのローカル時刻）で、ここは比べるだけ。
 */
export function resolveAchievementDateKey(
  selection: AchievementDaySelection,
  today: DateKey,
): DateKey {
  if (selection.kind === "today") {
    return today
  }
  return selection.date > today ? today : selection.date
}

/** 上限を超えるときは、新しい側（末尾）を残す。 */
function newestSide(text: string, maxLength: number): string {
  const codePoints = [...text]
  return codePoints.length <= maxLength ? text : codePoints.slice(-maxLength).join("")
}

/** 「小さな驚き:」の下に並べる行（卒業→節目の順）。該当が無ければ空。 */
function achievementSurpriseLines(
  graduations: readonly AchievementGraduation[],
  milestones: readonly AchievementMilestone[],
): readonly string[] {
  const graduationLines = graduations.map(
    (graduation) =>
      `- 先輩タスクの卒業: ${graduation.id}（登録から ${String(graduation.days)} 日）`,
  )
  const milestoneLines = milestones.map(
    (milestone) => `- 節目: 通算 ${String(milestone.count)} 件目のタスク`,
  )
  return [...graduationLines, ...milestoneLines]
}

/** 「今日」「昨日」、それより前は「9月21日」の形（曜日は付けない）。 */
function achievementRequestDayPhrase(date: DateKey, today: DateKey): string {
  if (date === today) {
    return "今日"
  }
  if (date === previousDateKey(today)) {
    return "昨日"
  }
  return monthDayLabel(Temporal.PlainDate.from(date))
}

/** 「- HH:MM <ID> summary」の並び。200件を超えたら「ほか n 件」の1行に畳む。 */
function achievementTaskListLines(tasks: readonly DiaryMaterialTask[]): readonly string[] {
  const shown = tasks.slice(0, MAX_LISTED_REQUEST_TASKS)
  const rest = tasks.length - shown.length
  const lines = shown.flatMap((task) => [
    `- ${task.closedAtLabel} ${task.id} ${task.dropped ? "［取り下げ］" : ""}${task.fromDraft ? "［振り返り由来］" : ""}${task.summary}`,
    ...(task.beforeState === undefined ? [] : [`  着手前: ${task.beforeState}`]),
  ])
  return rest > 0 ? [...lines, `- ほか ${String(rest)} 件`] : lines
}
