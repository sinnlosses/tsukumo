import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"
import process from "node:process"

import { test as base, expect, type Locator } from "@playwright/test"
import { omitBy } from "remeda"
import { z } from "zod"

import type { E2eRegion } from "../../scripts/dev/lib/e2e-watch.ts"
import { isProcessAlive } from "../../src/server/adapter/lib/process-alive.ts"
import { TSUKUMO_HOME_PLACES } from "../../src/server/adapter/tsukumo-home.ts"
import { writeBeadsConfig } from "../fixture/beads-repository.ts"
import { initGitRepository } from "../fixture/git-repository.ts"
import { runSubprocess, type SubprocessResult } from "../fixture/subprocess.ts"
import { REPOSITORY_ROOT } from "./artifact.ts"
import { VIEWPORTS } from "./scenario-viewport.ts"
import { makeTempDirectory } from "./tsukumo-process.ts"

export const WATCHED_REGIONS = ["session-sidebar"] as const satisfies readonly E2eRegion[]

// 流れ: 端末から打つと常駐のサーバが1つだけ動き、git の外で打つたびに同じサーバへ打った cwd のセッションが加わる
//       と、git のリポジトリで打つと、セッションがあれば加えずに、打った場所のプロジェクトだけを一覧に加える
//       と、`--stop` と「止めて終わる」（件数を言う確認を断れば何も止まらず、受ければサーバが終わり、次に打つと新しいサーバが起動する）
//       と、止めても落ちても、次に打つと前の全件が同じ番号で戻る
//       と、「起こし直す」（ページを読み込み直さずに、同じ URL の新しいサーバへ繋がり直す）
// 場面: 名指し無し（`opening` のみ）と、件数の確認だけ `permission`（答え待ち）と `work-strip-running`（作業中）。
//   `TSUKUMO_DRIVER=fake`・ホストは none で、入口を子プロセスとして走らせる。
//   期待値は撮らず、終了コード・所在の pid・サイドバーの行・ログの中身で判定する
//   チェックアウトは動かせないので、「新しい版」があるという答えだけは `page.route` で返す
// 残す理由: 往復（端末から切り離したプロセスの起動と終了、錠前での競合、`POST /resident`、待ち受けの引き継ぎ）
//
// 錠前は macOS だけで効くので、ほかの OS では走らせない。

const ENTRY = path.join(REPOSITORY_ROOT, "test", "e2e", "resident-terminal.ts")
const ENV_MARKER = "fictional-credential-7f3a"
const STOP_TIMEOUT_MS = 10_000

const locationSchema = z.object({ pid: z.number(), url: z.string() })

const registrySchema = z.object({
  sessions: z.array(z.looseObject({ slot: z.number(), cwd: z.string() })),
})

type ResidentHome = {
  readonly home: string
  readonly cwd: string
  /** 入口を1回打つ。`scenes` は、この入口がサーバを起動したときに、番号の順の件が流す場面。 */
  readonly enter: (cwd: string, scenes?: readonly string[]) => Promise<SubprocessResult>
  /** `--stop` を1回打つ。`answer` を省くと、端末でない標準入力で打つ。 */
  readonly stop: (answer?: "yes" | "no") => Promise<SubprocessResult>
  readonly readLocation: () => z.infer<typeof locationSchema>
  /** 保存されたセッションレジストリの行。 */
  readonly readRegistry: () => z.infer<typeof registrySchema>["sessions"]
  /** 起動したサーバごとのログの中身。 */
  readonly readLogs: () => readonly string[]
  /** ページを開き、サイドバーのセッションの行を返す。 */
  readonly openRows: (url: string) => Promise<Locator>
}

