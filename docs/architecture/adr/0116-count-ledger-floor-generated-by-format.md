# 規約テストの件数の台帳は台帳ごとの基底値1つを `format` が下げ、上方修正は登録簿の理由行で足す（2026-12-07）

ステータス: 採用

**規約テストの件数の台帳は、台帳ごとに基底値の整数1つを生成物のファイルに持ち、`pnpm run format` が実数まで下げる。増える向きには生成しない。上方修正は、台帳の登録簿に理由つきの行 `{ count, reason }` を人が追加する形に限り、上限は基底値と理由行の件数の和にする。規約テストの門は片側（実数 ≤ 上限）にし、台帳ファイルと生成の結果の一致は、文書の表の生成器の登録簿の鮮度テストが検査する。計測関数と入力の表は `scripts/shared/` へ移し、生成器と規約テストが同じものを読む。移行は `raw-scale` と `margin` の2本から始め、効果を14日確認してから、残りを範囲の合計の台帳へ移す。**

台帳が減る向きにだけ動く方向（ADR 0041・ADR 0080）は変更しない。変更するのは、減少・部品の移動・改名への追随を人の編集から `format` の生成に替えることと、上方修正を理由つきの行に限定することの2つ。ADR 0041 の論点 6 の「ファイルごとの件数で除外の一覧」と ADR 0080 の論点 5 の「ファイルごとの上限の表」は、範囲の合計1つの台帳へ置き換える（移行の段 5・6）。計測の基準は作業ツリーの HEAD 190026b15（2026-12-07）。

## 課題

`test/architecture/` の件数の台帳は、実数との一致を要求する手動管理の数字で、機能のコミットに追随の編集を強制している（リポジトリ全体の監査、2026-12-06、HEAD 85c5ac6f2）。

| 観測                       | 数値                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 直近28日の更新             | 959 コミットのうち、台帳9本のいずれかを変更したコミットが 101。`test/architecture` を変更した 133 コミットの 76%。上限の妥当性を判断した変更は確認できない                                                                                                                                                                                                                                                                         |
| 台帳ごとの更新回数（28日） | `design-token-raw-scale.test.ts` の `RAW_SCALE_REFERENCE_LIMIT` 74・`design-token-margin.test.ts` の `MARGIN_DECLARATION_LIMIT` 46・`class-assertion.test.ts` の `ALLOWED_COUNTS` 25・`type-shape.test.ts` の `UNDEFINED_UNION_CEILING` 23・`design-token.test.ts` の `EXCLUDED_DECLARATION_COUNTS` 11・`report-visual-declaration.test.ts` 5・`safe-parse-unknown.test.ts` 1・`brand-schema.test.ts` 0・`browser-depth.test.ts` 0 |
| 差分の種類                 | 減少への追随・ファイルの分割と改名への追随・増加への追随の3つだけ。増加は機械が止めていない（`UNDEFINED_UNION_CEILING` は機能のコミット自身が 705 → 710 → 715 と上方修正した）                                                                                                                                                                                                                                                     |
| 照合の実装                 | 6種類（`classAssertionProblems`・`compareWithLimits`・`brandSchemaProblems`・`safeParseProblems`・合計の両側比較の直書き2本・片側1本）                                                                                                                                                                                                                                                                                             |

## 前提の検証

追随の大半が、合計1つへの統合（c50c06723、2026-11-27。部品の移動で差を出さない決定）より前のファイル別の時代のものなら、統合だけで足りて生成は要らない。統合の前後で分けて数えた（`git log -p` の定数の行、2026-11-09 以降）。

