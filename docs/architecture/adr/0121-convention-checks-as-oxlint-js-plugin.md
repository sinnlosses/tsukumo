# 1ファイルの構文で決まる規約テストは oxlint の JS プラグインへ移し、規約ごとに規則を1つ置く（2026-12-09）

ステータス: 採用

**`test/architecture/` の規約テストのうち、1ファイルの構文木か字面だけで決まる形は、`pnpm run lint`（oxlint）の規則へ移す。組み込み規則で表せない形は `jsPlugins` の独自の規則にし、規約1つにつき規則ファイル1つを `scripts/lint/lib/` に置き、入口 `scripts/lint/tsukumo-lint-plugin.ts` の登録表に1行で載せる。規則の見本は `oxlint/plugins-dev` の `RuleTester` を vitest で回すテストに置く。縄張りは `.oxlintrc.json` の override の `files`・`excludeFiles`、例外はその場の disable と理由で表し、使われなくなった disable は `--report-unused-disable-directives` で落とす。`oxlint` は完全一致の版で固定する。最初の1本として `floating-then` を移した。**

件数の台帳を持つ検査（ADR 0116）、ファイル構造やファイルをまたぐ検査、CSS の検査は移さない。計測の基準は作業ツリーの HEAD fa9ebccc4（2026-12-09）、oxlint 1.94.0、Node v26.10.0。

## 課題

`test/architecture/` の規約テストの多くは、1ファイルの中で決まる形を、テストの中で全ソースを読んで検査している。`floating-then.test.ts` の `voidThenLines` は、`void <式>.then(<引数1つ>)` を `scripts/dev/lib/ast-node.ts` の `Reflect` の読みで拾い、違反を `<パス>:<行>` の配列の不一致として出していた。

- 違反の位置は it の失敗の差分でしか出ず、エディタの診断にも出ない
- 例外は許可表に置き、「許可表はいまも当たる」の it を別に書いて鮮度を見ている
- 検査ごとに構文木の型の無い読みの補助を持つ

oxlint 1.94 は組み込みに `no-restricted-syntax` を持たない。独自の規則を書く口は `jsPlugins`（ESLint 互換の JS プラグイン。alpha で semver の外）だけ。

## 前提の検証

作業ツリーの外の使い捨てのディレクトリ（作業ツリーの `node_modules` を参照）に、入口・規則2つ・設定・見本のファイルを置いて確かめた。打ったのは `node_modules/.bin/oxlint`（1.94.0）と `node_modules/.bin/vitest`（5.1.1）。

