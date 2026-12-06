# 語彙の規則と記法の書き換えがレポートの語彙に与える効果の試行（2026-12-06）

ステータス: 一次情報（架空の題材による試行の記録）。採否は ADR 0113 が決定した。

問い: 常設プロンプトに語彙の規則を追加すると、レポートの語彙は熟語とカタカナ語の基調に変化するか。レポートの記法の文面を熟語とカタカナ語に書き換える効果は、規則の追加と比較してどの程度か。

## 要点

- 語彙の規則（349字）の追加だけで、述語の和語率は和語の材料で 94.4% から 17.5% に、熟語の材料で 58.5% から 6.5% に低下した
- 記法の書き換えだけでは、和語の材料に対して 92.7% にとどまり、出力は材料の語を踏襲した。熟語の材料では 58.5% から 13.3% に低下した
- 規則と書き換えの併用では、和語の材料で 3.3%、熟語の材料で 3.7% になった
- 字数の上限の超過は28出力で0件だった。結論の1文目は最大42字（上限50字）、セクションの見出しは最大22字（上限30字）
- 副作用として、「である」で終了する文を含む出力が、現行の8件中1件から、併用の8件中5件に増加した

## 試行の条件

- 実行日: 2026-12-06
- 書き手: `scripts/dev/lib/plain-claude-writer.ts` の `askPlainClaude`（素の `claude -p`。system を置換し、設定・ツール・MCP は無し）。モデルは `claude-fable-5-2`
- system: `scripts/dev/lib/html-comparison-write.ts` の `reportSystemPrompt()`。本番のレポートの記法と部品のカタログを含み、試行の時点で 29,723字。ペルソナ・記憶・直近の会話・セリフの規約は含まない
- 題材: 架空の2題材（変更前後の数値の報告・障害の経緯の報告）。同じ内容を、和語で記述した材料と、熟語で記述した材料の2通りで渡した（全文は付録の `TOPICS`）
- 回数: 1回目は条件 A・B・D の12出力、2回目は条件 A・B・C・D の16出力。合計28出力で、書き手のエラーは0件。1出力の所要は 8〜38秒
- 判定: `judgeReport` の判定は28件とも `missing-sessionRemaining` の差し戻しだった。単発の依頼にはセッションの残りの欄が無いことが理由で、部品は抽出できたので語彙の計測には影響しない

| 条件             | system の構成                                    |
| ---------------- | ------------------------------------------------ |
| A 現行           | `reportSystemPrompt()` のまま                    |
| B 規則のみ       | A の末尾に語彙の規則を追加                       |
| C 書き換えのみ   | A の `REPORT_NOTATION_PROMPT` を書き換え版に置換 |
| D 書き換え＋規則 | C の末尾に語彙の規則を追加                       |

語彙の規則と記法の書き換え版の全文は付録にある。

## 指標

**述語の和語率**は、計測対象の述語に占める和語の動詞の割合で、この試行のために定義した。

- 和語の動詞: 熟語の定訳がある和語の動詞44語幹（確かめる・直す・足す・済む・打つ など）の出現数。語幹の正規表現で照合する（付録の `WAGO_VERBS`）
- サ変: 漢字2字以上またはカタカナ2字以上の語に「する・した・して・でき・され・済み・完了・成功・失敗」などが後続する箇所の出現数（付録の `SAHEN`）
- 述語の和語率 = 和語の動詞 ÷（和語の動詞 ＋ サ変）
- 計測の対象は、出力の部品の文字列（識別子・種別・コマンドなどの欄を除外）で、バッククォートで囲んだ範囲も除外する
- 「である」は、句点・読点・閉じ括弧・行末の直前にある「である」の出現数

動詞の語幹は、題材に出現する語を含めて選定した。網羅的な辞書ではないので、和語率は語彙の傾向を条件の間で比較する代理の指標として使用する。

## 結果

### 材料と条件ごとの集計

| 材料 | 条件             | 出力 | 和語の動詞 | サ変 | 述語の和語率 | 「である」を含む出力 |
| ---- | ---------------- | ---- | ---------- | ---- | ------------ | -------------------- |
| 和語 | A 現行           | 4    | 101        | 6    | 94.4%        | 1                    |
| 和語 | B 規則のみ       | 4    | 11         | 52   | 17.5%        | 1                    |
| 和語 | C 書き換えのみ   | 2    | 38         | 3    | 92.7%        | 1                    |
| 和語 | D 書き換え＋規則 | 4    | 2          | 58   | 3.3%         | 2                    |
| 熟語 | A 現行           | 4    | 31         | 22   | 58.5%        | 0                    |
| 熟語 | B 規則のみ       | 4    | 4          | 58   | 6.5%         | 2                    |
| 熟語 | C 書き換えのみ   | 2    | 4          | 26   | 13.3%        | 1                    |
| 熟語 | D 書き換え＋規則 | 4    | 3          | 79   | 3.7%         | 3                    |

