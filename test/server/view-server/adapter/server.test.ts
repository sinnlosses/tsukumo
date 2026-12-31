import { afterEach, describe, expect, it, vi } from "vitest"

import { parseGearPreferenceSeed } from "../../../../src/browser/domain/gear-preference-seed.ts"
import { startViewServer } from "../../../../src/server/view-server/adapter/server.ts"
import {
  foldGearPreferences,
  type FoldedGearPreferences,
} from "../../../../src/shared/session/gear-preference.ts"
import { BRAND_MARK_URL } from "../../../../src/shared/view-server/brand-mark.ts"
import { createRpcRouter } from "../../../../src/wiring/router.ts"
import {
  closeRunningView,
  EMPTY_RPC_PORTS,
  noCharacterAsset,
  noItemAsset,
  noPromptImage,
  noReportImage,
  startView,
  TEST_CHUNK,
  TEST_CHUNK_NAME,
  TEST_ETAG,
  TEST_STYLE_SHEET,
  TEST_UI_SCRIPT,
  TOKEN,
  trackView,
  unusedResidentReceiver,
  viewOrigin,
} from "../../../fixture/view-server.ts"

afterEach(closeRunningView)

const PAGE_POLICY = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ")

function pageHtml(links: readonly string[], script: string): string {
  return [
    "<!doctype html>",
    '<html lang="ja">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">',
    "<title>tsukumo</title>",
    `<link rel="icon" type="image/svg+xml" href="${BRAND_MARK_URL}">`,
    ...links,
    "</head>",
    "<body>",
    `<script type="application/json" id="tsukumo-gear-preferences">${JSON.stringify(foldGearPreferences({}))}</script>`,
    '<div id="app"></div>',
    `<script type="module" src="${script}"></script>`,
    "</body>",
    "</html>",
    "",
  ].join("\n")
}

/** ブラウザが読むのと同じ読み方で、ページから塊を読む。 */
function seedOf(body: string): FoldedGearPreferences {
  return parseGearPreferenceSeed(
    /<script type="application\/json" id="tsukumo-gear-preferences">(.*?)<\/script>/.exec(
      body,
    )?.[1],
  )
}

