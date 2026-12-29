# `report` の `a2ui` の版を、部品が閉じるたびに草稿として描く（2026-10-28）

ステータス: 一部置き換え（→ 0064・0192）

覆された決定:

- 0064: 辿れない子は届くまで描かない（論点 2: 構造の規約）
- 0064: 草稿の面は中間レポートと同じ破線の箱に入れ、ラベルは付けない（論点 3: 目次・演出・復元）
- 0192: 確定版に入れ替わる1回の、高さと位置の揺れを許す（論点 1: 差し戻しの取り消し・未決 1 の結果）

**`a2ui` の版の `report` は、引数の断片（`input_json_delta`）から部品を 1 つずつ切り出し、部品 1 つにつき 1 イベント（`report-draft-component`）として流して、確定版が届く前に草稿を描く。草稿は暫定の表示で記録ではない。確定版の `report` が届いた 1 手で草稿を確定版に置き換え、差し戻し・ターンの終わりでは草稿を消す。** 段階描画を採ることは利用者が決めた（2026-10-28）ので、この ADR は採るかを比べない。決めるのは、差し戻しの取り消し・構造の規約・目次と演出と復元・イベントの形・切り出しの状態の置き場の 5 つ。

対象は `a2ui` の版だけ。旧い版（`sections`・`body` ほか）の呼び出しは変えない。

## 何が困っていたか

- 計測（`docs/research/a2ui-streaming-2026-10-28.md`）で、引数の断片は入り、部品を 1 つずつ閉じた時点で切り出せ、21 部品が全文の読みと一致した。長い報告では最初の部品が約 15 秒早く描ける。
- いまの駆動は `content_block_start` の合図だけを `report-drafting` にして断片を捨てている（`src/server/session-driver/core/message/sdk-stream-message.ts` の `reportDraftingEvents`）。
- 記録の「採らない理由になりうる点」にある 3 つが決まっていない。先に描いた部品が呼び出し全体の判定で差し戻されること、構造の規約は部品が揃うまで判定できないこと、目次・演出・復元が完成した報告を前提にしていること。
- ADR 0039 は論点 4 (d) で段階描画を別の測定に預けた。測定が済んだので、描き方を決める。

## 決めたこと

### 論点 1: 差し戻しの取り消し

**草稿は暫定の表示。同じ `toolUseId` の `report` が届けば確定版に置き換え、`tool-finished` が `isError` で届けば草稿を消す。**

- `ReportReview.pass` は `report` を同じ `toolUseId` の `tool-finished` まで預かる。通すときは `[report, tool-finished, ...]` の順、差し戻すときは `report` を捨てて `[tool-finished, report-rejected]` を出す（`src/server/report/core/review/report-review.ts` の `pass`）。
- 草稿を下ろす手は既にある。`report` の畳み込みと `tool-finished` の畳み込みがどちらも `settleReportDrafting` を呼ぶ（`src/shared/session/session-advance.ts`）。通した場合は `report` が届いた 1 手で草稿が確定版に入れ替わり、差し戻した場合は `tool-finished` の 1 手で消える。
- 草稿を畳む見え方は「消す」。薄く残さない。差し戻しで草稿もステップも消え、出し直しの草稿が新しく描かれることは、疑似セッション `a2ui-staged-rejected` で目視した。
- 出し直しは別の `toolUseId` で、新しい `report-drafting` から空の草稿で始める。
- ターンが閉じたとき（中断など）も草稿は消す。`sdkTurn` が `CLOSED_SDK_TURN` になって草稿ごと消える。`partialUtterance` のように記録へは移さない。
- ブラウザは、同じ `toolUseId` の確定版がステップとして画面に出るまで、記録の部品で草稿の面を描き続ける（いちばん新しい `report` は確定するまで伏せられるため。`selectToolReports`）。伏せた `report` の草稿は `src/browser/domain/main-view/main-view.ts` の `heldReportDrafts`、書いている途中の草稿は `withReportDrafting` が `MainViewTurn.drafts` に載せる。草稿の見え方は `src/browser/domain/main-view/a2ui-draft-view.ts` が作る。
- 草稿の面と確定版の面は同じ要素として引き継がない。入れ替わる 1 回だけ再マウントと高さ・位置の揺れを許す（確定版は `turn-finished` か次の `report` の記録まで伏せられ、閉じたやり取りは final-first に並べ替わるため）。揺れは、確定版が出るまで記録の部品で同じ面を描き続けて空白の間を作らないことと、面の `key` を `toolUseId` にして駆動の草稿から記録の部品へ移っても再マウントしないことで抑える。
- 理由: 差し戻した呼び出しは記録にも `report` のイベントにも残らない。草稿だけ残すと画面が記録と食い違う。
- 復元は変わらない。差し戻された `report` は transcript に `tool_use` として残り、復元はそれを `createCallReview().pass` に通して今も捨てている（`src/server/session-driver/core/session/session-restore.ts`）。