const test = base.extend<{ readonly resident: ResidentHome }>({
  resident: async ({ page }, use) => {
    const home = makeTempDirectory("tsukumo-e2e-resident-home-").real
    const userHome = makeTempDirectory("tsukumo-e2e-resident-user-home-").real
    const cwd = makeTempDirectory("tsukumo-e2e-resident-cwd-").real
    writeBeadsConfig(userHome)
    const logDir = path.join(home, TSUKUMO_HOME_PLACES.serverLog)
    const locationPath = path.join(home, TSUKUMO_HOME_PLACES.serverLocation)
    const readLocation = (): z.infer<typeof locationSchema> =>
      locationSchema.parse(JSON.parse(readFileSync(locationPath, "utf8")))
    const runEntry = (
      args: readonly string[],
      env: Readonly<Record<string, string>> = {},
    ): Promise<SubprocessResult> =>
      runSubprocess(process.execPath, [ENTRY, ...args], {
        cwd,
        env: {
          ...omitBy(process.env, (_value, name) => name.startsWith("TSUKUMO_")),
          TSUKUMO_HOME: home,
          TSUKUMO_DRIVER: "fake",
          TSUKUMO_HOST: "none",
          TSUKUMO_VIEW_PORT: "0",
          FICTIONAL_CREDENTIAL: ENV_MARKER,
          HOME: userHome,
          ...env,
        },
      })
    try {
      await use({
        openRows: async (url) => {
          await page.goto(url, { waitUntil: "domcontentloaded" })
          return page.getByRole("complementary", { name: "セッション" }).getByRole("listitem")
        },
        home,
        cwd,
        readLocation,
        readRegistry: () =>
          registrySchema.parse(
            JSON.parse(readFileSync(path.join(home, TSUKUMO_HOME_PLACES.sessionRegistry), "utf8")),
          ).sessions,
        readLogs: () =>
          readdirSync(logDir).map((name) => readFileSync(path.join(logDir, name), "utf8")),
        enter: (from, scenes = []) =>
          runEntry(["enter", from], { TSUKUMO_FAKE_SCENE: scenes.join(",") }),
        stop: (answer) => runEntry(["stop", ...(answer === undefined ? [] : [answer])]),
      })
    } finally {
      await stopServer(readLocation)
      for (const directory of [home, userHome, cwd]) {
        rmSync(directory, { recursive: true, force: true })
      }
    }
  },
})

test.skip(process.platform !== "darwin", "錠前は macOS だけで効く")
// サイドバーの行と下端の「止めて終わる」を読むので、ドックに替わらず並べる幅で開く。
test.use({ viewport: VIEWPORTS.ultrawide })

test("古い所在を片付けて起動し、2回目は同じサーバにセッションを加える", async ({ resident }) => {
  const { home, cwd, enter, readLocation, readLogs, openRows } = resident
  const second = path.join(cwd, "second")
  mkdirSync(second)
  // pid は生きているが、錠前を握っていない。
  writeFileSync(
    path.join(home, TSUKUMO_HOME_PLACES.serverLocation),
    JSON.stringify({ pid: process.pid, port: 1, url: "http://127.0.0.1:1/?t=stale" }),
  )

  const first = await enter(cwd)
  expect(first).toMatchObject({ exitCode: 0, stderr: "" })
  const location = readLocation()
  expect(await enter(second)).toMatchObject({ exitCode: 0, stderr: "" })

  expect(readLocation()).toEqual(location)
  expect(location.pid).not.toBe(process.pid)
  // 自分のプロセスグループの先頭にいる。
  expect(process.kill(-location.pid, 0)).toBe(true)
  expect(statSync(path.join(home, TSUKUMO_HOME_PLACES.serverLocation)).mode & 0o777).toBe(0o600)

  await expect(await openRows(readUrl(first.stdout))).toHaveCount(2)

  const token = new URL(location.url).searchParams.get("t") ?? ""
  expect(token).not.toBe("")
  const log = readLogs().join("")
  expect(log).toContain("tsukumo is running")
  expect(log).not.toContain(token)
  expect(log).not.toContain(ENV_MARKER)
})

test("同時に打っても、サーバは1つで、どちらのセッションも加わる", async ({ resident }) => {
  const { cwd, enter, readLocation, readLogs, openRows } = resident

  const entered = await Promise.all([enter(cwd), enter(cwd)])

  expect(entered).toMatchObject([
    { exitCode: 0, stderr: "" },
    { exitCode: 0, stderr: "" },
  ])
  expect(new Set(entered.map(({ stdout }) => new URL(readUrl(stdout)).origin)).size).toBe(1)
  await expect(await openRows(readLocation().url)).toHaveCount(2)
  await waitForStarts(readLogs)
})

