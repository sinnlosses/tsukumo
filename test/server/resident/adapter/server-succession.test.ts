// 後継のサーバの起動・IPC・待ち受けのハンドルの受け渡しを、本物の子プロセスで見る。
// チェックアウトの代わりに、入口のファイル1つだけを置いた一時ディレクトリから起動する。

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { createServer, type Server } from "node:http"
import { join } from "node:path"
import process from "node:process"
import { pathToFileURL } from "node:url"

import { afterEach, describe, expect, it } from "vitest"
import { z } from "zod"

import { REPOSITORY_ROOT } from "../../../../scripts/shared/repository-root.ts"
import { launchSuccessorServer } from "../../../../src/server/resident/adapter/resident-launch.ts"
import { createServerHandover } from "../../../../src/server/resident/core/server-handover.ts"
import { useTempDir } from "../../../fixture/temp-dir.ts"

const dir = useTempDir("server-succession")

const servers: Server[] = []
const successors: number[] = []

afterEach(() => {
  for (const server of servers.splice(0)) {
    server.close()
    server.closeAllConnections()
  }
  for (const pid of successors.splice(0)) {
    process.kill(pid, "SIGKILL")
  }
})

const CHANNEL_URL = pathToFileURL(
  join(REPOSITORY_ROOT, "src/server/resident/adapter/predecessor-channel.ts"),
).href

const replySchema = z.object({
  token: z.string(),
  pid: z.number(),
  args: z.array(z.string()),
})

/** 届いたトークンと自分の pid を答える後継。 */
const SUCCEEDS = `
  import { createServer } from "node:http"
  import process from "node:process"
  const { openPredecessorChannel } = await import(${JSON.stringify(CHANNEL_URL)})
  const predecessor = openPredecessorChannel()
  const token = await predecessor.adoptToken()
  const server = createServer((_request, response) => {
    response.end(JSON.stringify({ token, pid: process.pid, args: process.argv.slice(2) }))
  })
  server.listen(await predecessor.takeListener(), () => predecessor.reportListening())
`

async function startServer(): Promise<{ readonly server: Server; readonly url: string }> {
  const server = createServer((_request, response) => {
    response.end("前のサーバ")
  })
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  if (address === null || typeof address === "string") {
    throw new Error("待ち受けていない")
  }
  return { server, url: `http://127.0.0.1:${String(address.port)}/` }
}

/** `script` を後継のサーバとして起動する起こし直し。引き継いだら `committed` が解ける。 */
function restartInto(script: string, server: Server) {
  const checkoutRoot = join(dir(), "checkout")
  mkdirSync(join(checkoutRoot, "src"), { recursive: true })
  writeFileSync(join(checkoutRoot, "src", "cli.ts"), script)
  const committed = Promise.withResolvers<string>()
  const failed = createServerHandover<Server>({
    refreshBundle: () => Promise.resolve({ kind: "ok" }),
    launch: () =>
      launchSuccessorServer({
        checkoutRoot,
        env: process.env,
        logDir: join(dir(), "log"),
        now: () => 0,
      }),
    seal: { seal: () => Promise.resolve(), unseal: () => {} },
    startSaving: () => () => {},
    deadlineAfter: (milliseconds) => AbortSignal.timeout(milliseconds),
  }).restart({
    token: "架空のトークン",
    listener: server,
    closeView: () => {
      server.close()
      server.closeAllConnections()
    },
    beginShutdown: () => {
      committed.resolve("引き継いだ")
    },
    isStopping: () => false,
  })
  return Promise.race([committed.promise, failed])
}

describe("後継のサーバへの引き継ぎ", () => {
  it("ポートを閉じずに待ち受けを渡し、起動トークンは引数に出ない", async () => {
    const { server, url } = await startServer()

    expect(await restartInto(SUCCEEDS, server)).toBe("引き継いだ")

    const reply = replySchema.parse(await (await fetch(url)).json())
    successors.push(reply.pid)
    expect(reply).toMatchObject({ token: "架空のトークン", args: ["--successor-server"] })
  })

  it("後継が起動の途中で終わると、ログのパスを添えて返し、前のサーバが答え続ける", async () => {
    const { server, url } = await startServer()

    const failure = await restartInto("throw new Error('架空の起動の失敗')", server)

    const logPath = /ログ: (?<path>.+)$/u.exec(typeof failure === "string" ? "" : failure.reason)
    expect(readFileSync(logPath?.groups?.["path"] ?? "", "utf8")).toContain("架空の起動の失敗")
    expect(await (await fetch(url)).text()).toBe("前のサーバ")
  })
})