| 前提                                                                                        | 打ったコマンド                                                                                                                                                        | 結果                                                                                                                                      |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| TS の入口（`export default { meta, rules }`）を Node 26 が読み、`--type-aware` と同時に動く | `oxlint --type-aware src --report-unused-disable-directives --deny-warnings`（`jsPlugins: ["./plugin.ts"]`）                                                          | JS の規則と `typescript/no-floating-promises` が同じ実行で報告され、exit 1                                                                |
| `// oxlint-disable-next-line <規則> -- <理由>` が効く                                       | 同上                                                                                                                                                                  | 抑えた行は報告されず、未使用にも数えられない                                                                                              |
| `RuleTester` を vitest の中で回せる                                                         | `vitest run`（`globals: false`。`RuleTester.describe = describe`・`RuleTester.it = it`）                                                                              | 7件通過（拾う3・拾わない4）。設計段で期待を逆にした2件は「Should have no errors but had 1」「Should have 1 error but had 0」で落ちた      |
| `no-restricted-imports` の `importNames: ["default"]`                                       | `oxlint --type-aware src`                                                                                                                                             | default の import と名前空間の import を落とし、名前つきの import を通す                                                                  |
| `no-restricted-globals` は同名のローカル束縛を拾わない                                      | 同上                                                                                                                                                                  | 引数の `fetch` の呼び出しは拾わず、グローバルの `fetch` を拾う                                                                            |
| (a) 入口のパスを壊すと lint が落ちる                                                        | `oxlint --type-aware -c <入口を missing-plugin.ts にした写し> src`                                                                                                    | `Failed to load JS plugin: ./missing-plugin.ts` で exit 1                                                                                 |
| (a) 設定が名指す規則を登録表から外すと lint が落ちる                                        | `oxlint --type-aware -c <規則を1つ外した入口を読む写し> src`                                                                                                          | `Rule 'floating-then' not found in plugin 'proto'` で exit 1                                                                              |
| (b) `excludeFiles` で規則が外れ、別のブロックが別の規則を置いても先の規則が残る             | `oxlint --type-aware src`（`src/**` に規則 A と `excludeFiles`、`src/sub/**` に規則 B）                                                                               | `excludeFiles` のファイルは規則 A の報告なし。`src/sub/` のファイルは規則 A と B の両方を報告                                             |
| (b) `excludeFiles` の鮮度                                                                   | 無いパスを `excludeFiles` に足した写しで同上                                                                                                                          | 何も報告しない。`excludeFiles` に置いた例外の鮮度は lint が拾わない                                                                       |
| (b) ファイルの先頭の `/* oxlint-disable <規則> -- <理由> */`                                | `oxlint --type-aware src --report-unused-disable-directives --deny-warnings`                                                                                          | 該当のあるファイルでは抑え、該当の無いファイルでは `Unused oxlint-disable directive` の警告で exit 1                                      |
| (c) 今の木の未使用の disable                                                                | `oxlint --type-aware src test scripts vite.config.ts --ignore-pattern src/browser/components/ui/theme-root/built/ --deny-warnings --report-unused-disable-directives` | 2件で exit 1。`session-outline.tsx:53` の `eslint-disable`、`map-box-mark.test.tsx:94` の `oxlint-disable`。どちらも有効でない `jsx-a11y` |

`voidThenLines` と同じ読みの規則を `src`・`test`・`scripts` に掛けた該当は、src 0・test 1（`test/scripts/runtime/lib/delay.test.ts:15`）・scripts 2（`scripts/hub/` の `spawn-children.ts` の87行目・`scripts/dev/lib/` の `e2e-exclusion-directory.ts` の69行目）。今の規約テストの縄張りは src。

## 決めたこと

### データの形

規約1つは、規則ファイル1つ・入口の登録表の1行・`.oxlintrc.json` の縄張りの1行・規則のテスト1本の組。

