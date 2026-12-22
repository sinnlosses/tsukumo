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

    // 応答を受ける前に時計を進めると、サーバの遅れが受信の無い確認に数えられる。
    for (let check = 0; check < 4; check += 1) {
      await room.runClockThroughPing(CHECK_INTERVAL_MS)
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

// 流れ: サーバに断られた URL（トークンが無い・古い）の帯（この URL では開けないと言い、WebSocket を繋ぎ直さない）
// 場面: 名指し無し。部屋の URL からトークンを外した・別の値に替えた URL を、同じ部屋の別のタブで開く
// 残す理由: 往復（403 の握手は実ブラウザの WebSocket にしか見えない）

/** 帯が出てから、繋ぎ直しがあれば起きるはずの時間（最初の繋ぎ直しは 500ms 後）。 */
const RECONNECT_WATCH_MS = 3000

test.describe("サーバに断られた URL の帯", () => {
  for (const [name, tokenOf] of [
    ["トークンが無い", () => undefined],
    ["古いトークン", () => "stale-token"],
  ] as const) {
    test(`${name} URL では、開けない帯が出て、WebSocket を繋ぎ直さない`, async ({
      run,
    }, testInfo) => {
      const room = await run.open({
        scenario: "refused-url",
        scene: "none",
        viewport: "wide",
        domRoots: ["dispatch"],
      })
      const url = new URL(room.page.url())
      const token = tokenOf()
      if (token === undefined) {
        url.searchParams.delete("t")
      } else {
        url.searchParams.set("t", token)
      }
      const page = await room.page.context().newPage()
      const sockets: string[] = []
      page.on("websocket", (socket) => {
        sockets.push(socket.url())
      })
      await page.goto(url.toString(), { waitUntil: "domcontentloaded" })
      const band = page.getByRole("status").filter({ hasText: "この URL では開けません" })
      await band.waitFor({ timeout: EVENT_TIMEOUT_MS })
      const socketsWhenShown = sockets.length

      await page.waitForTimeout(RECONNECT_WATCH_MS)

      expect(sockets.length).toBe(socketsWhenShown)
      expect(socketsWhenShown).toBe(token === undefined ? 0 : 1)
      expect(await page.getByText("サーバとつながっていません").count()).toBe(0)
      for (const [label, size] of [
        ["wide", { width: 1400, height: 900 }],
        ["phone", { width: 390, height: 844 }],
      ] as const) {
        await page.setViewportSize(size)
        await page.screenshot({ path: testInfo.outputPath(`${name}-${label}.png`) })
      }
    })
  }
})
