// つくもの日記帳の見開きのロジック。
// 開閉・開いている日・目次の開閉を保ち、開いている日の `achievement.day` を取り、見開きに並べる形へ畳む。
//
// 1日ぶんの取得は `useAchievement` と同じ手続きを、開いている日だけ別に引く（同じ日ならキャッシュを分け合う）。
// 前後の日・目次に並べる日は、暦の `diaryDates`（すべての日記のある日、新しい順）をそのまま使う。
// 目次の行に添える「この日の名前」は、暦とは別の手続き `achievement.diaryIndex` で日記帳を開いたときに取る（`useDiaryIndex`）。
// 「日記帳で読む」から開いたときの添え書き「この日の日記から開きました」は正典に無い仮の文言。

import { skipToken, useQuery } from "@tanstack/react-query"
import { useState } from "react"

import {
  lampLevel,
  type LampLevel,
} from "../../../../../shared/achievement/achievement-calendar.ts"
import type {
  AchievementGraduation,
  AchievementMilestone,
  AchievementTask,
  DailyAchievement,
} from "../../../../../shared/achievement/achievement.ts"
import type {
  CharacterInfo,
  CharacterPackEntry,
} from "../../../../../shared/character-pack/character.ts"
import type { DateKey } from "../../../../../shared/diary/date-key.ts"
import type { DailyDiaryStatus, Diary, DiaryWriting } from "../../../../../shared/diary/diary.ts"
import { monthDayLabel } from "../../../../../shared/utils/month-day-label.ts"
import type { PortraitAppearance } from "../../../../domain/portrait-appearance.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { useSession, type SessionDispatch } from "../../../../stores/session.ts"
import { dayLabel } from "../../../../utils/day-label.ts"
import { DIARY_BOOK_TITLE } from "../domain/diary-book-title.ts"
import {
  diaryDayFieldOf,
  paragraphsOfBody,
  tasksBesideAbilities,
  type DiaryDayField,
} from "../domain/diary-day-field.ts"
import { diaryReplyNoteOf, type DiaryReplyNote } from "../domain/diary-reply.ts"
import { currentWriterPortraitOf } from "../domain/diary-writer.ts"
import { kanjiDateLabel, kanjiNumeral, kanjiWeekdayLabel } from "../domain/kanji-date.ts"
import { LAMP_LABEL } from "../domain/lamp-label.ts"
import { reviewAvailabilityOf } from "../domain/review-availability.ts"
import { writtenTimeOf } from "../domain/written-time.ts"
import type { AchievementCalendarView } from "./use-achievement-calendar.ts"
import type { AchievementDaySwitch, AchievementReviewButton } from "./use-achievement.ts"
import { useDiaryBookOpenRequest } from "./use-diary-book-open-request.ts"
import { useDiaryIndex } from "./use-diary-index.ts"

const BLANK_REVIEW_LABEL = "この日を振り返る"

/** 見開きを開いた口（頭の行の添え書きに出す）。`notice` は書き終わりの知らせの「日記帳で開く」。 */
type DiaryBookOpenSource = "diary-section" | "notice"

const OPEN_NOTE = {
  "diary-section": "この日の日記から開きました",
  notice: "書き終わりの知らせから開きました",
} as const satisfies Record<DiaryBookOpenSource, string>

type BookState =
  | { readonly kind: "closed" }
  | {
      readonly kind: "open"
      readonly source: DiaryBookOpenSource
      readonly date: DateKey
      readonly tocOpen: boolean
      /** 成果の画面のできるようになったことの行から開いたとき、その行のタスク。開いた日を離れると外す。 */
      readonly focusedTaskId?: string
    }

/** 左下に並べる丸い印（卒業・節目）。 */
export type DiaryBookBadge =
  | { readonly kind: "graduation"; readonly key: string; readonly taskId: string }
  | {
      readonly kind: "milestone"
      readonly key: string
      readonly countLabel: string
    }

/** 「この日に終えたこと」（欄のある日は「ほかに終えたこと」）。先頭の4件と残りの数。 */
export type DiaryBookTaskList = {
  readonly items: readonly AchievementTask[]
  readonly moreCount: number
}

/** しおりの区画の状態。`none` は区画ごと省く。 */
export type DiaryBookBookmark =
  | { readonly kind: "none" }
  | { readonly kind: "pending" }
  | {
      readonly kind: "placed"
      readonly taskId: string
      readonly summary: string
      readonly reason: string
    }

/**
 * 右ページの1段落。書き足しの段落を、本文の空行でさらに分けたもの。
 * 時刻は2つ目以降の書き足しの段落の頭にだけ持ち、空行で分けた続きの段落は持たない。
 */