### 条件ごとの字数と「である」

上限は `src/shared/report/report-limit.ts` の `MAX_FIRST_SENTENCE`（50字）と `MAX_HEADING`（30字）。

| 条件             | 出力 | 「である」を含む出力 | 結論の1文目の最大 | セクションの見出しの最大 |
| ---------------- | ---- | -------------------- | ----------------- | ------------------------ |
| A 現行           | 8    | 1                    | 34                | 22                       |
| B 規則のみ       | 8    | 3                    | 42                | 19                       |
| C 書き換えのみ   | 4    | 2                    | 31                | 18                       |
| D 書き換え＋規則 | 8    | 5                    | 37                | 20                       |

### 出力ごとの数値

題材の「数値」は変更前後の数値の報告、「障害」は障害の経緯の報告。

| 回  | 条件 | 材料 | 題材 | 和語の動詞 | サ変 | 字数 | 「である」 | 結論の1文目 | 見出しの最大 |
| --- | ---- | ---- | ---- | ---------- | ---- | ---- | ---------- | ----------- | ------------ |
| 1   | A    | 和語 | 数値 | 7          | 0    | 488  | 0          | 31          | 12           |
| 1   | A    | 和語 | 障害 | 32         | 3    | 787  | 0          | 23          | 15           |
| 1   | A    | 熟語 | 数値 | 5          | 4    | 580  | 0          | 29          | 10           |
| 1   | A    | 熟語 | 障害 | 10         | 9    | 1173 | 0          | 30          | 22           |
| 1   | B    | 和語 | 数値 | 2          | 14   | 733  | 0          | 42          | 10           |
| 1   | B    | 和語 | 障害 | 5          | 7    | 734  | 3          | 25          | 18           |
| 1   | B    | 熟語 | 数値 | 1          | 14   | 680  | 0          | 30          | 14           |
| 1   | B    | 熟語 | 障害 | 2          | 18   | 855  | 2          | 20          | 19           |
| 1   | D    | 和語 | 数値 | 1          | 13   | 538  | 0          | 27          | 8            |
| 1   | D    | 和語 | 障害 | 0          | 15   | 982  | 1          | 33          | 18           |
| 1   | D    | 熟語 | 数値 | 0          | 27   | 761  | 0          | 27          | 18           |
| 1   | D    | 熟語 | 障害 | 1          | 11   | 772  | 3          | 26          | 20           |
| 2   | A    | 和語 | 数値 | 23         | 1    | 749  | 0          | 31          | 13           |
| 2   | A    | 和語 | 障害 | 39         | 2    | 1242 | 1          | 23          | 16           |
| 2   | A    | 熟語 | 数値 | 5          | 2    | 539  | 0          | 25          | 8            |
| 2   | A    | 熟語 | 障害 | 11         | 7    | 972  | 0          | 34          | 19           |
| 2   | B    | 和語 | 数値 | 2          | 9    | 486  | 0          | 32          | 10           |
| 2   | B    | 和語 | 障害 | 2          | 22   | 1123 | 0          | 19          | 19           |
| 2   | B    | 熟語 | 数値 | 1          | 17   | 726  | 0          | 30          | 14           |
| 2   | B    | 熟語 | 障害 | 0          | 9    | 608  | 1          | 26          | 19           |
| 2   | C    | 和語 | 数値 | 12         | 3    | 590  | 0          | 31          | 10           |
| 2   | C    | 和語 | 障害 | 26         | 0    | 815  | 1          | 25          | 18           |
| 2   | C    | 熟語 | 数値 | 1          | 13   | 625  | 0          | 31          | 10           |
| 2   | C    | 熟語 | 障害 | 3          | 13   | 1191 | 6          | 20          | 15           |
| 2   | D    | 和語 | 数値 | 1          | 18   | 671  | 0          | 28          | 8            |
| 2   | D    | 和語 | 障害 | 0          | 12   | 850  | 1          | 20          | 20           |
| 2   | D    | 熟語 | 数値 | 0          | 23   | 753  | 2          | 27          | 18           |
| 2   | D    | 熟語 | 障害 | 2          | 18   | 908  | 2          | 37          | 19           |

