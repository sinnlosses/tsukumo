# ハブのページを tsukumo の React と Astryx の部品で組み直し、地と字を部屋と同じトークンにして差し色を灰にする（2026-12-21）

ステータス: 置き換え済み（→ 0174）

覆された決定:

- 0174: ハブのページそのもの（決定の全体）。地と色と部品の高さは本体のサイドバーへ引き継ぎ、`docs/architecture/screen-design/session-sidebar.md`「地と色と部品の高さ」が持つ
- 0174: ハブのサーバを `scripts/hub/` に残してページへ `HubSnapshot` を渡し、ハブは tsukumo の外の道具のままにすること（論点 2: サーバとページの境・論点 7: 位置づけ）。常駐のサーバが全セッションの要約を流し、ハブのページは本体のページへ吸収する

**tsukumo-hub のページを、サーバが文字列で組む HTML から、`src/browser/` の2つ目の入口で組む React のページに替え、`src/browser/components/ui/` のラッパーと tsukumo のテーマ（`ThemeRoot`）で描く。ハブのサーバ（部屋の拾い上げ・起動・作業ツリー・tw・ログ）は `scripts/hub/` に残し、ページへは表示の形 `HubSnapshot` を JSON の口1つで渡す。地・面・字は部屋と同じトークン（`ground`・`surface`・`ink`）にし、ハブのページだけ `accent` を固定の灰 `#d9d9df` に差し替え、状態の色を本体の `state-*` に寄せる。ADR 0161 の寸法と字の段（12px・10px・9px）は保ち、Astryx の部品の高さを器ごとに上書きする。文字列のページを `/room-grid` に残したまま、並走の経路で6段に分けて育て、最後の段で差し替えて文字列のページを消す。**

変えないもの: ハブは tsukumo の外の道具で、プロセスと寿命は `bin/tsukumo-hub` と `scripts/hub/` のサーバが持つ（ADR 0157 論点 3）・ハブのサーバは部屋のセッションにつながず会話を読まない、ハブのページは字を作らない（ADR 0152 論点 1）・表示の状態 `{ view, room }` と遷移の表とキー（ADR 0152 論点 2）・マスの iframe を 1600×900 で描いて縮める形（ADR 0153）・部屋との約束（`src/browser/lib/` の `grid-key.ts` の知らせの種類）とブラウザに覚える鍵の名前（`tsukumo-hub-view`・`tsukumo-hub-room-statuses`・`tsukumo-hub-list-width`）・口ごとの鍵と送り手の守り（ADR 0157 論点 7）・起動トークン入りの URL をディスクに書かないこと（ADR 0110 決まっていること 7）・ADR 0161 の行の情報と配置（顔と3段・吹き出し2行と「続き」・1行の頭）・`@astryxdesign` を読めるのは `src/browser/components/ui/` だけという依存の規則（`.dependency-cruiser.cjs` の `astryx-reader`）。

## 何が困っていたか

- ハブのページは `scripts/hub/` の17ファイル（2,035行。主ブランチ 22a4446fa で `wc -l`）で、サーバが文字列の HTML・直書きの CSS・インラインのスクリプトを組む。Astryx も `src/browser/styles/theme.css` のトークンも使わず、色は16進の直書き
- 地は中性の灰（舞台 `#1c1c1c`・サイドバー `#222`）で、部屋の `ground #191720`・`surface #221f2b` とそろわない。弱い字 `#7a7a7a` はサイドバーの上で 3.71:1 で、4.5:1 を下回る
- 差し色のピンク `#f2b0a0`（tsukumo-spirit の既定の `accent` と同じ値）を作業中・選択の枠・「＋」・「続き」・進行の帯に使い、状態の色もハブだけの値（答え待ち `#e0a63a`・完了 `#7fbf8a`・失敗 `#e5787a`）で本体の `state-*` と違う。ピンクと答え待ちの黄の色差は ΔE 10.4 で、顔の輪の色で状態を示す ADR 0161 の行では見分けにくい
- Astryx は React と StyleX の部品で、クラス名はハッシュの原子クラス（`@astryxdesign/core/dist/astryx.css`）なので、文字列の HTML のまま部品だけを使うことはできない。本体にラッパーがあるダイアログ・メニュー・切り替え・幅のつまみを、ハブでは別に書いている

4案の見本と測った値は `docs/history/mockup/hub-base-color-2026-12-21/notes.md` にある。

## 利用者が決めたこと（2026-12-21）

