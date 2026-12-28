# アーキテクチャ詳細: shared（両側が共有する契約）

ステータス: **正典**。入口は `docs/architecture.md`（全体構造の入口と、子のファイルの一覧）。

責務: サーバとブラウザが共有する契約（イベント・状態・コマンド・フレーム・版）について、コードから読み取れない決定を持つ。
読む時: `SessionEvent`・`SessionState`・コマンドの契約・`ServerFrame`・版を足す・変えるとき。
直す時: イベントの運び方・状態の畳み方・記録の時刻・フレームと版の規則を変えたとき。

## shared

**zod を使うのは境界の書き込み側と封筒だけ。**
コマンドの契約の入力（`src/shared/contract/<機能>.ts`）は**全部 zod が正典**（ブラウザから届く書き込みの
経路なので厳密に見る。`text` の上限もここ）。`ServerFrame` は**封筒だけ** zod で、中身
（`state` / `events`）は送り手を信頼して検証しない。**`SessionEvent` と `SessionState` は zod にしない**（TS の型のまま。
確かめる範囲と壊れたフレームの扱いは `docs/coding-standards/error-input-and-absent-value.md`「同じコードベースの送り手を信頼する」）。
ツールの引数の検査（`work_plan` の `workPlanSchema`）も境界の入力なので zod が正典で、ツールの形はそこから作る。
使い捨ての `query()` に渡す構造化出力の schema も、受け取った値を検査する zod の形から導く（`src/server/core/query/structured-output-schema.ts`）。
境界（WebSocket の両端）で1回だけ検証し、中では検証済みの型を使う。`shared` の中に `node:` も
`document` も持ち込まない（「層と依存の向き」）。

### SessionEvent

`SessionEvent` の一覧とフィールド、各イベントの出どころは `src/shared/session/session-event.ts` と、
概念ごとに分けた `session-event-*.ts` の型定義（`kind` ごとの doc コメント）を正典とする。ここに残すのは、コードから読み取れない決定だけ。

**イベントは時刻を持って送る**（`StampedEvent`）。`at` はサーバの時計で、reducer は
`applySessionEvent(state, event, at)`。**ブラウザ側で時計を reducer に渡さない**（両側の状態が同じに
なるように、時刻はイベントの発生側が決める）。

**`tasks-changed` は差分を運ぶ**（`TaskSummaryChange`: 変わった・増えた課題の全文 `upserted`、消えた ID `removed`、並びの `order`）。
全件は `hello` の `SessionState.tasks` が持ち、差分はサーバの見張り（前回知らせた一覧と比べる）が作り、`advanceSessionState` が ID をキーに当てる。

**`token-usage` は `events` フレームに登録しない**（姿を変えず、行き先はサーバの記録だけ）。**`apiTrouble` が `none` の姿に `step-usage`・`token-usage` を畳むと、`advanceSessionState` は同じ参照を返す**（ブラウザの `receive` が参照の同一で早期終了できるように。他のモデル出力のイベントは畳み込みで姿を作る）。

**`state.model` は `init` を待たずに先回りで更新する**（`/model` を送ったそのターンの `init` はまだ古い
モデルを返す）。`assistant` に乗る `local_command_run` の `args` が `MODEL_ALIASES`（「ClientCommand」）と完全一致する
ときだけ更新する。**`local_command_run` を持たない古い SDK ではこの経路が黙って効かなくなり**、テストは
通ってしまうので、SDK の下限を下げるときは確かめ直す（版の実測は `docs/history/decision.md`
「design.md 2〜11章（約1000行へ締めたときに落とした経緯と実測）」）。`session.setModel` も同じ
`model-changed` を使い、駆動が確定を待ってから出す（駆動を経るのでローカル echo の禁止には当たらない）。

