// ハブの React のページの殻と、その CSP を検証する。

import { describe, expect, test } from "vitest"

import { buildHubShell, HUB_CONTENT_SECURITY_POLICY } from "../../../scripts/hub/hub-shell.ts"
import { hexColorSchema } from "../../../src/shared/session/gear-preference.ts"

function directives(policy: string): readonly (readonly string[])[] {
  return policy.split(";").map((directive) => directive.trim().split(/\s+/u))
}

describe("buildHubShell", () => {
  test("歯車の色の上書きと、差し色をハブの灰へ差し替える宣言を <html style> に焼く", () => {
    const html = buildHubShell({
      ground: hexColorSchema.parse("#203040"),
      ink: hexColorSchema.parse("#f0f0f0"),
    })

    expect(html).toContain(
      `<html lang="ja" style="--ground:#203040;--ink:#f0f0f0;--accent:var(--hub-accent)">`,
    )
  })

  test("上書きが無くても差し色の差し替えだけは焼く", () => {
    expect(buildHubShell({})).toContain(`<html lang="ja" style="--accent:var(--hub-accent)">`)
  })

  test("組み立て物の口から CSS と入口を読み、mount 先の器だけを持つ", () => {
    const html = buildHubShell({})

    expect(html).toContain(`<link rel="stylesheet" href="/room-grid/assets/hub.css">`)
    expect(html).toContain(`<script type="module" src="/room-grid/assets/hub.js"></script>`)
    expect(html).toContain(`<div id="hub"></div>`)
  })
})

describe("HUB_CONTENT_SECURITY_POLICY", () => {
  test("スクリプトは自分のオリジンだけで、部屋の iframe と顔の画像に 127.0.0.1 の任意のポートを許す", () => {
    const parsed = directives(HUB_CONTENT_SECURITY_POLICY)

    expect(parsed).toContainEqual(["script-src", "'self'"])
    expect(parsed).toContainEqual(["frame-src", "http://127.0.0.1:*"])
    expect(parsed.filter(([name]) => name === "img-src")).toEqual([
      ["img-src", "'self'", "data:", "http://127.0.0.1:*"],
    ])
  })
})
