// 状態のカタログのうち、件専用のホーム（日記・消せるキャラクターパック）を立てて撮る場面。

import { nextDateKey, type DailyAchievement } from "../../../src/shared/achievement/achievement.ts"
import { characterPackNameSchema } from "../../../src/shared/character-pack/character-pack-name.ts"
import { dateKeySchema } from "../../../src/shared/diary/date-key.ts"
import {
  DIARY_FIXTURE_BODY,
  DIARY_FIXTURE_DATE,
  SAMPLE_CHARACTER_PACK_NAME,
} from "./catalog-fixture.ts"
import {
  ACHIEVEMENT_DIARY_SELECTOR,
  CHARACTER_DELETE_BAND_BUTTON_SELECTOR,
  DIARY_BODY_SELECTOR,
  DIARY_NOTICE_DISMISS_SELECTOR,
  DIARY_OPEN_SELECTOR,
  DIARY_REPLY_INPUT_SELECTOR,
  DIARY_REPLY_OPEN_SELECTOR,
  DIARY_TOC_BUTTON_SELECTOR,
  DIARY_TOC_SELECTOR,
  PORTRAIT_CLEAR_BUTTON_SELECTOR,
} from "./catalog-selector.ts"
import { SCENE_END_SETTLE, type CatalogEntry } from "./catalog-type.ts"

/**
 * 架空の成果と日記（`achievement.day` の応答）の形。
 * `melted` は名前とできるようになったことの欄があり、しおりのタスクが行に入る日、`kept` は欄があって入らない日、
 * `plain` は欄の無い日記、`blank` は日記の無い日、`replied` は `kept` に利用者のひとことが付いた日。
 */
type DiaryFixtureKind = "melted" | "kept" | "replied" | "plain" | "blank" | "blank-past"

/** 架空のひとこと（利用者が書いた文を写さない）。 */
const FIXTURE_REPLY = {
  writtenAt: `${DIARY_FIXTURE_DATE}T22:10:00+09:00`,
  body: "架空のひとこと。実物の会話は含まない。狭い幅で折り返すかを見るための長さの文。",
}

/** 終えたタスク。できるようになったことの3件を除いても「ほかに終えたこと」が4件の上限を越えて畳まれる数。 */
const FIXTURE_DONE_TASKS = Array.from({ length: 8 }, (_, index) => ({
  id: `架空-${String(index + 1)}`,
  summary: `架空のタスクの題${String(index + 1)}`,
}))

const FIXTURE_ABILITIES = [
  {
    taskId: "架空-1",
    text: "架空の手順を迷わずに進められるようになった",
    summary: "架空のタスクの題1",
  },
  {
    taskId: "架空-2",
    text: "架空の画面を狭い幅でも読めるようになった",
    summary: "架空のタスクの題2",
  },
  {
    taskId: "架空-3",
    text: "架空の一覧から日を見分けられるようになった",
    summary: "架空のタスクの題3",
  },
]

/** 空行で2つの段落に分かれる架空の本文。 */
const FIXTURE_FIELD_BODY =
  "今日は日記帳の見開きを撮るための架空の日記。実物の作業内容は含まない。\n\n" +
  "ここからが空行のあとの段落。段落のあいだが一段空くことを確かめるための架空の文。"

