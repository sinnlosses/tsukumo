// 日記の読み書き。ファイルに触るのはここだけ。
// 置き場は `~/.tsukumo/diary/<リポジトリ>/<YYYY-MM-DD>.json`（`TSUKUMO_HOME` を分けていればその下）。
//
// `<リポジトリ>` は共有の `.git`（`git rev-parse --path-format=absolute --git-common-dir`）の親ディレクトリの名前と、`.git` の絶対パスの SHA-256 の先頭12桁を `-` でつないだもの。
// 作業ツリーではなく共有の `.git` で見分けるので、同じリポジトリのどの作業ツリーから書いても同じ日記帳に入る。
//
// 書けなくても・読めなくても例外を投げない。日記と利用者のひとことの文面はログに出さない。

import { createHash } from "node:crypto"
import { mkdirSync, readdirSync } from "node:fs"
import { basename, dirname, join } from "node:path"

import { identity, omit, sortBy } from "remeda"

import type { DiaryDayRead } from "../../../shared/achievement/achievement.ts"
import type { DiaryIndex, DiaryIndexEntry } from "../../../shared/achievement/diary-index.ts"
import type { CharacterPackName } from "../../../shared/character-pack/character-pack-name.ts"
import { parseDateKey, type DateKey } from "../../../shared/diary/date-key.ts"
import {
  DIARY_VERSION,
  readDiary,
  type DailyDiaryStatus,
  type Diary,
  type DiaryAbility,
  type DiaryBookmark,
  type DiaryParagraph,
  type DiaryReplyWrite,
} from "../../../shared/diary/diary.ts"
import { writeFileAtomic } from "../../adapter/lib/atomic-file.ts"
import { readOptionalFile } from "../../adapter/lib/optional-file.ts"
import { isoWithOffset } from "../../adapter/local-time.ts"
import { tsukumoHomePath } from "../../adapter/tsukumo-home.ts"
import { runGit } from "../../repository/adapter/git.ts"

/** `<リポジトリ>` の SHA-256 の取り分（先頭12桁）。 */
const REPOSITORY_HASH_LENGTH = 12

/** `readdir` で日記のある日を拾うときの、ファイル名の形。 */
const DIARY_FILE_NAME_PATTERN = /^(\d{4}-\d{2}-\d{2})\.json$/

/** 1段落を書き足すのに渡すもの。`writer` は書いた時点のパック（ディレクトリ名と表示名）。 */
export type DiaryParagraphInput = {
  readonly date: DateKey
  readonly writtenAtEpochMilliseconds: number
  readonly body: string
  readonly expression: string
  readonly writer: { readonly pack: CharacterPackName; readonly name: string }
  readonly bookmark: DiaryBookmark
  readonly dayName?: string
  readonly abilities?: readonly DiaryAbility[]
}

/**
 * その日の日記に1段落を書き足す（無ければ新しく作る）。しおり・この日の名前・できるようになったことは渡した値に差し替える（前の段落の値は残らない。渡さなければ欄を持たない形で書く）。
 * 読めない・版の違う既存ファイルは、新しい1段落だけのファイルで置き換える（壊れたファイルのために書けなくしない）。
 * 一時ファイルに書いてから置き換えるので、途中で落ちても前の版が残る。
 *
 * リポジトリが見分けられない（`git` が無い・共有の `.git` が取れない）ときと、書き込みが失敗したときは `false`。
 */
export async function appendDiaryParagraph(
  cwd: string,
  input: DiaryParagraphInput,
  root: string = tsukumoHomePath("diary"),
): Promise<boolean> {
  const repositoryId = await repositoryDiaryId(cwd)
  if (repositoryId === undefined) {
    return false
  }

  const path = diaryFilePath(root, repositoryId, input.date)
  const existing = readDiaryFile(path)
  const base: Diary = existing ?? {
    version: DIARY_VERSION,
    date: input.date,
    paragraphs: [],
    bookmark: { kind: "none" },
  }
  const paragraph: DiaryParagraph = {
    writtenAt: isoWithOffset(input.writtenAtEpochMilliseconds),
    body: input.body,
    expression: input.expression,
    writer: input.writer,
  }
  const next: Diary = {
    version: base.version,
    date: input.date,
    paragraphs: [...base.paragraphs, paragraph],
    bookmark: input.bookmark,
    ...(input.dayName === undefined ? {} : { dayName: input.dayName }),
    ...(input.abilities === undefined ? {} : { abilities: input.abilities }),
    ...(base.reply === undefined ? {} : { reply: base.reply }),
  }
  return writeDiaryFileAtomic(path, next)
}