type DiaryBookParagraph = {
  readonly key: string
  readonly body: string
  readonly timeLabel?: string
}

type DiaryBookRight =
  | {
      readonly kind: "written"
      readonly paragraphs: readonly DiaryBookParagraph[]
      /** その日に利用者が返したひとこと（読むだけ）。返していなければ持たない。 */
      readonly reply?: DiaryReplyNote
    }
  | { readonly kind: "blank"; readonly review: AchievementReviewButton }
  /** 日記のファイルはあるのに読めない日。振り返りの口を出さない。 */
  | { readonly kind: "unreadable" }

export type DiaryBookPage =
  | { readonly kind: "loading" }
  | { readonly kind: "failed" }
  | {
      readonly kind: "ready"
      readonly date: DateKey
      readonly kanjiDate: string
      readonly weekday: string
      readonly lampLevel: LampLevel
      readonly lampLabel: string
      /** しおりができるようになったことの行に溶けた日は `none`（リボンを出さない）。 */
      readonly bookmark: DiaryBookBookmark
      /** 名前とできるようになったこと。欄の無い日記と白紙の日は `none`。 */
      readonly dayField: DiaryDayField
      /** 欄のある日は、できるようになったことのタスクを除いた残り（「ほかに終えたこと」）。 */
      readonly tasks: DiaryBookTaskList
      readonly badges: readonly DiaryBookBadge[]
      readonly right: DiaryBookRight
      readonly portraitName: string
      readonly portrait: PortraitAppearance
      /** 押して開いたできるようになったことの行のタスク。 */
      readonly focusedTaskId?: string
    }

type DiaryBookTocDay = {
  readonly date: DateKey
  readonly label: string
  /** この日の名前。欄を足す前の日記・読めない日記・まだ届かない間は無い。 */
  readonly name?: string
}
export type DiaryBookTocMonth = {
  readonly heading: string
  readonly days: readonly DiaryBookTocDay[]
}

export type DiaryBookModel = {
  readonly open: boolean
  readonly openNote: string
  readonly dialogLabel: string
  readonly page: DiaryBookPage
  readonly previous?: { readonly date: DateKey; readonly label: string }
  readonly next?: { readonly date: DateKey; readonly label: string }
  readonly toc: { readonly open: boolean; readonly months: readonly DiaryBookTocMonth[] }
  /**
   * 日記の区画から、いま見ている日で開く。日が分からなければ何もしない。
   * できるようになったことの行から開くときは、その行のタスク ID を渡す。
   */
  readonly onOpenFromDiarySection: (taskId?: string) => void
  readonly onPrevious: () => void
  readonly onNext: () => void
  readonly onToggleToc: () => void
  readonly onSelectTocDate: (date: DateKey) => void
  readonly onClose: () => void
}

