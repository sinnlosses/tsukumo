# キャラクターパック

ステータス: **正典**。

責務: キャラクターパックの形・探索順・`systemPrompt` の append の並び、画面から書くときの
安全の境界、一覧と素材の URL、会話の記録の保存先を持つ。
読む時: パック・素材・人格・`~/.tsukumo/characters/` に触るとき。
直す時: パックの形・探索・書き込みの規則を変えたとき。

## キャラクターパック

```
characters/<name>/
  character.json     name / portraits（表情 → ファイル名）/ expressions（名前 → 日本語ラベル）/ diaryFont（日記の書体のファイル名）
  persona.md         人格。tsukumo が systemPrompt.append で足す（口調・セリフと詳細の書き分け。セリフの間合いとレポートの記法は core 側）
  *.svg / *.png      素材
  *.woff2 / *.woff / *.ttf / *.otf   日記の書体（任意。`diaryFont` が指す）
```

- **キャラクターの中身は定義が持つ**（原則4）。`speak` の enum と説明は `expressions` から作る。
  `diaryFont` はパックに同梱した書体ファイルだけを指せ、素材と同じ経路（「パックの一覧と素材の URL」）で配る
- **パックは機械の出来事への反応の行（定型文）を持たない**（利用者決定）。再試行・失敗・
  利用上限・待ちの行は、迎えの挨拶とは別の問い合わせが `persona.md` の口調で代（起こした1回）ごとに書く
  （`docs/architecture/display.md` 4.2「出力の分離（セリフと詳細）」）。前の版の `character.json` に残った
  `reactions` の節は読まずに無視する
- **二重適用を避ける**: `applyFlagSettings({ outputStyle: "default" })`（セッション限り）で
  グローバルの出力スタイルを中立に戻してから `persona.md` を足す（実測と採らない案は
  `docs/requirements.md` 4.4）
- **出力スタイル（`~/.claude/output-styles/`）はセッションを起こしたときにしか読まれない。**
  `/clear` では読み直されない（実測）。書き換えを効かせるには tsukumo を起こし直す
- **切り替えは別のパックでセッションを起こし直す**（`speak` の enum も人格も、起こし直せば確実に
  入れ替わる。`startSdkDriver` が `mcpServers` を毎回組み直すので `setMcpServers` は要らない）。
  起こすのは新規のセッションで、そのパックの前のセッションへは切り替え画面から戻る
- **キャラクターごと・モードごとに別のセッションを持つ**（印の形と切り替え先の一覧は `docs/requirements.md`
  4.8「鍵」）。印の組み立ても読み取りも `session-driver/core/session/session-mark.ts` の `sessionTag` /
  `readSessionMark` 1箇所で、配線（`src/wiring/session-launch.ts`）はそれを一覧を出す側と付ける側の両方に渡す

**パックを扱う adapter は `src/server/character-pack/adapter/` で概念ごとに分ける**: 読む（`character-pack.ts`）・
素材を配る（`character-pack-asset.ts`）・変えてよいかと消すと何が起きるか（`character-pack-permission.ts`）・
一覧と警告（`character-pack-list.ts`）。

**探索先は3箇所で、同名は後ろが勝つ**（`listCharacterPacks`）:

| 順  | 配置先                            | 中身                                                                                          |
| --- | --------------------------------- | --------------------------------------------------------------------------------------------- |
| 1   | 同梱の `characters/*`             | `tsukumo` / `tsukumo-spirit` / `chou` / `shirasuzu` / `andon` / `karakasa` / `kureha`（自作） |
| 2   | `~/.tsukumo/characters/*`         | **画面から作ったパック**（全プロジェクト共通）                                                |
| 3   | 起動先の `<cwd>/characters/local` | そのプロジェクトで用意した素材（1つ固定のまま）                                               |

名前が `parseCharacterPackName` を通らないディレクトリ（日本語・空白入りなど）は一覧に載せず、警告を1行出す。`session.switchCharacter` も同じ規則で見る。