function diaryFixtureAchievement(kind: DiaryFixtureKind): DailyAchievement {
  const date = dateKeySchema.parse(DIARY_FIXTURE_DATE)
  const fields = kind === "melted" || kind === "kept" || kind === "replied"
  return {
    kind: "known",
    date,
    today: kind === "blank-past" ? nextDateKey(date) : date,
    doneTasks: FIXTURE_DONE_TASKS,
    graduations: [],
    milestones: [],
    diary:
      kind === "blank" || kind === "blank-past"
        ? { kind: "none" }
        : {
            kind: "written",
            diary: {
              version: 1,
              date,
              ...(fields ? { dayName: "架空の日の名前", abilities: FIXTURE_ABILITIES } : {}),
              paragraphs: [
                {
                  writtenAt: `${DIARY_FIXTURE_DATE}T14:32:00+09:00`,
                  body: fields ? FIXTURE_FIELD_BODY : DIARY_FIXTURE_BODY,
                  expression: "proud",
                  writer: { pack: characterPackNameSchema.parse("tsukumo"), name: "tsukumo" },
                },
              ],
              bookmark: {
                kind: "placed",
                taskId: kind === "kept" || kind === "replied" ? "架空-5" : "架空-1",
                summary:
                  kind === "kept" || kind === "replied" ? "架空のタスクの題5" : "架空のタスクの題1",
                reason: "架空の理由",
              },
              ...(kind === "replied" ? { reply: FIXTURE_REPLY } : {}),
            },
          },
  }
}

/** 成果の画面の日記の区画を撮る件。中身は `stubs` の架空の応答から来る。`then` は区画まで送ったあとに当てる手。 */
function achievementDiaryEntry(
  name: string,
  label: string,
  kind: DiaryFixtureKind,
  then: CatalogEntry["prepare"] = [],
): CatalogEntry {
  return {
    name,
    scene: "diary-written",
    label,
    homeSetup: { kind: "default" },
    workspaceSetup: { kind: "repository" },
    stubs: [{ procedure: "achievement.day", body: diaryFixtureAchievement(kind) }],
    // 場面の書き終わりの知らせが区画に重なるので消してから、区画まで送る。
    prepare: [
      { kind: "hash", hash: "#achievement" },
      { kind: "click-if-shown", selector: DIARY_NOTICE_DISMISS_SELECTOR },
      { kind: "scroll", selector: ACHIEVEMENT_DIARY_SELECTOR },
      ...then,
    ],
    skipReveal: false,
    settle: { kind: "selector", selector: ACHIEVEMENT_DIARY_SELECTOR, phase: "after-prepare" },
  }
}

