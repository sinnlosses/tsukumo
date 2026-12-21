// ハブのページの組み立て物を起動時に読んだ結果から、待ち受けに進むか終わるかを決める関数を検証する。

import { describe, expect, test } from "vitest"

import { hubPageBundleStart } from "../../../scripts/hub/hub-page-bundle.ts"
import type { UiBundle } from "../../../src/server/view-server/adapter/build/bundle.ts"

const BUNDLE = {
  uiScript: Buffer.from("架空の入口"),
  styleSheet: Buffer.from("架空の CSS"),
  chunks: new Map(),
  etag: `"架空"`,
} satisfies UiBundle

describe("hubPageBundleStart", () => {
  test("組み立て物が無ければ、pnpm run build を促す理由を添えて終了コード 1 で終わる", () => {
    const start = hubPageBundleStart({
      kind: "missing",
      reason: "/架空/dist/hub にスクリプトと CSS の対が無い（pnpm run build で作る）",
    })

    expect(start.kind).toBe("exit")
    expect(start.kind === "exit" ? start.code : 0).toBe(1)
    expect(start.kind === "exit" ? start.reason : "").toContain("pnpm run build")
  })

  test("古ければ、pnpm run build を促す知らせを添えて組み立て物で続ける", () => {
    const start = hubPageBundleStart({ kind: "ok", bundle: BUNDLE, outdated: true })

    expect(start.kind === "ready" ? start.bundle : undefined).toBe(BUNDLE)
    expect(start.kind === "ready" ? start.notice : undefined).toContain("pnpm run build")
  })

  test("いまのソースから組み立てたものなら、知らせを持たずに続ける", () => {
    expect(hubPageBundleStart({ kind: "ok", bundle: BUNDLE, outdated: false })).toEqual({
      kind: "ready",
      bundle: BUNDLE,
    })
  })
})
