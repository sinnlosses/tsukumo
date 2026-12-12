# 覚える設定の3組は組の厳密なスキーマと既定値を正典にし、型・契約の入力・保存の読みをそこから導出する（2026-12-07）

ステータス: 一部置き換え（→ 0128）

覆された決定:

- 0128: 書くときは4つを丸ごと送り（論点 1: 表からの導出）

**覚える設定のうち、新しいセッションの既定（`sessionDefault`）・裏方のモデル（`backgroundModels`）・話しかける間合い（`speakingPace`）の3組は、組ごとに shared の組のファイルへ厳密な `z.object` のスキーマと、`satisfies` で検査した既定値の2つだけを宣言する。型は `z.output` で導き、契約の入力とコマンドの受け手はスキーマを参照し、保存の読みは汎用の関数 `fieldwise` の1通りにする。欄ごとの表（欄の schema と既定値の対）を正典にする形は、汎用の導出にキャストが要るので採らない。コマンドとイベントは組ごとの対を残し、代わりにイベントの構築を core のコマンドの表へ寄せる。保存は最上位の欄の単位のままで版を付けず、組の書き込みだけ組の中の知らない欄を残す。`PROTOCOL_VERSION` は上げない。ブラウザの選択型の12項目は、shared のスキーマと既定値を読む表に替える。移行は4段で、各段1コミット。**

この ADR は、欄を別々に読み読めない欄だけを既定値で読む決定（ADR 0076）を、3組の組の中へ広げる。セッションの状態の平らな形と、またがるイベントの扱い（ADR 0021）は変えない。歯車の5欄と、覚えたキャラクター（`character`）は対象外。計測の基準は作業ツリーの HEAD 78ffdf2b1（2026-12-07）。

## 課題

覚える設定を1組追加すると、同じ形の宣言を層ごとに転記することになる。直近の追加の変更の大きさを `git show --name-only` で数えた。

| コミット  | 追加したもの                           | 変更したファイル | うち `src/` |
| --------- | -------------------------------------- | ---------------- | ----------- |
| 8b7ff7b99 | 裏方のモデル                           | 49               | 28          |
| fa89e5c78 | 話しかける間合い                       | 45               | 23          |
| 8d95438fe | 歯車の5欄を `state.json` へ寄せた      | 86               | 49          |
| 57dda283a | 図の既定（新しいセッションの既定の欄） | 32               | 13          |

- 同じ形の宣言が4か所にある。shared の組の型、契約の入力の `z.object`、保存の読みの `z.object` と畳み、コマンドの受け手の欄ごとの転記
- 覚えた値を画面へ流すイベントの構築が、`src/wiring/session-launch.ts` と、テストの足場2本（`test/fixture/command-router.ts`・`test/fixture/session-manager.ts`）に重複している
- 読みの畳み方が組ごとに違う（下の現状の表）。保存ファイルは版を持たない
- ブラウザ側も、項目1つの知識が `src/browser/domain/setting-entry.ts`、`src/browser/components/frame/screen-nav/domain/settings-item.ts`、`src/browser/components/frame/screen-nav/hooks/use-settings.ts`、設定の画面の JSX、見本帳に分かれる

## 現状の表