| ファイル                                 | 中身                                                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/lint/tsukumo-lint-plugin.ts`    | 入口。`export default { meta: { name: "tsukumo" }, rules: { <規則名>: <規則> } }`。設定のキーは `tsukumo/<規則名>`              |
| `scripts/lint/lib/lint-rule.ts`          | `LintRule`。oxlint 1.94 は `Rule` 型を export しないので、`RuleTester.run` の引数の型から導く。alpha の API の型の面はこの1か所 |
| `scripts/lint/lib/<規則名>.ts`           | 規則。`satisfies LintRule` で型を当て、oxlint が渡す型つきの ESTree のノードで判定する                                          |
| `test/fixture/lint-rule-tester.ts`       | `RuleTester` に vitest の `describe`・`it` を差し込んで見本を回す1か所（vitest は `globals: false`）                            |
| `test/scripts/lint/lib/<規則名>.test.ts` | 拾う形（`invalid`。行番号は `line`）と拾わない形（`valid`）の見本                                                               |
| `.oxlintrc.json`                         | 最上位の `jsPlugins` に入口。規則は縄張りの override に `"tsukumo/<規則名>": "error"` を1行                                     |

| 事実                                          | 持ち主                                                                              |
| --------------------------------------------- | ----------------------------------------------------------------------------------- |
| 拾う形の判定                                  | 規則のファイル                                                                      |
| 規則が掛かる縄張り                            | `.oxlintrc.json` の override の `files`・`excludeFiles`。1規則を1ブロックにだけ置く |
| 縄張りの中の例外                              | 例外の箇所の disable と理由                                                         |
| 例外の鮮度                                    | `--report-unused-disable-directives`（`--deny-warnings` で落ちる）                  |
| 規則名と規則の対応                            | 入口の登録表                                                                        |
| 拾う形・拾わない形の見本                      | 規則のテスト                                                                        |
| 規則が読む表（`src/` に正典のある名前の一覧） | `src/` の TS の定数。規則が import し、設定の options に写さない                    |

### 論点 1: `jsPlugins` を採るか、版の固定と壊れたときの検知

**採る。`package.json` の `oxlint` を完全一致の `1.94.0` に固定する。** alpha の破れは版を上げるコミットの中に閉じる。

版を上げて規則が壊れたときは、次の3つで気づく。

- 規則のテストは入れた版の `oxlint/plugins-dev` で回る。構文木の形や API が変わって拾わなくなれば `invalid` の見本が落ちる
- 入口を読めないときと、設定が名指す規則が登録表に無いときは、lint が exit 1 で落ちる（前提の検証の (a)）。規則が黙って消えることはない
- 版を上げる差分では、違反を1件足した写しで `pnpm run lint` が落ちることを確かめる

`oxlint-tsgolint` は `--type-aware` の型の読みの側で、独自の規則の API に関わらないので、今の範囲指定のままにする。

### 論点 2: 規則の置き場・名前・書き方

**置き場は `scripts/lint/`。入口は直下、規則と型は `lib/`。** `docs/architecture/directory.md`「`scripts/` の配置」の単位で、入口は `.oxlintrc.json` が起こすファイル、`lib/` は `lint/` だけが読む部品。テストは `test/` の鏡の位置（`test/scripts/lint/lib/`）。

- 規則名は元の規約テストのファイル名（1対1のとき）。1本の規約テストから複数の規則を移すときは、判定ごとに名を分ける
- TS で書く。`scripts/dev/lib/ast-node.ts` の型の無い読みは使わず、oxlint の型つきのノードで判定する。`satisfies LintRule` で `context` と visitor の `node` に型が付くことを tsc で確かめた。`Rule` を直に import すると TS2459
- fix を持つ規則は `meta.fixable: "code"` を宣言し、意味を変えない範囲だけを直す（直せない形は fix なしで落とす）。`pnpm run format` が oxlint の `--fix` を当てる
- 規則が読む表は `src/` の TS の定数を import する。Node が型を剥がして読めるファイル（`erasableSyntaxOnly` の範囲で、CSS などを読まない）に限る

### 論点 3: 規則の見本のテスト

**`RuleTester` を vitest の中で回す。** 差し込みは `test/fixture/lint-rule-tester.ts` の1か所。前提の検証で7件が通り、期待を逆にした見本は落ちた。一時ファイルに `oxlint` を打つ形は採らない（下の「採らなかった案」）。

規則のテストは単体テストの `node` の project で走る（規約テストの `convention` の project ではない）。

- 見本は TS として読む（`parserOptions.lang: "ts"` を差し込みの1か所で渡す）。`RuleTester` の既定は JS で、型注釈や JSX の見本は `Parsing failed` で落ちた。JSX を含む見本は、その見本の `filename` を `.tsx` にする（試作で確認）
- 縄張りは設定が持つので、規則はふつうファイルのパスを見ない。ファイル名が判定の一部になる規約（部品の入口など）だけ `context.filename` を読み、見本に `filename` を渡す

### 論点 4: 例外の表し方と鮮度

**縄張り（規約がそもそも掛からない範囲）は override の `files`・`excludeFiles`、縄張りの中の例外はその箇所の disable と理由で表す。** 使われなくなった disable は `lint`・`lint:fix` に足した `--report-unused-disable-directives` が警告し、`--deny-warnings` で落ちる。

- 行の例外は `// oxlint-disable-next-line tsukumo/<規則名> -- <理由>`
- ファイル全体の例外は、ファイルの先頭の `/* oxlint-disable tsukumo/<規則名> -- <理由> */`。JS の規則は規約ごとに名が分かれるので、ファイル単位でも外れるのはその規約だけ
- `excludeFiles` に例外を置かない。無いパスや該当の無くなったファイルを lint が拾わない（前提の検証の (b)）
- これが今の規約テストの「例外の一覧はいまも当たる」の it の代わりになる。移したら、その it も消す
- 今の木の未使用の disable 2件（`jsx-a11y` の規則は有効でない）は、フラグを足すのと同じ変更で消した