- ハブのページを React と Astryx で組み直す。色のトークンだけを本体と共有する案と、今の作りのまま色だけを替える案は採らない
- 地・面・字は部屋と同じトークン（`ground #191720`・`surface #221f2b`・`ink #e8e3ea`）。差し色は灰 `#d9d9df`（書き手は藤 `#c3b2f2` を推したが、利用者が灰を選んだ）。墨・藍・生成りの地は採らない。見本は `docs/history/mockup/hub-base-color-2026-12-21/mock.html?palette=a&accent=sumi`
- サーバの仕事（部屋の拾い上げ・起動・作業ツリー・tw・ログ）は `scripts/hub/` に残す
- ADR 0161 の後段のうち部屋の行（顔と3段）と吹き出しの「続き」は保留にし、Astryx 版の後段で組む。ADR 0161 の情報と配置は変えない
- 言葉と見本が食い違ったら見本が勝つ

論点 1〜7 は書き手が決めた。

## 前提の裏取り

| 論点 | 前提                                                | 確かめた場所                                                                                                | 結果                                                                                                                                                                                                             |
| ---- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Vite の入口は1つ                                    | `vite.config.ts`                                                                                            | `rolldownOptions.input` は `main.tsx` だけ。`entryFileNames: "ui.js"`・`assetFileNames: "main[extname]"`・`cssCodeSplit: false`                                                                                  |
| 1    | 本体は起動時に組み立て物を読む                      | `src/server/view-server/adapter/build/bundle.ts` の `readUiBundle`                                          | `dist/browser/` を読んでメモリに持つ。無ければ起動の前提不足、ソースの指紋が違えば知らせて続ける                                                                                                                 |
| 1    | 画面どうしは import できない                        | `.dependency-cruiser.cjs` の `browser-feature-screen`                                                       | `scripts/shared/feature-registry.ts` の `browserScreens` の1つから別の1つは読めない。ハブの画面から `src/browser/components/page/conversation/domain/` に置く `tab-title-mark.ts` の `tabTitleMarkOf` は読めない |
| 1    | `src/` は `scripts/` を読まない                     | `docs/architecture/directory.md`「`scripts/` の配置」                                                       | 向きは `scripts/` → `src/` だけ。`scripts/hub/` は `src/browser/lib/` の `grid-key.ts` と `ROOM_STATUS_MARKS` を既に読んでいる                                                                                   |
| 2    | ページに焼き込む値に起動トークンが入る              | `scripts/hub/` にあった `room-grid-page.ts` の `buildRoomGridHtml`                                          | マスの iframe の `src` が部屋の所在の `url`（`?t=<起動トークン>` 付き）                                                                                                                                          |
| 3    | ⋯ のメニューに見出しの組とキーの添え字が要る        | `src/browser/components/ui/menu/menu.tsx` の `Menu`、`pnpm exec astryx component MoreMenu --props`          | ラッパーは区切りの線（`separatorBefore`）だけを持つ。Astryx の `MoreMenu` の `items` は見出しつきの組（`type: "section"`・`title`）を受け、項目は後ろに置く中身（`endContent`）を受ける                          |
| 3    | ダイアログとメニューの作法は ADR 0157 論点 6 のまま | Astryx の `Dialog`・`DropdownMenu` の実装                                                                   | `Dialog` は `showModal()`、`DropdownMenu` は `popover` で出す                                                                                                                                                    |
| 4    | Astryx の部品の高さ                                 | `pnpm exec astryx component Button IconButton SegmentedControl --props`、`astryx.css` の `--size-element-*` | `size` は `sm`・`md`・`lg`（既定 `md`）。高さは `sm` 28px・`md` 32px・`lg` 36px。CLI は `size` の名前だけを返すので、値は `astryx.css` から読んだ                                                                |
| 4    | 器で高さを上書きできる                              | `src/browser/components/page/conversation/components/prompt-image/prompt-image.module.css`                  | 器が `--size-element-sm` を上書きしている前例がある                                                                                                                                                              |
| 4    | 字の規約テストは局所の変数を許可表で通す            | `test/architecture/font-size.test.ts` の `LOCAL_FONT_SIZE_VARIABLES`                                        | 表に載った局所の変数だけを `font-size` に書ける                                                                                                                                                                  |
| 5    | 16進の色は `theme.css` にだけ書ける                 | `test/architecture/style.test.ts`                                                                           | `src/browser/` の `theme.css` 以外の CSS に16進の色を書くと落ちる                                                                                                                                                |
| 5    | Astryx の差し色は `accent` を読む                   | `src/browser/components/ui/theme-root/tsukumo-theme.ts`、`src/browser/styles/theme.css`                     | `--color-accent`・`--color-text-accent`・`--color-icon-accent` が `var(--accent)`、`--color-accent-muted` が `var(--surface-accent)`。フォーカスの輪 `--shadow-ring` も `accent` で描く                          |
| 5    | 歯車の色の上書きはページの殻に焼く                  | `src/server/view-server/adapter/view-response.ts` の `buildLayoutPage`                                      | `state.json` の `appearanceColor` を `<html style>` に焼く                                                                                                                                                       |