| 組               | 宣言の箇所                                                                                                                                                                                               | 読みの畳み方                                                                                       | 効く時点                                                       | コマンドとイベント                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| character        | 保存の読みの1欄のスキーマ、契約の `switchCharacter` のパック名のスキーマ、`src/wiring/current-character.ts`                                                                                              | 1欄。読めなければ値なしで、呼び出し側がパックを選ぶ（既定値を持たない）                            | 即時（駆動の起こし直し）。覚えた名前は次の起動の初期値         | `switchCharacter` / `character-changed`（起こし直しが流す）                      |
| sessionDefault   | `session-default.ts`（値の列挙・型・同梱の既定）、契約の `z.object`（4欄を手書き）、保存の読みの `z.object` と `readState` の出口、コマンドの受け手の4欄の転記、wiring のイベントの構築、テストの足場2本 | 混在。欠けた effort・図の既定は欄ごとに既定へ。知らない値は、どれか1つで4つとも既定へ              | 次に起こすセッションから                                       | `setSessionDefault` / `session-default-changed`                                  |
| backgroundModels | `background-model.ts`（役の列挙・型・同梱の既定）、契約の `z.object`（4役を手書き）、保存の読みの `foldBackgroundModels`（4役を手書き）、コマンドの受け手の4役の転記、wiring、足場2本                    | 役ごと                                                                                             | 次に起こす問い合わせから                                       | `setBackgroundModels` / `background-models-changed`                              |
| speakingPace     | `speaking-pace.ts`（値の列挙・型・同梱の既定）、契約の `z.object`（2欄を手書き）、保存の読みの `foldSpeakingPace`（2欄を手書き）、コマンドの受け手の2欄の転記、wiring、足場2本                           | 欄ごと                                                                                             | 次に起こすセッションから（起こしたときに読んだ値を状態が持つ） | `setSpeakingPace` / `speaking-pace-changed`（`scope` は `launch`・`remembered`） |
| 歯車の5欄        | `gear-preference.ts`（型・同梱の既定・欄ごとのスキーマの表・1欄の書き込みのスキーマ）                                                                                                                    | 最上位の欄ごと。欄の中も項ごと（`catch` と範囲への収め）。欄ごとに「覚えた値があったか」の印を持つ | 即時（ブラウザが変えた瞬間に反映する）                         | `setGearPreference`（1欄）/ `gear-preferences-changed`（読み直した5欄）          |

組の名前が出てくるファイルの数（`git grep -l`）: `speakingPace` は `src/` 12・`test/` 6、`sessionDefault` は `src/` 13・`test/` 11、`backgroundModels` は `src/` 11・`test/` 4。

## 決めたこと

### データの形

組ごとの宣言は、shared の組のファイルに2つだけ置く。話しかける間合いの例:

```ts
const speakingPaceSchema = z.object({
  waitingLine: z.enum(WAITING_LINE_DELAYS),
  progressNudge: z.enum(PROGRESS_NUDGE_SILENCES),
})
type SpeakingPace = Readonly<z.output<typeof speakingPaceSchema>>
const BUILTIN_SPEAKING_PACE = { waitingLine: "2m", progressNudge: "5m" } satisfies SpeakingPace
```

保存の読みは、保存のアダプタの中の非公開の汎用関数1つで導く。読めない欄を既定値へ差し替えてから、厳密なスキーマで読み直す。

```ts
const recordSchema = z.record(z.string(), z.unknown())

function fieldwise<S extends z.ZodObject>(schema: S, builtin: z.output<S>) {
  return z.preprocess((raw) => {
    const source = recordSchema.safeParse(raw)
    const fallback = recordSchema.parse(builtin)
    return Object.fromEntries(
      Object.entries(schema.shape).map(([key, field]) => {
        const value = source.success ? source.data[key] : undefined
        return [key, field.safeParse(value).success ? value : fallback[key]]
      }),
    )
  }, schema)
}
```

出口の型は `z.output<S>` のまま出る（キャストなし）。組の中の知らない欄は、読みでは落ちる。

| 使う側           | いま                                | このあと                                      |
| ---------------- | ----------------------------------- | --------------------------------------------- |
| 型               | 手書きの型                          | `Readonly<z.output<typeof 組のスキーマ>>`     |
| 契約の入力       | 同じ形の `z.object` を手書き        | `commandBase.input(組のスキーマ)`             |
| コマンドの受け手 | 欄を1つずつ転記                     | 受けた値をそのまま渡す                        |
| 保存の読み       | 組ごとの `z.object` と畳み（3通り） | `fieldwise(組のスキーマ, 同梱の既定)` の1通り |

### 論点 1: 表からの導出

**採る: 組の厳密なスキーマを正典にする形（形 B）。保存の検証・契約の入力・型を組のスキーマから導出する。**

- 3組とも、畳み方を「欠けた欄・知らない値の欄だけ既定値」の1通りにする。挙動が変わるのは `sessionDefault` だけで、いまは知らない値が1つあると4つとも既定へ倒れる。このあとは、その欄だけが既定へ倒れる。ADR 0076 の、読めない欄だけを既定値に畳む扱いに揃える変更
- 「4つで1組」は書き込みと型の約束として残る。書くときは4つを丸ごと送り、読んだ値も常に4つそろう
- 欄ごとの表を正典にする形（形 A）は採らない（「採らなかった案」）。形 B は宣言が組ごとに2つ（スキーマと既定値）になるが、畳み方はすべての組で1通りなので、表に列として持つ必要が無い

