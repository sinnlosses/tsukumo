// ブラウザ側（`src/browser/`）を組み立てる設定。
// 組み立てを起こす関数は `bundleWithVite` だけで、
// 入口の置き場（root）と出し先（outDir）は起こす側が CLI の引数で渡す。
// 対象（部屋・ハブ）は mode で選び、入口と出す名前を `UI_TARGETS` から引く。
//
// 出す名前は入口の `script` と `style`、`import()` で分けたチャンクの `[name].js` に固定する（ハッシュを付けない）。
// 入口の名前はサーバが配る URL（部屋は `/assets/ui.js`）と同じにする。
// チャンクは入口を `./<script>` で import するので、名前が食い違うと入口を別のモジュールとして読み、React が2つ動く。
//
// React Compiler（`oxc-transform-react`）を通し、最適化を諦める部品があれば組み立てを落とす。
// 既定の `panicThreshold` では諦めた部品を黙って素通しし、診断も返さない。
// Vitest の実行には掛からない（`compiler` はブラウザ向けの環境にだけ効く）。
import { parse } from "node:path"

import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

import { UI_TARGETS, uiTargetOfMode } from "./src/server/view-server/adapter/build/ui-target.ts"

export default defineConfig(({ mode }) => {
  const target = UI_TARGETS[uiTargetOfMode(mode)]
  return {
    plugins: [react({ compiler: { panicThreshold: "all_errors" } })],
    publicDir: false,
    logLevel: "warn",
    // 型だけを取り出す import（`import { type Element } from "hast"`）を、読み込みごと消す。
    // tsconfig の `verbatimModuleSyntax` のままだと `import "hast"` が残り、
    // 型しか持たないパッケージを解決できずに組み立てが止まる。
    oxc: { typescript: { onlyRemoveTypeImports: false } },
    // 開発サーバが依存を先に束ねる前の走査は、上の `oxc` を読まずに自分の変換を使う。
    // 同じ指定が無いと `hast` を依存として探し、走査ごと諦める。
    optimizeDeps: {
      rolldownOptions: { transform: { typescript: { onlyRemoveTypeImports: false } } },
    },
    build: {
      emptyOutDir: true,
      modulePreload: false, // 先読みはページ側（view-response.ts の PRELOADED_CHUNK_NAMES）で書く
      // lightningcss の minify は `::picker(select):popover-open`（customizable select）を解せず落ちる。
      cssMinify: false,
      cssCodeSplit: false,
      reportCompressedSize: false,
      rolldownOptions: {
        input: target.entry,
        output: {
          entryFileNames: target.script,
          chunkFileNames: "[name].js",
          assetFileNames: `${parse(target.style).name}[extname]`,
        },
      },
    },
  }
})