/** ひとことを書くのに渡すもの。`body` が空なら欄を消す。 */
export type DiaryReplyInput = {
  readonly date: DateKey
  readonly body: string
  readonly writtenAtEpochMilliseconds: number
}

/**
 * その日の日記のひとことを差し替える（空の `body` なら欄を消す）。直すと `writtenAt` も新しくなる。
 * 日記の無い日はファイルを作らず `no-diary`、読めない日記は置き換えず `unreadable`。
 * リポジトリが見分けられないときと書き込みが失敗したときは `failed`。
 *
 * 書き足し（{@link appendDiaryParagraph}）と交互に挟まらないよう、`await` のあとの読む・組む・置き換えるを同期の1区間で行う。
 */
export async function writeDiaryReply(
  cwd: string,
  input: DiaryReplyInput,
  root: string = tsukumoHomePath("diary"),
): Promise<DiaryReplyWrite> {
  const repositoryId = await repositoryDiaryId(cwd)
  if (repositoryId === undefined) {
    return "failed"
  }

  const path = diaryFilePath(root, repositoryId, input.date)
  const raw = readOptionalFile(path)
  if (raw === undefined) {
    return "no-diary"
  }
  const existing = parseDiaryContent(raw)
  if (existing === undefined) {
    return "unreadable"
  }
  if (input.body === "" && existing.reply === undefined) {
    return "saved"
  }
  const next: Diary =
    input.body === ""
      ? omit(existing, ["reply"])
      : {
          ...existing,
          reply: { writtenAt: isoWithOffset(input.writtenAtEpochMilliseconds), body: input.body },
        }
  return writeDiaryFileAtomic(path, next) ? "saved" : "failed"
}

/**
 * その日の日記の状態を読む（`DailyAchievement.diary` に載せる形）。
 * ファイルが無い・リポジトリが見分けられないときは `none`、ファイルはあるのに読めない（JSON が壊れている・版が違う）ときだけ `unreadable`。
 */
export async function readDiaryDay(
  cwd: string,
  date: DateKey,
  root: string = tsukumoHomePath("diary"),
): Promise<DailyDiaryStatus> {
  const repositoryId = await repositoryDiaryId(cwd)
  if (repositoryId === undefined) {
    return { kind: "none" }
  }

  const path = diaryFilePath(root, repositoryId, date)
  const raw = readOptionalFile(path)
  if (raw === undefined) {
    return { kind: "none" }
  }
  const diary = parseDiaryContent(raw)
  return diary === undefined ? { kind: "unreadable" } : { kind: "written", diary }
}

/**
 * 日記のある日の一覧（新しい順）。中身は読まず、置き場の `readdir` 1回でファイル名だけを見る。
 * リポジトリが見分けられない・置き場が無いときは空の並び。
 */
export async function listDiaryDates(
  cwd: string,
  root: string = tsukumoHomePath("diary"),
): Promise<readonly DateKey[]> {
  const repositoryId = await repositoryDiaryId(cwd)
  if (repositoryId === undefined) {
    return []
  }

  const entries = readDirNames(join(root, repositoryId))
  const dates = entries.flatMap((name) => {
    const date = parseDateKey(DIARY_FILE_NAME_PATTERN.exec(name)?.[1] ?? "")
    return date === undefined ? [] : [date]
  })
  return sortBy(dates, [identity(), "desc"])
}

