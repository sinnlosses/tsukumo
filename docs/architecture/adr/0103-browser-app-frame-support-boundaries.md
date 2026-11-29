# ブラウザの画面の切り替え・枠・共有の語彙と状態の境界を分ける（2026-11-29）

ステータス: 採用

**すべての画面を知る役は `components/app/` の1か所に置き、枠（`components/frame/`）は画面を読まない。全画面で共有する枠と語彙を持つ部品は `components/frame/` に置き、複数の領域が読む語彙・状態・フックは `src/browser/{domain,hooks,lib,stores,styles,types,utils}/`（地図の箱 `browser/support`）に置く。1つの領域だけが読むものは領域の中へ戻す。いま守られている境界を決定として書き起こす。新しく決め直すものはない。**

## 何が困っていたか

地図の `browser/app`・`browser/frame`・`browser/support` は変更が多い箱だが、決定の記録を指していなかった。3つの境界の理由は、`docs/architecture/directory.md` の置き場の表と、地図の定義の各箱の `purpose` にだけ書いてあり、「なぜこの切り方か」を辿れる記録が無かった。名前の近い [0011](0011-separate-shell-and-app.md) はホストと Web アプリの分離の決定で、`components/app/` の境界ではない。

## 決めたこと

### 1. 画面を選ぶ役を `components/app/` の1か所に置く

**採る。** すべての画面を知る役（`<Root>`・`<Layout>`・`screen-registry`）を `components/app/` に集める。枠が画面を import する逆向きの依存を作らない。画面の組み立てを枠へ戻さない。`<Root>` を `app.tsx` から `components/app/root.tsx` へ出し、画面の選択を `<Layout>` へ移した履歴が、この向きを作った。

- 採らなかった案: 画面の組み立てを枠へ置く。枠が画面を読む逆向きの依存になり、画面を足すたびに全画面で共有する枠が変わる。

### 2. 全画面で共有する枠と、語彙を持つ部品を `components/frame/` に置く

**採る。** `components/frame/` の直下は2つ以上の領域が読む部品で、サブディレクトリは全画面で共有する枠（サイドバー・画面の移動・コマンドパレット）。枠どうしは import しない。語彙を持たない基本部品は `components/ui/`、画面の外にあって語彙を持つものが `frame/`。

- 採らなかった案: 枠と基本部品を1つの置き場にまとめる。語彙のない部品に tsukumo の語彙が混ざり、使い回せなくなる。

### 3. 複数の領域が読む語彙・状態・フックを `browser/` 直下の共有の置き場に置く

**採る。** 読み手が2つ以上のページ・枠になったときの置き場で、1つの領域だけが読むものは領域の中へ戻す。ページの中で import が1本増えても置き場を動かさない。

- 採らなかった案: 共有を最初から `browser/` 直下へ置く。読み手が1つの間は領域から離れて見通しが悪くなる。

## 結果

- 置き場の表は [`docs/architecture/directory.md`](../directory.md)「置き場所は下の表で決める」が持つ。この記録には写さない
- 箱の向きと「枠は画面を知らない」「枠どうしは import しない」の規則は [`docs/architecture/browser-box.md`](../browser-box.md) が持つ
- 3つの箱の理由とエッジの理由は [`docs/architecture/architecture-map.toml`](../architecture-map.toml) の `purpose` と `edges` が持つ。3つの箱は `links.adr` でこの記録を指す
- 地図の兆候の理由の網羅が、この3つの箱について出なくなる

## 関連

- [0011](0011-separate-shell-and-app.md): ホストと Web アプリの分離。別の決定
- [0090](0090-architecture-map-layers-and-measures.md)〜[0093](0093-architecture-map-measures-and-signs.md)・[0099](0099-architecture-map-outcome-measure.md)・[0101](0101-architecture-map-acknowledgment-and-trend.md): 地図の決定
