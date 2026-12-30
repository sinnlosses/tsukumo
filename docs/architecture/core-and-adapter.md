# アーキテクチャ詳細: core と adapter

ステータス: **正典**。入口は `docs/architecture.md`（全体構造の入口と、子のファイルの一覧）。

責務: 判断（core）と境界（adapter）の境目、SDK に触るファイルの分け方、代の持ち物、ツールで受け取るものと使い捨ての `query()` の形など、1ファイルを読んでも分からない横断の規則を持つ。
読む時: サーバ側の判断と境界をどう分けるか、SDK に触るファイルやツールを受け取る手続きをどう書くかを決めるとき。
直す時: core と adapter の境目・SDK の分け方・代の持ち物・ツールや使い捨ての `query()` の形を変えたとき。

## core と adapter

サーバ側は機能ごとのディレクトリの中が `core/`（判断）と `adapter/`（外の世界に触る境界）に
分かれている（「サーバの機能と、機能どうしのエッジ」）。各ファイルの持ち物はそのファイルの冒頭と
doc コメントが正典で、機能の数え方・契機・上限は `docs/requirements.md`（成果と日記は 4.11、
見直しは 4.12）。ここには、1ファイルを読んでも分からない横断の規則だけを置く。

**境目の基準は「`shared` の語彙で書けるか / SDK の語彙を名乗るか」。** 駆動の契約
（`SessionDriver` と `SessionDriverOptions`）は `session-driver/core/session-driver.ts`、SDK の実装は
`adapter/` の `sdk-` で始まるファイル。`core` の契約は何がどの順で載るかを決めずに受け取るだけに
する（`systemPrompt` の append は文字列で受け、組むのは `takeSystemPromptAppend`。`docs/architecture/character-pack.md`）。
疑似セッションを流す `fake-driver.ts` も同じ契約で、`session-manager` はどちらが動いているかを知らない。

**SDK に触るファイルは、SDK のどの機能に触るかで分ける**（import してよい先は
原則3）。駆動の `session-driver/adapter/` に `query()`・ツール・セッションの一覧・
`/context` の内訳の4つがあり、`sdk-driver.ts` 以外を呼ぶのは駆動と配線だけ。使い捨ての `query()` は、
ツールを持たせるものはそれを使う判断と同じ機能に置き（`sdk-diary.ts` / `sdk-usage-review.ts`）、
形を指定して1回聞くだけのものは共有モジュールの `sdk-structured-query.ts` を通す。

- **原則3の例外: 共有モジュールの `server/adapter/` 直下の `sdk-*` は、どの機能の語彙も名乗らない使い捨ての問い合わせの関数だけ**
  （`sdk-structured-query.ts` と、足跡を残すラッパーの `sdk-throwaway-query.ts`）

- **`sdk-message.ts` は SDK の型を import しない。** 依存を機能の `adapter/` 直下（または `adapter/sdk/`）の `sdk-` で始まる
  ファイルに閉じるため、届くメッセージは `unknown` で受けて検証する（外部由来の値なので、どのみち構造は
  信用しない）。おかげで変換のテストは SDK を起動しない
- **SDK のイベント種別は増えうる。** 旧方針で transcript の `type` が実際に増えたのを観測して
  いる（1日で5種類増えたことがある）。**知らないものは無視して落ちないこと**
- **ホストのポートにあるのは `showView` と `openFile` の2つと、任意の操作 `noticeView`**（ペインの分割・
  文字送信・キー送信は撤去し、`openFile` は後から足した。見せたビューを閉じる手段と、
  まだ見えているかを問う手段と、見せたタブを前に出す手段（`bringToFront`。ページの中からはホストのタブを前に出せず、
  `showView` の呼び直しはフォーカスを移さない）は `showView` の結果に付く。`noticeView` を持つのは cmux だけ。
  `docs/architecture/adr/0123-cmux-view-notice.md` → 0197）。ここに操作を足す前に、ページ側で完結しない理由があるかを確かめる
- **ターミナルへ文字やキーを送る経路（合成入力）には戻らない**。claude の端末には届かなかった
  （理由と実測は `docs/architecture/adr/0008-sdk-instead-of-tui.md`）