### 論点 5: `.oxlintrc.json` の大きさと override の写し

**JS の規則は規約ごとに名が分かれるので、override の写しは出ない。** 許可ファイルを規則の options に持たせない。`oxlint.config.ts`（experimental）には移さない。

- `.oxlintrc.json` は移す前が 19,926 バイト、`jsPlugins` と `floating-then` の1行を足して 20,026 バイト。`.oxlintrc.json` は `pnpm run token-limit` の検査から外し、大きさの上限を設けない。JS の規則1本の増分は縄張りの1行（40 バイト前後）
- 組み込み規則（`no-restricted-*`）は、override が規則を丸ごと置き換えるので、縄張りを分けると基のブロックの項目の写しが要る。許可ファイルごとの写しは作らず、許可は行の disable と理由で表す。ファイルの先頭の disable は、同じ規則に載るほかの禁止（`Date`・`fetch` など）も外すので、組み込み規則には使わない
- 写しのある組み込み規則に項目を足すときは、写しの全ブロックに足す
- `.oxlintrc.json` に大きさの上限は設けない。組み込み規則の縄張りの写しが増えるときは、JS の規則1本に替える案を先に測る

### 論点 6: `pnpm run lint` の所要時間の増分の上限

**3回の中央値の増分は、この ADR の1本で +0.5 秒、移行の全体で +1.0 秒まで。** 基準は移す前の中央値 5,736 ms（下の「lint の所要時間」）。超えたら後続の移行を止め、この ADR を見直す。

## 移す・残すの一覧

移すかどうかは、1ファイルの構文木か字面だけで判定が閉じるかで決めた。残すものは、件数の台帳（ADR 0116）を持つ検査、ディレクトリやファイルをまたいで読む検査、CSS を読む検査。

| 規約テスト              | 移す先              | 移すもの                                                                        | 残すもの・理由                                                                                                                |
| ----------------------- | ------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `floating-then`         | JS の規則           | 全部（この ADR で移した）                                                       | —                                                                                                                             |
| `procedure-failure`     | JS の規則           | 全部                                                                            | —                                                                                                                             |
| `swallowed-catch`       | JS の規則           | 全部                                                                            | —                                                                                                                             |
| `smooth-scroll`         | JS の規則           | 全部                                                                            | —                                                                                                                             |
| `jsx-null-branch`       | JS の規則           | 全部                                                                            | —                                                                                                                             |
| `clock`                 | JS の規則           | 全部（描画中の時計の読み・`local-time.ts` の `Temporal.Now`）                   | —                                                                                                                             |
| `function-order`        | JS の規則           | 全部                                                                            | —                                                                                                                             |
| `layer`                 | 組み込み・JS の規則 | 「shared の制約」（組み込み）・「経路名のリテラル」（JS）                       | 「import の拾い方」。補助の見本                                                                                               |
| `test-suite`            | JS の規則           | 「テストの report イベント」                                                    | 「テストが起こす外部コマンド」。CI の一覧と照らす                                                                             |
| `container-presenter`   | JS の規則           | presenter のフックの呼び出し・`hooks/` のフックの公開                           | 「隣に `<名前>.tsx` がある」。ディレクトリを読む                                                                              |
| `browser-box`           | JS の規則           | 部品の入口からの再エクスポート                                                  | ほかの3つ。ディレクトリと読み手をまたぐ                                                                                       |
| `type-shape`            | JS の規則           | 定数の Record の型注釈・プロパティと引数の `\| undefined`                       | 合計の上限。件数の台帳                                                                                                        |
| `comment`               | JS の規則           | 指し方・強調・呼ぶ側・JSDoc の書き出し・`{@link}` の指す先                      | 日付。`*.css` のコメントも読む                                                                                                |
| `local-storage`         | 組み込み規則        | 全部                                                                            | —                                                                                                                             |
| `browser-domain-global` | 組み込み規則        | 全部                                                                            | —                                                                                                                             |
| `outside-world`         | 組み込み規則        | `node:child_process` の名前空間・default の取り込み・`writeFileSync` の取り込み | 子プロセスの箇所・外部コマンドの一覧・ネットワークの口・保存先・`process` の import。許可の表を正典に持つか、ファイルをまたぐ |