| 観測                                               | 数値                                                                                                                                                                                                                    |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 28日の更新の内訳                                   | raw-scale 74・margin 46 のうち、c50c06723 より前が 63・39、以後（369 コミット）が 11・7。以後の定数の変更は2本ともすべて減少（raw-scale 794 → 747・margin 282 → 269）                                                   |
| `tw verify` の失敗（2026-11・12月）                | `.git/task-workflow/flow/` の VERIFY_NOT_PASSED 404 件のテスト名で、raw-scale の合計の門 5・ファイル別の門 19、margin の合計 4・ファイル別 7、design-token 10、class-assertion 3、type-shape の合計 3。向きは記録に無い |
| c50c06723 以後の各ファイルの更新（台帳以外を含む） | class-assertion 9・type-shape 3・design-token 2・safe-parse-unknown 2・report-visual-declaration 0・brand-schema 0・browser-depth 0・report-color 0                                                                     |

- 統合は更新回数を減らしたが、減少への追随（検査の失敗 → 定数の修正 → 再実行）は残っている。以後の raw-scale 11 回・margin 7 回はすべて減少への追随の手の編集で、合計の門の失敗（raw-scale 5・margin 4）も減少によるものと推定する（失敗の向きは記録に無い）。
- 生成に替えると、この 18 回の編集は `format` の書き換えになり、門は減少で落ちなくなる（推定。段 4 で確認する）。台帳ファイルが変更されるコミットの数は減らない。減るのは、人が数字を直すための往復。

## 決めたこと

### データの形

台帳1つは「何を数えるか・増えたときの案内・上方修正の理由行」を持つ登録簿の1行と、基底値の整数1つを持つ台帳ファイル1つの組。上限は基底値と理由行の件数の和。

```ts
// scripts/shared/ の入力の表（test/architecture/source-file.ts から移す。globalSetup と生成器が読み、vitest の inject に依存しない）
type SourceTable = Readonly<Record<string, string>> // src/ からの相対パス → 本文
function readSourceTable(): SourceTable

// scripts/shared/ の計測関数（test/architecture/design-token-declaration.ts から移す）
function rawScaleReferenceCount(css: string): number
function marginDeclarationCount(css: string): number
function browserCssTotal(table: SourceTable, count: (css: string) => number): number // src/browser の *.css、theme.css を除く

// scripts/shared/ の件数の台帳（人が書く登録簿）
type CountLedgerName = "raw-scale-reference" | "margin-declaration"
type CountRaise = { readonly count: number; readonly reason: string }
type CountLedger = {
  readonly measure: (table: SourceTable) => number
  readonly increasedHint: string
  readonly raises: readonly CountRaise[]
}
const COUNT_LEDGERS = { ... } as const satisfies Record<CountLedgerName, CountLedger>
function nextFloor(floor: number, actual: number, raised: number): number // min(floor, actual - raised)
function parseFloor(text: string): number // 整数でなければ throw
function renderFloor(floor: number): string // oxfmt が書き換えない形（`747\n`）
```

名前は実装で調整してよい。決めているのは、登録簿と台帳ファイルの持ち主が1つずつであること（登録簿は人、台帳ファイルは生成器）と、生成の規則が純粋関数1つであること。

| 置き場                                         | 中身                                                         | 書く者     |
| ---------------------------------------------- | ------------------------------------------------------------ | ---------- |
| `test/architecture/count-ledger/<台帳名>.json` | 基底値の整数1つ                                              | 生成器だけ |
| `scripts/shared/` の件数の台帳の登録簿         | 台帳ごとの計測関数・増えたときの案内・理由行                 | 人だけ     |
| 門のテスト（`count-ledger.test.ts`）           | `COUNT_LEDGERS` を `it.each` で走査し、実数 ≤ 上限を検査する | —          |
| 文書の表の生成器の登録簿の行（台帳ごとに1行）  | 台帳ファイルを `nextFloor` の結果へ書き換える                | —          |

- 台帳ファイルは台帳ごとに分ける。1つの JSON の隣り合う行に並べると、別の台帳を下げた2本の合流が git の隣接行の規則で衝突する（試作の対照で確認）。生成してテストが読む前例は `test/e2e/expected/` の JSON。
- 門の失敗の文は、台帳の `increasedHint` と「やむを得ないなら `COUNT_LEDGERS` の `raises` に理由つきの行を足す」。
- 生成器の登録簿の行は import の時点で IO しない。入力の表は実行時に1回読む。