**2つのファイルが共有する定数は、読む側の層で配置先を決める。** `core` と `adapter` の両方が読む
ものは `core` に置き、`adapter` がそこから取る（`TSUKUMO_MCP_SERVER_NAME` / `SPEAK_TOOL_NAME` は
共有モジュールの `src/server/core/tsukumo-tool-name.ts`。`core → adapter` は禁止なので逆には置けない）。両側と画面が読む既定値は
`shared` の1箇所（既定の effort は `BUILTIN_SESSION_DEFAULT.effort`）で、adapter は自分の定数を持たない。

**代のあいだだけ意味のある勘定は、駆動1代ぶんの持ち物（`SessionGeneration`）に集める。**
起こし直し（`restart`）はそれを丸ごと作り直すことで、勘定を1つずつ空へ戻す行を持たない
（足した勘定を `restart` へ戻し忘れても型は落とさないため）。配る束・日記の書き手は代をまたがず、
コンテキストの内訳を書いた印・依頼の原寸の格納先・トークンの累計の基準（セッションIDごと。
続きから起こしたセッションの累計は transcript から続くので、基準を忘れると最初のターンが
再計上になる）がまたぐ。代を閉じたあとに届いたイベントは捨てる。

**イベントを受けて何かを記録するものは、その概念のファイルへ寄せる。** `token-usage.ts` /
`context-usage.ts` は書き込みの関数の契約と走行中の勘定を、`chat-archive-entry.ts` は「どのイベントを
アーカイブの1行にするか」を持つ。どちらのモードか・セッションIDが決まったあとかの門は
`session-event-record.ts` の `recordSessionEvent` が持ち、`session-generation-start.ts` に残るのは
それを呼ぶ順と、復元した再生では呼ばないこと（再生は記録に数えない）だけ。

**ツールで受け取るものは、同じ形で受ける**（`report`・見直しの2つ・`diary`）:

- **引数の検査は境界で2段階**。型・列挙・整数は zod の形で SDK が先に断り（handler は呼ばれない）、
  形の外の条は `core` の窓口が断る。断るときは理由と直し方を `isError` 付きで返し、モデルが
  書いた文面は写さない。**断った呼び出しは状態を変えない**。受け付けたら `"ok"` だけを返す
  （見直しのフェーズだけは、見送った提案の識別子を続けて返す）
- **イベントを作るのは、預かりが要るかで決める。** 差し戻しの判定が出るまで預かる `report` は
  `assistant` メッセージの変換（`sdk-message.ts`）が作る。預かりの要らない見直しと日記は、検査を
  通したときに handler が流し、変換はそのツールを知らない。handler が流したものは復元の再生に
  出てこないので、起こし直すと状態は初期値から始まる（見直しの欄だけは `restart` が残す）。
  見直しの2つは仕事の会話には載らず、見直しの使い捨ての `query()` にだけ載る
- **`speak` のセリフは MCP の handler ではなく `assistant` メッセージの変換から取り出す。**
  handler は `"ok"` を返すだけにして、イベントの流れを1本に保つ

**使い捨ての `query()`**（日記・雑談の定着・おすすめのカード・迎えの挨拶・迎えの反応・キャラクターの生成・トークン消費の見直し・提案の実行・受付の原稿の9種。列挙は `ThrowawayQueryKind`）は、会話の駆動と次の形で切り離す:

- `systemPrompt` は文字列で丸ごと置き換え、組み込みのツール・設定・セッションの保存を持たせない。
  ただし見直しと提案の実行は、同梱のスキルを読ませるために `claude_code` の preset に人格と役目を append し、
  組み込みのツールは `allowedTools` で押すボタンごとに絞って `permissionMode: "dontAsk"` でほかを断る
  （`docs/architecture/adr/0029-usage-review-own-query.md`）
- 使用量はトークン消費の記録に混ぜない（記録は会話の `query()` の累計の差で、混ぜると差が崩れる）。
  1回ごとの種類・所要・トークンの数・結果の種類は、別の「使い捨ての問い合わせの記録」に残す（本文は書かない）
- 疑似セッション（`TSUKUMO_DRIVER=fake`）では起こさない（書き手の出どころで「起こさない」を選ぶ。
  見直しは疑似セッションに書いた手順を流し直す）
- 書く関数は起こせない・中断・時間切れ・形の崩れでも reject せず、「作れた／作れなかった」に畳む
  （常駐プロセスは落ちない）。日記の書き手は代の持ち物で、代を閉じると中断する。見直しの走りは代の持ち物
  ではなく、起こし直しをまたいで続き、流すイベントは流すたびにその時点の代へ届く
- 渡した文面も受け取ったものもログに書かない（「会話内容と安全」）