test("git のリポジトリで打つと、同時でも止めたあとでもセッションは1件のままで、プロジェクトだけが加わる", async ({
  resident,
  page,
}) => {
  const { cwd, enter, stop, readLocation, readRegistry, openRows } = resident
  const [opened, other] = [path.join(cwd, "opened"), path.join(cwd, "other")]
  await Promise.all([initGitRepository(opened), initGitRepository(other)])

  expect(await Promise.all([enter(opened), enter(opened)])).toMatchObject([
    { exitCode: 0, stderr: "" },
    { exitCode: 0, stderr: "" },
  ])
  await waitForStarts(resident.readLogs)
  const before = readRegistry()
  expect(before).toMatchObject([{ slot: 1, cwd: opened }])

  expect(await stop("yes")).toMatchObject({ exitCode: 0 })
  const next = await enter(other)

  expect(next).toMatchObject({ exitCode: 0, stderr: "" })
  expect(readUrl(next.stdout)).toBe(readLocation().url)
  await openRows(readUrl(next.stdout))
  const projectOf = (directory: string): Locator =>
    page.getByRole("region", { name: path.basename(directory), exact: true })
  await expect(projectOf(opened).getByRole("listitem").getByRole("button").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  await expect(
    projectOf(other).getByRole("button", { name: "本体でセッションを始める" }),
  ).toBeVisible()
  expect(readRegistry()).toEqual(before)
})

test("無いディレクトリを頼むと、理由を出して 1 で終わる", async ({ resident }) => {
  const result = await resident.enter(path.join(resident.cwd, "missing"))

  expect(result).toMatchObject({ exitCode: 1, stdout: "" })
  expect(result.stderr).toContain("作業ディレクトリが無い")
})

test("--stop は途切れる件数を言い、確かめられなければ何も止めず、受けるとサーバを終える", async ({
  resident,
}) => {
  const { cwd, enter, stop, readLocation, openRows } = resident
  await enter(cwd, ["work-strip-running", "permission"])
  const second = await enter(cwd)
  const { pid } = readLocation()
  // 場面は、その件を描くページが繋がってから流れる。
  const rows = await openRows(readUrl(second.stdout))
  await expect(rows.nth(1)).toContainText("答え待ち")
  await rows.nth(0).getByRole("button").first().click()
  await expect(rows.nth(0)).toContainText("作業中")
  const counts = "作業中 1 件・答え待ち 1 件"

  const unasked = await stop()
  expect(unasked).toMatchObject({ exitCode: 1, stdout: "" })
  expect(unasked.stderr).toContain(counts)
  const declined = await stop("no")
  expect(declined).toMatchObject({ exitCode: 1, stderr: "" })
  expect(declined.stdout).toContain(counts)
  expect(readLocation().pid).toBe(pid)
  expect(isProcessAlive(pid)).toBe(true)

  expect(await stop("yes")).toMatchObject({ exitCode: 0, stderr: "" })
  expect(isProcessAlive(pid)).toBe(false)
  expect(readLocation).toThrow()
  expect(await stop()).toMatchObject({
    exitCode: 0,
    stdout: "tsukumo: 常駐のサーバは動いていない\n",
  })
})

test("止めてから打つと、前の全件が同じ番号と作業ディレクトリで戻り、打った件が末尾に加わる", async ({
  resident,
}) => {
  const { cwd, enter, stop, readLocation, readRegistry, openRows } = resident
  const second = path.join(cwd, "second")
  mkdirSync(second)
  await enter(cwd)
  await enter(second)
  const { pid } = readLocation()
  const before = readRegistry()
  expect(before).toMatchObject([
    { slot: 1, cwd },
    { slot: 2, cwd: second },
  ])
  expect(await stop("yes")).toMatchObject({ exitCode: 0 })
  expect(readRegistry()).toEqual(before)

  const next = await enter(cwd)

  expect(readLocation().pid).not.toBe(pid)
  await expect(await openRows(readUrl(next.stdout))).toHaveCount(3)
  expect(readRegistry()).toMatchObject([...before, { slot: 3, cwd }])
})

test("落ちたあとに同時に打っても、サーバは1つで、前の全件が重ならずに戻る", async ({
  resident,
}) => {
  const { cwd, enter, readLocation, readRegistry, readLogs, openRows } = resident
  const second = path.join(cwd, "second")
  mkdirSync(second)
  await enter(cwd)
  await enter(second)
  const before = readRegistry()
  const { pid } = readLocation()
  process.kill(pid, "SIGKILL")
  await expect.poll(() => isProcessAlive(pid), { timeout: STOP_TIMEOUT_MS }).toBe(false)

  const entered = await Promise.all([enter(cwd), enter(cwd)])

  expect(entered).toMatchObject([{ exitCode: 0 }, { exitCode: 0 }])
  expect(new Set(entered.map(({ stdout }) => new URL(readUrl(stdout)).origin)).size).toBe(1)
  await expect(await openRows(readLocation().url)).toHaveCount(4)
  expect(readRegistry()).toMatchObject([...before, { slot: 3, cwd }, { slot: 4, cwd }])
  await waitForStarts(readLogs)
})

test("「起こし直す」は、開いているページを読み込み直さずに新しいサーバへ繋ぎ直す", async ({
  resident,
  page,
}) => {
  const { cwd, enter, readLocation, readRegistry, openRows } = resident
  const second = path.join(cwd, "second")
  mkdirSync(second)
  await enter(cwd)
  await enter(second)
  await page.route("**/rpc/worktree/hasNewVersion**", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify({ json: true }) }),
  )
  const rows = await openRows(readLocation().url)
  await expect(rows).toHaveCount(2)
  const chosen = rows.nth(1).getByRole("button").first()
  await chosen.click()
  await expect(chosen).toHaveAttribute("aria-pressed", "true")
  const before = { location: readLocation(), registry: readRegistry() }
  const loadedAt = await page.evaluate(() => performance.timeOrigin)
  const restart = page.getByRole("button", { name: "起こし直す" })

  await restart.click()

  await expect
    .poll(() => [undefined, before.location.pid].includes(readPid(readLocation)))
    .toBe(false)
  await expect
    .poll(() => isProcessAlive(before.location.pid), { timeout: STOP_TIMEOUT_MS })
    .toBe(false)
  expect(readLocation().url).toBe(before.location.url)
  await expect(restart).not.toHaveAttribute("aria-disabled", "true")
  await expect(rows).toHaveCount(2)
  await expect(chosen).toHaveAttribute("aria-pressed", "true")
  expect(readRegistry()).toEqual(before.registry)
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(loadedAt)
})