### 論点 1: 台帳の粒度

**採る: 台帳ごとの合計1つ（候補 A）。ファイル別の件数の行と導出の合計（候補 B）は採らない。** ファイル別の台帳（`ALLOWED_COUNTS`・`EXCLUDED_DECLARATION_COUNTS`・`VISUAL_DECLARATION_LIMITS`）も、移行の段で範囲の合計1つに替える。ファイル名の変更を追わないためで、c50c06723 と同じ判断。

| 観点             | A 台帳ごとの基底値1つ＋恒久の理由行（採用）                                                                                                        | B ファイル別の件数の行（raw-scale 118・margin 91 行）＋導出の合計＋一度きりの理由行                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 状態の持ち主     | 台帳ファイルは生成器、理由行は人。1ファイルに1つ                                                                                                   | 理由行を一度きりにしないと、上限に理由行の分の余裕が永続する。一度きりにすると、生成器が人の書いた行を消す（持ち主が2つ）か、理由が木から消える |
| 部品の移動・改名 | 差分なし（c50c06723 の決定を保つ）                                                                                                                 | 移動のたびに2行が書き換わる                                                                                                                     |
| 並行の作業ツリー | 同じ台帳を違う量だけ下げた2本が台帳ファイルの1行で衝突する。どちらを取っても `format` が実数へ下げる。同じ量なら衝突せず、合流後の `format` が直す | 同じファイルを変更した2本だけが衝突する                                                                                                         |
| 読む量           | 台帳1つにつき整数1つ                                                                                                                               | 生成物が 209 行で、CSS の件数が変わるたびに差分が出る                                                                                           |

A を採る理由は、状態の持ち主が1つずつで、上方修正の規則（理由行は人だけが書く）が成り立つのが A だけであること。B の利点（行の単位の合流）が効く衝突は未観測で、tw の流れの記録（2026-11・12月）の ship の CONFLICT は全原因で 7 件（衝突したファイルは記録されない）。A の衝突は解き方が機械的（どちらかを取って `format`）。

### 論点 2: 上方修正の記録

**採る: 登録簿の台帳ごとの `raises: { count, reason }[]`。** `brand-schema.test.ts` の `{ count, reason }` の形に、台帳への所属を加えた形。

- 理由行は恒久の「借り」。消してよいのは、同じ変更で件数を同じだけ減らしたときだけ。基底値が減少を先に吸収するので、理由行だけを消すと門が落ちる。
- 古い理由行が残っても余裕にはならない。`nextFloor` は `min(floor, actual - raised)` なので、`format` のたびに上限（基底値＋理由行）が実数と一致する。
- 増加は生成しない。上方修正は理由行の追加という人の差分になり、レビューで見える。

### 論点 3: 計測関数の置き場と入力

**採る: 計測関数と、入力の表を作る `readSourceTable` を `scripts/shared/` へ移す。入力は `SourceTable`（パスと本文の表）の値そのもの。**

- `scripts/` は `test/` を import しない（`scripts/shared/` から `test/` への import は 0 件。`scripts/` 全体の例外は `scripts/dev/lib/budget-measure.ts` が `test/fixture/` を読む2件）。規約テストが `scripts/shared/` を読む前例は `scripts/shared/feature-registry.ts`。
- `test/architecture/source-file.ts` の `readSourceFile` は vitest の `inject("sourceTable")` でしか引けないので、生成器からは使わない。表を作る `readSourceTable` を移し、globalSetup と生成器が共有する。
- `marginDeclarationCount` の見本のテストは、移した先の鏡のテストへ移す。`design-token-raw-scale.test.ts` は中身が無くなるので削除する。

### 論点 4: 生成器の実行時間と段

