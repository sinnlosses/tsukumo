// 日記の「この日の名前」と「できるようになったこと」を、成果の画面の日記の区画と見開きの左ページが置く形へ畳む。
// 本文の空行で段落を分ける処理も持つ（吹き出しと見開きの両方が使う）。

import type { Diary } from "../../../../../shared/diary/diary.ts"

/** できるようになったことの1行。しおりのタスクと同じ行は、しおりの理由を持つ。 */
export type DiaryAbilityRow = {
  readonly taskId: string
  readonly text: string
  /** 選んだ時点のタスクの題の写し。見開きにだけ出す。 */
  readonly summary: string
  readonly bookmark:
    | { readonly kind: "none" }
    | { readonly kind: "placed"; readonly reason: string }
}

/**
 * 名前とできるようになったことの欄。`dayName` の無い日記（欄を足す前のもの）と日記の無い日は `none`。
 * `bookmarkMelted` は、しおりのタスクができるようになったことの行に入った日（しおりの区画・リボンを出さない）。
 */
export type DiaryDayField =
  | { readonly kind: "none" }
  | {
      readonly kind: "fields"
      readonly name: string
      readonly abilities: readonly DiaryAbilityRow[]
      readonly bookmarkMelted: boolean
    }

export function diaryDayFieldOf(diary?: Diary): DiaryDayField {
  if (diary?.dayName === undefined) {
    return { kind: "none" }
  }
  const { bookmark } = diary
  const abilities = (diary.abilities ?? []).map((ability): DiaryAbilityRow => ({
    taskId: ability.taskId,
    text: ability.text,
    summary: ability.summary,
    bookmark:
      bookmark.kind === "placed" && bookmark.taskId === ability.taskId
        ? { kind: "placed", reason: bookmark.reason }
        : { kind: "none" },
  }))
  return {
    kind: "fields",
    name: diary.dayName,
    abilities,
    bookmarkMelted: abilities.some((ability) => ability.bookmark.kind === "placed"),
  }
}

/** 終えたタスクから、できるようになったことの行に出たタスクを除く（見開きの「ほかに終えたこと」）。欄の無い日は全件。 */
export function tasksBesideAbilities<T extends { readonly id: string }>(
  tasks: readonly T[],
  field: DiaryDayField,
): readonly T[] {
  if (field.kind === "none") {
    return tasks
  }
  const shown = new Set(field.abilities.map((ability) => ability.taskId))
  return tasks.filter((task) => !shown.has(task.id))
}

/** 欄の無い日記と日記の無い日に出す、終えたタスクの数の1行。 */
export function doneTaskCountLine(count: string): string {
  return `この日に終えたタスク ${count} 件`
}

/**
 * 本文を空行（改行の間に空白だけの行）で段落に分ける。
 * 段落の中の改行はそのまま残し、先頭・末尾・連続の空行は段落を作らない。
 */
export function paragraphsOfBody(body: string): readonly string[] {
  const groups = body.split(/\r?\n/).reduce<readonly (readonly string[])[]>(
    (paragraphs, line) => {
      if (line.trim() === "") {
        return paragraphs.at(-1)?.length === 0 ? paragraphs : [...paragraphs, []]
      }
      const last = paragraphs.at(-1) ?? []
      return [...paragraphs.slice(0, -1), [...last, line]]
    },
    [[]],
  )
  return groups.filter((lines) => lines.length > 0).map((lines) => lines.join("\n"))
}