## 決めたこと

### データの形 — サーバが表示の形 `HubSnapshot` を組み、ページは境界で1回 parse する

置き場はハブの画面の `domain/`（zod の schema と型）。`scripts/hub/` が組み、ページが受けたところで parse する。

```ts
type HubSnapshot = {
  readonly revision: number
  readonly canBringToFront: boolean
  readonly stopAllRoomPorts: readonly number[]
  readonly rooms: readonly HubRoom[]
  readonly groups: readonly HubGroup[]
  readonly addRoom: HubAddRoomChoices
}

type HubRoom = {
  readonly number: number
  readonly port: number
  readonly name: string
  readonly url: string
  readonly place: string
  readonly detail: string
  readonly owner:
    | { readonly kind: "spawned"; readonly child: number; readonly worktree: string }
    | { readonly kind: "external" }
}

type HubGroup = {
  readonly heading:
    | { readonly kind: "repository"; readonly name: string; readonly path: string }
    | { readonly kind: "other" }
  readonly roomCount: number
  readonly rows: readonly HubRow[]
}

type HubWorktreeRef = {
  readonly path: string
  readonly name: string
  readonly place: string
  readonly removal: "none" | "remove" | "stop-and-remove"
}

type HubRow =
  | { readonly kind: "room"; readonly port: number; readonly worktree?: HubWorktreeRef }
  | {
      readonly kind: "starting"
      readonly child: number
      readonly name: string
      readonly cwd: string
      readonly note: string
      readonly worktree?: HubWorktreeRef
    }
  | {
      readonly kind: "failed"
      readonly child: number
      readonly name: string
      readonly cwd: string
      readonly label: string
      readonly note: string
      readonly restartable: boolean
      readonly worktree?: HubWorktreeRef
    }
  | { readonly kind: "roomless"; readonly worktree: HubWorktreeRef; readonly branch?: string }
  | {
      readonly kind: "lane"
      readonly task: string
      readonly name: string
      readonly path: string
      readonly leftover: boolean
    }

type HubAddRoomChoices = {
  readonly worktrees: readonly {
    readonly path: string
    readonly name: string
    readonly detail: string
  }[]
  readonly creations: readonly {
    readonly repository: { readonly name: string; readonly path: string }
    readonly name: string
    readonly hint: string
    readonly parent: string
    readonly branches: readonly string[]
    readonly hasLockfile: boolean
  }[]
}
```

| 欄                                      | 中身                                                                                                                                     |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `revision`                              | 子の今の版。起動中の行があるあいだ、版の口と比べて読み直しを決める                                                                       |
| `stopAllRoomPorts`                      | 「全部止めて終わる」で止まる部屋（ハブが起こした子）の port                                                                              |
| `rooms`                                 | 番号の順（`scripts/hub/` の `room-group.ts` の `roomsInNumberOrder`）。格子のマスと 1〜9 のキーの並び                                    |
| `HubRoom.url`                           | 起動トークン入りの部屋の URL。ページのメモリにだけ置く                                                                                   |
| `HubRoom.place`・`detail`               | `scripts/hub/` の `room-label.ts` の `roomPlace`・`roomDetail` が作る字                                                                  |
| `HubRoom.owner`                         | ハブが起こした部屋は操作の宛先の子の番号と、確認の文に使う作業ツリー名を持つ。外の部屋は持たない                                         |
| `HubGroup.rows`                         | `groupRows` の順                                                                                                                         |
| `HubWorktreeRef.place`                  | ホームを `~` にしたパス。削除のダイアログの導入文に使う                                                                                  |
| `HubWorktreeRef.removal`                | ⋯ のメニューに出す削除の項目。`none` は出さない、`remove` は「作業ツリーを削除…」、`stop-and-remove` は「部屋を止めて作業ツリーを削除…」 |
| `starting`・`failed` の `note`・`label` | `scripts/hub/` の `room-slot.ts` の `STARTING_STEPS`・`FAILED_REASONS` の語                                                              |
| `HubAddRoomChoices`                     | 追加のダイアログの選択肢。パスの字は `~` にして渡し、ページはホームを知らない                                                            |

