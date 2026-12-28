import { describe, expect, test } from "vitest"

import {
  chainBranchNumber,
  orderNightTakes,
  readNightChain,
  type NightCommit,
} from "../../../../scripts/dev/lib/night-intake-order.ts"

const PLANNED = {
  branch: "claude/night-2026-01-02-a",
  tasks: [
    { id: "T-1", summary: "一つ目" },
    { id: "T-2", summary: "二つ目" },
  ],
}

function commit(sha: string, subject: string, status = "done"): NightCommit {
  return { sha, subject, status }
}

function read(
  commits: readonly NightCommit[],
  { startsAtBase = true, landed = [] }: { startsAtBase?: boolean; landed?: string[] } = {},
) {
  return readNightChain(PLANNED, { startsAtBase, commits }, new Set(landed))
}

describe("readNightChain", () => {
  test("取り込むタスクは、計画の並びではなくコミットの並びになる", () => {
    expect(read([commit("s2", "T-2: 二つ目"), commit("s1", "T-1: 一つ目")])).toEqual({
      takes: [
        { id: "T-2", sha: "s2" },
        { id: "T-1", sha: "s1" },
      ],
      stopped: [],
      landed: [],
      problems: [],
    })
  })

  test("停止したタスクは、取り込むものと分かれる", () => {
    expect(read([commit("s1", "T-1: 停止", "stopped"), commit("s2", "T-2: 二つ目")])).toMatchObject(
      {
        takes: [{ id: "T-2", sha: "s2" }],
        stopped: [{ id: "T-1", sha: "s1" }],
        problems: [],
      },
    )
  })

  test("main にあるタスクは、取り込み済みとして外れる", () => {
    expect(
      read([commit("s1", "T-1: 一つ目"), commit("s2", "T-2: 二つ目")], { landed: ["T-1"] }),
    ).toMatchObject({ takes: [{ id: "T-2", sha: "s2" }], landed: ["T-1"], problems: [] })
  })

  test("push されていないチェーンは、問題になる", () => {
    expect(readNightChain(PLANNED, undefined, new Set())).toEqual({
      takes: [],
      stopped: [],
      landed: [],
      problems: ["push されていない（T-1・T-2）"],
    })
  })

  test("基点より古い位置から分岐したチェーンは、問題になる", () => {
    const chain = read([commit("s1", "T-1: 一つ目"), commit("s2", "T-2: 二つ目")], {
      startsAtBase: false,
    })
    expect(chain.problems).toEqual(["計画の基点から分岐していない"])
  })

  test.each([
    ["計画に無い ID", commit("s3", "T-3: 三つ目"), "計画に無いコミット s3「T-3: 三つ目」"],
    ["ID の無い件名", commit("s3", "整形する"), "計画に無いコミット s3「整形する」"],
    ["ID が前方だけ一致する件名", commit("s3", "T-10: 別"), "計画に無いコミット s3「T-10: 別」"],
    [
      "トレーラーの無いコミット",
      commit("s3", "T-2: 二つ目", ""),
      "Night-Status が done でも stopped でもないコミット s3「T-2: 二つ目」",
    ],
  ])("取り込まずに問題として出る: %s", (_, unexpected, problem) => {
    const chain = read([commit("s1", "T-1: 一つ目"), unexpected])
    expect(chain.takes).toEqual([{ id: "T-1", sha: "s1" }])
    expect(chain.problems).toContain(problem)
  })

  test("コミットが1つでないタスクは、件数つきの問題になる", () => {
    expect(read([commit("s1", "T-1: 一つ目"), commit("s2", "T-1: 直し")]).problems).toEqual([
      "T-1 のコミットが2件ある",
      "T-2 のコミットが無い",
    ])
  })

  test("停止のあとに再開して完了したタスクは、取り込むものだけに出る", () => {
    expect(
      read([
        commit("s1", "T-1: 停止", "stopped"),
        commit("s2", "T-2: 二つ目"),
        commit("s3", "T-1: 一つ目"),
      ]),
    ).toEqual({
      takes: [
        { id: "T-2", sha: "s2" },
        { id: "T-1", sha: "s3" },
      ],
      stopped: [],
      landed: [],
      problems: [],
    })
  })

  test("停止のあとに完了して取り込まれたタスクは、取り込み済みだけに出る", () => {
    const commits = [
      commit("s1", "T-1: 停止", "stopped"),
      commit("s2", "T-1: 一つ目"),
      commit("s3", "T-2: 二つ目"),
    ]
    expect(read(commits, { landed: ["T-1"] })).toEqual({
      takes: [{ id: "T-2", sha: "s3" }],
      stopped: [],
      landed: ["T-1"],
      problems: [],
    })
  })

  test("同じタスクの完了があれば、後ろに積まれた停止も出さない", () => {
    const chain = read([
      commit("s1", "T-1: 一つ目"),
      commit("s2", "T-1: 停止", "stopped"),
      commit("s3", "T-2: 二つ目"),
    ])
    expect(chain.stopped).toEqual([])
    expect(chain.problems).toEqual([])
  })

  test("-stopped のブランチからは停止だけを読み、同じタスクの停止は新しいものを使う", () => {
    const chain = readNightChain(
      PLANNED,
      {
        startsAtBase: true,
        commits: [commit("s1", "T-1: 一つ目")],
        stoppedCommits: [
          commit("old", "T-1: 直す前"),
          commit("s2", "T-1: 停止", "stopped"),
          commit("s3", "T-2: 停止", "stopped"),
          commit("s4", "T-2: 停止", "stopped"),
        ],
      },
      new Set(),
    )
    expect(chain).toEqual({
      takes: [{ id: "T-1", sha: "s1" }],
      stopped: [{ id: "T-2", sha: "s4" }],
      landed: [],
      problems: [],
    })
  })

  test("取り込み済みで範囲にコミットの無いタスクは、問題にしない", () => {
    expect(read([], { landed: ["T-1", "T-2"] }).problems).toEqual([])
  })

  test("件名に ID の無い停止は、あとに完了があっても問題に残る", () => {
    const chain = read([
      commit("s1", "停止", "stopped"),
      commit("s2", "整形する"),
      commit("s3", "T-1: 一つ目"),
      commit("s4", "T-2: 二つ目"),
    ])
    expect(chain.problems).toEqual([
      "計画に無いコミット s1「停止」",
      "計画に無いコミット s2「整形する」",
    ])
  })
})

describe("chainBranchNumber", () => {
  test.each([
    ["night-a", 1],
    ["night-a-2", 2],
    ["night-a-10", 10],
    ["night-a-1", undefined],
    ["night-a-stopped", undefined],
    ["night-ab", undefined],
  ])("%s", (name, number) => {
    expect(chainBranchNumber("night-a", name)).toBe(number)
  })
})

describe("orderNightTakes", () => {
  const take = (id: string, ...conflicts: string[]) => ({ id, conflicts })
  const ids = (chains: readonly (readonly ReturnType<typeof take>[])[]) =>
    orderNightTakes(chains).map(({ id }) => id)

  test("コンフリクトの無いチェーンが先に並び、チェーンの中の順は変わらない", () => {
    expect(
      ids([
        [take("T-1"), take("T-2", "src/a.ts")],
        [take("T-4"), take("T-3")],
      ]),
    ).toEqual(["T-4", "T-3", "T-1", "T-2"])
  })

  test("条件が同じチェーンは、計画の順のまま並ぶ", () => {
    expect(ids([[take("T-2")], [take("T-1")]])).toEqual(["T-2", "T-1"])
  })
})