**`request` は文面だけでなく、添えた画像のコピー（`images: string[]`）も運ぶ**（`docs/requirements.md`
4.10）。**原寸は載らない** — 原寸はモデルへ渡ったあとサーバのメモリの格納先（`prompt-image-shelf.ts`）に
直近ぶんだけ残る。コピーを作るのはブラウザ側で、**サーバは画像を加工しない**。
**添えた文書（PDF・テキスト）は名前・種類・大きさの札（`documents`）だけを運ぶ。** 形は
`src/shared/session-driver/prompt-document.ts` の `RecordedPromptDocument`。**中身は載らず、格納先も通らない** —
中身はモデルへ渡ったあと claude の transcript にだけ残り、復元はそこから札を作り直す（`docs/requirements.md` 4.10）。

**`character-changed` は、いま出しているパックの姿と一緒に全パックぶんの一覧（`packs`）を運ぶ。**
**一覧だけの別のイベントにはしない**（契機が重なり、分けると片方を出し忘れたときに一覧と姿がずれる）。
ターンの中では流れない。1件の形・配り直す契機・素材の URL は `docs/architecture/character-pack.md`「パックの一覧と素材の URL」。

**API の不調は3つのイベントと `turn-finished` の `outcome` で運ぶ**（`api-retry` / `api-error` /
`rate-limit-changed`、`outcome: completed | interrupted | failed(cause)`。型は `src/shared/session-driver/turn-failure.ts`）。

- **`api-error` だけではターンの失敗にしない**——Claude Code が立て直して続けることがあるので、失敗かどうかは
  `result` を写した `outcome` が決める
- `result` は API のエラーの種類を持たないので、**種類を足すのは畳み込み**（そのターンの `api-error`、
  無ければ最後の `api-retry`、どちらも無ければ `unknown`）。変換（`sdk-message.ts`）は状態を持たない
  1メッセージ1変換のまま保つ
- **中断は失敗にしない**（`error_during_execution` は、`terminal_reason` が中断なら `interrupted`。
  `terminal_reason` が無いときは、tsukumo がそのターンに中断を送っていたときだけ `interrupted`、送っていなければ失敗。
  transcript から組み直すときは送った事実が分からないので、理由の無いものは失敗になる）
- **運ぶのは型の決まった値だけ**で、`result` の `errors` の自由文は契約に入れない（`docs/requirements.md` 4.1）

### SessionState

`SessionState`（`src/shared/session/session-state.ts`）の各フィールドと理由は、その型（および
`TurnProgress` / `CharacterInfo` など内訳の型）の doc コメントを正典とする。ここに残すのは、
`SessionState` の外側にある決定だけ。

**`connection`（接続中／切断中）は `SessionState` に入れない**（サーバ側に意味が無いため）。
ブラウザだけが持つ状態で、`src/browser/stores/session.ts` の `SessionStoreState` が `SessionState` と
同じ store に相乗りさせて配る。

**畳み込みの規則は `shared` の側が持つ**（`speeches.slice(-1)`・`speechCalledInTurn`・
`MAX_SESSION_STATE_TURNS` の記録ウィンドウ）。**記録（`SessionRecord`）を依頼の区切りでターンに割るのは
`src/shared/session/turn.ts` の `splitIntoTurns` だけ**で、メインビュー・ターンごとのセリフ・依頼の手順・記録
ウィンドウはその並びの上で自分の形に変え、依頼より前の記録（`PRE_REQUEST_TURN_ID`）をどう扱うかも各所が決める。

**成果は `SessionState` に入れない。** 成果の画面の中身は、画面が開いているときにブラウザが読み取りの
手続き（`achievement.day` / `achievement.calendar` / `achievement.diaryIndex`）で取りに行く（状態に入れるとどの画面でもフレームと
再接続のたびに運び、数えるのに `bd` を何度も起こす）。応答の決まり:

- **応答はサーバの今日（`today`）を持つ。** 日の境目を決めるのはサーバの `local-time.ts` の1箇所で、
  ブラウザは時計を読まず、「次の日」を押せるかと「今日へ」を出すかを `today` との比較で決める
- **読めないものは応答の値で伝える**（画面に何を出すかは `docs/requirements.md` 4.11「数えられない・読めないとき」）。
  数えられない場面は `{ kind: "unknown" }`（200）、
  **数える途中の `bd` の失敗は 503** で、部分的な数を配らない。日記が読めないのは `unreadable` として数と一緒に配る
