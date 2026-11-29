import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { AchievementWriting } from "../../../../../../src/browser/components/page/achievement/hooks/use-achievement.ts"
import {
  useDiaryReply,
  type DiaryReplyModel,
} from "../../../../../../src/browser/components/page/achievement/hooks/use-diary-reply.ts"
import { rpc } from "../../../../../../src/browser/stores/rpc.ts"
import type { DailyDiaryStatus } from "../../../../../../src/shared/diary/diary.ts"
import { characterPackName } from "../../../../../fixture/character.ts"
import { dateKey } from "../../../../../fixture/date-key.ts"
import { createTestQueryClient, queryClientWrapper } from "../../../../query-client.tsx"
import {
  rpcError,
  rpcOutput,
  stubRpcFetch,
  type RpcCall,
  type RpcFetchStub,
  type RpcStubReply,
} from "../../../../rpc-fetch-stub.ts"

// ひとことはすべて架空の文（実物を使わない）。

const DAY = dateKey("2026-09-24")
const KNOWN = { kind: "known", date: DAY, today: DAY } as const
const NOT_WRITING: AchievementWriting = { kind: "none" }

const WRITTEN: DailyDiaryStatus = {
  kind: "written",
  diary: {
    version: 1,
    date: DAY,
    paragraphs: [
      {
        writtenAt: "2026-09-24T21:40:00+09:00",
        body: "架空の日記の本文。",
        expression: "proud",
        writer: { pack: characterPackName("fixture-pack"), name: "架空の名前" },
      },
    ],
    bookmark: { kind: "none" },
  },
}

const REPLIED: DailyDiaryStatus = {
  kind: "written",
  diary: {
    ...WRITTEN.diary,
    reply: { writtenAt: "2026-09-24T22:10:00+09:00", body: "架空のひとこと" },
  },
}

let fetchStub: RpcFetchStub | undefined = undefined

afterEach(() => {
  cleanup()
  fetchStub?.restore()
  fetchStub = undefined
})

function setUp(
  diary: DailyDiaryStatus,
  reply: (call: RpcCall) => RpcStubReply,
  writing: AchievementWriting = NOT_WRITING,
) {
  fetchStub = stubRpcFetch(reply)
  const client = createTestQueryClient()
  const invalidate = vi.spyOn(client, "invalidateQueries")
  const rendered = renderHook(() => useDiaryReply({ daySwitch: KNOWN, diary, writing }), {
    wrapper: queryClientWrapper(client),
  })
  return { rendered, invalidate, calls: () => fetchStub?.calls() ?? [] }
}

function shown(model: DiaryReplyModel): Extract<DiaryReplyModel, { readonly kind: "shown" }> {
  if (model.kind !== "shown") {
    throw new Error("ひとことの欄が出ていない")
  }
  return model
}

function compose(current: () => DiaryReplyModel, draft: string): void {
  act(() => {
    shown(current()).onOpen()
  })
  act(() => {
    shown(current()).onChange(draft)
  })
}

describe("useDiaryReply", () => {
  it("残すと achievement.reply を送り、成果を取り直してから入力欄を閉じる", async () => {
    const { rendered, invalidate, calls } = setUp(WRITTEN, () => rpcOutput(undefined))
    const current = () => rendered.result.current

    compose(current, "架空のひとこと")
    act(() => {
      shown(current()).onSave()
    })

    await waitFor(() => {
      expect(shown(current()).editor).toEqual({ kind: "closed" })
    })
    expect(calls()).toEqual([
      { procedure: "achievement/reply", input: { date: DAY, body: "架空のひとこと" } },
    ])
    expect(invalidate).toHaveBeenCalledWith({ queryKey: rpc.achievement.key() })
  })

  it("拒まれたら下書きを残して failed になる", async () => {
    const { rendered } = setUp(WRITTEN, () => rpcError(422, "REPLY_REJECTED"))
    const current = () => rendered.result.current

    compose(current, "架空のひとこと")
    act(() => {
      shown(current()).onSave()
    })

    await waitFor(() => {
      expect(shown(current()).editor).toEqual({ kind: "failed", draft: "架空のひとこと" })
    })
  })

  it("通信に失敗しても下書きを残して failed になる", async () => {
    const { rendered } = setUp(WRITTEN, () => {
      throw new TypeError("架空の通信の失敗")
    })
    const current = () => rendered.result.current

    compose(current, "架空のひとこと")
    act(() => {
      shown(current()).onSave()
    })

    await waitFor(() => {
      expect(shown(current()).editor).toEqual({ kind: "failed", draft: "架空のひとこと" })
    })
  })

  it("直すときは残した文が下書きに入り、消すと空の文を送る", async () => {
    const { rendered, calls } = setUp(REPLIED, () => rpcOutput(undefined))
    const current = () => rendered.result.current

    expect(shown(current()).note).toEqual({ body: "架空のひとこと", timeLabel: "9月24日 22:10" })
    act(() => {
      shown(current()).onOpen()
    })
    expect(shown(current()).editor).toEqual({ kind: "composing", draft: "架空のひとこと" })
    act(() => {
      shown(current()).onCancel()
    })
    act(() => {
      shown(current()).onDelete()
    })

    await waitFor(() => {
      expect(calls()).toEqual([{ procedure: "achievement/reply", input: { date: DAY, body: "" } }])
    })
  })

  it("空にして残すと、空の文を送る", async () => {
    const { rendered, calls } = setUp(REPLIED, () => rpcOutput(undefined))
    const current = () => rendered.result.current

    compose(current, "")
    act(() => {
      shown(current()).onSave()
    })

    await waitFor(() => {
      expect(calls()).toEqual([{ procedure: "achievement/reply", input: { date: DAY, body: "" } }])
    })
  })

  it("見ている日を書いているあいだは押せず、入力欄も開かない", () => {
    const { rendered } = setUp(REPLIED, () => rpcOutput(undefined), {
      kind: "writing",
      stage: "write",
    })
    const current = () => rendered.result.current

    expect(shown(current()).locked).toBe(true)
    act(() => {
      shown(current()).onOpen()
    })
    expect(shown(current()).editor).toEqual({ kind: "closed" })
  })

  it.each<[string, DailyDiaryStatus]>([
    ["日記の無い日", { kind: "none" }],
    ["日記が読めない日", { kind: "unreadable" }],
  ])("%sは欄を出さない", (_label, diary) => {
    const { rendered } = setUp(diary, () => rpcOutput(undefined))

    expect(rendered.result.current).toEqual({ kind: "hidden" })
  })
})