export function useDiaryBook(params: {
  /** `useAchievementCalendar` の戻り値をそのまま渡す（`diaryDates` をここで取り出す）。 */
  readonly calendar: AchievementCalendarView
  /** `useAchievement` の `daySwitch` をそのまま渡す（見ている日をここで取り出す）。 */
  readonly daySwitch: AchievementDaySwitch
  /** 見ている日を切り替える（`useAchievement` の `onSelectDate` をそのまま渡す）。 */
  readonly onDateSelected: (date: DateKey) => void
}): DiaryBookModel {
  const diaryDates = params.calendar.kind === "known" ? params.calendar.diaryDates : []
  const viewedDate = params.daySwitch.kind === "known" ? params.daySwitch.date : undefined

  const [state, setState] = useState<BookState>({ kind: "closed" })
  const dispatch = useSession((session) => session.dispatch)
  const diaryWriting = useSession((session) => session.state.diaryWriting)
  const character = useSession((session) => session.state.character)
  const characterPacks = useSession((session) => session.state.characterPacks)

  // 描画中に受け取らない（Compiler が描画中の呼び出しを引数を鍵に覚えて使い回し、setState が止まらなくなる）。
  useDiaryBookOpenRequest((date) => {
    setState({ kind: "open", source: "notice", date, tocOpen: false })
  })

  // 閉じている間は取りに行かない（`skipToken`）。
  const query = useQuery(
    rpc.achievement.day.queryOptions({
      input: state.kind === "open" ? { kind: "chosen", date: state.date } : skipToken,
      staleTime: 0,
    }),
  )
  const dayNames = useDiaryIndex(state.kind === "open")

  const onClose = (): void => {
    setState({ kind: "closed" })
  }
  const onOpenFromDiarySection = (taskId?: string): void => {
    if (viewedDate === undefined) {
      return
    }
    setState({
      kind: "open",
      source: "diary-section",
      date: viewedDate,
      tocOpen: false,
      focusedTaskId: taskId,
    })
  }

  if (state.kind !== "open") {
    return {
      open: false,
      openNote: "",
      dialogLabel: DIARY_BOOK_TITLE,
      page: { kind: "loading" },
      previous: undefined,
      next: undefined,
      toc: { open: false, months: [] },
      onOpenFromDiarySection,
      onPrevious: () => {},
      onNext: () => {},
      onToggleToc: () => {},
      onSelectTocDate: () => {},
      onClose,
    }
  }

  const previousDate = closestBefore(diaryDates, state.date)
  const nextDate = closestAfter(diaryDates, state.date)
  const page: DiaryBookPage = query.isPending
    ? { kind: "loading" }
    : query.data === undefined
      ? { kind: "failed" }
      : pageOf(
          state.date,
          query.data,
          query.isError,
          character,
          characterPacks,
          diaryWriting,
          params.onDateSelected,
          dispatch,
          onClose,
          state.focusedTaskId,
        )

  return {
    open: true,
    openNote: OPEN_NOTE[state.source],
    dialogLabel: dialogLabelOf(page),
    page,
    previous:
      previousDate === undefined
        ? undefined
        : { date: previousDate, label: monthDayLabel(Temporal.PlainDate.from(previousDate)) },
    next:
      nextDate === undefined
        ? undefined
        : { date: nextDate, label: monthDayLabel(Temporal.PlainDate.from(nextDate)) },
    toc: { open: state.tocOpen, months: tocMonthsOf(diaryDates, dayNames) },
    onOpenFromDiarySection,
    onPrevious: () => {
      if (previousDate !== undefined) {
        setState({ ...state, date: previousDate, focusedTaskId: undefined })
      }
    },
    onNext: () => {
      if (nextDate !== undefined) {
        setState({ ...state, date: nextDate, focusedTaskId: undefined })
      }
    },
    onToggleToc: () => {
      setState({ ...state, tocOpen: !state.tocOpen })
    },
    onSelectTocDate: (date) => {
      setState({ ...state, date, tocOpen: false, focusedTaskId: undefined })
    },
    onClose,
  }
}

function pageOf(
  date: DateKey,
  data: DailyAchievement,
  isError: boolean,
  character: CharacterInfo | undefined,
  characterPacks: readonly CharacterPackEntry[],
  diaryWriting: DiaryWriting,
  onDateSelected: (date: DateKey) => void,
  dispatch: SessionDispatch,
  onClose: () => void,
  focusedTaskId?: string,
): DiaryBookPage {
  if (data.kind === "unknown" || isError) {
    return { kind: "failed" }
  }

  const written = data.diary.kind === "written" ? data.diary.diary : undefined
  const portrait = currentWriterPortraitOf(data.diary, character, characterPacks)
  const parsed = Temporal.PlainDate.from(date)

  const right: DiaryBookRight =
    data.diary.kind === "unreadable"
      ? { kind: "unreadable" }
      : written === undefined
        ? {
            kind: "blank",
            review: blankReviewOf(
              data.doneTasks,
              diaryWriting,
              date,
              onDateSelected,
              dispatch,
              onClose,
            ),
          }
        : {
            kind: "written",
            paragraphs: paragraphsOf(written),
            ...(written.reply === undefined ? {} : { reply: diaryReplyNoteOf(written.reply) }),
          }

  const dayField = diaryDayFieldOf(written)
  const lamp = lampLevel(data.doneTasks.length)

  return {
    kind: "ready",
    date,
    kanjiDate: kanjiDateLabel(parsed),
    weekday: kanjiWeekdayLabel(parsed),
    lampLevel: lamp,
    lampLabel: `灯り　${LAMP_LABEL[lamp]}`,
    bookmark: bookmarkOf(data.diary, dayField),
    dayField,
    tasks: taskListOf(tasksBesideAbilities(data.doneTasks, dayField)),
    badges: badgesOf(data.graduations, data.milestones),
    right,
    portraitName: portrait.name,
    portrait: portrait.portrait,
    focusedTaskId,
  }
}

function bookmarkOf(diary: DailyDiaryStatus, dayField: DiaryDayField): DiaryBookBookmark {
  switch (diary.kind) {
    case "none":
      return { kind: "pending" }
    case "unreadable":
      return { kind: "none" }
    case "written": {
      const { bookmark } = diary.diary
      return bookmark.kind === "placed" && !(dayField.kind === "fields" && dayField.bookmarkMelted)
        ? bookmark
        : { kind: "none" }
    }
  }
}