**定義の読めない版は、同名の読める版を隠さない。** `character.json` が JSON として読めない（BOM・末尾カンマ・0バイト）か、
最上位がオブジェクトでない版は、同じ名前の下の版が読めればそちらを出し、読める版が無ければ定義の無いパックとして出す。
どちらでも最優先の版が読めなければ `unreadableDefinition`（`problem` と `place`）を付け、一覧とキャラクター画面に理由を出す
（文言は `docs/architecture/screen-design/character-screen.md`）。知らせのあるパックは `isEditableCharacterPack` が false で、
画面からは写しも書き込みもしない。一覧を読んだあとに手で壊した場合に備えて、書き込みの側（`applyEdit`）も書く直前に読み直し、
読めなければ人格も含めて何も書かない（読めない中身に1欄を重ねると、ほかの欄が全部消える）。

**`TSUKUMO_CHARACTER` が読めるパックを指さないとき**（ディレクトリが無い・定義が無い・読めない・形が違う）は、名前の形が
不正なときと同じく警告を1行出して同梱の既定で起動する（`readStartupCharacterPack`）。

**`faceAt`（立ち絵の中の顔の位置）は `parseCharacterDefinition` が読む。** x・y が 0〜1 の数の組だけ通し、
それ以外は undefined に畳む。`CharacterInfo.faceAt` へそのまま運び、既定（`DEFAULT_FACE_AT`）へ落とすのは
描く側（`faceOnScreen`）で、画面から書き換える手続きは無い。

**`systemPrompt` の append を組むのは `system-prompt/core/system-prompt.ts` の `takeSystemPromptAppend` 1つだけ**
（寄せた理由は `docs/architecture.md`「新しいコードを置く場所」）。**`persona.md` の全文を fs から
読むのは adapter（`character-pack.ts`）で、組み立てには文字列で渡す**ので、`core` はパックの型も fs
も知らない。並びはモードで入れ替わる:

| 場面                         | append に入る節の並び                                                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 仕事                         | 人格 → セリフの間合い → ワークプラン → レポートの記法 → 質問の書き方 → 語彙の規則 → 拒否のあとの振る舞い → あらすじ → 直近の会話 |
| 雑談（記憶が載るとき）       | 人格 → 雑談の作法 → あらすじ → 直近の会話                                                                                        |
| 雑談（再開・写しが渡し済み） | 人格 → 雑談の作法                                                                                                                |

- **人格が無いパックは先頭が落ちるだけ**（tsukumo 側の規約だけで起動する）
- **人格のすぐ後ろに、立ち絵と背景の絶対パスと「必要なとき `Read` で見る」旨の1節が両モードで入る**
  （`character.json` の `portraits`・`background` から組む。背景が無い定義では背景の行が出ない。
  絵が1枚も無ければ節ごと落ちる。表の並びでは人格の次）
- **記憶の節（あらすじ・直近の会話）は、中身が無ければそれぞれ落ちる**。雑談の載せる条件は
  `docs/architecture/chat-mode.md` 4.9「載せる条件は2つあり、どちらかに当たれば載せる」で、仕事は
  起こすたびに載せる（直近の会話は 16 KiB。同じ節）
- **仕事と雑談は入れ替え**（並べない。理由は `chat/core/chat-manner.ts` の冒頭）

### 画面から作るときの保存先と受け取り方

**書き込み先は `~/.tsukumo/characters/<name>/` の1箇所だけ。** 同梱の `characters/*` と起動先の
`characters/local` はどの経路でも書かず、消さない（リポジトリの作業ツリーが汚れず、権利のある素材が
公開リポジトリに入る経路が生まれない。`cwd` に依存させない理由は `docs/requirements.md` 4.4）。

**画像は data URL を JSON に載せ、いまの WebSocket のコマンドで受け取る。**
`src/shared/contract/character-pack.ts` に手続きを足すだけで、`src/server/view-server/adapter/server.ts` に新しい
書き込み経路を作らない。起動トークンと `Origin` の照合・zod の検証・定型文の `REFUSED` がそのまま効く
（multipart の POST と生バイトの POST を採らない理由は `docs/history/decision.md`
「design.md 7. キャラクターパック（2026-09-27 に仕様を持ち主へ返したときに落とした経緯と採らない案）」）。

| 何                        | 上限                                                                                |
| ------------------------- | ----------------------------------------------------------------------------------- |
| 画像1枚（デコード後）     | 立ち絵・ミニ立ち絵・顔 2 MiB、背景 5 MiB（背景は写真が主な素材なので広い）          |
| 1つのパックが持てる画像   | 表情の数 + 3 枚（ミニ立ち絵・背景・顔）                                             |
| WebSocket の `maxPayload` | 16 MiB（依頼に添える画像の上限で決まる。`docs/requirements.md` 4.10「上限」と同じ） |

