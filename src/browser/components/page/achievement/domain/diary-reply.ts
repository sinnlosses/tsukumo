// 日記に返すひとことの、入力欄と紙片に出す値。字数と受け付けの判定は手続きと同じ `diaryReplyProblemOf` に任せる。

import {
  DIARY_REPLY_MAX_LENGTH,
  diaryReplyProblemOf,
  type DiaryReply,
} from "../../../../../shared/diary/diary.ts"
import { writtenTimeOf } from "./written-time.ts"

/** 残せなかったときの1文。拒まれた理由と通信の失敗を分けない。 */
export const DIARY_REPLY_FAILED_NOTE = "ひとことを残せませんでした。もう一度お試しください。"

/** 紙片に出すひとこと。 */
export type DiaryReplyNote = {
  readonly body: string
  /** 書いた日時の「11月27日 22:10」。`writtenAt` から読めなければ持たない。 */
  readonly timeLabel?: string
}

/** `writtenAt`（オフセット付き ISO）の月・日。ローカル時刻を文字のまま持つので `Temporal` へ通さない。 */
const WRITTEN_DAY_PATTERN = /^\d{4}-(\d{2})-(\d{2})T/

/** 入力欄の下の字数「n / 140」。コードポイントで数える。 */
export function diaryReplyCountLabel(draft: string): string {
  return `${String([...draft].length)} / ${String(DIARY_REPLY_MAX_LENGTH)}`
}

/**
 * 「残す」を押せるか。上限・改行で拒まれる文は押せない。
 * 空の文は、残したひとことを消す指示になるので、ひとことがあるときだけ押せる。
 */
export function canSaveDiaryReply(draft: string, hasReply: boolean): boolean {
  if (diaryReplyProblemOf(draft).kind === "rejected") {
    return false
  }
  return draft !== "" || hasReply
}

/** 保存の形のひとことを、紙片・見開きの列に出す形へ畳む。 */
export function diaryReplyNoteOf(reply: DiaryReply): DiaryReplyNote {
  const time = writtenTimeOf(reply.writtenAt)
  const day = WRITTEN_DAY_PATTERN.exec(reply.writtenAt)
  if (time === undefined || day === null) {
    return { body: reply.body }
  }
  const [, month = "", date = ""] = day
  return {
    body: reply.body,
    timeLabel: `${String(Number(month))}月${String(Number(date))}日 ${time}`,
  }
}