test("「止めて終わる」は取り消すと止まらず、押し切った直後に打つと次のサーバが起動する", async ({
  resident,
  page,
}) => {
  const { cwd, enter, readLocation, openRows } = resident
  const rows = await openRows(readUrl((await enter(cwd)).stdout))
  await expect(rows).toHaveCount(1)
  const { pid } = readLocation()
  const openDialog = async (): Promise<void> => {
    await page.getByRole("button", { name: "サーバの操作" }).click()
    await page.getByRole("menuitem", { name: /止めて終わる/u }).click()
  }
  const dialog = page.getByRole("dialog", { name: "tsukumo を止めて終わる" })

  await openDialog()
  await dialog.getByRole("button", { name: "キャンセル" }).click()
  await expect(dialog).toHaveCount(0)
  expect(isProcessAlive(pid)).toBe(true)

  await openDialog()
  await dialog.getByRole("button", { name: "止めて終わる" }).click()
  const next = await enter(cwd)

  expect(next).toMatchObject({ exitCode: 0, stderr: "" })
  expect(readLocation().pid).not.toBe(pid)
  await expect.poll(() => isProcessAlive(pid), { timeout: STOP_TIMEOUT_MS }).toBe(false)
  // 終わったサーバのページは、0件の一覧に替わらずに会話の画面を残す。
  await expect(rows).toHaveCount(1)
})

function readUrl(stdout: string): string {
  const url = /http:\/\/\S+/u.exec(stdout)?.[0]
  if (url === undefined) {
    throw new Error("入口が URL を出していない")
  }
  return url
}

/**
 * 同時に打ったとき、錠前を取れなかった側が終わるのを待つ。
 * 待たずに後始末でサーバを止めると、起動の途中の側が錠前を握って残る。
 */
async function waitForStarts(readLogs: ResidentHome["readLogs"]): Promise<void> {
  await expect
    .poll(() => readLogs().every((log) => /tsukumo is running|すでに動いている/u.test(log)))
    .toBe(true)
}

/** 所在の pid。所在が無ければ、サーバは動いていないか、入れ替わる途中。 */
function readPid(readLocation: ResidentHome["readLocation"]): number | undefined {
  try {
    return readLocation().pid
  } catch {
    return undefined
  }
}

/** 所在の pid だけを止め、終わるまで待つ。 */
async function stopServer(readLocation: ResidentHome["readLocation"]): Promise<void> {
  const pid = readPid(readLocation)
  if (pid === undefined || pid === process.pid || !isProcessAlive(pid)) {
    return
  }
  process.kill(pid, "SIGTERM")
  await expect.poll(() => isProcessAlive(pid), { timeout: STOP_TIMEOUT_MS }).toBe(false)
}