**採る: 生成を `pnpm run format` に載せ、専用の段は作らない。`tw step` に再生成の経路は追加しない。**

- 所要時間は小さい（下の「試作の計測値」）。2本の計数 4ms、CSS の読み込み 9〜37ms、計測のモジュールの import 69〜84ms。type-shape を載せる段の見込みでも、`src/` と `scripts/` の 1784 ファイルの全構文解析が 296〜311ms。
- 門は片側なので、減少と部品の移動・改名では落ちない。`tw step` の段ごとの検査は `format` を打たないが、門が減少で落ちないので再生成は要らない。
- 鮮度（台帳ファイル ＝ 生成の結果）は、文書の表の生成器の登録簿の鮮度テストが両側で検査する。このテストは `check --full` と文書だけの検査で走り、段ごとの検査の関連テストには入らない。`tw verify` は fold → `format` → 検証の順なので常に通る。`format` を打たずに送る経路（`pnpm run ship` と、送り出しの rebase のあとの検証）だけが「`pnpm run format` で直す」で止まり、ほかの生成の表と同じ扱いになる。

### 論点 5: 移行の順

**採る: `raw-scale` と `margin` の2本を先に移し（段 2〜3 を1つのタスク）、効果を14日確認してから、残りを段ごとに移す。** 各段は1コミットの大きさ。

| 段  | 内容                                                                                                                                                                                             | 依存 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| 1   | `format` が起動する文書の表の生成器4本を、登録簿1本に統合する。行が自分の入力を遅延で読めること（import の時点で IO しない）と、登録簿の鮮度テストが台帳ファイルも走査することを満たす           | なし |
| 2   | `SourceTable`・`readSourceTable` を `scripts/shared/` へ移す。挙動は変えず、globalSetup と `test/architecture/source-file.ts` の呼び手を移して旧い export を消す                                 | 1    |
| 3   | 2つの計測関数を `scripts/shared/` へ移し、台帳の登録簿・台帳ファイル2つ・門のテスト・生成の行を追加して、`RAW_SCALE_REFERENCE_LIMIT`・`MARGIN_DECLARATION_LIMIT` と両側の比較を消す              | 2    |
| 4   | 効果の確認（段 3 の main 入りから14日）。台帳の数字を手で直したコミットが 0 か、`tw verify` の門の失敗が増加だけか。台帳ファイルの fold の衝突が出たら、最小値を取る merge driver を足すか決める | 3    |
| 5   | `design-token.test.ts` の `EXCLUDED_DECLARATION_COUNTS` を範囲の合計の台帳へ移す（ADR 0041 の「ファイルごとの件数で除外の一覧」を置き換える）                                                    | 4    |
| 6   | `report-visual-declaration.test.ts` を `leaf/`・`renderer/` の範囲の合計の台帳へ移す（ADR 0080 の論点 5 の「ファイルごとの上限の表」を置き換える）                                               | 4    |
| 7   | `class-assertion.test.ts` を `test/browser/` の合計の台帳へ移し、合計 300 以内の表明を消す。入力の表が `src/` の外へ広がる                                                                       | 4    |
| 8   | 取りやめ。`UNDEFINED_UNION_CEILING` は台帳へ移さず、テストごと削除した。上限は 11-27 以降に 705 → 710 → 715 → 720 と機能のコミットが引き上げ続け、増加を止めていなかった                         | 4    |
| 9   | `report-color.test.ts` の `toHaveLength(20)` は向きの無いファイル数の表明なので、台帳にせず、空でないことの確認に替える                                                                          | なし |