### 論点 2: 構造の規約

> この論点の「辿れない子は届くまで描かない」は、ADR 0064 論点 3（次に届く見込みの部品の場所に骨組みを1つ置き、届いた節は見出しを先に出す）が上書きした（2026-11-18）。

**草稿は、届いた部品のうち根（`root`）から辿れるものだけを描く。辿れない子は届くまで描かない。規約の判定は、いまどおり全部が届いたあとの `report` ツールの handler（`judgeReportStructure`）だけが行う。**

- 駆動は、切り出した部品を `a2uiReportComponentSchema.safeParse` に通し、形の合う部品だけをイベントにする。合わない部品は黙って捨てる（その子は辿れないので描かれない）。
- 同じ ID が 2 度届いたら最初のものを採る（`a2uiPartsById` と同じ規則）。
- 既に `a2uiOutlineSections` は「辿れない参照は飛ばし」、`a2uiReportInput` は規約に外れた一覧も落とさず写す。草稿の寛容さは前例と同じ。
- 親が先に描かれ、子が届くたびに埋まる動きは試作で確かめ済み（`docs/research/a2ui-report-prototype-2026-10-28/index.md`）。
- 規約違反の一覧でも草稿は出る。差し戻されれば論点 1 で消える。

### 論点 3: 目次・演出・復元

> この論点の「草稿の面は中間レポートと同じ破線の箱に入れ、ラベルは付けない」は、ADR 0064 論点 2（最終レポートと同じ紙に入れ、ラベルは「書きかけのレポート」）が上書きした（2026-11-18）。

**草稿は目次と演出の対象外で、transcript にも残さない。復元は完成した `report` だけから行う。**

- 目次: 目次は記録の `report` から作る見え方に依存する。草稿はステップでなく `MainViewTurn.drafts` に載るので、確定版がステップとして出るまで目次の材料に載らない。脇の目次は本文の見出しを DOM から拾うので、草稿の面には `data-report-draft` の印を付け、`readableHeadings`（`report-heading.ts`）がその中の見出しを除く。
- 演出: 筆は「このやり取りを出し始めたあとに現れた最終レポートのステップ」に、マウント時の DOM を見て掛かる（`turn.tsx` の `revealStepId`、`use-report-reveal.ts`）。草稿が現れていたレポートの確定版に筆を走らせると、読み終えたものがもう一度書かれる。同じ `toolUseId` の草稿があった確定版は `reveal` を偽にする（`draft-reveal.ts` の `revealStepIdOf`）。草稿には演出を掛けない。部品が閉じるたびに足されること自体が段階的な出方になる。
- 草稿を描いた `toolUseId` は部品の外の store（`src/browser/components/page/conversation/stores/drafted-report.ts` の `useDraftedReports`）に覚える。ターンが閉じると働くあいだの中身からレポートの中身へ替わって `Turn` が作り直され、部品の state では描いたことが消えるため。
- 帰結: `a2ui` の `report` には書き上げる演出を掛けない（利用者が決めた仕様）。伏せられているあいだは草稿として描き、部品が足されていく動きが段階的な出方になる。草稿のイベントを持たない呼び出し（疑似セッションの `a2ui-surface-sample` など）でも、`report` が届いてからターンが閉じるまで記録の部品で草稿を描くので同じになる。確定で足される検証結果・図・合図の行・所要時間にも演出は掛けず、確定版への入れ替わりで本文全体に掛け直すこともしない。旧い版（Markdown の欄）の `report` は草稿にならず、演出は今のまま掛かる。測定は未決 4。
- 草稿の「書いている」は立ち絵だけが言う（`reportDrafting` が `drafting` のあいだだけ）。草稿の面は中間レポートと同じ破線の箱（`main-step is-interim`）に入れ、ラベルは付けない。
- 復元: transcript は assistant の完成メッセージだけで `stream_event` を含まない。tsukumo は会話を保存しない（`docs/requirements/session-restore.md`）ので、草稿について新しく書くものは無い。

### 論点 4: イベントの形

**部品 1 つにつき 1 イベント。形は `{ kind: "report-draft-component", toolUseId, component }`。順序の番号は持たせない。**