export const HOME_ENTRIES: readonly CatalogEntry[] = [
  {
    name: "diary-book",
    // 成果の画面の「日記帳で読む」で見開きを開く。中身（名前・できるようになったこと・本文・しおり）は
    // `stubs` の架空の成果と日記から来る。しおりはできるようになったことの行に溶ける日。
    scene: "diary-written",
    label: "日記帳の見開き",
    homeSetup: { kind: "diary", date: DIARY_FIXTURE_DATE, body: DIARY_FIXTURE_BODY },
    workspaceSetup: { kind: "repository" },
    stubs: [{ procedure: "achievement.day", body: diaryFixtureAchievement("melted") }],
    prepare: [
      { kind: "hash", hash: "#achievement" },
      { kind: "click", selector: DIARY_OPEN_SELECTOR },
    ],
    skipReveal: false,
    settle: { kind: "selector", selector: DIARY_BODY_SELECTOR, phase: "after-prepare" },
  },
  {
    name: "diary-book-toc",
    // 見開きを開いて「目次」を押す。名前のある日・無い日・長い名前の日が並ぶ（すべて架空）。
    scene: "diary-written",
    label: "日記帳の目次（名前のある日と無い日が混ざる）",
    homeSetup: { kind: "diary", date: DIARY_FIXTURE_DATE, body: DIARY_FIXTURE_BODY },
    workspaceSetup: { kind: "repository" },
    stubs: [
      { procedure: "achievement.day", body: diaryFixtureAchievement("melted") },
      {
        procedure: "achievement.calendar",
        body: {
          kind: "known",
          today: DIARY_FIXTURE_DATE,
          days: [{ date: DIARY_FIXTURE_DATE, count: 3 }],
          diaryDates: ["2026-09-20", "2026-09-18", "2026-09-02", "2026-08-30"],
        },
      },
      {
        procedure: "achievement.diaryIndex",
        body: [
          { date: "2026-09-20", dayName: "架空の名前の日" },
          { date: "2026-09-18" },
          { date: "2026-09-02", dayName: "架空のとても長い名前をつけた日の名前" },
          { date: "2026-08-30", dayName: "架空の夏の日" },
        ],
      },
    ],
    prepare: [
      { kind: "hash", hash: "#achievement" },
      { kind: "click", selector: DIARY_OPEN_SELECTOR },
      { kind: "click", selector: DIARY_TOC_BUTTON_SELECTOR },
    ],
    skipReveal: false,
    settle: { kind: "selector", selector: DIARY_TOC_SELECTOR, phase: "after-prepare" },
  },
  achievementDiaryEntry(
    "achievement-diary-field",
    "成果の画面の日記（名前とできるようになったこと・しおりは区画に残る）",
    "kept",
  ),
  achievementDiaryEntry(
    "achievement-diary-melted",
    "成果の画面の日記（しおりができるようになったことの行に溶ける）",
    "melted",
  ),
  achievementDiaryEntry("achievement-diary-plain", "成果の画面の日記（欄の無い日記）", "plain"),
  achievementDiaryEntry(
    "achievement-diary-blank",
    "成果の画面の日記（日記の無い過去の日）",
    "blank-past",
  ),
  achievementDiaryEntry(
    "achievement-diary-nudge",
    "成果の画面の日記（日記の無い今日・誘いの枠）",
    "blank",
  ),
  achievementDiaryEntry(
    "achievement-diary-reply-composing",
    "成果の画面の日記（ひとことを書いている入力欄）",
    "kept",
    [
      { kind: "click", selector: DIARY_REPLY_OPEN_SELECTOR },
      { kind: "type", selector: DIARY_REPLY_INPUT_SELECTOR, text: FIXTURE_REPLY.body },
    ],
  ),
  achievementDiaryEntry(
    "achievement-diary-replied",
    "成果の画面の日記（ひとことの紙片）",
    "replied",
  ),
  {
    name: "diary-book-replied",
    // ひとことを返した日の見開き。右ページの本文の後ろに、ひとことの列が読むだけで出る。
    scene: "diary-written",
    label: "日記帳の見開き（ひとことの列）",
    homeSetup: { kind: "diary", date: DIARY_FIXTURE_DATE, body: DIARY_FIXTURE_BODY },
    workspaceSetup: { kind: "repository" },
    stubs: [{ procedure: "achievement.day", body: diaryFixtureAchievement("replied") }],
    prepare: [
      { kind: "hash", hash: "#achievement" },
      { kind: "click", selector: DIARY_OPEN_SELECTOR },
    ],
    skipReveal: false,
    settle: { kind: "selector", selector: DIARY_BODY_SELECTOR, phase: "after-prepare" },
  },
  {
    name: "portrait-clear-confirm",
    // 消せるパックが要るので `homeSetup` が件専用のホームへ同梱の `chou` のコピーを置く。
    scene: "report",
    label: "表情を消す前の確かめ",
    homeSetup: { kind: "character", pack: SAMPLE_CHARACTER_PACK_NAME },
    workspaceSetup: { kind: "repository" },
    prepare: [
      { kind: "hash", hash: `#character?pack=${SAMPLE_CHARACTER_PACK_NAME}` },
      { kind: "click", selector: PORTRAIT_CLEAR_BUTTON_SELECTOR },
    ],
    skipReveal: false,
    settle: SCENE_END_SETTLE,
  },
  {
    name: "character-delete-confirm",
    scene: "report",
    label: "キャラクターを消す前の確かめ",
    homeSetup: { kind: "character", pack: SAMPLE_CHARACTER_PACK_NAME },
    workspaceSetup: { kind: "repository" },
    prepare: [
      { kind: "hash", hash: `#character?pack=${SAMPLE_CHARACTER_PACK_NAME}` },
      { kind: "click", selector: CHARACTER_DELETE_BAND_BUTTON_SELECTOR },
    ],
    skipReveal: false,
    settle: SCENE_END_SETTLE,
  },
]