function paragraphsOf(diary: Diary): readonly DiaryBookParagraph[] {
  return diary.paragraphs.flatMap((paragraph, index) => {
    const time = writtenTimeOf(paragraph.writtenAt)
    const split = paragraphsOfBody(paragraph.body)
    return (split.length === 0 ? [paragraph.body] : split).map((body, part): DiaryBookParagraph =>
      part === 0
        ? {
            key: `${diary.date}-${String(index)}`,
            body,
            timeLabel: index === 0 || time === undefined ? undefined : `〔${time}〕`,
          }
        : { key: `${diary.date}-${String(index)}-${String(part)}`, body },
    )
  })
}

/** 白紙の日の主ボタン。押せないのは空の日と、日記を書いている間。 */
function blankReviewOf(
  doneTasks: readonly AchievementTask[],
  diaryWriting: DiaryWriting,
  date: DateKey,
  onDateSelected: (date: DateKey) => void,
  dispatch: SessionDispatch,
  onClose: () => void,
): AchievementReviewButton {
  const availability = reviewAvailabilityOf(doneTasks, diaryWriting)

  return {
    label: BLANK_REVIEW_LABEL,
    availability,
    onReview: () => {
      if (availability.kind !== "available") {
        return
      }
      void dispatch.session.reflectAchievement({ date })
      onDateSelected(date)
      onClose()
    },
  }
}

function dialogLabelOf(page: DiaryBookPage): string {
  if (page.kind !== "ready") {
    return DIARY_BOOK_TITLE
  }
  switch (page.right.kind) {
    case "written":
      return `${page.kanjiDate}の日記`
    case "blank":
      return `${page.kanjiDate}のページ（まだ白紙）`
    case "unreadable":
      return `${page.kanjiDate}の日記（読めなかった）`
  }
}

function taskListOf(doneTasks: readonly AchievementTask[]): DiaryBookTaskList {
  const items = doneTasks.slice(0, 4)
  return { items, moreCount: doneTasks.length - items.length }
}

function badgesOf(
  graduations: readonly AchievementGraduation[],
  milestones: readonly AchievementMilestone[],
): readonly DiaryBookBadge[] {
  const graduationBadges = graduations.map((graduation): DiaryBookBadge => ({
    kind: "graduation",
    key: `graduation-${graduation.id}`,
    taskId: graduation.id,
  }))
  const milestoneBadges = milestones.map((milestone): DiaryBookBadge => ({
    kind: "milestone",
    key: `milestone-${milestone.taskId}`,
    countLabel: kanjiNumeral(milestone.count),
  }))
  return [...graduationBadges, ...milestoneBadges]
}

/** 日付より前で最も近い日記のある日。 */
function closestBefore(dates: readonly DateKey[], date: DateKey): DateKey | undefined {
  return dates
    .filter((candidate) => candidate < date)
    .reduce<DateKey | undefined>(
      (max, candidate) => (max === undefined || candidate > max ? candidate : max),
      undefined,
    )
}

/** 日付より後で最も近い日記のある日。 */
function closestAfter(dates: readonly DateKey[], date: DateKey): DateKey | undefined {
  return dates
    .filter((candidate) => candidate > date)
    .reduce<DateKey | undefined>(
      (min, candidate) => (min === undefined || candidate < min ? candidate : min),
      undefined,
    )
}

/** 月ごとに畳む（新しい順のまま。同じ月が連続する前提で `diaryDates` を1回なめるだけ）。 */
function tocMonthsOf(
  diaryDates: readonly DateKey[],
  dayNames: ReadonlyMap<DateKey, string>,
): readonly DiaryBookTocMonth[] {
  return diaryDates.reduce<readonly DiaryBookTocMonth[]>((months, date) => {
    const heading = monthHeadingOf(date)
    const name = dayNames.get(date)
    const label = dayLabel(Temporal.PlainDate.from(date))
    const day: DiaryBookTocDay = name === undefined ? { date, label } : { date, label, name }
    const last = months.at(-1)
    if (last !== undefined && last.heading === heading) {
      return [...months.slice(0, -1), { heading, days: [...last.days, day] }]
    }
    return [...months, { heading, days: [day] }]
  }, [])
}

/** 「2026年9月」の形（年をまたいでも区別が付くよう年を添える）。 */
function monthHeadingOf(dateKey: string): string {
  const date = Temporal.PlainDate.from(dateKey)
  return `${String(date.year)}年${String(date.month)}月`
}
