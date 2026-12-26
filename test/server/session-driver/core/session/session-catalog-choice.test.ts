import { describe, expect, it } from "vitest"

import { MAX_SESSION_CHOICES } from "../../../../../src/shared/session/session-choice.ts"
import {
  catalogOf,
  CHAT_TAG,
  choiceOf,
  CWD,
  listChoicesOf,
  OTHER_CWD,
  OTHER_PACK_TAG,
  OTHER_WORKTREE,
  PORT_MARKED_TAG,
  SECOND_TAG,
  sessionRecord,
  TAG,
  WORKTREE,
} from "../../../../fixture/session-catalog-record.ts"
import { checkedSessionId } from "../../../../fixture/session-id.ts"

describe("createSessionCatalog の切り替え先の一覧", () => {
  it("同じ作業ツリーのセッションを新しい順に並べる", async () => {
    const sessions = [
      sessionRecord({ sessionId: "s-first", lastModified: 100, tag: TAG }),
      sessionRecord({ sessionId: "s-third", lastModified: 200, tag: TAG }),
    ]

    expect(await listChoicesOf(sessions, TAG)).toEqual([
      choiceOf("s-third", 200),
      choiceOf("s-first", 100),
    ])
  })

  it("同じパック・同じモードなら、目印の違うセッションも、目印がポートだった頃のセッションも並ぶ", async () => {
    const sessions = [
      sessionRecord({ sessionId: "s-here", lastModified: 100, tag: TAG }),
      sessionRecord({ sessionId: "s-other-slot", lastModified: 300, tag: SECOND_TAG }),
      sessionRecord({ sessionId: "s-port-marked", lastModified: 200, tag: PORT_MARKED_TAG }),
    ]

    const expected = [
      choiceOf("s-other-slot", 300, { markNumber: 2 }),
      choiceOf("s-port-marked", 200, { markNumber: 7328 }),
      choiceOf("s-here", 100),
    ]
    expect(await listChoicesOf(sessions, TAG)).toEqual(expected)
    expect(await listChoicesOf(sessions, SECOND_TAG)).toEqual(expected)
  })

  it.each<[string, Readonly<Record<string, unknown>>, string, boolean]>([
    ["cwd が起動した作業ディレクトリと同じ", { cwd: CWD }, WORKTREE, true],
    ["cwd が別の作業ツリー", { cwd: OTHER_CWD, gitBranch: "架空の枝" }, OTHER_WORKTREE, false],
    ["cwd の末尾にスラッシュが付いている", { cwd: `${OTHER_CWD}/` }, OTHER_WORKTREE, false],
    ["cwd が無く gitBranch だけ", { cwd: undefined, gitBranch: "架空の枝" }, "架空の枝", false],
    ["cwd が空文字で gitBranch がある", { cwd: "", gitBranch: "架空の枝" }, "架空の枝", false],
  ])("作業ツリーの名前と、いまの作業ツリーか: %s", async (_name, fields, worktree, current) => {
    const sessions = [sessionRecord({ sessionId: "s-w", lastModified: 100, tag: TAG, ...fields })]

    expect(await listChoicesOf(sessions, TAG)).toEqual([
      choiceOf("s-w", 100, { worktree, inCurrentWorktree: current }),
    ])
  })

  it.each<[string, Readonly<Record<string, unknown>>]>([
    ["cwd も gitBranch も無い", { cwd: undefined }],
    ["cwd が根（名前が取れない）で gitBranch が無い", { cwd: "/" }],
    ["gitBranch が空白だけ", { cwd: undefined, gitBranch: "  " }],
    ["cwd も gitBranch も文字列でない", { cwd: 12, gitBranch: 34 }],
  ])("作業ツリーの名前が取れない行は落とす: %s", async (_name, fields) => {
    const sessions = [sessionRecord({ sessionId: "s-w", lastModified: 100, tag: TAG, ...fields })]

    expect(await listChoicesOf(sessions, TAG)).toEqual([])
  })

  it("作業ツリーをまたいで新しい順に並べる", async () => {
    const sessions = [
      sessionRecord({ sessionId: "s-other-new", lastModified: 900, tag: TAG, cwd: OTHER_CWD }),
      sessionRecord({ sessionId: "s-here-old", lastModified: 100, tag: TAG }),
      sessionRecord({ sessionId: "s-here-new", lastModified: 200, tag: TAG }),
      sessionRecord({ sessionId: "s-other-old", lastModified: 800, tag: TAG, cwd: OTHER_CWD }),
    ]

    expect((await listChoicesOf(sessions, TAG)).map((choice) => choice.sessionId)).toEqual([
      "s-other-new",
      "s-other-old",
      "s-here-new",
      "s-here-old",
    ])
  })

  it("いまの作業ツリーに上限以上あっても、別の作業ツリーの新しい行が上位に並び、古いものが落ちる", async () => {
    const here = Array.from({ length: MAX_SESSION_CHOICES + 1 }, (_unused, index) =>
      sessionRecord({ sessionId: `s-here-${String(index)}`, lastModified: index, tag: TAG }),
    )
    const sessions = [
      sessionRecord({ sessionId: "s-other", lastModified: 10_000, tag: TAG, cwd: OTHER_CWD }),
      ...here,
    ]

    const listed = await listChoicesOf(sessions, TAG)
    expect(listed).toHaveLength(MAX_SESSION_CHOICES)
    expect(listed[0]?.sessionId).toBe("s-other")
    expect(listed.map((choice) => choice.sessionId)).not.toContain("s-here-0")
  })

  it("作業ツリーを問わず新しい順の上限件数で切り、いまの作業ツリーの古い行は入らない", async () => {
    const others = Array.from({ length: MAX_SESSION_CHOICES + 2 }, (_unused, index) =>
      sessionRecord({
        sessionId: `s-other-${String(index)}`,
        lastModified: 1_000 + index,
        tag: TAG,
        cwd: OTHER_CWD,
      }),
    )
    const here = Array.from({ length: 3 }, (_unused, index) =>
      sessionRecord({ sessionId: `s-here-${String(index)}`, lastModified: index, tag: TAG }),
    )

    const listed = await listChoicesOf([...others, ...here], TAG)
    expect(listed).toHaveLength(MAX_SESSION_CHOICES)
    expect(listed[0]?.sessionId).toBe(`s-other-${String(MAX_SESSION_CHOICES + 1)}`)
    expect(listed.every((choice) => !choice.inCurrentWorktree)).toBe(true)
  })

  it("印を付けた一覧に無いセッションは、いまの作業ツリーの行として並ぶ", async () => {
    const catalog = catalogOf([])

    await catalog.noteMarked(checkedSessionId("s-new"), TAG)

    expect(await catalog.listChoices(TAG)).toEqual([
      choiceOf("s-new", 1_000, { heading: undefined }),
    ])
  })

  // 一覧から選んでも、キャラクターも雑談かどうかも変わらない（`session.switchSession`）。
  // 別のパック・別のモードのセッションが混ざると、選んだ瞬間に相手だけが入れ替わる。
  it("別のパック・別のモードのセッションは落とす", async () => {
    const sessions = [
      sessionRecord({ sessionId: "s-work", lastModified: 100, tag: TAG }),
      sessionRecord({ sessionId: "s-chat", lastModified: 300, tag: CHAT_TAG }),
      sessionRecord({ sessionId: "s-other-pack", lastModified: 400, tag: OTHER_PACK_TAG }),
    ]

    expect(await listChoicesOf(sessions, TAG)).toEqual([choiceOf("s-work", 100)])
    expect(await listChoicesOf(sessions, CHAT_TAG)).toEqual([choiceOf("s-chat", 300)])
  })

  it("印の無いセッションと壊れた要素は落とす（昔の印は残す）", async () => {
    const sessions = [
      null,
      sessionRecord({ sessionId: "s-bare", lastModified: 900 }),
      sessionRecord({ sessionId: "s-other-tool", lastModified: 800, tag: "別の道具" }),
      sessionRecord({ sessionId: "s-broken", lastModified: "きのう", tag: TAG }),
      sessionRecord({ sessionId: 1, lastModified: 600, tag: TAG }),
      { lastModified: 700, tag: TAG },
      sessionRecord({ sessionId: "s-legacy", lastModified: 500, tag: "tsukumo:架空のパック" }),
    ]

    expect(await listChoicesOf(sessions, TAG)).toEqual([choiceOf("s-legacy", 500)])
  })

  // 印は使うほど増え続ける（実測: このリポジトリで120件）。`<select>` に全部は並べない。
  it("新しいほうから上限の件数までしか返さない", async () => {
    const many = Array.from({ length: MAX_SESSION_CHOICES + 5 }, (_unused, index) =>
      sessionRecord({ sessionId: `s-${String(index)}`, lastModified: index, tag: TAG }),
    )

    const listed = await listChoicesOf(many, TAG)
    expect(listed).toHaveLength(MAX_SESSION_CHOICES)
    expect(listed[0]?.sessionId).toBe(`s-${String(MAX_SESSION_CHOICES + 4)}`)
  })

  it("一覧が空・形が壊れているときは空（落ちない）", async () => {
    expect(await listChoicesOf([], TAG)).toEqual([])
    expect(await listChoicesOf(undefined, TAG)).toEqual([])
    expect(await listChoicesOf({ sessions: [] }, TAG)).toEqual([])
  })

  // SDK の `summary` は行の見出しになる外来の値なので、境界（taggedSession）で検証する。
  // 文字列でない・空・空白だけなら無いものとして畳み、`SessionSwitch` 側の「（題なし）」に任せる。
  it("summary が読める文字列ならそのまま見出しにし、文字列でない・空・空白だけなら無いものとして畳む", async () => {
    const sessions = [
      sessionRecord({
        sessionId: "s-titled",
        lastModified: 400,
        startedAt: 400,
        tag: TAG,
        summary: "架空の作業その1",
      }),
      sessionRecord({ sessionId: "s-missing", lastModified: 300, tag: TAG, summary: undefined }),
      sessionRecord({ sessionId: "s-number", lastModified: 200, tag: TAG, summary: 12345 }),
      sessionRecord({ sessionId: "s-blank", lastModified: 100, tag: TAG, summary: "   " }),
    ]

    expect(await listChoicesOf(sessions, TAG)).toEqual([
      choiceOf("s-titled", 400, { heading: "架空の作業その1" }),
      choiceOf("s-missing", 300, { heading: undefined }),
      choiceOf("s-number", 200, { heading: undefined }),
      choiceOf("s-blank", 100, { heading: undefined }),
    ])
  })

  it("始まった時刻は SDK の createdAt を使い、無ければ最終更新時刻に畳む", async () => {
    const sessions = [
      sessionRecord({ sessionId: "s-created", lastModified: 300, createdAt: 120, tag: TAG }),
      sessionRecord({ sessionId: "s-no-created", lastModified: 200, tag: TAG }),
    ]

    expect(
      (await listChoicesOf(sessions, TAG)).map(({ sessionId, startedAt }) => ({
        sessionId,
        startedAt,
      })),
    ).toEqual([
      { sessionId: "s-created", startedAt: 120 },
      { sessionId: "s-no-created", startedAt: 200 },
    ])
  })
})