- 口: `GET /room-grid/snapshot?t=<鍵>`。`scripts/hub/` の `room-grid.ts` の `HUB_ROUTES` に `sender: "key"` で足し、`cache-control: no-store`・`referrer-policy: no-referrer` で返す
- ページの殻 `GET /room-grid?t=<鍵>` はデータを持たない（`<div>`・組み立て物の `<script>` と `<link>`・歯車の色の `<html style>` だけ）
- 組み立て物 `GET /room-grid/assets/<名前>` は鍵を求めない。中身は `dist/hub/` と同じバイトで秘密を持たず、入口が `import()` で分けたチャンクを相対の URL で読むので、クエリの鍵を運べない。配る名前は組み立て物の表にあるものだけ（本体の `writeBundledAsset` と同じ）

### 論点 1: 置き場と組み立て — `src/browser/` の2つ目の入口と、別の出し先への2回目の組み立て

**採る: 入口 `hub.tsx` を `src/browser/` の直下に置き、ページを `src/browser/components/page/hub/` に置く。Vite は同じ設定ファイルを対象の表で2回組み、ハブの組み立て物を `dist/hub/` に出す。ハブのサーバは起動時に `dist/hub/` を読み、殻と組み立て物を配る。**

- 入口 `hub.tsx` は mount だけを持つ。`.dependency-cruiser.cjs` の `BROWSER_BOX_PATHS.main` を `main`・`app`・`hub` の3つにする
- ページは `scripts/shared/feature-registry.ts` の `browserScreens` に足す。`src/browser/stores/location-hash.ts` の `Screen` には載せない（本体の画面の行き先ではなく、ハブのサーバが配るページ）
- 部屋の状態の語と図柄（`ROOM_STATUS_MARKS`）は、会話の画面とハブの画面の2つが読むので `src/browser/domain/` へ移す（画面どうしは import できない）
- Vite の対象の表: 部屋は `main.tsx` → `ui.js`・`main.css` → `dist/browser/`、ハブは `hub.tsx` → `hub.js`・`hub.css` → `dist/hub/`。`pnpm run build`（`scripts/dev/build-ui.ts`）が両方を組み、ソースの指紋も対象ごとに置く
- ハブのサーバは起動時に `dist/hub/` を読んでメモリに持つ（`readUiBundle` を対象で引けるようにする）。無ければ起動の前提不足として理由（`pnpm run build` を打つ）を出し、終了コード 1 で終わる。ソースの指紋が違えば端末に知らせて続ける。開発サーバ（HMR）は持たず、ハブのページを直したら組み直して読み直す
- CSP は本体の並び（`script-src 'self'` を含む）に、部屋の iframe の `frame-src http://127.0.0.1:*` と、部屋が渡す顔の画像の `img-src http://127.0.0.1:*` を足す

採らない:

- 1回の組み立てに入口を2つ置く。`cssCodeSplit: false` で2つの入口の CSS が1本に混ざり、部屋の `ui.js` が共有チャンクを読む形に変わる。部屋とハブはポートの違うオリジンなので、チャンクを共有しても実行時の得が無い
- `src/` の外の別のパッケージにする。`ui/` のラッパーとテーマを読めず、Astryx を読む口が2か所になる
- ハブを本体の画面（`Screen`）の1つにして部屋のサーバが配る。ハブは部屋の外の道具で、部屋が1つも動いていなくても開く

### 論点 2: サーバとページの境 — snapshot の口1つと、port を鍵にしたページの状態

**採る: 上の「データの形」。ページは開いたとき・受けられた操作のあと・「↻」・起動中の行があるあいだ版が変わったときに snapshot を読み直し、丸ごと差し替える。**

- 鍵はページが自分の URL の `t` から読み、ログ・storage・組み立て物に出さない。起動トークン入りの `url` は snapshot の JSON とページのメモリにだけ載り、ディスクに書かない（ADR 0110 決まっていること 7 を保つ）
- 口の表（パスとクエリの名前）はページも組むので、`scripts/hub/` の `room-grid.ts` の `HUB_ROUTES` のパスと `PORT_QUERY_NAME`・`CHILD_QUERY_NAME` をハブの画面の `domain/` へ移し、`scripts/hub/` の `room-grid.ts` がそれを読む（`src/browser/lib/` の `grid-key.ts` と同じ向き）。鍵と送り手の照合はサーバに残す
- 語の表（`STARTING_STEPS`・`FAILED_REASONS`）は端末の出力（`scripts/hub/` にあった `grid-launch.ts`）も読むので `scripts/hub/` に残し、snapshot には語で載せる
- iframe は port を鍵に描くので、snapshot を差し替えても変わらない部屋は読み直されない（今は操作のたびに `location.replace` で全部の部屋を読み直す）
- 作業ツリーの様子は今の `worktree-states` の口のまま、見えているあいだ30秒おき・見えるようになったとき・操作のあとに読む
- ページだけが持つ状態は port を鍵にする。表示 `{ view, room }`（今の `nextView` の表を純粋な関数にしてハブの画面の `domain/` へ）・部屋から届いた状態の語と未読・様子（セリフ。メモリにだけ持つ）・キーの中継の有無・作業ツリーの様子・開いているダイアログ（判別合併型1つ）
- 部屋からの知らせ（準備・状態・様子・キー・切り替え）とハブから部屋への知らせ（様子の求め・開いた知らせ）は、`src/browser/lib/` の `grid-key.ts` の種類のまま、送り主が自分の iframe か確かめてから受ける