### 論点 2: コマンドとイベント

**採る: 組ごとのコマンドとイベントの対を残し、組の名前を引数とする1対へは統合しない。イベントの構築は core のコマンドの表へ寄せ、コマンドの口（`SessionCommandPorts`）を書き込みだけにする。**

- 統合すると、コマンドとイベントの形が変わり `PROTOCOL_VERSION` が上がる。状態の畳みも組ごとに違う（話しかける間合いは `scope` と、起こしたときに読んだ待ちの一言の間を持つ。歯車は読み直した5欄を運ぶ）ので、`switch` の置き場が移るだけになる
- 効く時点の差（即時か、次に起こすときからか）は、コマンドとイベントの対ではなく値を読む側（起こすときの読み・ブラウザの即時の反映）が持つ。表に列は要らない
- 口は、3組は値を書くだけの関数、歯車は書いたあと読み直した5欄を返す関数にする。wiring の `remember*` の4つと、テストの足場2本のイベントの構築が消える

### 論点 3: 保存の単位と版

**採る: 書き込みは最上位の欄の単位のまま（組は1つの最上位の欄として書く。ADR 0076）。保存ファイルに版を付けない。組の書き込みは生の組に重ね、組の中の知らない欄を残す。**

- 組の中の欄を最上位の欄へ平らに展開する保存にはしない。古い版は組の欄しか読まないので、新しい版が平らな欄に書いた値が古い版に届かず、同じ値を2か所に持つことになる
- 版を付けると、版の違う作業ツリーが同じファイルを読むたびに、拒否するか移行するかを選ぶことになり、書き戻しが往復する
- 欄ごとの畳みと、知らない欄を生のまま残す書き込み（いまの `writeState`）で、古い版と新しい版の両方が同じファイルを読める
- 残る穴は1つ。組は丸ごと置くので、新しい版が組に足した欄を、古い版の書き込みが消す。組の書き込みは `{ ...生の組, ...新しい値 }` にして、組の中の知らない欄も残す
- 歯車の欄（色・調整）には重ねない。欄の中の `undefined` が「上書きしない」を表すので、重ねると消したはずの色が残る

### 論点 4: `PROTOCOL_VERSION` とブラウザの表

**採る: `PROTOCOL_VERSION` は上げない。ブラウザの選択型の12項目は shared の組のスキーマと既定値を読み、ブラウザの表は画面の列と送り先だけを持つ。**

- どの段も、コマンド・イベント・状態の形を変えない
- 選択型の12項目: モデル・effort・許可モード・図の既定・裏方の4役・書き上げる速さ・動き・待ちの一言・進み具合の催促。値の範囲と検証と既定値は shared から読む（書き上げる速さと動きは `gear-preference.ts` の値の列挙と同梱の既定）。ブラウザの表が持つのは、名前・説明・値の名前・面・群と、送り先
- 対象外: 色・スライダー・起動するスキルは形が違う。effort の選択の解決（`resolveEffortSelect`）も今の関数のまま

### 論点 5: 移行の段

**採る: 保存側と契約の導出 → 組の中の知らない欄を残す書き込み → イベントの構築を core へ → ブラウザの選択型12項目の表、の4段。各段1コミット。**