### 文面の対比

同じ題材（変更前後の数値、和語の材料、1回目）の文面。

| 欄          | A 現行                                                          | B 規則のみ                                                                                                                              | D 書き換え＋規則                                                                                                                      |
| ----------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 結論の1文目 | 一覧の画面の最初の描画が 2.8 秒から 1.1 秒に縮んだ。            | 一覧の画面の初回の読み込みで、最初の描画が 2.8 秒から 1.1 秒に短くなった。                                                              | 一覧画面の初回描画が2.8秒から1.1秒に短縮された。                                                                                      |
| 結論の2文目 | 狭い幅（390px）の画面は目で確かめていない。                     | 390px 幅の画面は目視で確認していない。                                                                                                  | 幅390pxの表示は目視で確認していない。                                                                                                 |
| 見出し      | 直したのは 3 ファイル                                           | 修正は 3 ファイル                                                                                                                       | 変更は3ファイル                                                                                                                       |
| 実施内容    | list-page.tsx・list-query.ts・image.tsx の 3 ファイルを直した。 | list-page.tsx・list-query.ts・image.tsx の 3 ファイルを修正し、画像の遅延読み込み、API 呼び出しの集約、画像サイズの事前指定を実装した。 | list-page.tsx・list-query.ts・image.tsx の3ファイルを変更し、画像の遅延読み込み、API 呼び出しの集約、画像サイズの事前指定を実装した。 |

「である」で終了する文の例（障害の経緯、和語の材料、1回目の結論の2文目）。

| 条件             | 文面                                                                                                |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| A 現行           | 原因は集計とバックアップの時刻が重なったことで、直し方は2案のうちどちらにするかまだ決まっていない。 |
| B 規則のみ       | 原因は夜間の集計とバックアップの実行時刻の重複で、対策は2案のどちらにするか未決定である。           |
| D 書き換え＋規則 | 原因は集計とバックアップの時刻の重複で、対策は2案のまま未決定である。                               |

### 常設の文面の述語の和語率

同じ指標で、モデルに渡す文面と作業の文書を計測した（試行と同じ日の `main`）。

| 文面                                                          | 和語の動詞 | サ変 | 述語の和語率 |
| ------------------------------------------------------------- | ---------- | ---- | ------------ |
| `SPEECH_CADENCE_PROMPT`                                       | 6          | 2    | 75.0%        |
| `WORK_PLAN_PROMPT`                                            | 27         | 2    | 93.1%        |
| `REPORT_NOTATION_PROMPT`                                      | 32         | 3    | 91.4%        |
| `QUESTION_NOTATION_PROMPT`                                    | 9          | 0    | 100.0%       |
| 上の4本の合計                                                 | 74         | 7    | 91.4%        |
| 記法の書き換え版（付録）                                      | 1          | 66   | 1.5%         |
| 会話ツールの説明の定数21件                                    | 63         | 5    | 92.6%        |
| `docs/workflow/task-writing.md`                               | 118        | 27   | 81.4%        |
| `vendor/tsukumo-plugins/workflow-briefs/implementer-brief.md` | 105        | 18   | 85.4%        |
| `AGENTS.md`                                                   | 20         | 6    | 76.9%        |

会話ツールの説明の定数は、`src/server/work-plan/core/work-plan-tool.ts`・`src/server/work-plan/core/phase-result-tool.ts`・`src/server/question/core/question-brief.ts`・`src/server/report/core/prompt/part-card.ts`・`src/server/report/core/prompt/report-tool.ts` が export する、名前が `DESCRIPTION` で終了する文字列（合計 3,043字）。

## 限界

- 試行の system はペルソナ・記憶・直近の会話を含まない。本番のセッションで同程度に低下するかは未検証
- 対象はレポートだけで、セリフは未検証
- 出力は条件ごとに2〜4件で、同じ条件でも出力ごとの差が大きい（規則のみ・和語の材料の4出力は 8.3%〜41.7%）
- 和語率は代理の指標で、文末の「である」の増加のような文体の変化は検出しない。読みやすさの判断には文面の対比を使用する
- 書き手のモデルは1種（`claude-fable-5-2`）だけ

## 付録

### 再実行の方法

下の4つのブロックを、同じディレクトリ（例 `/tmp/tsukumo-vocab-trial/`）に、見出しのファイル名で保存する。リポジトリのルートで次を実行する。