採らない:

- 生の部屋と作業ツリー（`RoomSlot`・`RepositoryWorktrees`・レーン・消せるパス・ホーム）を渡し、ページが群と番号を組む。`src/` は `scripts/` を読めないので、`scripts/hub/` の `room-group.ts` の群と番号の規則と作業ツリーの型を `src/browser/` へ移すことになり、番号を使う端末の出力と打ち直し（`gridRoomPorts`）のサーバもそれを読む。ログのパス・pid などページが描かない欄が境を越え、`~` の置き換えをページでもう一度書く
- 初めの値を HTML に焼き、読み直しだけ JSON の口で受ける。同じ形を2つの経路で運ぶ

### 論点 3: 部品の対応 — 本体のラッパーで組み、ハブにしか使わない部品はハブの画面に置く

**採る: 次の表のとおり `src/browser/components/ui/` のラッパーで組む。足りないのは ⋯ のメニューの見出しの組とキーの添え字で、`menu` のラッパーに足す。顔と3段の行・番号の札・格子のマスの頭など、ハブでしか使わない部品はハブの画面の `components/` に置く。**

| 要素                                                 | ラッパー                                                                             | 足すもの・注                                                                                                                                           |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 格子｜一覧                                           | `segmented-control`                                                                  |                                                                                                                                                        |
| 答え待ちのボタン                                     | `button`（図柄は `status-dot`）                                                      |                                                                                                                                                        |
| 「＋」（部屋を追加）・「↻」・群の見出しの「＋」      | `small-icon-button`                                                                  |                                                                                                                                                        |
| 行の ⋯                                               | `menu`                                                                               | 見出しつきの組（Astryx の `section`）と、項目のキーの添え字（`endContent` に `kbd`）を足す。区切りの線だけでは「部屋」「作業ツリー」の見出しを出せない |
| 全部止めて終わる・部屋を止める／起こし直す確認       | `confirm-dialog`                                                                     | 注意の帯と記録の注を `note` に入れる。押すボタンを危険の色にする口と、初めのフォーカスをキャンセルに置くこと（ADR 0157 論点 6）を、無ければ足す        |
| 部屋の追加・作業ツリーの削除                         | `dialog`（中は `segmented-control`・`radio-list`・`select`・`text-field`・`switch`） | 削除の検査の表（図柄と語）はハブの画面の部品                                                                                                           |
| 幅のつまみ                                           | `layout-resizer`                                                                     | 可動域は ADR 0155 のまま                                                                                                                               |
| 案内（今の title）                                   | `tooltip`                                                                            |                                                                                                                                                        |
| キーの表記                                           | `kbd`                                                                                |                                                                                                                                                        |
| 顔と3段の行・番号の札・吹き出しと「続き」            | ハブの画面の部品                                                                     | ADR 0161 論点 2・3                                                                                                                                     |
| 部屋の無い作業ツリーの行・レーンの行・格子のマスの頭 | ハブの画面の部品                                                                     |                                                                                                                                                        |
| ⌘K                                                   | `command-palette`                                                                    | 組める見込みだけをここに書く。中身はハブの ⌘K の設計で決める                                                                                           |

採らない:

- ⋯ の見出しを区切りの線（`separatorBefore`）で代える。どの組が部屋の操作で、どの組が作業ツリーの操作かが読めなくなる
- ハブの画面から Astryx の `MoreMenu` を直接使う。`astryx-reader` の規則を破る

### 論点 4: 寸法と字の段 — ADR 0161 の寸法を保ち、Astryx の高さを器で上書きする

**採る: ADR 0161 の見本の寸法を保つ。ボタンの高さは Astryx の `--size-element-sm` を頭・群の見出し・行の器ごとに上書きして合わせる。字は 12px を `--font-label`、10px を Astryx の `--font-size-xs`、9px だけをハブの画面の局所の変数にし、`test/architecture/font-size.test.ts` の `LOCAL_FONT_SIZE_VARIABLES` に足す（実装の段で）。**