- 入るのは数・タスクの ID と `summary`・日付と日記だけで、会話の文面は
  入らない。起動トークンが要る（「会話内容と安全」）
- **書き込みは `achievement.reply` の1つだけ。** 日記を読んだ利用者のひとこと（`{ date, body }`。空の `body` で消す）を
  その日の日記のファイルに残し、受け付けないとき（140字を超える・改行を含む・日記が無い・日記が読めない・保存できない）は
  `REPLY_REJECTED`（422）を理由つきで返す。会話の文面ではないが利用者が書く文なので会話の内容と同じに扱い、
  手続きのログ・診断の記録・イベントに文面を出さない。起動トークンが要る。書いたあと画面は `achievement.day` を取り直す

**経過時間**は `turn` が持つ時刻から browser が計算する（`SessionState` に秒数は入れない）。

**API の不調の持ち方**。3つに分けて持つ。消える理由がそれぞれ違うため:

- **`apiTrouble`**（`src/shared/session-driver/api-trouble.ts`）は**いまのターンの中だけ**の状態。ターンの境目と、
  **モデルが何かを出したとき**（`MODEL_OUTPUT_EVENT_KINDS`）に下ろす。呼び直しが実った合図は SDK から
  来ないので、応答が届いたことを合図の代わりにする
- **`rateLimit`**（`src/shared/session-driver/rate-limit.ts`）は**セッションを通した**状態で、次の
  `rate-limit-changed` が来るまで持つ（戻る時刻を過ぎても、戻ったかは次の知らせでしか分からない）
- **失敗の理由**は `turn` の `finished` の `ending`（次の依頼まで）と、記録の `turn-failure`（記録ウィンドウから
  落ちるまで）の2か所に残す
- 利用者が止めたやり取りは、記録の末尾の `turn-interrupted`（中身は持たない。どこで止めたかは最後の `work-plan` の
  記録から導く）で完了と見分ける。失敗の理由ではない

**記録の時刻**。記録のうち**依頼（`request`）とセリフ（`speech`）の2種類だけ**が `time: RecordTime` を
持つ。読むのは雑談のログ（`docs/architecture/screen-design.md` 13.7「時刻と日の区切り」）と、仕事の流れの声の定位置（迎えの挨拶の時刻）で、
仕事のメインビューへ渡す形（`MainViewEntry`）には載せない。

- **形は判別可能な合併型**（`RecordTime`）: `stamped` は起きた時刻が分かり、`recovered` は前のセッションを
  組み直したが transcript の `timestamp` から時刻を戻せたもの、`restored` は時刻が分からないもの
  （`at?: number` にしない）。時刻を読む側は `recordTimeAt` で `stamped` と `recovered` を同じに読む
- **時刻を打つのはサーバ**（イベントの `at` をそのまま写す）。畳み込みの中で時計は読まない（「SessionEvent」）
- **ほかの種類には足さない**（雑談のログが拾わないうえ、記録を作る場所すべてに時刻の出どころが要る）
- **復元した記録の時刻は transcript の `timestamp` から戻す**（`getSessionMessages` が型に無い
  `timestamp` を各メッセージに載せて返す。アーカイブと文面で突き合わせない）。読めないメッセージの
  出来事は「分からない」に倒し、推し量らない
- **組み直した出来事は `RestoredEvent`（出来事と、読めた時刻か「読めない」）で運び**、`applyRestoredEvents` が
  順に畳む。読めた出来事で登録した記録の `stamped` は `recovered`、読めなかった出来事のものは `restored` に
  写し替える。読めない出来事は直前に読めた時刻（まだ無ければ今）で畳む。流し直した時刻を記録に残すと、
  起こし直した直後のログが全部「いま」に見える

**`session-advance.ts` は純粋な畳み込み。** 姿から導くだけのもの（メインビューに出す形・`/`
補完の候補）は `browser/domain/main-view/main-view.ts` と
`shared/session/command-suggestion.ts` に分けてある。状態を持つのはサーバ側の `session-manager` と
ブラウザ側（`browser/stores/session.ts` の zustand の store）だけで、「イベント1件でどう変わるか」はすべてここのテストで守れる。