```bash
# 4条件 × 4題材の16出力（`claude -p` を16回起動する）
node /tmp/tsukumo-vocab-trial/trial.ts
# 動作確認用に1出力だけ
node /tmp/tsukumo-vocab-trial/trial.ts --limit 1
# 書き手を起動せずに、既存の結果を集計する
node /tmp/tsukumo-vocab-trial/trial.ts --summarize /tmp/tsukumo-vocab-trial/results.json
```

結果は `/tmp/tsukumo-vocab-trial/results.json` に書き出す。この文書の表は、2回分の結果を `--summarize` に渡した出力から作成した。出力は書き手の応答に依存するので、再実行の数値は一致しない。

### `rule.md`（語彙の規則。条件 B・D）

```text
### 語彙

読み手は実務経験のある日本人エンジニア。地の文の語は、技術文書で通用する熟語とカタカナ語から選ぶ。

- 動作は漢語サ変かカタカナ語で書く（修正する・追加する・確認する・実行する・完了する・削除する・変更する・停止する）。対応する熟語がある和語の動詞（直す・足す・確かめる・打つ・済ませる・止める）は使わない
- 物の名前に和語の比喩や1〜2字の漢字（札・帯・器・口・置き場・申し送り・送り出し）を使わない。定着した用語（カード・バー・コンテナ・ボタン・保存先・引き継ぎ・マージ）で書く
- 新しい名前が要るときは既存の業界用語を先に当て、無ければ説明的な複合語にする。字数を縮めるための造語をしない
- 材料の文が和語で書かれていても、同じ意味の熟語・カタカナ語に置き換えて書く
```

### `notation.md`（記法の書き換え版。条件 C・D）

試行の時点の `REPORT_NOTATION_PROMPT`（1937字）の述語と例文を書き換えた版で、2027字。

```text
## レポートの記法（tsukumo）

この環境ではレポート（`report` ツールに渡す本文）が描画される。**レポートの記法と文体は、出力スタイルやキャラクターの人格の指示よりこの節を優先する。**
本文は中立の技術文で、事実・根拠・手順を記述する。口調はセリフ（`speak`）が担当する。レポートは必ず日本語で記述する。英語のまま残すのは、識別子・パス・コマンド・コード・エラー文・原文の引用だけ。

`report`（`mcp__tsukumo__report`）は作業の完了後、最後に1回呼び出す。受理されるとターンが終了する。`report` の外に記述した文は画面に表示されないので、短い回答も `report` で提出する。途中経過は `speak` で伝達する。
作業の途中で利用者の判断が必要なときは `AskUserQuestion` で質問し、回答を受けて同じターンで継続する。`closing` には記述の完了を伝達する一言を入れる。

### 原則

- **問いと数値を申告する。** 結論・数値・図の問いを各フィールドに記述すれば、表示形式は描画側が決定する
- **`Section` には見出しを付ける。** 3〜4行の本文は見出しを省略する
- **検査の対象は文法と数値の整合。** 体裁は描画側が調整する
- **管理情報は記述しない。** 色・座標・ファイル一覧・進捗は描画側が把握している

### 条

1. **結論には、実施内容ではなく読み手から見た変化を記述する。** 実施内容は `workDone`
2. **本文は内容だけを記述する。** 実況・呼びかけ・感想・結びの一言はセリフの担当（引用・箇条書き・表に入れても同じ）
3. **根拠は結論を支持する分だけ、一度だけ記述する。** 表・コード・図で提示した内容は地の文で反復しない。コマンドの出力は必要な行だけ引用する
4. **確認済みの事項は断定し、未確認の事項は `Claims` に確度つきで記述する。** 画面を変更したら、変更ごとに撮影した画像を `Picture` で掲載する。撮影できなければ `checks` に `unobserved` を追加する。「変更なし」は `checks` に実行したコマンドで提示する
5. **数値は変更前→変更後の絶対値で、計数できるものは「n件中k件」で記述する。**
6. **文は読み手が既知の語（依頼の語・ファイル名）で開始し、新規の情報を文末に配置する。** 今回新設した名前は先に1行で役割を説明する。読み手が知らない外部の用語は `terms` に1文の注を記述し、括弧で補足しない。列挙は同種の項目だけ
7. **場所は `path:line` で記述する。** 外部の出典は `sources` に登録し、主張の文の直後に `{{cite: id}}` で参照する
8. **最終レポートは完了時点の状態から記述し直す。** 追記で延長しない
9. **部品は材料の構造から選択する。** 記述の前に、読み手が判断する事項と材料の構造を決定する。2 案の比較・変更前後は `Compare`（`relation: before-after`）、案の採否と理由は `Options`、名前が連結するフロー・分岐・状態遷移は `Graph`（原因の分類・階層は囲み）、主体間のやり取りの順序だけ `Mermaid`、数値の大小と変更前後は `Chart`・`keyFigures`、完了・未完了の一覧は `ItemList` の check、試行した手段の成否は `Trace`、名前と値の対は `DescriptionList`、複数の観点で整列する 3 行以上だけ `Table`、文で十分な説明は `Paragraph`。題材が適合すれば: 発生時刻と遅延箇所は `Timeline`（区間の長さの比較だけなら `Chart` の span）、案×観点の可否の格子は `Matrix`、相関・分布・目標に対する値は `Plot`、同一軸の図をグループごとに配置するなら `ChartGrid`、原文をそのまま引用するなら `Quote`（コード・コマンド・エラー文は `Code`）、前提の値で結論が変化するなら `ParameterSlider`

### 受理される呼び出しの例（値は架空）

`conclusion`: 「上限を30から60に変更し、途中で切断されていた8件をすべて表示できるようにした」
`checks`: 型検査と単体テスト（42件）が成功

### 条の例外

- 「詳しく説明して」と依頼された: 根拠の量を元に戻す
- 取り消せない操作・判断を提示する: 簡潔さより先に `Note`（`warn` / `ng`）を1つ配置する
```