ほかの規約テストは、何も移さずに残す。

- 件数の台帳を持つ: `brand-schema`・`safe-parse-unknown`・`class-assertion`・`own-module-mock`・`test-isolation`
- CSS を読む（stylelint の採否は別に測った）: `css-module-class`・`design-token`・`design-token-margin`・`design-token-raw-scale`・
  `design-token-reference`・`font-size`・`keyframe`・`media-query`・`report-color`・`report-visual-declaration`・`style`
- ディレクトリ・ファイルの一覧・ファイルをまたぐ表・同梱の SDK の本文・文書を読む: `browser-depth`・`claude-rule`・`dependency-rule`・
  `drawn-mark-name`・`e2e-scenario-list`・`file-name`・`glossary`・`invisible-character`・`pending-reader-table`・`script-placement`・
  `sdk-hook-input-field`・`sdk-internal-string`・`sdk-setting-key`・`server-feature`・`shared-feature`・`source-file`・`test-location`・
  `test-only-export`・`tsconfig-include`・`unused-export`・`wiring-context`

移すときの手順は、どの規約でも同じ。

1. 今の木で同じ読みの該当を数える。縄張りの中の該当は直すか、例外の disable と理由を付ける
2. 規則ファイル・登録表の1行・縄張りの1行・規則のテストを足す。元の it の見本は全部、規則のテストへ移す
3. 元の it と、それだけが使う定数・補助・許可表を消す。消したパスや見出しを指す文書を直す
4. 違反を1件足した写しで `pnpm run lint` が落ちることと、規則の判定を1か所壊すと規則のテストが落ちることを確かめる

## 移した1本の確かめ

作業ツリーの外に木の写し（`node_modules` は参照）を作り、`pnpm run lint` の先頭の段の oxlint を同じ引数で打った。

- `src/shared/` に `void p.then(f)` を1件足した写しは、`tsukumo(floating-then)` の1件で exit 1。足したファイルを消すと exit 0
- 写しの規則の判定を1か所（引数の数の `1` を `2`）に壊すと、規則のテスト7件のうち4件（拾う3・拾わない1）が落ちた

## lint の所要時間

`pnpm run lint` 全体（oxlint・dependency-cruiser・テーマの生成物の検査）を、出力を捨てて3回打った。

| 時点                                    | 3回（ms）           | 中央値（ms） |
| --------------------------------------- | ------------------- | ------------ |
| 移す前（HEAD fa9ebccc4）                | 5,865・5,583・5,736 | 5,736        |
| 移したあと（`floating-then` の規則1本） | 5,810・5,631・5,744 | 5,744        |

中央値の差は +8 ms で、論点 6 の上限（+0.5 秒）の内。同じ組の中の振れ幅（移す前 282 ms・移したあと 179 ms）より小さく、増分は計測の揺れと区別できない。打った時の load average は 3.1〜5.8 で、同じ機械でほかの作業が動いていた。設計段に oxlint だけを3回ずつ打った概算（+160 ms、回ごとの振れ 151〜236 ms）も同じ大きさ。

## 採らなかった案