寸法（ADR 0161 の見本 `docs/history/mockup/hub-base-color-2026-12-21/mock.html?palette=a&accent=sumi&view=list` を Playwright で開き、`getBoundingClientRect` で測った。⋯ は乗せたときだけ出るので見本の CSS から読んだ）:

| 要素                 | 見本（幅×高さ）      | Astryx の既定                                                                       | ハブで   |
| -------------------- | -------------------- | ----------------------------------------------------------------------------------- | -------- |
| 答え待ちのボタン     | 76×20                | `Button` `md` 32px（`sm` 28px）                                                     | 高さ 20  |
| 格子｜一覧           | 器 72×21・項目 34×17 | `SegmentedControl` `md` 32px（`sm` 28px。項目は tsukumo のテーマで器より 8px 低い） | 器 21    |
| 「＋」・「↻」        | 22×22                | `IconButton` `md` 32px（`sm` 28px）                                                 | 22×22    |
| 群の見出しの「＋」   | 18×18                | `IconButton` `sm` 28px                                                              | 18×18    |
| 「起こす」           | 48×18                | `Button` `sm` 28px                                                                  | 高さ 18  |
| 行の ⋯               | 20×18                | `MoreMenu` の口 `md` 32px                                                           | 20×18    |
| 「全部止めて終わる」 | 98×21                | `Button` `sm` 28px                                                                  | 高さ 21  |
| 「続き ▾」           | 45×14                | `Button` `sm` 28px                                                                  | 高さ 14  |
| 頭の印・番号の札・顔 | 18×18・13×13・30×30  | （部品なし）                                                                        | そのまま |

| 字の段 | 要素（ADR 0161 論点 1）                                                                                      | 書く値                                             |
| ------ | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| 12px   | 部屋の名前                                                                                                   | `--font-label`                                     |
| 10px   | 作業ツリー名・状態の語・吹き出しのセリフ・群の見出しの名前・部屋の無い作業ツリーの名前・頭と下端と行のボタン | `--font-size-xs`                                   |
| 9px    | 番号の札・作業ツリーの様子・進行の段・「続き」・群の見出しの部屋の数・レーンの行                             | ハブの画面の局所の変数（規約テストの許可表に足す） |

- 本体の字の下限 12px（`docs/architecture/screen-design/principle-and-type.md`「13.3 Type」）は、ハブのページのサイドバーだけ例外にする。格子のマスの頭とダイアログとメニューの字は本体の段のまま（ADR 0161 論点 1 の対象と同じ）
- 触る画面とスマホの幅では、本体と同じく Astryx の適応で字の段ごと変わる。ハブは広い画面のマウスで使うので、そこでの値を ADR 0161 にそろえる
- 段ごとに、並走の経路のページを撮って見本と並べ、寸法がそろっているかを目で確かめる

採らない:

- Astryx の既定の寸法に寄せる。頭と行が 6〜10px ずつ高くなり、ADR 0161 で 5件中5件に増やした「本体に収まる部屋」を崩す
- 9px を 10px に丸める。見本の3段目（番号の札・様子・進行）と2段目の差が消える

### 論点 5: 色の置き場 — ハブのページだけ `accent` を灰に差し替え、状態は本体の `state-*`

**採る: 灰 `#d9d9df` を `src/browser/styles/theme.css` に固定のトークン `hub-accent` として置き、ハブのページの根で `--accent` を `var(--hub-accent)` に差し替える。作業中は `accent`（灰）、止まった部屋は `ink-quiet`、選択の枠は `shadow-ring`（灰）。状態の色はハブだけの値をやめ、答え待ち `state-warn`・完了 `state-ok`・失敗 `state-ng` にする。歯車の色の上書き（`appearanceColor`）はハブの殻にも焼く。**

- `accent` そのものを差し替えるので、Astryx の差し色（`--color-accent` など）・フォーカスの輪（`shadow-ring`）・選択の地（`surface-accent`）が揃って灰になる。部屋の中（iframe）の `accent` はパックの色のまま
- 色差（OKLab×100。`docs/architecture/screen-design/color.md` の見分けの物差しは 15 以上。node で計算）: 灰と `state-warn` 16.9・`state-ok` 18.7・`state-ng` 25.8・`ink-quiet`（`surface` の上で `#99959e`）21.1
- 字の比（`surface` の上）: `ink` 12.79・`ink-soft` 7.27・`ink-quiet` 5.50・灰 11.50。灰の地の上の `ground` の字（Astryx の `--color-on-accent`）は 12.61
- 歯車の色の上書きは、殻を返すたびに `src/server/session/adapter/remembered-default.ts` の `readRememberedGearPreferences` で読み、本体の `buildLayoutPage` と同じ形で `<html style>` に焼く。地と字を部屋と同じにする決定を、上書きしたあとも保つ