**種類ごとの畳みの表は族ごとの `session-advance-*.ts` に分ける**（設定は `session-advance-setting.ts`、
レーンは `session-advance-workflow.ts`、診断と拒否は `session-advance-diagnostic.ts`）。`session-advance.ts` は
表を合わせて引き、ターン・記録・セリフ・API の不調の芯（`apiTrouble` を下ろす判断）を持つ。種類の欠けは、
合わせた表を `SessionEventFolds`（`session-advance-fold-table.ts`）で受ける型検査が落とす。

**1つの機能だけが動かす欄の畳み方は、その機能の `shared/<機能>/` に置く**（日記の `applyDiaryEvent` の形）。
当てるのは、その機能のイベントだけで動き、値の置き換えより多い判断を持つ欄の組だけで、値を写すだけの
イベントは族の表に置く。記録から導く今のワークプランの畳み方（`nextWorkPlan`・`currentWorkPlan`）は
`shared/session/work-plan-fold.ts` に1つだけ置き、`session-advance.ts` とサーバの差し戻し（`WorkPlanReview`）は
その結果を読む。

- **`SessionState` の形は平らなまま変えない。** 部分の reducer は自分の欄だけを受けて返し、`SessionState` を
  受け取らない（別の部分の状態が要るときは入口が値にして渡す）
- **またがるイベント**（`turn-finished`・`session-ended`・`conversation-cleared`）は
  `advanceSessionState` の1つの `case` で畳み、各部分は名前の付いた関数で反応を出す（入口の `applySessionEvent` は
  それを呼んでから、吹き出しが出し始めた反応を記録に登録する）
- **テスト**は部分の reducer を直に呼ぶものを `test/shared/<機能>/` に置き、`session-advance-*.test.ts` には芯と、
  委ねていること・またがるイベントの効き方だけを残す

理由・分けないと決めたもの（`sdk-message.ts`）・採らなかった案は
`docs/architecture/adr/0021-feature-state-fold-in-feature.md`。

### ClientCommand

**節の名前は移す前のまま**（コマンドの和 `ClientCommand` は手続きへ移して消えた）。コマンドの一覧と
入力は機能ごとの契約 `src/shared/contract/<機能>.ts`（zod。「shared」の冒頭の決定どおりここが正典）、束は
`src/shared/rpc.ts` の `commandContract` を見る。どの機能が受けるか・断る条件は
「コマンドの受け手と手続きの置き方」。

- `text` の上限は `MAX_PROMPT_TEXT_LENGTH`（`src/shared/contract/session.ts`）
- `images` は**原寸とコピーの対**（`PromptImage`。`src/shared/session-driver/prompt-image.ts` が正典）。値そのものは
  `docs/requirements.md` 4.10 が正典。**1枚も無いのが普通**なので、field ごと省いた形も受け取って空に
  畳む。WebSocket の `maxPayload` は原寸が上限まで全部通る大きさにしてある
- `documents` は PDF とテキストの文書（`PromptDocument`。`src/shared/session-driver/prompt-document.ts` が正典）。
  受け付けるのは API の `document` ブロックの `Base64PDFSource`・`PlainTextSource` に載る形だけで、上限と
  件数（画像と合わせて `MAX_PROMPT_ATTACHMENTS`）は `docs/requirements.md` 4.10 が正典。`images` と同じく
  field ごと省いた形も受け取って空に畳む
- `PermissionMode` と `ModelAlias` の値の一覧は **`shared`（`src/shared/session/run-setting-value.ts`）に1つだけ
  置く**。SDK の型との一致は `core` 側のテストで守る

### ServerFrame

`ServerFrame` の一覧とフィールドは `src/shared/frame.ts` の型定義（`type` ごとの doc コメント）を
正典とする。