- **受け取った文字列をパスにしない。** パックの名前は shared の検査（`parseCharacterPackName`。
  `[A-Za-z0-9._-]` だけ・`.` で始まらない）で検証し、ファイル名は受け取らず種類と形式から組む
  （`<表情>.<svg|png|gif>`・`background.<png|jpg|webp>`・`face.<svg|png|gif>`・`mini.<svg|png|gif>`）。同じ表情の差し替えは
  同じ名前の上書きになる
- **書き込む先のパックはコマンドが名前（`pack`）で指し、サーバは一覧と突き合わせて引くだけ**
  （素材を配るのと同じ `findCharacterPack` の規則。使用中のパックで置き換えた一覧）。名前から
  ディレクトリを組み立てない。無いパック・起動先の `characters/local` と同じ名前のパック
  （`isEditableCharacterPack` が false）は書かず、理由を分けない定型文の `REFUSED` を返す
- **画面から書けるもの**は、見た目と人格の編集13種（表情ごとの立ち絵・画面の差し色・名前と
  自己紹介文・表情の名前〔`setExpressionLabels`。`expressions` の値〕・背景・顔・ミニ立ち絵・ペルソナ〔`setPersona`〕）と、作る・消す。**人格は `persona.md` の
  `## 覚えたこと` の節より前だけ**で、節は受け取らず、書く瞬間のファイルの節をそのまま末尾へ付け直す
  （編集中に雑談が覚えた行を消さない。節の見出しと分け方は `src/shared/character-pack/persona-section.ts` の1か所）。
  `persona.md` が無いパックでも、書けば作る。上限は 8000 文字。効くのは次に起こすセッションから。
  作るときもペルソナと自己紹介文（`tagline`）を受け取り、空でなければ `persona.md` と `character.json` に書く
- **書き込まない手続きが1つある: 立ち絵からの生成（`generateFromPortrait`）。** 作るダイアログに置いた
  立ち絵1枚から、id・名前・自己紹介文・差し色2つ・ペルソナを Opus の使い捨ての `query()` 1回（共有モジュールの `sdk-structured-query.ts`）で
  書かせて返すだけで、ファイルには触らない。入力は利用者の画像1枚だけ（会話・人格・ほかのパックを混ぜない）。
  画像の形式と上限は依頼に添える画像と同じ `parsePromptImage` で見るので、`.svg` は画面が `<canvas>` で png に
  直してから送る（外部の変換コマンドは使わない）。値を返すので `/ws` の上で応答を待つ（「コマンドの受け手と
  手続きの置き方」は `docs/architecture.md`）。返った値はサーバの境界で検査し、パックの名前として通らない id は
  空に畳み、ほかの欄（差し色の `#rrggbb`・人格に `## 覚えたこと` を含まない、など）が通らなければ生成の失敗として断る
- **初めて変えるときに、書き込む先のパックをホームへ丸ごと写す**（`copyPackOnce`。定義・
  `persona.md`・素材・日記の書体のライセンス。素材は配る一覧の `characterPackFileNames` と同じで、日記の書体も入る。
  人格ごと写さないと次の起動で人格が消える）。ホームに同じ名前があれば写さない
- **参照が外れた素材は消す**（消すのはホームのそのパックの中の、どの定義からも参照されていない
  画像だけ）
- **反映はセッションを起こし直さず、`character-changed` を流し直すだけ**（一覧は「パックの一覧と素材の URL」の契機で
  読み直される）

**新しく作るときの細部**: **ディレクトリ名になるのは `id` だけ**で、表示名（`name`）は
`character.json` の値にすぎない。既にある id は、大文字小文字だけ違うものも含めて画面とサーバの両方で弾く
（`isCharacterPackNameTaken`。探索の順で後ろが勝つので、作れてしまうと既存のパックが黙って隠れる。
大文字小文字を区別しないファイルシステムでは、大文字小文字だけ違う名前が同じディレクトリを指す）。書く順は**素材 → `persona.md`（本文が空でなければ）→ `character.json`** で、途中で失敗した
書きかけのディレクトリは消す（定義を持たないので一覧にも出ない）。表示名が空なら `name` を書かず、
読む側が id へ折り返す既存の仕組みに乗る（`definitionWithName`）。