採らない:

- ハブの部品だけが読む別のトークンにし、`accent` はピンクのまま残す。Astryx の部品は `accent` を読むので、ボタンの差し色とフォーカスの輪にピンクが残る
- 状態の色をハブだけの値のまま残す。部屋の中と同じ状態が違う色になる
- 歯車の上書きをハブに渡さない。上書きした利用者の部屋とハブの地がずれる

### 論点 6: 移す順と並存 — 並走の経路で6段に育て、最後に差し替えて消す

**採る: 文字列のページを `/room-grid` に残し、React のページを並走の経路 `/room-grid/next` で段ごとに育てる。最後の段で `/room-grid` を React のページにし、文字列のページの17ファイルと、それを見るテストを消す。どの段のあとも今のハブは動く。**

- 段の中身と順は下の「後段の切り方」
- 文字列のページを `node:vm` で動かして見るテスト（`test/scripts/hub/` の35本のうち11本）は、文字列のページと一緒に最後の段で消す。React のページは、純粋な部分（表示の遷移・知らせの畳み込み・snapshot の parse）を `domain/` の単体テストで、部品の振る舞いを `test/browser/` のテストで確かめ、利用者に見える流れ（開く・部屋を選ぶ・操作のあとに読み直す）を E2E 1本で確かめる。snapshot を組む側は `scripts/hub/` の単体テストで確かめる
- 保留中の ADR 0161 の後段（部屋の行・吹き出しの「続き」）は、段③・④へ書き換える

採らない:

- 一度に置き換える。2,035行とテスト11本を1つの変更で替え、毎日使うハブがその間止まる
- 文字列のページに React の島を差す。島ごとに Astryx のテーマの根が要り、最後に捨てる形を作る

### 論点 7: 位置づけ — ハブは外の道具のまま、ページだけ tsukumo の部品で組む

**採る: ハブのプロセスと寿命は外の道具のまま（`bin/tsukumo-hub`、サーバは `scripts/hub/`、部屋のセッションにつながない）。ページの部品だけを `src/browser/components/page/hub/` で tsukumo の部品から組む。対象外の線（複数セッション・常駐）は変えない。**

- tsukumo 本体は1画面＝1セッションのまま。ハブの画面は本体の `Screen` に載らず、部屋のサーバは配らない
- `docs/requirements/purpose-and-scope.md`「2.2」の「中身は `scripts/hub/`」を、サーバは `scripts/hub/`、ページは tsukumo の部品で組む形に直す（この ADR と同じ変更）
- メモリ: ハブのタブに React と Astryx の1組が増える（部屋 N 個のタブは既に N 組を載せている）。増分は測っていない。最後の段で、物理フットプリント（`top` の MEM・`vmmap --summary`）を測る

### 直さない文書

- `docs/glossary/runtime-and-claude-code.md` にあったハブの項目の、英語識別子の行（置き場 `scripts/hub/`）: 今はページもまだ `scripts/hub/` にある。ページの置き場ができる段①の変更と同じ変更で直す
- `docs/architecture/directory.md`「`scripts/` の配置」の `hub/`: サーバは `scripts/hub/` に残るので変わらない
- `docs/architecture/conversation-safety.md` のハブのログ: サーバの仕事なので変わらない

## 失うもの

- 頭と行のボタン（14〜22px）は WCAG 2.5.8 の的の大きさ 24px を下回る（ADR 0161 のまま。Astryx の既定に寄せれば満たす）
- ハブの 9px・10px の字が `src/browser/` に入り、本体の字の下限 12px の例外になる
- ハブを起こす前に `pnpm run build` が要る（今は要らない）。組み立て物の無いチェックアウトではハブが起きない
- 並走のあいだ、同じページを文字列と React の2つの作りで保つ
- ハブから色が消え、色は状態と部屋の中だけに残る。作業中は明るい灰で示す
- ハブのタブのメモリが React と Astryx の1組ぶん増える（未計測）

## 採らなかった案

