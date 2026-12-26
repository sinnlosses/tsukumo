# アーキテクチャ詳細: セッションの復元と複数化

ステータス: **正典**。入口は `docs/architecture.md`（全体構造の入口と、子のファイルの一覧）。

責務: 復元を新しい形に載せる仕組みと、セッションを持つ単位（`SessionManager` とセッションレジストリ）、ビューの本文の持ち方と再接続を持つ。
読む時: セッションの続きから起こす・切り替える仕組みや、`SessionManager` が鍵を持たずにセッションを1つ持つ理由を確かめたいとき。
直す時: 復元の組み直し方・切り替えの選び方・セッションを持つ単位を変えたとき（復元の要件は `docs/requirements.md` 4.8）。

## セッションの復元と複数化

**復元の決定は `docs/requirements.md` 4.8 のまま**（`cwd` + tsukumo の印（パックごと。`docs/architecture/character-pack.md`）、
常に自動で続きから、**復元のためには**会話を保存しない、失敗したら新規で起こす）。**会話の
アーカイブ（`docs/architecture/character-pack.md`「会話の記録の保存先」）は復元の材料ではない** — 画面を組み直すのは transcript からで、アーカイブは読み戻さない。

- 画面の履歴の組み直しは「`getSessionMessages` → `SessionEvent[]`（時刻付き）→ `session-manager` の
  `state` に畳む」だけ。接続したブラウザは `hello` の snapshot でそのまま同じ姿になる
  （**ブラウザ側に復元の特別な経路は要らない**）
- 依頼は欄で見分ける。駆動は送る依頼に `origin: { kind: "human" }` を付け、組み直しは `origin` があればその `kind` だけで依頼かを決め、
  `origin` の無い古い記録だけ `is_meta` で除いて読む。`isCompletedLocalCommand` の出力は `origin` によらず依頼にしない
- 組み直した記録の時刻は transcript の `timestamp` から戻す（フェーズ・ツール・checks のコマンドの所要と、
  最後のやり取りの「所要」が開き直しても出るように。利用者の決定）。
  `getSessionMessages` は型に無い `timestamp` を各メッセージに載せて返すので、出来事ごとに持たせて
  `applyRestoredEvents` で畳む。読めなければ「分からない」
- 会話の更新の記録（`conversation-renewed`）は戻さない。transcript に無く、終えた会話は切り替え画面の一覧から選べる。
  更新で送り直した依頼は、入力の記録（`InputLedger`）の種類から `resent` の付いた `request` に戻す
- 起動・キャラクターの切り替えは常に新規のセッション（環境変数の逃げ道は持たない）。モードの切り替えは戻す先のモードの直前のセッションの続き（覚えていない・使用中なら新規）
- **どのセッションの続きから始めるかは画面から選べる**（帯のセッションのラベルから開く切り替え画面 →
  `session.switchSession` → `session-launch` の起こし直し）。並ぶのは**同じパック・同じモードの、
  目印（`@7327` / `@7328`）違い**で、新しいほうから `MAX_SESSION_CHOICES` 件まで。**起動時は
  新規から始まる**（選ばせる画面は出さない）
- **別のウィンドウが使っているセッションは切り替え画面で選べない**（`docs/requirements.md` 4.8「別のウィンドウで使用中のセッション」）
- **ビューの本文はメモリにしかない。** プロセスを落とすとブラウザのタブは繋ぎ先を失う
  （WebSocket が指数バックオフで繋ぎ直し続ける。「再接続」）。URL の起動トークン（`?t=`。`createStartupToken`）は
  起動のたびに作り直すので、**起動し直すと古い URL のタブは読み込み直しても戻らない**。
  開き直すのは起動時に開くタブ（`Host.showView`。cmux は同じオリジンとパスのタブを新しい URL へ貼り直し、
  browser は新しく開く）か、ターミナルに出る URL。戻った画面は新規のセッションから始まり、前の会話へは
  始め方の一覧の「前回の続き」のカードか切り替え画面で戻る

**`SessionManager` はセッションを1つ持ち、鍵（`sessionId`）を持たない。複数のセッションは
セッションレジストリ（`SessionRegistry`）が番号（`SessionSlot`）ごとに `SessionManager` を1件ずつ持つ**
（加わるのは起動時の1件と、手続き `sessionRegistry.add` で加えた件。加えた件も新規のセッションから始まる。
画面には加える・選ぶ入口がまだ無く、相手にするセッションは1つ。`docs/requirements.md` 2.2）。
ブラウザの1本の接続は、番号の指す1件だけを購読し、繋ぎ直しても同じ番号を購読する（`docs/architecture/runtime-flow.md`「接続」）。
どの件の `hello` かは購読した番号で分かるので、`hello` に番号は載せない。
キャラクター・雑談モード・セッションの切り替えは、同じ `SessionManager` の
中で駆動を起こし直す（何代目かの印で古い駆動のイベントを捨てる）ので、古い側と新しい側を
並べて持つ場面が無い。`hello` も `sessionId` を名乗らない（画面に出るセッションのIDは
`SessionState` の側にある claude 自身のID）。全セッションを持つ常駐のサーバへ広げる形は
`docs/architecture/adr/0174-resident-server-holds-all-sessions.md` が持つ。