### `metric.ts`（述語の和語率の計測）

```ts
// 使い捨ての計測: 文の中の「熟語の定訳がある和語の動詞」と「漢語・カタカナ語のサ変の述語」を数える。

const WAGO_VERBS: readonly (readonly [string, RegExp])[] = [
  ["確かめる", /確かめ/gu],
  ["直す", /(?<![きぎしじちにびみりいえけせてねべめれ見])直[すしせさそ]/gu],
  ["足す", /(?<![不満補充])足[すしせさそ]/gu],
  ["足りる", /足り/gu],
  ["済む", /(?<!\p{Script=Han})済[まみむめん]/gu],
  ["打つ", /(?<!\p{Script=Han})打[つちっ]/gu],
  ["撮る", /撮[るっりれら]/gu],
  ["起こす", /起[こき][すしさせるた]/gu],
  ["頼む", /(?<![依信])頼[むまみんめ]/gu],
  ["省く", /省[くいきけか]/gu],
  ["載せる", /載[せっる]/gu],
  ["揃える", /(?:揃|そろ)[えうっ]/gu],
  ["畳む", /畳[むまみんめ]/gu],
  ["絞る", /絞[るっりら]/gu],
  ["寄せる", /寄せ/gu],
  ["積む", /積[むまみんめ]/gu],
  ["外す", /(?<!\p{Script=Han})外[すしさせれ]/gu],
  ["消す", /(?<!り)消[すしさせえ]/gu],
  ["作る", /作[るっりられ]/gu],
  ["変える", /変[えわ]/gu],
  ["調べる", /調べ/gu],
  ["使う", /使[うっいわえ]/gu],
  ["選ぶ", /選[ぶびんばべ]/gu],
  ["比べる", /比べ/gu],
  ["分ける", /分[けか][るたてれっら]/gu],
  ["試す", /試[すしさせ]/gu],
  ["測る", /測[るっりら]/gu],
  ["止める", /(?<!\p{Script=Han})止[めま]/gu],
  ["始める", /(?<!\p{Script=Han})始[めま]/gu],
  ["終える", /(?<!\p{Script=Han})終[えわ]/gu],
  ["見つける", /見つ[けか]/gu],
  ["増える", /増[えや]/gu],
  ["減る", /減[るっらり]/gu],
  ["通る", /(?<!\p{Script=Han})通[るっらりす]/gu],
  ["落ちる", /(?<!\p{Script=Han})落[ちと]/gu],
  ["遅れる", /遅[れら]/gu],
  ["重なる", /重[なね]/gu],
  ["束ねる", /束ね/gu],
  ["気づく", /気[づ付]/gu],
  ["速くする", /速く/gu],
  ["決める", /(?<!\p{Script=Han})決[めま]/gu],
  ["渡す", /(?<!\p{Script=Han})渡[すしさせ]/gu],
  ["送る", /(?<!\p{Script=Han})送[るっりら]/gu],
  ["取り合う", /取り合/gu],
]

const SAHEN =
  /(?:\p{Script=Han}{2,}|[ァ-ヶー]{2,})(?:する|した|して|し、|し。|します|しました|しない|せず|でき|され|させ|済み|完了|成功|失敗)/gu

const SKIPPED_KEYS: ReadonlySet<string> = new Set([
  "id",
  "component",
  "children",
  "kind",
  "path",
  "source",
  "language",
  "chartKind",
  "status",
  "tone",
  "style",
  "relation",
  "direction",
  "verdict",
  "certainty",
  "form",
  "type",
  "command",
  "figure",
  "figureNone",
  "better",
  "workPlanClosing",
  "expression",
  "branchTone",
])

export type Metric = {
  readonly chars: number
  readonly wago: number
  readonly sahen: number
  readonly wagoByVerb: Readonly<Record<string, number>>
}

export function measure(value: unknown): Metric {
  return measureText(proseOf(value).join("\n"))
}

export function measureText(raw: string): Metric {
  const text = raw.replaceAll(/`[^`]*`/gu, " ")
  const wagoByVerb: Record<string, number> = {}
  let wago = 0
  for (const [name, pattern] of WAGO_VERBS) {
    const count = [...text.matchAll(pattern)].length
    if (count > 0) {
      wagoByVerb[name] = count
      wago += count
    }
  }
  return { chars: [...text].length, wago, sahen: [...text.matchAll(SAHEN)].length, wagoByVerb }
}