| 段  | 内容                                                                                                                                                                                                                                                   | 触るファイル                                                                                                                                                                                                                                                                                                                                                               | 確かめ方                                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 3組のスキーマを shared の組のファイルへ置き、型を `z.output` へ替える。保存の読みを `fieldwise` の1通りにし、契約の入力とコマンドの受け手がスキーマを参照する。`sessionDefault` の畳みを欄ごとに揃え、外から読む側が無くなった値の列挙の export を外す | `src/shared/session/session-default.ts`・`src/shared/session/background-model.ts`・`src/shared/session/speaking-pace.ts`・`src/shared/contract/session.ts`・`src/server/session/core/session-command.ts`・`src/server/session/adapter/remembered-default.ts`・`test/server/session/adapter/remembered-default.test.ts`・`docs/architecture/screen-design/setting-place.md` | `pnpm exec tsc --noEmit`、`pnpm run test -- test/server/session/adapter/remembered-default.test.ts`（規約のテストつき）、変えたファイルへの `pnpm exec oxlint --type-aware`、追加した行に `as const` 以外の `as` が無いこと |
| 2   | 組の書き込みを生の組に重ね、組の中の知らない欄を残す（歯車の欄には重ねない）                                                                                                                                                                           | `src/server/session/adapter/remembered-default.ts`・`test/server/session/adapter/remembered-default.test.ts`                                                                                                                                                                                                                                                               | 組の中の知らない欄が書き込みのあとも残るテスト1件と、既存のテスト                                                                                                                                                           |
| 3   | イベントの構築を core のコマンドの表へ寄せ、`SessionCommandPorts` を書き込みだけの口にする（歯車は読み直した5欄を返す口）                                                                                                                              | `src/server/session/core/session-command.ts`・`src/wiring/session-launch.ts`・`test/fixture/command-router.ts`・`test/fixture/session-manager.ts`                                                                                                                                                                                                                          | `pnpm exec tsc --noEmit`、`test/wiring/router.test.ts` などコマンドの経路のテスト。イベントの形は変わらないので E2E の期待値の差分は出ない                                                                                  |
| 4   | ブラウザの選択型12項目の、変わったか・戻す先の名前・戻す操作・値の検証を、shared のスキーマと既定値を読む表から導く                                                                                                                                    | `src/browser/components/frame/screen-nav/domain/settings-item.ts`・`src/browser/components/frame/screen-nav/hooks/use-settings.ts`（必要なら `src/browser/domain/setting-entry.ts`）                                                                                                                                                                                       | `test/browser/components/frame/screen-nav/settings.test.tsx`、設定の画面の外観が変わらないことの目視（各ページの変更前後の撮影）                                                                                            |

- 段 1 の `sessionDefault` の畳みの変更で直す正典は2つ。`docs/architecture/screen-design/setting-place.md` の新しいセッションの既定の節の、知らない値の畳み方を述べた2か所（同梱の既定へ倒れる行と、図の既定の行の末尾）と、`test/server/session/adapter/remembered-default.test.ts` の「4つとも同梱の既定に落ちる」の `it.each` のうち知らない値の4件（モデル・「全部許す」・図の既定・effort）。4件は「その欄だけ同梱の既定に落ち、ほかの欄は読める」へ替える。ファイルが無い・JSON が壊れている・欄が無いの3件は今のまま
- 段 1 で外す export は、試作で落ちた `WAITING_LINE_DELAYS`・`PROGRESS_NUDGE_SILENCES` の2つ（規約のテスト `test/architecture/unused-export.test.ts`）。ほかの値の列挙は、ブラウザや図の規則が読んでいるので残る
- 段 2〜4 は段 1 に依存する。段 3 と段 4 は触るファイルが互いに素なので、段 2 のあとに順不同で進められる

## 試作の結果

作業ツリー（HEAD 78ffdf2b1）で、話しかける間合い1組を形 B に置き換えた。4ファイル、30行追加・33行削除。

- `src/shared/session/speaking-pace.ts`: スキーマを置き、型を `Readonly<z.output<...>>` へ
- `src/shared/contract/session.ts`: `setSpeakingPace` の入力をスキーマの参照へ
- `src/server/session/core/session-command.ts`: `setSpeakingPace` の受け手を、受けた値をそのまま渡す形へ
- `src/server/session/adapter/remembered-default.ts`: 読みの欄を `fieldwise(スキーマ, 同梱の既定)` へ替え、`foldSpeakingPace` を削除