- `component` は駆動が `safeParse` を済ませた `A2uiReportComponent`。畳み込みとブラウザは検証済みの型を受け取る。
- 畳み込みが部品の ID で重複を弾く（最初のものを採る）ので、再送・順序の入れ替わりに強い。
- 草稿の状態は畳み込み側（`SessionState.sdkTurn` の `reportDrafting`）が持つ。`ReportDrafting` の `drafting` に `components: readonly A2uiReportComponent[]` を足す。`report-drafting` と `toolUseId` と寿命が揃っているので、同じ場所に置く。
- `report-draft-component` は、同じ `toolUseId` の `drafting` が開いているときだけ積む。開いていなければ捨てる。
- `session-event-kind.ts` に種類を足し、`MODEL_OUTPUT_EVENT_KINDS`（`session-advance.ts`）にも足す。
- 既存の読み手（`use-current-work.ts`・`use-current-step.ts`・`use-work-strip.ts`・`use-character-view.ts`）は `.kind` だけを見るので壊れない。
- 駆動から出たイベントは `CallReview.pass` を通る。`ReportReview.pass` の `default` が素通しにし、`ledger.observe` も無視するので、差し戻しの帳面は動かない。
- `pnpm run test:e2e:update` が要る（セッションイベントの種類が増える）。

### 論点 5: 切り出しの状態の置き場

**塊ごとの切り出しの状態は、駆動のセッション 1 つにつき 1 つの intake（`ReportDraftIntake`）が持つ。**

- `relayMessages` が既に `titleIntake`・`ledgerIntake` を持つ（`src/server/session-driver/adapter/sdk/sdk-driver.ts`）。同じ置き方で、`observe(message)` が `SessionEvent` の並びを返す。
- `toSessionEvents` と `reportDraftingEvents` は状態を持たない関数のまま残す。`stream_event` の分岐は復元（`session-restore.ts`）も通る共有の変換なので、状態を足さない。
- intake は、メインの `report` の `content_block_start` で `index → { toolUseId, 切り出しの状態 }` を登録し、同じ `index` の `input_json_delta` の `partial_json` を読み手に渡す。閉じた部品を `safeParse` して `report-draft-component` にする。`content_block_stop` と `message_start` で登録を捨てる。`parent_tool_use_id` があるもの（サブエージェント）は見ない。
- 読み手は計測の道具として `scripts/runtime/` に置かれていて、`src/` から読めなかった。作り直さず、同じ読み手を `src/server/report/core/body/a2ui-component-splitter.ts` に移した。
- 旧い版の `report` は `components` のキーを持たないので、読み手は何も出さない。「対象は `a2ui` の版だけ」は引数の形で自然に成り立つ。
- 会話の内容: 断片と切り出した JSON 文字列は intake のメモリだけに置き、ログにもファイルにも書かない。出てくるのは検証済みの部品だけで、いまの `report` イベントと同じ取り扱い（`docs/coding-standards/conversation-content.md`）。

## 採らなかった案

| 案                                         | 採らなかった理由                                                                                     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| 差し戻された草稿を薄く残す                 | 差し戻した呼び出しは記録に残らない。出し直しの草稿と同じ内容が 2 つ並び、画面が記録と食い違う        |
| 差し戻しの判定を待ってから描く             | 段階描画をやめることになる。利用者が段階描画を採ると決めたので比べない                               |
| 累積した部品の一覧を毎回運ぶイベント       | 部品 21 個で転送が部品数の 2 乗に増える。1 部品 1 イベントで足りる                                   |
| 順序の番号を持たせる                       | ID で重複を弾けば足りる。番号を持たせると、欠けた番号の扱いを畳み込みが決めることになる              |
| 草稿を記録（`SessionRecord`）に積む        | 差し戻し・中断で取り消すときに、積んだ記録を消す手が要る。目次と演出も草稿を除く条件を持つことになる |
| 構造の規約を草稿の段階で判定して描き分ける | 規約は部品が揃わないと判定できない。判定は handler の 1 か所に残し、草稿は辿れるものを描くだけにする |
| 草稿にも筆の演出を掛ける                   | 部品が閉じるたびに足されること自体が段階的な出方で、確定版の筆は読み終えたものを書き直す             |

## 未決

1. 確定版との見た目のずれを許容できるか。草稿の内容部品は図表番号・傍注の番号なしの Markdown になる（番号は部品の並び全体から取るので途中では付けられない。`src/browser/domain/main-view/a2ui-report-view.ts`）。確定版への入れ替わりで番号が現れ、頭の欄（時間・合図の行）が足され、最終レポートは final-first の並びに入れ替わることがある（これは今の確定版の着地と同じ動き）。ブラウザの実装が目視で確かめ、許容できるかを決める。
   - 結果（2026-10-28、疑似セッション `a2ui-staged-draft` の目視）: 許容した。草稿の内容部品の番号は届いた範囲の通し番号になり（届いた表に「表 1」が付く）、図・合図の行・所要時間は確定版で足される。確定版への入れ替わりで検証結果の欄が足され、最終レポートが先頭へ移る。スクロール位置は先頭のままで、横のはみ出しは 1440・600 の幅とも 0px だった。
