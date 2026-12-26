// 起動中のサイドカーが配っている、3領域をまとめたレイアウトページを、設定で選んだホスト（`TSUKUMO_HOST`。起動と同じ選び方）に開く。
//
// `pnpm run start` は起動時に自分でこのページのタブを開く（`run`）ので、
// 通常はこの道具を使う必要が無い。 使うのは、サイドカーは動かしたままタブだけ閉じてしまい、
// 再起動せずに開き直したいときだけ。サイドカー本体からは呼ばれない一度きりの道具なので
// scripts/ に置く。
//
// 使い方: node scripts/capture/open-view.ts http://127.0.0.1:7327
//   （URL は `pnpm run start` が起動時に表示するもの）
//
// 開くのはまとめたページ（LAYOUT_PATH、`/`）1つだけ。 3つのビューは1枚の HTML に
// まとめてあるので、ブラウザタブも1つで足りる（`docs/architecture/adr/0018-single-page-view.md`）。
// 個別のビュー（`/main` `/character` `/sidebar`）のページはもう無い。

import process from "node:process"

import { readConfig } from "../../src/server/core/config.ts"
import { LAYOUT_PATH } from "../../src/server/view-server/adapter/server.ts"
import { createHost } from "../../src/wiring/host.ts"

const baseUrl = process.argv[2]
if (baseUrl === undefined) {
  process.stderr.write("使い方: node scripts/capture/open-view.ts <サイドカーが表示したURL>\n")
  process.exit(2)
}

const config = readConfig(process.env)
const host = createHost(config.host, config.cmuxWorkspaceId)
const layoutUrl = new URL(LAYOUT_PATH, baseUrl).toString()
const result = await host.showView(layoutUrl)

process.stdout.write(
  result.kind === "ok"
    ? `開いた: ${layoutUrl}\n`
    : `開けなかった: ${layoutUrl} — ${result.reason}\n`,
)
