# アーキテクチャ詳細: コマンドの受け手と手続きの置き方

ステータス: **正典**。入口は `docs/architecture.md`（全体構造の入口と、子のファイルの一覧）。

責務: 画面からのコマンドと読み取りの手続き（oRPC）を、どの機能が受け、どの条件で断るかの置き方と、許す依存のエッジを持つ。
読む時: コマンドや手続きを足すとき、断る条件の配置先を確かめたいとき。
直す時: 受け手の種類・断る条件の置き方・手続きまわりの許す依存のエッジを変えたとき（エッジは `.dependency-cruiser.cjs` が見る）。

## 全体構成

### サーバの機能と、機能どうしのエッジ

#### コマンドの受け手と手続きの置き方

**「どのコマンドをどの機能が受け、どの条件で断るか」を、契約と機能の側の表から辿れるようにする。**
画面からのコマンドは `/ws`、読み取りは HTTP の `/rpc` の oRPC の手続き（比較は `docs/research/server-procedure-proposal.md`）。

**辿り方**: `src/wiring/router.ts` で名前を探す → `shared/contract/<機能>.ts`（形と断る条件の `meta`）→
`<機能>/adapter/<機能>-procedure.ts`（委ね先）→ `<機能>/core/`（コマンドなら `<機能>-command.ts` の
行）。**どのコマンドでも同じ4段階**。

| 置くもの                                        | 場所                                              |
| ----------------------------------------------- | ------------------------------------------------- |
| 契約（形・**断る条件の `meta`**）               | `src/shared/contract/<機能>.ts`                   |
| 機能の表（コマンドだけ）                        | `src/server/<機能>/core/<機能>-command.ts`        |
| 行の型と、葉の行を呼ぶ関数                      | `src/server/core/command-receiver.ts`             |
| 手続き（`implement(contract.<機能>)` の受け手） | `src/server/<機能>/adapter/<機能>-procedure.ts`   |
| 照合と断る条件のミドルウェア                    | `src/server/view-server/adapter/rpc/rpc-guard.ts` |

- **断る条件は契約の `meta` に書く**（行には持たない。二重に持たない）。形は
  `{ chatOnly: false | 理由, idleTurn: false | 理由 }`（`src/shared/command.ts` の `CommandMeta`）で、
  理由は `FRAME_ERROR_REASON`（`shared/frame-error-reason.ts`）の値。**条件と理由を同じ所に書く**。断ったときは
  理由を添えた `REFUSED` が応答で返り、受け手は呼ばれない
- **受け手は3種**（`write` / `call` / `session` の判別可能な合併型。`command-receiver.ts`）。`session` の
  受け手は `CommandSession`（`command-session-port.ts`）を受け取り、**`session` の表にだけ書ける**（型が
  `session/core/` にあるので、葉の機能からは物理的に書けない）。書き込みの関数は各機能の `ports` にあり、
  中身を選ぶのはその機能の組み立て（`src/wiring/<機能>.ts`）
- **束ねるのを配線に置く理由**: 表を `session/core/` で束ねると、`session` が `item` と
  `host` を読むエッジ（いまの表に無い）が要り、`session` がまた全部を知る場所に戻る。配線なら
  **機能どうしのエッジの表は増えない**。葉の機能の表と手続きが読むのは `shared` と共有の `core`
  （`command-receiver.ts`）と自分の機能だけ
- **葉の機能の手続きが context の `session` から見るのは、イベントを流す関数（`CommandEventSink`）だけ。**
  見直しだけは、提案を識別子で引くのと会話のモデルを読むために、`state()` の欄を3つ（モデル・いまの結果・
  前回の結果）だけ型に足して見る（`UsageReviewSession`）。型は `shared` の `SessionState` から選ぶので、エッジは増えない
- **受けるセッションを決めるのは手続きの手前。** 要求のヘッダの番号が指す1件のルータが受けるので、手続きも表も番号を知らず、
  断る条件はその件の状態で見る（番号の決まりは `docs/architecture/shared-contract.md`「宛先の番号と概況」）