- `protocolVersion` が browser の `PROTOCOL_VERSION` と違えば、browser は会話の画面の代わりに
  「ページを読み込み直してください」を出し、以降の `events` を畳まない（起こし直したプロセスと古いタブの
  組み合わせで起きる。画面だけ差し替わった道は`docs/architecture/build.md`の指紋で塞いだが、塞ぎ損ねたときは上げ直すまで
  直らないので、知らせにはそれも書く）。版の合う `hello` がまた届けば戻る

### 宛先の番号と概況

**購読・コマンド・`/rpc` の読み取りは、番号（`SessionSlot`）の指すセッション1件に届く。** 番号はどの手続きの意味にも属さない宛先なので、
契約の入力には入れず、ヘッダ（`src/shared/view-server/session-socket.ts` の `SESSION_SLOT_HEADER_NAME`）に載せる。
購読 `frame.subscribe` だけは、流す件を選ぶことが手続きの意味なので、入力 `{ slot? }` に持つ。

| 番号              | 購読           | コマンド  | `/rpc` の読み取り |
| ----------------- | -------------- | --------- | ----------------- |
| 欠けている        | 並びの先頭の件 | `REFUSED` | 並びの先頭の件    |
| 指す件が無い      | `REFUSED`      | `REFUSED` | 404               |
| 1件も並んでいない | `REFUSED`      | `REFUSED` | 「取れない」の値  |

- 欠けた番号を購読が受けるのは、番号を知らない版のタブにも `hello` を返すため（「版と互換」）。`/rpc` が受けるのは、
  ページが最初の `hello` より前にも読むため。コマンドは書き込みなので、宛先を推し量らずに断る
- ページは、宛先を明示しないコマンドと `/rpc` に、**最後に `hello` を描いた番号**を載せる。購読を付け替えてから新しい `hello` が
  届くまでの依頼が、まだ画面に出ていない件へ届かない
- 番号を見ない手続き（`src/shared/rpc.ts` の `serverContract`）は、押し出しと、レジストリに加える・閉じる・全件ごとサーバを終える・起こし直す `sessionRegistry` と、受付の `taskIntake` だけ。
  `sessionRegistry.add` が受ける cwd は、レジストリにある件の cwd と同じ文字列か、一覧に加えたプロジェクトのレーンでない作業ツリーのパスだけ
  （ページから任意のディレクトリで claude を直接には起こせないように。プロジェクトを加える条件は `docs/architecture/adr/0186-project-headed-sidebar-and-icon-column.md`「論点 2」）

**全セッションの概況（`SessionOverview`）は、別の購読 `frame.overviews` で流す。** フレームに混ぜないのは、購読する件を付け替えるあいだも
概況を途切れさせないため。最初に全件（`all`）、以後は変わった件（`changed`）と外れた番号（`removed`）を流す。
件が加わったときは `all` で並びごと流し、ページは並びを推し量らない。保存から戻す途中の件と戻せなかった件（`SessionRestoration`）は
まだ `SessionOverview` を持たないので、`all` の別の欄に載せる。会話の本文は入れず、サーバもページも書き残さない。

### 版と互換

`PROTOCOL_VERSION` は整数1つ。**イベントの追加は版を上げない**（知らない `kind` は reducer が
無視する）。既存イベントの形を変える・状態の形を変えるときと、要求の宛先の載せ方を変えるときだけ上げる。
`frame.subscribe` の名前・番号の無い呼び出しに `hello` を返すこと・`hello` の封筒は、版をまたいで変えない
（古いタブが版の食い違いを知る唯一の道。概況の購読を知らない版のサーバに繋いだページも、番号なしの購読に切り替えて `hello` を読む）。
**版が守る範囲は `shared/session/` のイベント・状態・契約に限る。**
描画のためにブラウザだけ（またはサーバだけ）が直接読む値でも、`shared` の別ファイルを経て両側から届くものは `shared` に置き、片側からしか届かないものだけをそれぞれの層へ置く（どちらも版を上げる理由にしない）。
読み手の数え方は `test/architecture/shared-feature.test.ts` の検査と同じで、直接か `shared` の別ファイル経由かを問わず、型だけの import も数える。