**消すときの細部**: **消せるのはホームの版だけ。** 届いた名前はパスに使わず一覧から引き、**引けた
パックの場所が `<ホームの保存先>/<名前>` そのものであるときだけ消す**（同名は後ろが勝つので、起動先の
`local`・一覧の外・同梱だけのパックはここで外れる。シンボリックリンクなら消えるのはリンクだけ）。
消したあとに何が起きるかの判定は `characterPackRemoval` 1つが持ち、画面に配る値と消す側が断る判断の
両方がそこを通る。パックの外にある会話の記録（「会話の記録の保存先」）を一緒に消すと決めるのは
いま出しているパックの持ち主（`src/server/character-pack/core/current-character-pack.ts`）で、消す関数は配線がポートとして渡す。
記録が消せなくてもパックを消したことは取り消さない。

### パックの一覧と素材の URL

**1件の形は `CharacterPackEntry`**（`src/shared/character-pack/character.ts`。姿は `CharacterInfo` をそのまま入れ子で
持つ）。**変えられるか（`editable`）・消すと何が起きるか（`removal`）はサーバが決めて持たせ**、画面は
理由を推し量らない。**ペルソナ（`personaBody`。`## 覚えたこと` の節より前）も1件に載せて配り**、
保存後は `event()` の流し直しで画面の本文が変わる。

**一覧を配り直す契機は `character-changed` を組むたび**（`src/server/character-pack/core/current-character-pack.ts` の `event`）。
パックの集まりを変える手続きはどれも「書いたら `event()` を返す」だけで一覧が配り直される（手続きごとに
読み直しを呼ぶ形にしない。1つ呼び忘れると古い一覧が黙って配られる）。素材を配るときに突き合わせる
一覧も、最後に `event()` で読んだものを使う。

**書く前の判断（編集・作成のぶつかり・削除）は、書く直前に読み直した一覧で行い、その一覧は保持しない。**
最後に配った一覧で判断すると、起動中にホームから消えたパックへ書き込んで空の定義で作り直してしまう。
読み直した一覧を残すと、断った回に、画面へ配っていない一覧と素材を突き合わせることになる。
写し元のディレクトリが書く直前に消えていれば、`copyPackOnce` が作り直さずに断る。

**キャラクター画面は、開いたときと繋ぎ直したときに `characterPack.refreshList` を送って一覧を配り直させる**（中身は `event()` を返すだけ）。
起動中にホームへ足した・消したパックは、画面を開き直すか読み直せば一覧に出入りする。
切れている間に送った分は捨てられるので、開いた瞬間の1回ではなく、接続が開くたびに送る。

**素材の URL は `/character/<pack>/<file>?v=<版>` の1つの形に揃える**（使用中のパックも同じ）:

- パック名とファイル名は**それぞれ `encodeURIComponent` した1区間**。組み立て（`characterAssetPath`）と
  読み分け（`readCharacterAssetPath`）は `src/shared/character-pack/character-asset.ts` の1箇所で、区切りの `/` が
  ちょうど1つでない経路・デコードできない経路は 404
- **取り直しの印（`?v=`）は素材の版（更新時刻）だけ**（ファイル名が同じまま中身だけ変わるため）。
  版は定義と、配る素材すべて（立ち絵・ミニ・顔・背景・日記の書体）の更新時刻の最大
- **`?v=` が今の版と一致する要求だけ、ブラウザに長期に持たせる**（`max-age=31536000, immutable`）。
  `?v=` が無い・古い要求は `no-store`。一致しない URL を長期に持たせると、差し替えたあとも古い中身が残る
- **配ってよいのは、一覧にあるパックの、そのパックの定義に載っているファイル名だけ**
  （`readCharacterAsset` → `readCharacterPackFile`。allowlist はパックごと）
- **一覧の中の、使用中と同じ名前の1件は使用中のパックに置き換える**（無ければ末尾に足す）。画面に
  出すもの・配るものが「いま出しているもの」とずれない
- 素材はトークン無しで配る（`docs/architecture.md`「会話内容と安全」）。中身は見ずに配る。立ち絵は `<img>` で
  読むのでスクリプトは動かない。応答には `sandbox` 付きの CSP を付け、直接開かれた SVG のスクリプトを動かさない

### 会話の記録の保存先