describe("startViewServer", () => {
  it("ループバックにだけバインドし、layoutUrl は同じサーバの / を指す", async () => {
    const server = await startView()

    expect(viewOrigin(server).startsWith("http://127.0.0.1:")).toBe(true)
    expect(server.layoutUrl).toBe(`${viewOrigin(server)}/`)
    expect(server.layoutUrl).toBe(`http://127.0.0.1:${String(server.port)}/`)
  })

  it('/ が <div id="app"> と ui.js への script タグを持つページを返す', async () => {
    const server = await startView()

    const response = await fetch(server.layoutUrl)
    const body = await response.text()

    expect(response.status).toBe(200)
    expect(body).toBe(
      pageHtml(
        [
          '<link rel="stylesheet" href="/vendor/highlight-theme.min.css">',
          '<link rel="stylesheet" href="/assets/style.css">',
          '<link rel="modulepreload" href="/assets/markdown-renderer.js">',
          '<link rel="modulepreload" href="/assets/lib.js">',
        ],
        "/assets/ui.js",
      ),
    )
  })

  it("/ のページに、配るたびに読んだ歯車の設定を JSON の塊として焼く", async () => {
    let launchSkill = "next-task"
    const server = await startView(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      () => foldGearPreferences({ revealSpeed: "fast", launchSkill }),
    )

    const first = seedOf(await (await fetch(server.layoutUrl)).text())
    launchSkill = "plan-tasks"
    const second = seedOf(await (await fetch(server.layoutUrl)).text())

    expect(first.values.revealSpeed).toBe("fast")
    expect(first.values.launchSkill).toBe("next-task")
    expect(first.stored.revealSpeed).toBe(true)
    expect(first.stored.appearanceColor).toBe(false)
    expect(second.values.launchSkill).toBe("plan-tasks")
  })

  it("整えた色だけを <html> の style に焼き、整えていなければ style を付けない", async () => {
    const tinted = await startView(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      () => foldGearPreferences({ appearanceColor: { ground: "#203040", ink: "#f0f0f0" } }),
    )
    const plain = await startView()

    const tintedBody = await (await fetch(tinted.layoutUrl)).text()
    const plainBody = await (await fetch(plain.layoutUrl)).text()

    expect(tintedBody).toContain('<html lang="ja" style="--ground:#203040;--ink:#f0f0f0">')
    expect(plainBody).toContain('<html lang="ja">')
  })

  it("値に </script> を含んでも、塊はそこで切れない", async () => {
    const server = await startView(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      () => foldGearPreferences({ launchSkill: "</script><script>alert(1)</script>" }),
    )

    const body = await (await fetch(server.layoutUrl)).text()

    expect(body.match(/<\/script>/g)).toHaveLength(2)
    expect(seedOf(body).values.launchSkill).toBe("</script><script>alert(1)</script>")
  })

  it("/ の応答は、スクリプトを同じオリジンのファイルだけに絞る CSP を付ける", async () => {
    const server = await startView()

    const policy = (await fetch(server.layoutUrl)).headers.get("content-security-policy") ?? ""

    expect(policy).toBe(`${PAGE_POLICY}; script-src 'self'`)
  })

  it.each([
    ["ui.js", "text/javascript; charset=utf-8", TEST_UI_SCRIPT],
    ["style.css", "text/css; charset=utf-8", TEST_STYLE_SHEET],
    [TEST_CHUNK_NAME, "text/javascript; charset=utf-8", TEST_CHUNK],
  ])("/assets/%s が、起動時に組み立てた中身をその型で返す", async (name, contentType, content) => {
    const server = await startView()

    const response = await fetch(`${viewOrigin(server)}/assets/${name}`)

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe(contentType)
    expect(await response.text()).toBe(content)
  })

  it("成果物は no-cache と ETag で配り、同じ ETag の If-None-Match には 304、違えば 200 を返す", async () => {
    const server = await startView()
    const url = `${viewOrigin(server)}/assets/ui.js`

    const first = await fetch(url)
    const etag = first.headers.get("etag") ?? ""
    const same = await fetch(url, { headers: { "if-none-match": etag } })
    const other = await fetch(url, { headers: { "if-none-match": '"other"' } })

    expect(first.headers.get("cache-control")).toBe("no-cache")
    expect(etag).toBe(TEST_ETAG)
    expect(same.status).toBe(304)
    expect(await same.text()).toBe("")
    expect(other.status).toBe(200)
  })

  it("/assets/ の下で組み立てた名前の一覧に無いものは 404 を返す（ディスクを読みに行かない）", async () => {
    const server = await startView()
    const origin = viewOrigin(server)

    expect((await fetch(`${origin}/assets/other.js`)).status).toBe(404)
    expect((await fetch(`${origin}/assets/..%2Fpackage.json`)).status).toBe(404)
  })

  it("開発サーバを差し込んだときは、ページを開発サーバに通し、経路に無い要求をそちらへ回す", async () => {
    const server = await startViewServer(
      { kind: "port", port: 0 },
      {
        ui: () => ({
          kind: "dev",
          devServer: {
            entryScriptPath: "/main.tsx",
            transformPage: (_url, html) =>
              Promise.resolve(html.replace("</head>", "<!-- hmr -->\n</head>")),
            handle: (request, response, next) => {
              if (request.url !== "/main.tsx") {
                next()
                return
              }
              response.writeHead(200, { "content-type": "text/javascript" })
              response.end("/* 開発サーバの入口 */")
            },
            ownsUpgrade: () => false,
            close: () => Promise.resolve(),
          },
        }),
        serveCharacterAsset: noCharacterAsset,
        serveItemAsset: noItemAsset,
        findPromptImage: noPromptImage,
        findReportImage: noReportImage,
        findArchivedReportImage: noReportImage,
        sessions: { entries: () => [], find: () => undefined },
        sessionlessRpcRouter: createRpcRouter(EMPTY_RPC_PORTS),
        receiveResidentRequest: unusedResidentReceiver,
        token: TOKEN,
        onRuntimeError: () => {},
        readGearPreferences: () => foldGearPreferences({}),
      },
    )
    trackView(server)
    const origin = viewOrigin(server)

    const pageResponse = await fetch(server.layoutUrl)
    expect(pageResponse.headers.get("content-security-policy")).toBe(
      `${PAGE_POLICY}; script-src 'self' 'unsafe-inline'`,
    )
    expect(await pageResponse.text()).toBe(
      pageHtml(
        ['<link rel="stylesheet" href="/vendor/highlight-theme.min.css">'],
        "/main.tsx",
      ).replace("</head>", "<!-- hmr -->\n</head>"),
    )

    expect(await (await fetch(`${origin}/main.tsx`)).text()).toBe("/* 開発サーバの入口 */")
    expect((await fetch(`${origin}/assets/ui.js`)).status).toBe(404)
    expect((await fetch(`${origin}/unknown`)).status).toBe(404)
  })

  it("外部ライブラリを配る（allowlist に載っている名前だけ）", async () => {
    const server = await startView()
    const origin = viewOrigin(server)

    const theme = await fetch(`${origin}/vendor/highlight-theme.min.css`)
    expect(theme.status).toBe(200)
    expect(theme.headers.get("content-type")).toBe("text/css; charset=utf-8")
    expect(theme.headers.get("cache-control")).toBe("max-age=3600")

    const chart = await fetch(`${origin}/vendor/chart.umd.min.js`)
    expect(chart.status).toBe(200)
    expect(chart.headers.get("content-type")).toBe("text/javascript; charset=utf-8")
    expect((await chart.text()).length).toBeGreaterThan(1000)
  })

  it("allowlist に無い名前・上のディレクトリを指す名前は配らない", async () => {
    const server = await startView()
    const origin = viewOrigin(server)

    // allowlist に無い名前。
    expect((await fetch(`${origin}/vendor/other.js`)).status).toBe(404)
    // パスを組み立てないので、`..` を書いても外のファイルには届かない。
    expect((await fetch(`${origin}/vendor/../package.json`)).status).toBe(404)
    expect((await fetch(`${origin}/vendor/%2e%2e/package.json`)).status).toBe(404)
  })

  it("知らない経路には404を返す", async () => {
    const server = await startView()

    const response = await fetch(`${viewOrigin(server)}/balloon`)

    expect(response.status).toBe(404)
  })

  it("listen 後に error が起きても閉じない。stderr に1行書き、onRuntimeError にもそのまま渡して配信を続ける", async () => {
    const runtimeErrors: unknown[] = []
    const server = await startView(noCharacterAsset, noPromptImage, {}, noReportImage, (error) =>
      runtimeErrors.push(error),
    )
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true)
    const error = new Error("架空のエラー")

    try {
      server.httpServer.emit("error", error)

      expect(stderr).toHaveBeenCalledWith(expect.stringContaining("架空のエラー"))
      expect(runtimeErrors).toEqual([error])
      // プロセスは落ちず、配信も続く。
      expect((await fetch(server.layoutUrl)).status).toBe(200)
    } finally {
      stderr.mockRestore()
    }
  })
})
