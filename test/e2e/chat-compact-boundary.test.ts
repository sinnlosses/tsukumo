import { test } from "./room-fixture.ts"

export const WATCHED_REGIONS = "every"

// 流れ: 雑談の切り替えと忘却の区切り（圧縮の区切りより前後どちらのやり取りも履歴に残る）
// 場面: `chat-compact-boundary`（claude 自身の自動の圧縮で起きる `compact-boundary` をまたいで2つのやり取りを流す。
//   `turn-finished` まで待ってから撮る）
// 残す理由: 流れ（4.9）
//
// サイドバーの下端の使用量の目盛りは手続き（`/rpc`）の応答で描かれ、React Query はその知らせを
// タイマーで配るので、凍らせた時計のままだと「取得中…」で止まることがある。目盛りがそのターンの後に
// 取った値を出すまで時計を進めて撮る。

/** 撮るときの経過（凍らせた瞬間から）。「何秒前」の類いをこの値で揃える。 */
const ELAPSED_MS = 60_000

test.describe("雑談の切り替えと忘却の区切り", () => {
  test("圧縮の区切りをまたいでも、前後のやり取りがどちらも履歴に残る", async ({ run }) => {
    const room = await run.open({
      scenario: "chat-compact-boundary",
      scene: "chat-compact-boundary",
      viewport: "wide",
      domRoots: ["page"],
    })

    await room.revealUsageAfterTurn(1)
    await room.settleAndMatch(ELAPSED_MS)
  })
})