| 案                                                        | 採らなかった理由                                                                             |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 色のトークンだけを本体と共有し、ページは文字列のまま      | 利用者が採らなかった。ダイアログ・メニュー・切り替えをハブで別に書き続ける                   |
| 今の作りのまま色だけを替える                              | 利用者が採らなかった                                                                         |
| 1回の組み立てに入口を2つ置く                              | CSS が1本に混ざり、部屋の `ui.js` の形が変わる。オリジンが違うのでチャンクを共有する得が無い |
| `src/` の外の別のパッケージ                               | ラッパーとテーマを読めず、Astryx を読む口が2か所になる                                       |
| 生の部屋と作業ツリーを渡し、ページが群と番号を組む        | 群と番号の規則を `src/browser/` へ移し、サーバもそれを読む。ページが描かない欄が境を越える   |
| Astryx の既定の寸法に寄せる                               | 頭と行が高くなり、本体に収まる部屋の数が減る                                                 |
| 9px を 10px に丸める                                      | 見本の段の差が消える                                                                         |
| ハブだけの差し色のトークンを部品に読ませ、`accent` を残す | Astryx の部品の差し色とフォーカスの輪にピンクが残る                                          |
| 一度に置き換える                                          | 毎日使うハブがその間止まる                                                                   |
| 文字列のページに React の島を差す                         | 島ごとにテーマの根が要り、捨てる形を作る                                                     |

## この ADR が改めるもの

- ADR 0110 論点 3 のうち「格子は tsukumo の外の道具なので `src/` に入れない」こと（ページは `src/browser/` に置く。サーバは `scripts/hub/` のまま）
- ADR 0157 論点 1 のうち置き場を `scripts/hub/` にすること（サーバだけにし、ページは `src/browser/components/page/hub/`）
- ADR 0161 論点 1 の「対象は `scripts/hub/` のサイドバーだけ」と、字の規約テストとぶつからないとした項（9px は局所の変数にして許可表に載せる）
- ADR 0161 の「対象外」の基準色と、「変えないもの」の状態ごとの色と基準色、論点 2 の選んだ行の地と枠の色（論点 5 の灰と `state-*` に替える）
- `docs/requirements/purpose-and-scope.md`「2.2」のハブの文（論点 7）
- `docs/architecture/screen-design/color.md`「13.2 Color」に `hub-accent` とハブのページの差し色を足す（論点 5）
- `docs/architecture/screen-design/principle-and-type.md`「13.3 Type」の字の下限に、ハブのページの例外を足す（論点 4）

## 後段の切り方

| 順  | 作業                                                                                                                                                                                                                                                                                                                                                                    | 難しさ |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| ①   | 入口と配る口: `hub.tsx`・`BROWSER_BOX_PATHS`・`browserScreens`・Vite の対象の表と `pnpm run build`・`dist/hub/` を読む口と起動の前提不足・殻と組み立て物の口と CSP・`hub-accent` と歯車の色・snapshot の型と口・`ROOM_STATUS_MARKS` の移動・用語集。並走の経路 `/room-grid/next` に格子のマスだけのページ（マスの頭・全面・元のタブへ。一覧と「開く」は段②）            | opus   |
| ②   | サイドバーの器と表示の状態: 1行の頭・群の見出し・部屋の無い作業ツリーとレーンの行・下端・幅のつまみ・270px 以下の縮み（ADR 0161 論点 4・5）、`{ view, room }` とキーと部屋からの知らせ、作業ツリーの様子の読み直し、ブラウザの覚え。部屋の行は番号と名前と状態の語だけの仮の形。操作を送るボタン（「＋」・「起こす」・「全部止めて終わる」）は置くだけで、つなぐのは段⑤ | opus   |
| ③   | 部屋の行: 顔と3段・番号の札の3つの形・時間の選び方・⋯ の重ね方・起動中と失敗の行（ADR 0161 論点 1・2・5）。保留中の部屋の行の後段を書き換える                                                                                                                                                                                                                           | opus   |
| ④   | 吹き出しの「続き」（ADR 0161 論点 3）。保留中の「続き」の後段を書き換える                                                                                                                                                                                                                                                                                               | sonnet |
| ⑤   | ⋯ のメニューとダイアログと操作: `menu` の見出しの組とキーの添え字、追加・確認・削除・全部止めるのダイアログ、操作の口への送りと snapshot の読み直し、起動中の行の版の見張り                                                                                                                                                                                             | opus   |
| ⑥   | 差し替えと削除: `/room-grid` を React のページにし、`/room-grid/next` と文字列のページの17ファイルとそれを見るテスト11本を消す。E2E を1本足し、ハブのタブの物理フットプリントを測る                                                                                                                                                                                     | opus   |

順は ①→②→③→④、③→⑤、④と⑤→⑥。ハブの ⌘K の設計は、この ADR のあと別に決める。

## 見直す条件

- 14〜22px のボタンが押しにくいと言われたら、Astryx の `sm`（28px）に寄せて、本体に収まる部屋の数と比べ直す
- 最後の段で測ったハブのタブの増分が、部屋のタブ1つぶんを大きく超えたら、組み立て物の分け方を見直す
- 灰の差し色で作業中が見分けにくいと言われたら、藤と比べ直す