| 検査                                                                                  | 結果                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm exec tsc --noEmit`（`src/` と `test/` の全体）                                  | 終了コード 0、エラー 0                                                                                                                                                                              |
| `pnpm run test -- test/server/session/adapter/remembered-default.test.ts`（規約つき） | 1回目は 85 ファイル中 1 件失敗。`test/architecture/unused-export.test.ts` が値の列挙2つを「どこからも import されない export」と判定した。2つの export を外した2回目は 85 ファイル 610 件すべて成功 |
| `pnpm exec vitest run test/server/session/adapter/remembered-default.test.ts`         | 39 件すべて成功                                                                                                                                                                                     |
| 変えた4ファイルへの `pnpm exec oxlint --type-aware`                                   | 終了コード 0                                                                                                                                                                                        |
| 追加した行の `as`（`as const` を除く）                                                | 0 件                                                                                                                                                                                                |

試作は main へ送らず、作業ツリーから破棄した。

## 採らなかった案

| 案                                                                                                      | 採らない理由                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 形 A: 組ごとに `{ 欄: { schema, builtin } }` の表を正典にし、汎用の関数で既定値・厳密な入力・畳みを導く | 作業ツリーの外のスクラッチの `tsc --noEmit` で、3つの汎用の関数がそれぞれ TS2322（`T could be instantiated with a different subtype`）を出した（計3件）。表を写す関数が欄ごとの型の対応を失い、キャストなしでは返せない。`src/` はキャストを lint（`typescript/consistent-type-assertions`）で禁じている |
| コマンドとイベントを、組の名前を引数とする1対へ統合する                                                 | 論点 2。`PROTOCOL_VERSION` が上がり、状態の畳みの `switch` が移るだけになる                                                                                                                                                                                                                              |
| 保存ファイルに版を付ける                                                                                | 論点 3。版の違う作業ツリーのあいだで、拒否か移行かの書き戻しが往復する                                                                                                                                                                                                                                   |
| 組の中の欄を最上位の欄へ平らに展開し、欄単位で保存する                                                  | 論点 3。古い版は組の欄しか読まず、同じ値を2か所に持つことになる                                                                                                                                                                                                                                          |
| 組を丸ごと置く今の書き込みのまま                                                                        | 新しい版が組に足した欄を、古い版の書き込みが消す                                                                                                                                                                                                                                                         |
| ブラウザの表をサーバ側の表と1つにする                                                                   | 画面の列（名前・説明・値の名前・面・群）はブラウザだけが読む。shared に置くと、サーバが画面の語を持つ                                                                                                                                                                                                    |
| 現行を維持する                                                                                          | 試作で、形 B がキャストなしで成立した。維持すると、組の追加のたびに4か所の宣言と2か所のイベントの構築の転記が残る                                                                                                                                                                                        |

## 対象外

- 歯車の5欄: すでに欄ごとのスキーマの表と、`localStorage` からの移し替えが読む「覚えた値があったか」の印の出口を持つ。最上位の5欄を1欄ずつ書く形も3組と違う
- `character`: 既定値を持たない（読めなければ呼び出し側がパックを選ぶ）

## 既存の ADR との関係

- ADR 0076: 食い違いなし。欄ごとに読み、読めない欄だけ既定値にする決定を、3組の組の中へ広げる
- ADR 0021: 食い違いなし。`SessionState` の平らな形も、またがるイベントの扱いも変えない

## 残る課題と再検討の条件

- 組の中の知らない欄は、読みでは落ちる（書き込みは段 2 で残す）。古い版が新しい欄を使う必要が出たら、版を付けるかを決め直す
- 3組のほかに組を足すとき、欄ごとの畳み方で足りない（欄の中を項ごとに畳む、範囲へ収める）なら、歯車の5欄の形との関係を決め直す
- 段 4 は外観を変えない前提。項目の表の導出で画面の行の順や群が変わるなら、段 4 を止めて決め直す

## この ADR が改めるもの

| 文書・コード                                                        | 改め方   | 何を                                                                         | 段  |
| ------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------- | --- |
| `docs/architecture/screen-design/setting-place.md`                  | 修正     | 新しいセッションの既定の、知らない値の畳み方（4つとも既定 → その欄だけ既定） | 1   |
| `test/server/session/adapter/remembered-default.test.ts`            | 修正     | 知らない値の4件の期待（4つとも既定 → その欄だけ既定）                        | 1   |
| `src/server/session/adapter/remembered-default.ts`                  | 置き換え | 組ごとの読みのスキーマと畳みを `fieldwise` の1通りへ                         | 1   |
| `src/shared/contract/session.ts`                                    | 置き換え | 3組の入力を組のスキーマの参照へ                                              | 1   |
| `src/server/session/adapter/remembered-default.ts`                  | 修正     | 組の書き込みで、組の中の知らない欄を残す                                     | 2   |
| `src/wiring/session-launch.ts`                                      | 削減     | 覚えた値を流すイベントの構築                                                 | 3   |
| `test/fixture/command-router.ts`・`test/fixture/session-manager.ts` | 削減     | 同じイベントの構築                                                           | 3   |
| `src/browser/components/frame/screen-nav/domain/settings-item.ts`   | 置き換え | 選択型12項目の手書きを表からの導出へ                                         | 4   |
