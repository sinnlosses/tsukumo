// ハブの React のページの殻（データを持たない HTML）と、殻の応答の CSP。外の世界に触らない。
// 表示の形は殻を開いたページが snapshot の口で読むので、殻には部屋の起動トークンもハブの鍵も載せない。

import { HUB_PAGE_TITLE } from "../../src/browser/components/page/hub/domain/hub-page.ts"
import { HUB_ASSET_PATH_PREFIX } from "../../src/browser/components/page/hub/domain/hub-route.ts"
import { UI_TARGETS } from "../../src/server/view-server/adapter/build/ui-target.ts"
import {
  appearanceColorDeclarations,
  buildContentSecurityPolicy,
  PAGE_POLICY_DIRECTIVES,
} from "../../src/server/view-server/adapter/view-response.ts"
import type { AppearanceColorOverride } from "../../src/shared/session/gear-preference.ts"

/** 部屋（tsukumo のビューサーバ）のオリジン。ポートは部屋ごとに違う。 */
const ROOM_ORIGINS = "http://127.0.0.1:*"

/** 本体のページの並びに、部屋の iframe（`frame-src`）と部屋が渡す顔の画像（`img-src`）の出所を足す。 */
export const HUB_CONTENT_SECURITY_POLICY = buildContentSecurityPolicy({
  ...PAGE_POLICY_DIRECTIVES,
  "img-src": [...PAGE_POLICY_DIRECTIVES["img-src"], ROOM_ORIGINS],
  "frame-src": [ROOM_ORIGINS],
  "script-src": ["'self'"],
})

/**
 * 殻の HTML。`<html style>` に歯車の色の上書きと、差し色 `--accent` をハブの灰 `--hub-accent` へ差し替える宣言を焼く。
 * `:root` の規則より強いインラインの宣言なので、`:root` で `--accent` から組む導出と Astryx の差し色も、最初の描画から灰になる。
 */
export function buildHubShell(appearanceColor: AppearanceColorOverride): string {
  const style = [...appearanceColorDeclarations(appearanceColor), "--accent:var(--hub-accent)"]
  return `<!doctype html>
<html lang="ja" style="${style.join(";")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${HUB_PAGE_TITLE}</title>
<link rel="stylesheet" href="${HUB_ASSET_PATH_PREFIX}${UI_TARGETS.hub.style}">
</head>
<body>
<div id="hub"></div>
<script type="module" src="${HUB_ASSET_PATH_PREFIX}${UI_TARGETS.hub.script}"></script>
</body>
</html>
`
}