**会話の記録（あらすじ・会話のアーカイブ・雑談の画像）は `~/.tsukumo/` の下の、キャラクターパックの外に置く。** 仕事の会話も同じ保存先に
入る（記憶は雑談と仕事で1つ）。 仕様（何を・いつ・どんな形で
書き、どう読み戻すか・上限）は `docs/architecture/chat-mode.md` 4.9 が正典で、ここは保存先と持ち場だけを持つ。

| 何                            | 保存先                                                                                                         | ファイルに触る adapter                                               |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| あらすじ（と渡し済みの印）    | `~/.tsukumo/chat-summary/<pack>.summary.json`（話題の見出しも同じ JSON）                                       | `chat/adapter/chat-summary.ts`                                       |
| 会話のアーカイブ              | `~/.tsukumo/chat-archive/<pack>/<YYYY-MM-DD>.jsonl`                                                            | `chat/adapter/chat-archive.ts`                                       |
| 雑談で貼った画像（7日で消す） | `~/.tsukumo/chat-archive/<pack>/images/<YYYY-MM-DD>-<id>.<拡張子>`（依頼の行の `imageFiles` が指す）           | `chat/adapter/chat-archive.ts`（同じ1つ）                            |
| 定着の錠                      | `~/.tsukumo/chat-archive/<pack>/consolidation.lock`                                                            | `adapter/lib/query-lock.ts`（パスは `chat/adapter/chat-archive.ts`） |
| 覚えたこと                    | `~/.tsukumo/characters/<pack>/persona.md` の末尾の節（「画面から作るときの保存先と受け取り方」の保存先）       | `chat/adapter/persona-memory.ts`                                     |
| タスクの最終レポート          | `~/.tsukumo/report-archive/<YYYY-MM-DD>/<HHmmss>-<toolUseId>/`（`report.json` と `images/`。1件1ディレクトリ） | `report` 機能の adapter                                              |

- **最終レポートの保存先はパックの名前を持たず、パックを消しても残る。** タスクの記録で、キャラクターの記憶ではない。
  仕様の正典は `docs/architecture/chat-mode.md` 4.9 でなく `docs/architecture/adr/0180-report-archive.md`
- **パックのディレクトリの中に置かない**（覚えたことを除く）。会話に由来する文章を混ぜると**パックを
  渡すことが会話を渡すことになる**。覚えたことはキャラクターの属性1行で、「画面から作るときの保存先と受け取り方」の道に乗る
- **`cwd` に依存させない**。**鍵はパックの名前1つだけ**で、`parseCharacterPackName` を通した
  `CharacterPackName` だけをパスに組む。日付のファイルとほかのファイルは**名前で見分ける**（ウィンドウの側は `YYYY-MM-DD.jsonl` にだけ
  当たる正規表現でファイルを選ぶ）
- **契約の型は `session-driver/core/session-driver.ts`、ファイルに触るのは上の adapter、結ぶのは配線層
  （`src/wiring/`）。** 保存先を差し替えられる `root` 引数も同じ手で持つ（テストがホームを
  汚さない）
- **アーカイブへ書くのは `session/core/event/session-event-record.ts` の `recordSessionEvent`**（`session-generation-start.ts` の
  `receive` がイベント1件ずつ通すときに呼ぶ）。雑談でも仕事でも書き、行にそのときのモードを持たせる。復元の再生は駆動と別の関数
  （`onRestoredEvents`）でまとめて1回で渡し、`session-manager` は駆動から新しく届いたぶんだけを書く。仕事の
  `conclusion` はターンの終わりまで駆動の代の勘定に預ける。読み戻しはセッションを起こすとき1回だけで、配線層が呼ぶ
- **判断は `chat/core/` の純関数**（載せる判断・定着の指示文と検査・採点。アダプタは読んで渡すだけ）で、
  **定着の契機（雑談・仕事のターンの終わり・同時に1本）は `session/core/` が持つ**（契機を見つけるのは
  `session-generation-start.ts` の `receive`、1本に絞るのは `session-consolidation.ts`）。走っているかどうかの1ビットは
  駆動の代ではなく `createSessionConsolidation` が持つ（起こし直しで代だけを作り直しても、同じ行を2本で畳まない）。
  **プロセスをまたいだ1本は錠のファイル**で持つ（形と取り直しは `docs/architecture/chat-mode.md` 4.9
  「ウィンドウから溢れた会話は定着で畳む」）。
  容量の表と採点の係数は `chat` と `system-prompt` が読むので `src/server/chat/core/memory/chat-memory-budget.ts`
