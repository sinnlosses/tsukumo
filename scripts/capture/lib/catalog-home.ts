// 状態のカタログのうち、件専用のホーム（日記・消せるキャラクターパック）を立てて撮る場面。

import type { DailyAchievement } from "../../../src/shared/achievement/achievement.ts"
import { dateKeySchema } from "../../../src/shared/diary/date-key.ts"
import {
  DIARY_FIXTURE_BODY,
  DIARY_FIXTURE_DATE,
  SAMPLE_CHARACTER_PACK_NAME,
} from "./catalog-fixture.ts"
import {
  CHARACTER_DELETE_BAND_BUTTON_SELECTOR,
  DIARY_BODY_SELECTOR,
  DIARY_OPEN_SELECTOR,
  PORTRAIT_CLEAR_BUTTON_SELECTOR,
} from "./catalog-selector.ts"
import { SCENE_END_SETTLE, type CatalogEntry } from "./catalog-type.ts"

/** 見開きの左右のページが出る、架空の成果と日記（`achievement.day` の応答）。 */
function diaryFixtureAchievement(): DailyAchievement {
  const date = dateKeySchema.parse(DIARY_FIXTURE_DATE)
  return {
    kind: "known",
    date,
    today: date,
    doneTasks: [{ id: "架空-1", summary: "架空のタスク" }],
    graduations: [],
    milestones: [],
    diary: {
      kind: "written",
      diary: {
        version: 1,
        date,
        paragraphs: [
          {
            writtenAt: `${DIARY_FIXTURE_DATE}T14:32:00+09:00`,
            body: DIARY_FIXTURE_BODY,
            expression: "proud",
            writer: { name: "tsukumo" },
          },
        ],
        bookmark: {
          kind: "placed",
          taskId: "架空-1",
          summary: "架空のタスク",
          reason: "架空の理由",
        },
      },
    },
  }
}

export const HOME_ENTRIES: readonly CatalogEntry[] = [
  {
    name: "diary-book",
    // 成果の画面の「日記帳で読む」で見開きを開く。中身（本文・しおり）は
    // `stubs` の架空の成果と日記から来る。
    scene: "diary-written",
    label: "日記帳の見開き",
    homeSetup: { kind: "diary", date: DIARY_FIXTURE_DATE, body: DIARY_FIXTURE_BODY },
    workspaceSetup: { kind: "repository" },
    stubs: [{ procedure: "achievement.day", body: diaryFixtureAchievement() }],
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