/**
 * 日記のある日ごとの日付と名前（新しい順）。日記を日数ぶん開く。
 * 名前を書く前の日記・読めない日記は名前なしの日として返す。
 */
export async function readDiaryIndex(
  cwd: string,
  root: string = tsukumoHomePath("diary"),
): Promise<DiaryIndex> {
  const dates = await listDiaryDates(cwd, root)
  return Promise.all(
    dates.map(async (date): Promise<DiaryIndexEntry> => {
      const status = await readDiaryDay(cwd, date, root)
      const dayName = status.kind === "written" ? status.diary.dayName : undefined
      return dayName === undefined ? { date } : { date, dayName }
    }),
  )
}

/**
 * 日記の依頼文の材料に、その日の日記の状態と、対象の日より前のいちばん新しい日記の最後の段落を合わせる。
 * 成果が `known` でないときはそのまま返す。前の日記が無い・読めないときは `recentDiaryParagraph` を足さない。
 */
export async function readDiaryDayWithRecent(
  cwd: string,
  day: DiaryDayRead,
  root: string = tsukumoHomePath("diary"),
): Promise<DiaryDayRead> {
  if (day.achievement.kind !== "known") {
    return day
  }
  const { date } = day.achievement
  const [diary, dates] = await Promise.all([
    readDiaryDay(cwd, date, root),
    listDiaryDates(cwd, root),
  ])
  const merged: DiaryDayRead = { ...day, achievement: { ...day.achievement, diary } }
  const previous = dates.find((listed) => listed < date)
  if (previous === undefined) {
    return merged
  }
  const previousDiary = await readDiaryDay(cwd, previous, root)
  const lastParagraph =
    previousDiary.kind === "written" ? previousDiary.diary.paragraphs.at(-1) : undefined
  const reply = previousDiary.kind === "written" ? previousDiary.diary.reply : undefined
  return {
    ...merged,
    ...(lastParagraph === undefined ? {} : { recentDiaryParagraph: lastParagraph.body }),
    ...(reply === undefined ? {} : { recentDiaryReply: reply.body }),
  }
}

function diaryFilePath(root: string, repositoryId: string, date: DateKey): string {
  return join(root, repositoryId, `${date}.json`)
}

/** 共有の `.git` から `<リポジトリ>` を組み立てる。`git` が無い・リポジトリでないときは `undefined`。 */
async function repositoryDiaryId(cwd: string): Promise<string | undefined> {
  const result = await runGit(cwd, ["rev-parse", "--path-format=absolute", "--git-common-dir"])
  if (result.kind !== "output") {
    return undefined
  }
  const gitDir = result.stdout.trim()
  if (gitDir === "") {
    return undefined
  }
  const repositoryRootName = basename(dirname(gitDir))
  const hash = createHash("sha256").update(gitDir).digest("hex").slice(0, REPOSITORY_HASH_LENGTH)
  return `${repositoryRootName}-${hash}`
}

function readDiaryFile(path: string): Diary | undefined {
  const raw = readOptionalFile(path)
  return raw === undefined ? undefined : parseDiaryContent(raw)
}

/** JSON として読めない・形が崩れていれば `undefined`（呼び出し側が「壊れた既存ファイル」として扱う）。 */
function parseDiaryContent(content: string): Diary | undefined {
  try {
    return readDiary(JSON.parse(content))
  } catch {
    // 壊れた既存ファイルは undefined で返し、呼び出し側が扱いを決める
    return undefined
  }
}

/** 一時ファイルに書いてから置き換える。失敗したら `false`（例外を投げない）。 */
function writeDiaryFileAtomic(path: string, diary: Diary): boolean {
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileAtomic(path, JSON.stringify(diary))
    return true
  } catch {
    // 書けなかったことは戻り値の false で呼び出し側へ返す
    return false
  }
}

/** ディレクトリの中のファイル名だけを読む。無い・読めないときは空。 */
function readDirNames(dir: string): readonly string[] {
  try {
    return readdirSync(dir)
  } catch {
    // 読めないディレクトリは空として扱う
    return []
  }
}