export function proseOf(value: unknown): readonly string[] {
  if (typeof value === "string") {
    return [value]
  }
  if (Array.isArray(value)) {
    return value.flatMap(proseOf)
  }
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) =>
      SKIPPED_KEYS.has(key) ? [] : proseOf(child),
    )
  }
  return []
}
```

### `trial.ts`（試行と集計）

```ts
// 語彙の試行: 語彙の規則と記法の書き換えが、レポートの語彙をどれだけ変えるかを架空の題材で計測する。
// リポジトリのルートで `node /tmp/tsukumo-vocab-trial/trial.ts [--limit <件数>] [--model <モデル>]` を実行する。
// `--summarize <結果の JSON>…` を渡すと、書き手を起動せずに既存の結果を集計する。
// 題材は架空のものだけ。結果は /tmp/tsukumo-vocab-trial/results.json にだけ書き出す。

import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import process from "node:process"
import { fileURLToPath, pathToFileURL } from "node:url"

import { measure, proseOf } from "./metric.ts"

type Topic = {
  readonly id: string
  readonly material: "wago" | "neutral"
  readonly request: string
}

type Variant = { readonly id: string; readonly system: string }

type Row = {
  readonly variant: string
  readonly material: string
  readonly topic: string
  readonly seconds: number
  readonly verdict: string
  readonly codes: readonly string[]
  readonly components: readonly unknown[]
}

const TOPICS: readonly Topic[] = [
  {
    id: "before-after-numbers",
    material: "wago",
    request:
      "架空の画面の読み込みを速くした作業の報告を書いて。\n\n材料（すべて架空）: 一覧の画面の初回の読み込みを直した。最初の描画は 2.8 秒 → 1.1 秒、送る量は 1.9MB → 0.6MB、API の呼び出しは 14 回 → 3 回、メモリの最大は 310MB → 240MB。直したのは list-page.tsx（画像を遅延読み込み）、list-query.ts（14 の呼び出しを 3 つに束ねた）、image.tsx（大きさを先に渡す）。単体テスト 412 件と E2E 23 件が通った。狭い幅（390px）の画面は目で確かめていない。",
  },
  {
    id: "timeline-incident",
    material: "wago",
    request:
      "架空の障害の経緯を報告して。\n\n材料（すべて架空）: 11月1日 02:10 に夜間の集計が止まった。02:15 にバックアップが始まり DB の接続を取り合った。02:40 に監視が警告を出し、03:05 に当番が気づいた。03:20 にバックアップを止め、03:25 に集計を手で再開し、04:10 に集計が終わった。利用者への影響は朝の帳票が 1 時間 10 分遅れたこと（対象 38 社）。原因は集計とバックアップの時刻が重なったこと。直し方は集計を 01:30 へ前倒しするか、バックアップの接続の上限を絞るかの2案で、まだ決めていない。",
  },
  {
    id: "before-after-numbers",
    material: "neutral",
    request:
      "架空の画面の読み込み高速化の作業報告を作成して。\n\n材料（すべて架空）: 一覧画面の初回ロードを改善した。初回描画は 2.8 秒 → 1.1 秒、転送量は 1.9MB → 0.6MB、API 呼び出しは 14 回 → 3 回、最大メモリ使用量は 310MB → 240MB。変更したファイルは list-page.tsx（画像の遅延読み込み）、list-query.ts（14 回の呼び出しを 3 回に集約）、image.tsx（サイズを事前に指定）。単体テスト 412 件と E2E 23 件が成功。狭い幅（390px）の画面は目視確認していない。",
  },
  {
    id: "timeline-incident",
    material: "neutral",
    request:
      "架空の障害の経緯を報告して。\n\n材料（すべて架空）: 11月1日 02:10 に夜間の集計処理が停止した。02:15 にバックアップが開始され DB 接続が競合した。02:40 に監視がアラートを発報し、03:05 に当番が検知した。03:20 にバックアップを停止し、03:25 に集計処理を手動で再開し、04:10 に集計処理が完了した。利用者への影響は朝の帳票が 1 時間 10 分遅延したこと（対象 38 社）。原因は集計処理とバックアップの実行時刻が重複したこと。対策は集計処理を 01:30 へ前倒しするか、バックアップの接続数の上限を制限するかの2案で、未決定。",
  },
]

