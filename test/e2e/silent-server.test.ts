import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { EVENT_TIMEOUT_MS } from "./message-record.ts"
import { expect, test } from "./room-fixture.ts"

export const WATCHED_REGIONS = ["dispatch"] as const satisfies readonly E2eRegion[]

// 流れ: 黙ったサーバとの切断の帯（応答が返るあいだは繋ぎ直さない・閉じを知らせずに止まると生存確認3回のうちに帯が出る・動き出すと消える）
// 場面: 名指し無し。tsukumo のプロセスグループを `SIGSTOP` で止め、生存確認の間隔ぶん時計を進め、`SIGCONT` で動かし直す。
//   期待値は撮らず、DOM と開き直した WebSocket の数で判定する
// 残す理由: 往復（止まったサーバ）
//
// 繋ぎ直しの決まりは docs/architecture/runtime-flow.md「再接続」。

/** 時計を進める1回の幅。生存確認の間隔（`LIVENESS_CHECK_INTERVAL_MS`）と同じ。 */
const CHECK_INTERVAL_MS = 3000
/** 動かし直したあと、繋ぎ直しの予約まで時計を進める1回の幅。 */
const RECONNECT_STEP_MS = 500

test.describe("黙ったサーバとの切断の帯", () => {
  test("応答が返るあいだは繋ぎ直さず、止まると確認3回のうちに帯が出て、動き出すと消える", async ({
    run,
  }) => {
    const room = await run.open({
      scenario: "silent-server",
      scene: "none",
      viewport: "wide",
      domRoots: ["dispatch"],
    })
    const page = room.page
    const band = page.getByRole("status").filter({ hasText: "サーバとつながっていません" })
    const reopenedSockets: string[] = []
    page.on("websocket", (socket) => {
      reopenedSockets.push(socket.url())
    })

    for (let check = 0; check < 4; check += 1) {
      await page.clock.runFor(CHECK_INTERVAL_MS)
    }
    expect(reopenedSockets).toEqual([])
    expect(await band.count()).toBe(0)

    room.signalServer("SIGSTOP")
    for (let check = 0; check < 3; check += 1) {
      await page.clock.runFor(CHECK_INTERVAL_MS)
    }
    await band.waitFor({ timeout: EVENT_TIMEOUT_MS })

    room.signalServer("SIGCONT")
    await expect
      .poll(
        async () => {
          await page.clock.runFor(RECONNECT_STEP_MS)
          return band.count()
        },
        { timeout: EVENT_TIMEOUT_MS },
      )
      .toBe(0)
  })
})
