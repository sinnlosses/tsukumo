// ブラウザ側（`src/browser/`）を組み立てる設定。
// 組み立てを起こす関数は `bundleWithVite` だけで、
// 入口の置き場（root）と出し先（outDir）は起こす側が CLI の引数で渡す。
// 入口と出す名前は `UI_TARGET` から引く。
//
// 出す名前は入口の `script` と `style`、`import()` で分けたチャンクの `[name].js` に固定する（ハッシュを付けない）。
// 入口の名前はサーバが配る URL（`/assets/ui.js`）と同じにする。
// チャンクは入口を `./<script>` で import するので、名前が食い違うと入口を別のモジュールとして読み、React が2つ動く。
//
// React Compiler（`oxc-transform-react`）を通し、最適化を諦める部品があれば組み立てを落とす。
// 既定の `panicThreshold` では諦めた部品を黙って素通しし、診断も返さない。
// Vitest の実行には掛からない（`compiler` はブラウザ向けの環境にだけ効く）。
import { parse } from "node:path"

import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

import { stripCssComment } from "./scripts/dev/lib/strip-css-comment.ts"
import { UI_TARGET } from "./src/server/view-server/adapter/build/ui-target.ts"

/** 出力の CSS からコメントを落とす。`pnpm run build` と起こし直しの成果物をそろえるため、設定の側に置く。 */
const stripCssCommentPlugin = {
  name: "tsukumo:strip-css-comment",
  apply: "build",
  enforce: "post",
  generateBundle: {
    order: "post", // Vite が CSS を出力に足したあとで読む
    handler(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === "asset" && output.fileName.endsWith(".css")) {
          output.source = stripCssComment(
            typeof output.source === "string"
              ? output.source
              : Buffer.from(output.source).toString("utf8"),
          )
        }
      }
    },
  },
} satisfies Plugin

export default defineConfig({
  plugins: [react({ compiler: { panicThreshold: "all_errors" } }), stripCssCommentPlugin],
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
      input: UI_TARGET.entry,
      output: {
        entryFileNames: UI_TARGET.script,
        chunkFileNames: "[name].js",
        assetFileNames: `${parse(UI_TARGET.style).name}[extname]`,
      },
    },
  },
})