- 段 3 をさらに分けないのは、分けると、定数を消したコミットと門を足したコミットのあいだで台帳が無い状態が main に出るため。
- 計測関数の移動を段 3 に置くのは、`scripts/shared/` へ移した時点で本番の読み手（台帳の登録簿）が要るため。段 2 で移すと、テストだけが読む export になり `test/architecture/test-only-export.test.ts` が落ちる。入力の表は globalSetup が本番の読み手に数えられるので、段 2 で移せる。
- 段 5〜8 は計測関数と台帳ファイルが互いに素なので、段 4 のあとに別々のタスクとして並べられる。
- 現行を維持する: `brand-schema`・`safe-parse-unknown`・`browser-depth`。すでに理由つきの許可の一覧で、28日の更新は 0〜2。
- 追加: 文書の検査の凍結の一覧（`FROZEN_HUB_REFERENCE_COUNTS`・`FROZEN_DISPLAY_VALUE_COUNTS`・日付の検査の `FROZEN_DATE_LINE_COUNTS`）も `pnpm run format` が実数まで下げる対象に加えた。生成器の登録簿の `frozen-count` の行が `scripts/document/frozen-count.ts` の `lowerFrozenCounts` で書き換え、門は増えたときだけ落ちる。下げる対象は CSS の2本・この3本。`own-module-mock`・`test-isolation`・`safe-parse-unknown` の件数は、門を増えたときだけ落ちる片側にしたが、計測関数が `test/` にあるので整形はまだ下げない（`scripts/` へ移す別の段が要る）。

## 試作の計測値

### 一致と所要時間（2026-12-07・HEAD 190026b15・この機械）

- 生成物の一致: 部品の CSS 232 ファイルで raw-scale 747・margin 269。現行の定数と一致する。`rawScaleReferenceCount`・`marginDeclarationCount` を node から直に import して数えた。件数が 0 でないファイルは raw-scale 118・margin 91。
- 所要時間: 2本の計数 4ms、CSS 232 ファイルの読み込み 9〜37ms、計測のモジュールの import 69〜84ms（3回）。`src/` と `scripts/` の `.ts`・`.tsx` 1784 ファイルの全構文解析（`parseProgram`）は 296〜311ms（2回）。

### 並行の変更の合流

作業ツリーの外の使い捨ての git リポジトリ（git 2.54.0）で、部品の CSS 2本（生の `--space-*` の参照 5・3、margin 4・2）・台帳ファイル2つ（基底値 8・6）・理由行のファイル1つを模した。計測関数は `rawScaleReferenceCount`・`marginDeclarationCount` の本文を写し、生成は `nextFloor` で書いた。各場面で、片方の枝を main に入れてから、もう片方を `tw verify` の fold と同じ `git merge-tree --write-tree` と、`tw ship` の送り出しと同じ `git rebase` の2通りで合流させた。理由行は試作では JSON のファイルに置いた（本番は登録簿の TS）。

| 場面                                                            | fold（merge-tree）    | 送り出し（rebase）  | 合流直後                                                | `format` のあと          |
| --------------------------------------------------------------- | --------------------- | ------------------- | ------------------------------------------------------- | ------------------------ |
| 1. 同じ台帳を同じ量（1 と 1）だけ下げた2本                      | 衝突なし              | 衝突なし            | 基底値 7・実数 6。門は通り、鮮度だけが落ちる            | 6。差分は台帳ファイル1つ |
| 2. 同じ台帳を違う量（1 と 2）だけ下げた2本                      | 台帳ファイル1つで衝突 | 同じ1ファイルで衝突 | main の側（6）を取っても自分の側（7）を取っても実数は 5 | どちらも 5               |
| 3. 別の台帳を下げた2本（raw-scale と margin）                   | 衝突なし              | 衝突なし            | 基底値と実数が一致（7・5）                              | 差分なし                 |
| 4. 理由行（count 1）で1つ増やした1本と、同じ台帳を2つ下げた1本  | 衝突なし              | 衝突なし            | 実数 7 ≤ 基底値 6＋理由行 1。鮮度も一致                 | 差分なし                 |
| 対照: 台帳2つを1つの JSON の隣り合う行に置き、場面 3 と同じ変更 | JSON で衝突           | JSON で衝突         | —                                                       | —                        |