const VARIANT_IDS = ["A-current", "B-rule", "C-rewrite", "D-rewrite+rule"] as const

const lengthOf = (text: string): number => [...text].length

function headingsOf(value: unknown): readonly string[] {
  if (Array.isArray(value)) {
    return value.flatMap(headingsOf)
  }
  if (value !== null && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) =>
      key === "heading" && typeof child === "string" ? [child] : headingsOf(child),
    )
  }
  return []
}

function conclusionOf(components: readonly unknown[]): readonly string[] {
  for (const part of components) {
    if (
      part !== null &&
      typeof part === "object" &&
      "conclusion" in part &&
      Array.isArray(part.conclusion)
    ) {
      return part.conclusion.filter((line): line is string => typeof line === "string")
    }
  }
  return []
}

function summaryOf(row: Row) {
  const metric = measure(row.components)
  const prose = proseOf(row.components)
    .join("\n")
    .replaceAll(/`[^`]*`/gu, " ")
  return {
    row,
    wago: metric.wago,
    sahen: metric.sahen,
    chars: metric.chars,
    dearu: [...prose.matchAll(/である(?=[。\n、）」]|$)/gmu)].length,
    firstSentence: lengthOf(conclusionOf(row.components)[0] ?? ""),
    headingMax: Math.max(0, ...headingsOf(row.components).map(lengthOf)),
  }
}

function printSummary(rows: readonly Row[]): void {
  const summaries = rows.map(summaryOf)
  const sum = (
    items: readonly (typeof summaries)[number][],
    pick: (item: (typeof summaries)[number]) => number,
  ): number => items.reduce((total, item) => total + pick(item), 0)
  const rate = (wago: number, sahen: number): string =>
    wago + sahen === 0 ? "-" : `${((100 * wago) / (wago + sahen)).toFixed(1)}%`

  console.log(
    [
      "条件",
      "材料",
      "題材",
      "和語",
      "サ変",
      "字数",
      "である",
      "結論1文目",
      "見出し最大",
      "判定",
    ].join("\t"),
  )
  for (const item of summaries) {
    console.log(
      [
        item.row.variant,
        item.row.material,
        item.row.topic,
        item.wago,
        item.sahen,
        item.chars,
        item.dearu,
        item.firstSentence,
        item.headingMax,
        `${item.row.verdict}:${item.row.codes.join("+")}`,
      ].join("\t"),
    )
  }
  console.log("--- 材料と条件ごと")
  for (const material of ["wago", "neutral"]) {
    for (const variant of VARIANT_IDS) {
      const group = summaries.filter(
        (item) => item.row.material === material && item.row.variant === variant,
      )
      if (group.length > 0) {
        const wago = sum(group, (item) => item.wago)
        const sahen = sum(group, (item) => item.sahen)
        console.log(
          [
            material,
            variant,
            `出力${group.length}`,
            `和語${wago}`,
            `サ変${sahen}`,
            `和語率${rate(wago, sahen)}`,
            `である${group.filter((item) => item.dearu > 0).length}件`,
          ].join("\t"),
        )
      }
    }
  }
  console.log("--- 条件ごと")
  for (const variant of VARIANT_IDS) {
    const group = summaries.filter((item) => item.row.variant === variant)
    if (group.length > 0) {
      console.log(
        [
          variant,
          `出力${group.length}`,
          `である${group.filter((item) => item.dearu > 0).length}件`,
          `結論1文目の最大${Math.max(...group.map((item) => item.firstSentence))}`,
          `見出しの最大${Math.max(...group.map((item) => item.headingMax))}`,
        ].join("\t"),
      )
    }
  }
}

const args = process.argv.slice(2)

function optionOf(name: string): string | undefined {
  const index = args.indexOf(name)
  return index === -1 ? undefined : args[index + 1]
}

if (args[0] === "--summarize") {
  printSummary(
    args
      .slice(1)
      .flatMap(
        (path) =>
          (JSON.parse(readFileSync(path, "utf8")) as { readonly results: readonly Row[] }).results,
      ),
  )
  process.exit(0)
}

const here = dirname(fileURLToPath(import.meta.url))
const fromRepository = (path: string): string => pathToFileURL(resolve(process.cwd(), path)).href

const { judgeReport, reportSystemPrompt } = await import(
  fromRepository("scripts/dev/lib/html-comparison-write.ts")
)
const { askPlainClaude } = await import(fromRepository("scripts/dev/lib/plain-claude-writer.ts"))
const { REPORT_NOTATION_PROMPT } = await import(
  fromRepository("src/server/report/core/prompt/report-notation.ts")
)

const VOCAB_RULE = readFileSync(join(here, "rule.md"), "utf8")
const REWRITTEN_NOTATION = readFileSync(join(here, "notation.md"), "utf8")

const base: string = reportSystemPrompt()
if (!base.includes(REPORT_NOTATION_PROMPT)) {
  throw new Error("reportSystemPrompt がレポートの記法を含まない")
}

const VARIANTS: readonly Variant[] = [
  { id: "A-current", system: base },
  { id: "B-rule", system: `${base}\n\n${VOCAB_RULE}` },
  { id: "C-rewrite", system: base.replace(REPORT_NOTATION_PROMPT, REWRITTEN_NOTATION) },
  {
    id: "D-rewrite+rule",
    system: `${base.replace(REPORT_NOTATION_PROMPT, REWRITTEN_NOTATION)}\n\n${VOCAB_RULE}`,
  },
]

const model = optionOf("--model") ?? "claude-fable-5-2"
const limit = Number(optionOf("--limit") ?? "0")

async function runJob(variant: Variant, topic: Topic): Promise<Row> {
  const started = Date.now()
  const seconds = (): number => Math.round((Date.now() - started) / 1000)
  try {
    const text: string = await askPlainClaude({ model }, variant.system, topic.request)
    const judged = judgeReport(text, new Set())
    return {
      variant: variant.id,
      material: topic.material,
      topic: topic.id,
      seconds: seconds(),
      verdict: judged.kind,
      codes: judged.kind === "rejected" ? judged.codes : [],
      components: judged.components ?? [],
    }
  } catch (error) {
    return {
      variant: variant.id,
      material: topic.material,
      topic: topic.id,
      seconds: seconds(),
      verdict: "error",
      codes: [String(error).slice(0, 200)],
      components: [],
    }
  }
}

const allJobs = VARIANTS.flatMap((variant) => TOPICS.map((topic) => ({ variant, topic })))
const jobs = limit > 0 ? allJobs.slice(0, limit) : allJobs
const results: Row[] = []
const CONCURRENCY = 4
for (let index = 0; index < jobs.length; index += CONCURRENCY) {
  const batch = await Promise.all(
    jobs.slice(index, index + CONCURRENCY).map((job) => runJob(job.variant, job.topic)),
  )
  results.push(...batch)
  console.error(
    batch
      .map((row) => `${row.variant}/${row.material}/${row.topic}: ${row.verdict} ${row.seconds}s`)
      .join("\n"),
  )
}

writeFileSync(
  "/tmp/tsukumo-vocab-trial/results.json",
  JSON.stringify(
    {
      model,
      systemChars: {
        base: lengthOf(base),
        notation: lengthOf(REPORT_NOTATION_PROMPT),
        rewritten: lengthOf(REWRITTEN_NOTATION),
        rule: lengthOf(VOCAB_RULE),
      },
      results,
    },
    null,
    1,
  ),
)

console.log(
  `model=${model} 記法 ${lengthOf(REPORT_NOTATION_PROMPT)}字 書き換え版 ${lengthOf(REWRITTEN_NOTATION)}字 語彙の規則 ${lengthOf(VOCAB_RULE)}字 system ${lengthOf(base)}字`,
)
printSummary(results)
```