- **押し出しも手続き**（セッション1件の購読 `frame.subscribe` と、全セッションの概況の購読 `frame.overviews`）。`/ws` の上は**すべて oRPC の手続きの要求と応答**で、
  `hello` / `events` / `refresh` のフレームは Event Iterator で届く。購読の元を**取りこぼさず・捨てずに**
  写し、接続が切れたら購読を外す。購読には照合（`rpcGuard`）だけを掛け、断る条件は見ない。
  同じ束の生存確認 `frame.ping` も同じく照合だけを掛け、何もせず即答する（`docs/architecture/runtime-flow.md`「再接続」）
- **ブラウザからの書き込みはすべて `/ws` のコマンド**で、`/rpc` に残るのは読み取りだけ。
  診断ログへのブラウザの例外（`diagnostic.reportBrowserError`）と体験の記録への仕切りの離し
  （`experienceMetric.recordSplit`）も、断る条件なしで出力を持たないコマンドとして `/ws` に載る。
  `/ws` の接続が無い間（繋ぐ前・切れている間）に起きた報告は、送らずに捨てる
- ブラウザは型付きの client（`src/browser/stores/session.ts` の `dispatch`）で呼ぶ。**送りっぱなしで、
  断られても画面には出さない**（画面は同じ条件で先に操作子を塞いでいる）。
  入力欄から依頼を送る手続き（`session.prompt`）だけは `dispatchAwaited` で結果を見て、断られた・届く前に
  接続が切れたら送った文面・画像・箱のバッジを入力欄に戻す（送った時点で入力欄は空にする）
- **レジストリに加える・閉じる `sessionRegistry` はコマンドの束に入れない。** 1件のセッションの状態で断るものではなく、番号のヘッダも見ないので、
  押し出しと同じ束（`serverContract`）に置き、照合だけを掛ける。断るときは同じ `REFUSED` と定型文で、`add` は加えた件の番号を返す。
  サーバを終える `stopServer` と起こし直す `restartServer` も同じ束に置く。`restartServer` が答えるのは引き継げなかったときだけで、
  引き継ぐと答えずに接続が切れるので、ページは切断を失敗と読まずに繋ぎ直しを待つ
- **コマンドのうち値を返す手続きは `characterPack.generateFromPortrait` と `workflowSetting.set` の2つだけ。**
  前者は入力の画像が `/rpc` の本文の上限（64 KiB）に入らず、生成した値を返す必要があるため、後者は
  画面からの書き込みで、書いたあとに読み直した欄（か、ワークフローが断った理由）を返す必要があるため。コマンドの契約に `output` を
  持たせ、ブラウザは `dispatchAwaited` で応答を待って受け取る。受け手の行（`write` / `call` / `session`）は
  値を返さないので、機能の表には載せず（表の型から `Omit` で外すか、表を持たない）、`<機能>-procedure.ts` に受け手を直に書く

`/prompt-image/<id>`・`/report-image/<toolUseId>/<path>`・`/report-archive-image/<ID>/<ファイル名>`（どれも `<img src>` で読む）と静的な配信は HTTP の経路のまま。

**許す依存のエッジ**（`.dependency-cruiser.cjs` が見る）:

| エッジ                                | 許す場所                                                                                                                      |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `shared` → 外部                       | `zod` と `@orpc/contract`（`@orpc/server`・`node:` は読まない）。手続きより前から読んでいる `remeda` も可                     |
| `@orpc/server` を import してよい場所 | 機能の `adapter/`（`view-server/adapter/` を含む）と配線（`src/wiring/router.ts`）だけ。**`core` と共有モジュールは禁止**     |
| `browser` → 外部                      | `@orpc/client`（`/rpc` は `@orpc/client/fetch`、`/ws` は `@orpc/client/websocket`）と `@orpc/tanstack-query`                  |
| `src/wiring/router.ts`（配線）        | すべての機能の `<機能>-procedure.ts` と、関数の型のための `<機能>-command.ts`。配線なので**機能どうしのエッジの表は増えない** |
| 機能どうしのエッジ                    | 上の表のまま（受け手が別の機能の判断を要るようになったら、今と同じく表に足す）                                                |