- 場面 2 で衝突の印を残したままにすると、`parseFloor` が throw する。解き忘れが黙って通らない。
- 場面 1 は現行の両側の定数でも同じく検査が落ちる（基底値が実数より1つ上）。新しい形では門は通り、`format` の再生成だけで直る。

## 採らなかった案

| 案                                                 | 採らない理由                                                                                                                     |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| B ファイル別の件数の行＋導出の合計                 | 論点 1 の表。理由行の持ち主が2つになるか、上限に余裕が永続する                                                                   |
| 基準の版（merge-base）の件数と比べ、台帳を持たない | テストが git の状態に依存し、`tw step`・単体の実行で基準が揺れる。「`format` の生成に替える」の決定とも合わない                  |
| 門を両側のまま、生成だけを追加する                 | `tw step`（`format` を打たない）で減少のたびに落ち、c50c06723 が除いた往復が戻る                                                 |
| 1つの JSON に全部の台帳を並べる                    | 隣り合う行の変更が git で衝突する（試作の対照）                                                                                  |
| 最小値を取る merge driver を今入れる               | クローンごとの git config が要り、台帳ファイルの衝突は未観測。段 4 の観測で決める                                                |
| 現行を維持する                                     | 統合のあとも減少への追随は人の編集で続いている（raw-scale 11 回・margin 7 回）。生成に替えると、この往復が `format` に吸収される |

## 残る課題と再検討の条件

- 段 4 の確認で、台帳の数字を手で直したコミットが残るか、門の失敗に減少が含まれるなら、門と生成の分担を見直す。
- 同じ台帳を違う量だけ下げた2本の衝突は、頻度が未観測。段 4 の14日で衝突が出たら、最小値を取る merge driver を足すかを決める。
- 同じ量だけ下げた2本の合流は衝突しないが、合流直後の台帳が実数より上に残る。`tw verify` は fold のあと `format` を打つので直り、送り出しの rebase のあとの検証では鮮度テストが止める。
- 生成器の所要時間は、段 8（全構文解析）で `format` 全体の時間を再計測する。

## この ADR が改めるもの

| 文書・コード                                                     | 改め方     | 何を                                                      | 段       |
| ---------------------------------------------------------------- | ---------- | --------------------------------------------------------- | -------- |
| `docs/architecture/adr/0041-design-system-tokens-and-gallery.md` | ステータス | 一部置き換え。論点 6 の「ファイルごとの件数で除外の一覧」 | この ADR |
| `docs/architecture/adr/0080-report-parts-through-astryx.md`      | ステータス | 一部置き換え。論点 5 の「ファイルごとの上限の表」         | この ADR |
| `test/architecture/design-token-declaration.ts`                  | 移動       | 2つの計測関数を `scripts/shared/` へ                      | 3        |
| `test/architecture/source-file.ts`                               | 移動       | `SourceTable`・`readSourceTable` を `scripts/shared/` へ  | 2        |
| `design-token-raw-scale.test.ts`（`test/architecture/` の下）    | 削除       | 定数と両側の比較（門は `count-ledger.test.ts` へ）        | 3        |
| `design-token-margin.test.ts`（`test/architecture/` の下）       | 削減       | 定数と両側の比較。見本のテストは移した先の鏡のテストへ    | 3        |
| `test/architecture/design-token.test.ts`                         | 置き換え   | `EXCLUDED_DECLARATION_COUNTS` を範囲の合計の台帳へ        | 5        |
| `test/architecture/report-visual-declaration.test.ts`            | 置き換え   | `VISUAL_DECLARATION_LIMITS` を範囲の合計の台帳へ          | 6        |
| `test/architecture/class-assertion.test.ts`                      | 置き換え   | `ALLOWED_COUNTS` を `test/browser/` の合計の台帳へ        | 7        |
| `test/architecture/report-color.test.ts`                         | 置き換え   | ファイル数の表明を、空でないことの確認へ                  | 9        |