| 案                                                         | 採らない理由                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 汎用の規則1つ（`tsukumo/restricted-syntax`）とセレクタの表 | セレクタで書けるのは字面の数本（`floating-then`・`smooth-scroll`・経路名など）だけで、関数の並び・コメント・時計・Record の型注釈には規約ごとの規則が要り、書き方が2つになる。1規則に全セレクタが乗るので、例外のファイルごとに残りのセレクタの写しが要る（今の `no-restricted-imports` と同じ問題）。セレクタと message が設定に載り、大きさの上限へ近づく。テストが設定を読むか写すことになり、見本の持ち主が2つになる |
| `oxlint.config.ts`（experimental）へ移す                   | 規約ごとの規則なら写しは増えない。experimental の面を増やす理由が無い                                                                                                                                                                                                                                                                                                                                                    |
| 規則のテストを、一時ファイルに `oxlint` を打つ形にする     | `RuleTester` が vitest で回るので要らない。子プロセスを起こす分だけ遅く、見本がファイルとして散る                                                                                                                                                                                                                                                                                                                        |
| 例外を `excludeFiles` に置く                               | 無くなった例外を lint が拾わない（前提の検証の (b)）。今の「例外の一覧はいまも当たる」の it の代わりにならない                                                                                                                                                                                                                                                                                                           |
| 許可ファイルを規則の options に持たせる                    | 設定と規則のテストの両方が許可の表を持つことになる。縄張りは `files`・`excludeFiles`、表は `src/` の TS から読む                                                                                                                                                                                                                                                                                                         |
| `scripts/dev/lib/ast-node.ts` の補助を規則でも使う         | oxlint が型つきのノードを渡すので、型の無い読みに戻す理由が無い                                                                                                                                                                                                                                                                                                                                                          |
| `floating-then` の縄張りを `test`・`scripts` へ広げる      | 同じ読みで test 1件・scripts 2件があり、直すか例外を足すことになる。今の規約テストの範囲（src）のまま移した                                                                                                                                                                                                                                                                                                              |

## 残る課題と再検討の条件

- `jsPlugins` は alpha。版を上げたときに規則のテストか lint が落ちたら、版上げのコミットの中で規則を直す。直せない破れが出たら、この ADR を見直す
- `pnpm run lint` の増分が論点 6 の上限を超えたら、後続の移行を止める
- 組み込み規則の縄張りの写しが増えて `.oxlintrc.json` が読みにくくなったら、論点 5 の見直しをする
- 組み込み規則へ移す検査で、縄張りを分けるブロックの写しが要るときは、その写しの大きさを移す変更の中で測る

## この ADR が改めるもの

| 文書・コード                                                  | 改め方 | 何を                                                                              |
| ------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------- |
| `scripts/lint/`                                               | 追加   | 入口・`LintRule`・`floating-then` の規則                                          |
| `test/fixture/lint-rule-tester.ts`                            | 追加   | `RuleTester` への vitest の差し込み                                               |
| `test/scripts/lint/lib/floating-then.test.ts`                 | 追加   | 元の規約テストの見本（拾う3・拾わない4）                                          |
| `test/architecture/` の `floating-then.test.ts`               | 削除   | 規則と規則のテストへ移した                                                        |
| `.oxlintrc.json`                                              | 追記   | `jsPlugins` と、`src/**` のブロックの `tsukumo/floating-then`                     |
| `package.json`・`pnpm-lock.yaml`                              | 変更   | `oxlint` を完全一致に、`lint`・`lint:fix` に `--report-unused-disable-directives` |
| `test/architecture/export-use.ts`・`test-only-export.test.ts` | 追記   | `.oxlintrc.json` の `jsPlugins` を、入口の `default` の読み手に数える             |
| 未使用の disable の2ファイル                                  | 削除   | 有効でない `jsx-a11y` の disable                                                  |
| `docs/architecture/directory.md`                              | 追記   | `scripts/` の用途に `lint`、入口を起こす設定に `.oxlintrc.json`                   |
| `docs/coding-standards/choice-criterion.md`                   | 追記   | 仕組みの実例に lint の独自の規則の置き場                                          |
