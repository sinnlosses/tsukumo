// `diary` ツールまわりの決まりごと。書けるのは会話とは別の使い捨ての問い合わせだけ。
// 形の外れた呼び出しは状態を変えずに断り、理由を添えて呼び直させる。
//
// 引数の形（文字列・列挙）は zod の形で SDK が先に検査する（崩れていれば handler は呼ばれない）。
// ここで見るのは形の外の条（1問い合わせに1回・本文やしおりの中身・保存の失敗）だけ。
//
// 3番目のフェーズの合図（引数の断片から最上位の鍵 `bookmark` を見つける純関数）もここに持つ。

import type { CharacterPackName } from "../../../shared/character-pack/character-pack-name.ts"
import type { Expression } from "../../../shared/character-pack/expression.ts"
import type { DateKey } from "../../../shared/diary/date-key.ts"
import type { DiaryAbility, DiaryBookmark } from "../../../shared/diary/diary.ts"
import type { SessionEvent } from "../../../shared/session/session-event.ts"

/** ツールの名前。 */
export const DIARY_TOOL_NAME = "diary"

/** `body` の上限（仮。文字はコードポイントで数える）。 */
const DIARY_BODY_MAX_CHARS = 600

/** `dayName` の上限（コードポイント）。 */
const DIARY_DAY_NAME_MAX_CHARS = 14

/** `abilities` の各件の `text` の上限（コードポイント）。 */
const DIARY_ABILITY_TEXT_MAX_CHARS = 40

/** `abilities` の件数の上限。 */
const DIARY_ABILITIES_MAX_COUNT = 3

/** `bookmark.reason` の上限（仮）。 */
const DIARY_BOOKMARK_REASON_MAX_CHARS = 120

/** モデルに見せる `diary` の説明。いつ呼ぶか・1回だけ・断られたら呼び直すをここに書く。 */
export const DIARY_TOOL_DESCRIPTION =
  "その日の日記を書く。1回だけ呼ぶ。受け付けられないときは理由が返るので、直して呼び直すこと。"

/** `bookmark` 引数の説明。 */
export const DIARY_BOOKMARK_DESCRIPTION =
  "この日のいちばん。依頼に並んだ終えたタスクから1件の id と、選んだ理由を1文で。" +
  "終えたタスクが無い日は省く。"

/** `dayName` 引数の説明。 */
export const DIARY_DAY_NAME_DESCRIPTION = `この日の名前。あとで目次で見て思い出せる短い名前。改行なしで${String(DIARY_DAY_NAME_MAX_CHARS)}字まで。`

/** `abilities` 引数の説明。 */
export const DIARY_ABILITIES_DESCRIPTION =
  `この日できるようになったこと・困らなくなったこと。1〜${String(DIARY_ABILITIES_MAX_COUNT)}件。` +
  `各件は叶えたタスクの id と、${String(DIARY_ABILITY_TEXT_MAX_CHARS)}字までの文。` +
  "［取り下げ］のタスクは選ばない。同じ id は2度使わない。"

/** 依頼に並んだ、その日の終えたタスク1件（しおりと欄の検査に使う）。`dropped` は取り下げて閉じたもの。 */
export type DiaryDayTask = {
  readonly id: string
  readonly summary: string
  readonly dropped: boolean
}

/** 書く日（`session.reflectAchievement` を受けたときに数え直した結果）。 */
export type DiaryDay = {
  readonly date: DateKey
  readonly doneTasks: readonly DiaryDayTask[]
}

/** `diary` ツールに渡る引数（zod の形を通ったあと）。 */
export type DiarySubmission = {
  readonly dayName: string
  readonly abilities: readonly { readonly taskId: string; readonly text: string }[]
  readonly body: string
  readonly expression: Expression
  /** 省略できる（終えたタスクが無い日だけ）。 */
  readonly bookmark?: { readonly taskId: string; readonly reason: string }
}

/** handler の判定。`rejected` の `text` はそのまま `diary` の戻り値になる。 */
export type DiaryVerdict =
  | { readonly kind: "accepted" }
  | { readonly kind: "rejected"; readonly text: string }

/** 1段落を保存する口。 */
export type SaveDiaryParagraph = (params: {
  readonly date: DateKey
  readonly writtenAtEpochMilliseconds: number
  readonly body: string
  readonly expression: Expression
  /** 書いたときのパック（ディレクトリ名と表示名）。窓口を作るときに1回だけ受け取る。 */
  readonly writer: { readonly pack: CharacterPackName; readonly name: string }
  readonly bookmark: DiaryBookmark
  readonly dayName: string
  readonly abilities: readonly DiaryAbility[]
}) => Promise<boolean>

