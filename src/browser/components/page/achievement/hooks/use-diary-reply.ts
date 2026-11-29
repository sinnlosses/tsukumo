// 日記の区画で、利用者が日記にひとことを返す入力と保存。
// 残す・直す・消すは手続き `achievement.reply` に送り、受け付けられたら `achievement.day` を取り直してから入力欄を閉じる。
// ひとことの文面は利用者の文なので、ログにも診断にも出さない。

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import type { DateKey } from "../../../../../shared/diary/date-key.ts"
import type { DailyDiaryStatus } from "../../../../../shared/diary/diary.ts"
import { rpc } from "../../../../stores/rpc.ts"
import { diaryReplyNoteOf, type DiaryReplyNote } from "../domain/diary-reply.ts"
import type { AchievementDaySwitch, AchievementWriting } from "./use-achievement.ts"

/** 入力欄の状態。`failed` は下書きを残したまま、失敗の文を出す。 */
export type DiaryReplyEditor =
  | { readonly kind: "closed" }
  | { readonly kind: "composing"; readonly draft: string }
  | { readonly kind: "saving"; readonly draft: string }
  | { readonly kind: "failed"; readonly draft: string }

/** 日記の区画のひとことの欄に置く値。日記が無い・読めない日は `hidden`。 */
export type DiaryReplyModel =
  | { readonly kind: "hidden" }
  | {
      readonly kind: "shown"
      /** 残したひとこと。まだ返していなければ持たない。 */
      readonly note?: DiaryReplyNote
      readonly editor: DiaryReplyEditor
      /** 見ている日を書いているあいだは、返す・直す・消すを押せない。 */
      readonly locked: boolean
      /** 送った手続きの応答を待っているあいだ。 */
      readonly busy: boolean
      /** 入力欄を開く（「ひとこと返す」と「直す」）。直すときは残した文が下書きに入る。 */
      readonly onOpen: () => void
      readonly onChange: (draft: string) => void
      readonly onCancel: () => void
      readonly onSave: () => void
      readonly onDelete: () => void
    }

type DiaryReplyInput = {
  readonly daySwitch: AchievementDaySwitch
  /** 見ている日の日記。成果が取れていないときは `none`。 */
  readonly diary: DailyDiaryStatus
  readonly writing: AchievementWriting
}

export function useDiaryReply(input: DiaryReplyInput): DiaryReplyModel {
  const queryClient = useQueryClient()
  // 下書きは見ている日に結び付け、日を切り替えたら閉じた状態から始める。
  const [held, setHeld] = useState<{ readonly date?: DateKey; readonly editor: DiaryReplyEditor }>({
    editor: { kind: "closed" },
  })
  const mutation = useMutation(
    rpc.achievement.reply.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: rpc.achievement.key() }),
    }),
  )

  const { daySwitch, diary } = input
  if (daySwitch.kind !== "known" || diary.kind !== "written") {
    return { kind: "hidden" }
  }
  const { date } = daySwitch
  const editor: DiaryReplyEditor = held.date === date ? held.editor : { kind: "closed" }
  const { reply } = diary.diary
  const locked = input.writing.kind === "writing"

  const setEditor = (next: DiaryReplyEditor): void => {
    setHeld({ date, editor: next })
  }
  const send = (body: string, draft: string, pending: DiaryReplyEditor): void => {
    if (locked || mutation.isPending) {
      return
    }
    setEditor(pending)
    mutation.mutate(
      { date, body },
      {
        onSuccess: () => {
          setEditor({ kind: "closed" })
        },
        onError: () => {
          setEditor({ kind: "failed", draft })
        },
      },
    )
  }

  return {
    kind: "shown",
    ...(reply === undefined ? {} : { note: diaryReplyNoteOf(reply) }),
    editor,
    locked,
    busy: mutation.isPending,
    onOpen: () => {
      if (!locked) {
        setEditor({ kind: "composing", draft: reply?.body ?? "" })
      }
    },
    onChange: (draft) => {
      setEditor({ kind: "composing", draft })
    },
    onCancel: () => {
      setEditor({ kind: "closed" })
    },
    onSave: () => {
      if (editor.kind === "composing" || editor.kind === "failed") {
        send(editor.draft, editor.draft, { kind: "saving", draft: editor.draft })
      }
    },
    // 消すあいだは入力欄を開かず、紙片の「直す」「消す」を押せなくするだけにする。
    onDelete: () => {
      send("", "", { kind: "closed" })
    },
  }
}