2. 許容できないときの番号つきの草稿。部品の一覧から旧い版の引数の形を組む `a2uiReportInput`（`src/server/report/core/body/a2ui-report-message.ts`）を `src/shared/` へ移し、ブラウザが草稿の部品から番号つきの見え方を作る。移すと共有層に変換が増えるので、必要と分かってから別の課題にする。
   - 結果: 草稿にも番号を付けるため、部品の一覧から欄の引数を組む変換を `src/shared/report/` の `a2ui-report-input.ts`（`a2uiReportFields`）へ移した。駆動の `a2ui-report-message.ts` とブラウザの `a2ui-draft-view.ts` の両方が読む。
3. 草稿の部品の増え方が演出の代わりとして足りるか。短い報告では差が小さい（記録の「効果」）。使われ方を見て、段階描画を長い報告だけに絞るかを利用者が決める。
4. `a2ui` の `report` で書き上げる演出をどう扱うか。現状を `capture-view.ts --scene <場面> --reveal-at 300` で測った（2026-10-28）。

   | 場面                                                                        | 版               | 草稿                                               | `data-revealing`        |
   | --------------------------------------------------------------------------- | ---------------- | -------------------------------------------------- | ----------------------- |
   | `report-blocks`                                                             | 旧い（Markdown） | なし                                               | 出る                    |
   | `a2ui-sections-sample`                                                      | 旧い（Markdown） | なし                                               | 出る                    |
   | `a2ui-surface-sample`                                                       | `a2ui`           | `report` が届いてから閉じるまで                    | 出ない（15 秒待っても） |
   | `a2ui-staged-draft`                                                         | `a2ui`           | 部品ごと                                           | 出ない                  |
   | `a2ui-same-update`（`report`・`tool-finished`・`turn-finished` が同じ更新） | `a2ui`           | 疑似セッションの駆動では確かめられた限り描かれない | 出ない                  |
   - 同じ更新で届く例外（草稿が一度も描かれず演出が出る）は、疑似セッションで再現しなかった。保留中の `report` は `heldReportDrafts`（`main-view.ts`）が `a2ui` の面なら草稿に数えるので、草稿のイベントが無くても `draftedToolUseIds` に入る。実ブラウザの実 SDK では未確認だが、(b) の「草稿が描かれない」条件は作れていない。
   - 草稿と確定版の部品の ID は一致する（同じ `report` の引数から作るため）。ただし確定で足される検証結果・図・合図の行・所要時間は、`Report` の根の欄から組まれ別の部品ではない。ID では見分けられず、(c) は描いた結果の差分を取る作りになる。
   - 立ち絵の「書いている」は草稿が伸びるあいだは画面と噛み合う。確定版の入れ替わり以降は「書いている」が終わっているので、演出が無くても食い違わない。
   - 結果（2026-10-28）: (a)「やめて今の挙動を仕様にする」に決めた。見た目の動きは草稿の部品が増えることに任せる。(b) は条件を作れず成り立たず、(c) は部品 ID で見分けられず描いた結果の差分が要り、(d) は読み終えた本文を書き直す。コードの変更は無く、実装の課題も登録しない。短い報告での動きの小ささは未決 3 で見る。

## 影響

- `SessionEvent` に `report-draft-component` が増え、`ReportDrafting` の `drafting` が `components` を持つ。`pnpm run test:e2e:update` が要る。
- 駆動に `ReportDraftIntake` が増え、読み手が `scripts/runtime/` から `src/server/session-driver/core/` へ移る。
- ブラウザは草稿を `sdkTurn` と伏せた記録の `report` から読み、`a2ui` の面へ部品が届くたびに流す。確定版は同じ `toolUseId` の草稿があったとき `reveal` を偽にするので、`a2ui` の `report` には書き上げる演出が出ない。これは決めた仕様で、演出を足す課題は無い。
- 記録の `report` の `toolUseId` がステップ（`MainViewStep.origin`）まで通る。
- 後段の課題（駆動とイベントの実装・ブラウザの草稿描画の実装）の本文は、この ADR の「決めたこと」に揃える。
- 0031（欄ごとの描画と演出・目次の区切り）・0039（`report` を A2UI で受けて描く）は覆さない。0039 の論点 4 (d)「段階描画は別の測定に預ける」を、この ADR が引き取る。