/** `diary` の handler が呼ぶ窓口。 */
export type DiaryIntake = {
  /** 受け付けるか決め、受け付けたら保存して `diary-written` を流す。 */
  readonly submit: (submission: DiarySubmission) => Promise<DiaryVerdict>
}

/**
 * {@link DiaryIntake} を1つ作る。問い合わせ1回ごとに新しく作る（窓口が「いま書く日」を覚えたり忘れたりしない）。
 * `now` は書いた時刻（エポックミリ秒）。
 */
export function createDiaryIntake(
  day: DiaryDay,
  writer: { readonly pack: CharacterPackName; readonly name: string },
  now: () => number,
  save: SaveDiaryParagraph,
  onEvent: (event: SessionEvent) => void,
): DiaryIntake {
  // この問い合わせで既に受け付けたか（1回だけ）。
  let accepted = false

  return {
    submit: async (submission) => {
      if (accepted) {
        return { kind: "rejected", text: DIARY_ALREADY_WRITTEN_REASON }
      }

      const bodyViolation = diaryBodyViolation(submission.body)
      if (bodyViolation !== undefined) {
        return { kind: "rejected", text: bodyViolation }
      }

      const nameVerdict = diaryDayNameVerdict(submission.dayName)
      if (nameVerdict.kind === "rejected") {
        return nameVerdict
      }

      const abilities = diaryAbilitiesOf(submission.abilities, day.doneTasks)
      if (abilities.kind === "rejected") {
        return { kind: "rejected", text: abilities.text }
      }

      const bookmark = diaryBookmarkOf(submission.bookmark, day.doneTasks)
      if (bookmark.kind === "rejected") {
        return { kind: "rejected", text: bookmark.text }
      }

      const saved = await save({
        date: day.date,
        writtenAtEpochMilliseconds: now(),
        body: submission.body,
        expression: submission.expression,
        writer,
        bookmark: bookmark.bookmark,
        dayName: submission.dayName,
        abilities: abilities.abilities,
      })
      if (!saved) {
        return { kind: "rejected", text: DIARY_SAVE_FAILED_REASON }
      }

      accepted = true
      onEvent({ kind: "diary-written", date: day.date })
      return { kind: "accepted" }
    },
  }
}

const DIARY_ALREADY_WRITTEN_REASON = "この問い合わせではもう `diary` を受け付けている。1回だけ。"

const DIARY_SAVE_FAILED_REASON = "いまは書けない。呼び直さなくてよい。"

/** `diary` の引数の最上位に現れる、しおりの鍵。 */
const DIARY_BOOKMARK_KEY = "bookmark"

/**
 * 引数の断片（累積した JSON の途中経過）の最上位に、しおりの鍵 `bookmark` が現れたかどうか。
 * 文字列の中かどうかと入れ子の深さを数えながら読む。
 * 呼ぶ側は累積したものを毎回渡し直す（鍵の名前が断片の切れ目をまたいでも拾えるのはそのため）。
 */
export function diaryArgumentHasBookmarkKey(accumulatedPartialJson: string): boolean {
  let depth = 0
  let inString = false
  let escaped = false
  let keyStart: number | undefined

  const text = accumulatedPartialJson
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (char === "\\") {
        escaped = true
      } else if (char === '"') {
        inString = false
        if (
          depth === 1 &&
          keyStart !== undefined &&
          text.slice(keyStart, i) === DIARY_BOOKMARK_KEY
        ) {
          // 閉じた文字列が最上位の `bookmark` なら、続く `:`（間の空白は読み飛ばす）を確かめる。
          let cursor = i + 1
          while (cursor < text.length && /\s/.test(text[cursor] ?? "")) {
            cursor += 1
          }
          if (text[cursor] === ":") {
            return true
          }
        }
      }
      continue
    }
    if (char === '"') {
      inString = true
      keyStart = i + 1
    } else if (char === "{" || char === "[") {
      depth += 1
    } else if (char === "}" || char === "]") {
      depth -= 1
    }
  }
  return false
}

function diaryBodyViolation(body: string): string | undefined {
  if (body.trim() === "") {
    return "`body` が空。空の本文は書けない。"
  }
  if ([...body].length > DIARY_BODY_MAX_CHARS) {
    return `\`body\` が長すぎる（${String(DIARY_BODY_MAX_CHARS)}文字まで）。短くして呼び直すこと。`
  }
  return undefined
}

function diaryDayNameVerdict(dayName: string): DiaryVerdict {
  if (dayName.trim() === "") {
    return { kind: "rejected", text: "`dayName` が空。この日の名前を書くこと。" }
  }
  if (/[\r\n]/.test(dayName)) {
    return { kind: "rejected", text: "`dayName` に改行は入れられない。1行で。" }
  }
  if ([...dayName].length > DIARY_DAY_NAME_MAX_CHARS) {
    return {
      kind: "rejected",
      text: `\`dayName\` が長すぎる（${String(DIARY_DAY_NAME_MAX_CHARS)}文字まで）。短くして呼び直すこと。`,
    }
  }
  return { kind: "accepted" }
}

type DiaryAbilitiesOutcome =
  | { readonly kind: "resolved"; readonly abilities: readonly DiaryAbility[] }
  | { readonly kind: "rejected"; readonly text: string }

/**
 * `abilities` 引数を検査し、通れば保存する形にする。
 * 選べる id が無い日（終えたタスクがすべて取り下げ）だけ0件を受け付ける。
 */
function diaryAbilitiesOf(
  submitted: readonly { readonly taskId: string; readonly text: string }[],
  doneTasks: readonly DiaryDayTask[],
): DiaryAbilitiesOutcome {
  const selectable = doneTasks.filter((task) => !task.dropped)
  if (submitted.length === 0 && selectable.length === 0) {
    return { kind: "resolved", abilities: [] }
  }
  if (submitted.length === 0 || submitted.length > DIARY_ABILITIES_MAX_COUNT) {
    return {
      kind: "rejected",
      text: `\`abilities\` は1〜${String(DIARY_ABILITIES_MAX_COUNT)}件。いまは${String(submitted.length)}件。`,
    }
  }

  const ids = selectable.map((task) => task.id).join("、")
  const seen = new Set<string>()
  const abilities: DiaryAbility[] = []
  for (const ability of submitted) {
    const task = doneTasks.find((candidate) => candidate.id === ability.taskId)
    if (task === undefined || task.dropped) {
      return {
        kind: "rejected",
        text: `\`abilities.taskId\` がその日の取り下げでない終えたタスクに無い。選べる id: ${ids}`,
      }
    }
    if (seen.has(task.id)) {
      return {
        kind: "rejected",
        text: `\`abilities.taskId\` に同じ id を2度使えない。選べる id: ${ids}`,
      }
    }
    seen.add(task.id)
    if (ability.text.trim() === "") {
      return { kind: "rejected", text: "`abilities.text` が空。できるようになったことを書くこと。" }
    }
    if ([...ability.text].length > DIARY_ABILITY_TEXT_MAX_CHARS) {
      return {
        kind: "rejected",
        text: `\`abilities.text\` が長すぎる（${String(DIARY_ABILITY_TEXT_MAX_CHARS)}文字まで）。`,
      }
    }
    abilities.push({ taskId: task.id, text: ability.text, summary: task.summary })
  }
  return { kind: "resolved", abilities }
}

type DiaryBookmarkOutcome =
  | { readonly kind: "resolved"; readonly bookmark: DiaryBookmark }
  | { readonly kind: "rejected"; readonly text: string }

/** `bookmark` 引数を検査し、通れば保存する形（{@link DiaryBookmark}）にする。 */
function diaryBookmarkOf(
  submitted: { readonly taskId: string; readonly reason: string } | undefined,
  doneTasks: readonly DiaryDayTask[],
): DiaryBookmarkOutcome {
  if (submitted === undefined) {
    return doneTasks.length === 0
      ? { kind: "resolved", bookmark: { kind: "none" } }
      : { kind: "rejected", text: "しおりに1件選ぶこと。`bookmark` が無い。" }
  }

  const task = doneTasks.find((candidate) => candidate.id === submitted.taskId)
  if (task === undefined) {
    const ids = doneTasks.map((candidate) => candidate.id).join("、")
    return {
      kind: "rejected",
      text: `\`bookmark.taskId\` がその日の終えたタスクに無い。選べる id: ${ids}`,
    }
  }

  if (submitted.reason.trim() === "") {
    return { kind: "rejected", text: "`bookmark.reason` が空。選んだ理由を1文で。" }
  }
  if ([...submitted.reason].length > DIARY_BOOKMARK_REASON_MAX_CHARS) {
    return {
      kind: "rejected",
      text: `\`bookmark.reason\` が長すぎる（${String(DIARY_BOOKMARK_REASON_MAX_CHARS)}文字まで）。`,
    }
  }

  return {
    kind: "resolved",
    bookmark: {
      kind: "placed",
      taskId: task.id,
      summary: task.summary,
      reason: submitted.reason,
    },
  }
}
