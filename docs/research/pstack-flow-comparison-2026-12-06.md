# pstack 流と script 流の流れの数の比べ（2026-12-06）

ステータス: 一次情報（台帳を数えた記録）。続けるか戻すかの判断は書かない。判断は人が行う（ADR 0107「論点 7」）。

問い: 横断の振り返り（2026-11-29〜2026-12-06）で悪くなった流れの数は、pstack 流によるか。ADR 0045「6. 観察の基準」の4つを、pstack 流と script 流で満たすか。悪くなった数は `long_delegation`・`verify_unobserved`・`verify_per_task`・`verify_flaky`・`lead_median_seconds`・`lead_max_seconds` の6つ。

## 要点

- ADR 0045 の4基準のうち、満たすのは差し戻し（基準3）だけ。所要の中央値は全体で基準線の 2.68 倍（上限 1.25 倍）。`verify_per_task` は 3.0 回で、基準線の 2.0 回を 1.0 回上回る。`ship_verify_failed` は 4 件で、基準線の 3 件を 1 件上回る。切り戻しの条件（基準4）は台帳では判定できない
- `long_delegation` は送り出し1件あたり 0.23 件で、script 流の 0.05 件の 5.1 倍。20 件のうち 18 件が実装の区間に入る
- `verify_unobserved` は送り出し1件あたり 1.17 回で、script 流の 1.33 回より少ない。件数あたりの悪化は pstack 流に寄らない。ただし pstack 流の 101 回のうち 71 回（70%）は、検証役が同じ木で `tw verify` を打ち直した回で、うち 68 回はその木の1回目が実装の区間にある

## 測った条件

- 測った時刻（now）: 2026-12-05T16:59:00Z（日本時間 2026-12-06 01:59）。全部の数を、この時刻より前の台帳の出来事で数えた
- T0: 2026-12-02T15:42:47Z。台帳の `claim` の欄 `flow` が最初に `pstack` になった時刻
- L: now − T0 = 3日 1時間16分13秒
- pstack 流の窓: [T0, now)
- script 流の窓（基準線）: [T0 − L, T0) = [2026-11-29T14:26:34Z, 2026-12-02T15:42:47Z)
- 参考の窓（script 流のさらに前）: [T0 − 2L, T0 − L) = [2026-11-26T13:10:21Z, 2026-11-29T14:26:34Z)
- 数の定義: `vendor/tsukumo-plugins/skills/task-model/scripts/core/metrics.py` の `column_between` を、流れ（`flow_of`）と難しさ（最後の `claim` の `difficulty`）で絞った出来事に、窓ごとに呼んだ。数えたスクリプトは付録にある
- 定義の突き合わせ: vendor の `core` は、使っている `tw` の `core` と差分が無い。`column_between` を [now − 4日, now) に呼んだ値は、`tw metrics --days 4 --flow script` と `--flow pstack` の current の列と、8つの欄（`shipped`・`lead_median_seconds`・`verify_per_task`・`verify_unobserved`・`verify_flaky`・`ship_verify_failed`・`reclaim`・`long_delegation`）で一致した

## 前後の比較で混ざるもの

T0 以降の着手は全部 pstack 流で、script 流の着手と送り出しは0件だった。T0 より前に着手し、T0 以降に pstack 流で着手し直したタスクも0件。ADR 0107 が決めた基準線（同じ期間の `--flow script`）は空になるので、直前の同じ長さの窓の script 流を基準線にした。

前後の比較なので、流れの差に次の4つが混ざる。

- 時期の差: 検証コマンドの段、揺れるテスト、主ブランチの込み具合は窓ごとに違う。script 流どうしでも、所要の中央値は参考の窓で 1143 秒、基準線の窓で 707 秒と違う
- 題材の差: 難しさの内訳は近い（sonnet が 82% と 86%）。種類の内訳は比べられない。script 流の窓の送り出しの 71% に label `kind:` が無い
- 関門の差: 差し戻しは、script 流では受け入れ役の `reject`、pstack 流では検証役の `FAIL` を数える。比べている関門が違う
- モデルの差: pstack 流は全役が opus xhigh で走る。難しさごとの行でも、pstack 流は難しさでモデルが変わらない

窓の中の送り出しの難しさの内訳は次のとおり。

| 難しさ | script    | pstack    |
| ------ | --------- | --------- |
| haiku  | 2（3%）   | 5（6%）   |
| opus   | 10（15%） | 7（8%）   |
| sonnet | 54（82%） | 74（86%） |

窓の中の送り出しの種類の内訳は次のとおり。種類は `beads.list_issues` の1回で引いた label `kind:` の値。

| 種類     | script    | pstack    |
| -------- | --------- | --------- |
| bug      | 4（6%）   | 57（66%） |
| docs     | 8（12%）  | 6（7%）   |
| feature  | 7（11%）  | 19（22%） |
| refactor | 0（0%）   | 1（1%）   |
| なし     | 47（71%） | 3（3%）   |

## ADR 0045 の4基準

### 基準1: 所要の中央値が基準線の 1.25 倍以内

所要は、着手から送り出しまでの秒（`lead_median_seconds`）。全部の難しさで外れる。

| 難しさ | script 件数 | pstack 件数 | script 中央値（秒） | pstack 中央値（秒） | 倍率 | 判定                      |
| ------ | ----------- | ----------- | ------------------- | ------------------- | ---- | ------------------------- |
| haiku  | 2           | 5           | 407（6.8 分）       | 1630（27.2 分）     | 4.00 | 外れる（上限を +2.75 倍） |
| sonnet | 54          | 74          | 690（11.5 分）      | 1862（31.0 分）     | 2.70 | 外れる（上限を +1.45 倍） |
| opus   | 10          | 7           | 1344（22.4 分）     | 4581（76.3 分）     | 3.41 | 外れる（上限を +2.16 倍） |
| 全体   | 66          | 86          | 707（11.8 分）      | 1898（31.6 分）     | 2.68 | 外れる（上限を +1.43 倍） |

### 基準2: `verify_per_task` と `ship_verify_failed` が基準線以下

`verify_per_task` は、窓の中で `verify` を打ったタスク1件あたりの `verify` の回数。全部の難しさで外れる。

| 難しさ | script | pstack | 判定              |
| ------ | ------ | ------ | ----------------- |
| haiku  | 1.0    | 3.0    | 外れる（+2.0 回） |
| sonnet | 2.1    | 3.0    | 外れる（+0.9 回） |
| opus   | 1.6    | 3.0    | 外れる（+1.4 回） |
| 全体   | 2.0    | 3.0    | 外れる（+1.0 回） |

`ship_verify_failed` は、送り出しの検証で落ちた `ship` の件数。件数では haiku・sonnet・全体で1件ずつ外れる。送り出し1件あたりでは、全体は 0.047 と 0.045 でほぼ同じ。

| 難しさ | script 件数 | pstack 件数 | script 1件あたり | pstack 1件あたり | 判定            |
| ------ | ----------- | ----------- | ---------------- | ---------------- | --------------- |
| haiku  | 0           | 1           | 0.000            | 0.200            | 外れる（+1 件） |
| sonnet | 2           | 3           | 0.037            | 0.041            | 外れる（+1 件） |
| opus   | 1           | 0           | 0.100            | 0.000            | 満たす          |
| 全体   | 3           | 4           | 0.045            | 0.047            | 外れる（+1 件） |

### 基準3: 差し戻しの合計が、件数で按分した基準線の合計 + 2 以内

差し戻しは、窓の中の `flow_stage` のうち `stage` が `review`、`verdict` が `reject` の数。許容は「script 流の差し戻し × pstack 流の件数 ÷ script 流の件数 + 2」。全部の難しさで満たす。

| 難しさ | script 差し戻し | script 件数 | pstack 差し戻し | pstack 件数 | 許容（按分 + 2） | 判定   |
| ------ | --------------- | ----------- | --------------- | ----------- | ---------------- | ------ |
| haiku  | 0               | 2           | 0               | 5           | 2.0              | 満たす |
| sonnet | 48              | 54          | 2               | 74          | 67.8             | 満たす |
| opus   | 4               | 10          | 0               | 7           | 4.8              | 満たす |
| 全体   | 52              | 66          | 2               | 86          | 69.8             | 満たす |

script 流の差し戻しは受け入れ役（差分と規約の審査）の `reject` で、pstack 流の差し戻しは検証役（完了条件に照らして実物で動かす判定）の `FAIL`。pstack 流は受け入れの段を走らせない（ADR 0107「論点 4」）。差が関門の厳しさによるか、変更の出来によるかは、この数では分けられない。

### 基準4: 切り戻しの条件に当たっていない

ADR 0045「5. 並走と切り戻し」の条件は、送り出した件のうち2件以上が流れの不具合で人の手を要したこと。台帳には、人の手を要した理由が流れの不具合かどうかの欄が無い。代わりに、台帳で数えられる `flow_stopped`（ワークフローが止まった）・`release`（着手の印を外した）・`reclaim`（`release` のあとの着手）を並べる。判定はしない。

| 難しさ | flow_stopped script | flow_stopped pstack | release script | release pstack | reclaim script | reclaim pstack |
| ------ | ------------------- | ------------------- | -------------- | -------------- | -------------- | -------------- |
| haiku  | 0                   | 0                   | 0              | 0              | 0              | 0              |
| sonnet | 1                   | 2                   | 1              | 3              | 1              | 3              |
| opus   | 0                   | 0                   | 0              | 1              | 0              | 0              |
| 全体   | 1                   | 2                   | 1              | 4              | 1              | 3              |

### 送り出し10件の内訳の条件

ADR 0045 は、比べる前に送り出しが10件（haiku 2件以上・sonnet 5件以上・opus 1件以上）に達することを求める。2つの窓とも満たす。

- script: haiku 2・sonnet 54・opus 10
- pstack: haiku 5・sonnet 74・opus 7

## 流れの数

`verify_count` は窓の中の `verify` の回数。1件あたりは、窓の中の送り出しの件数で割った値。倍率は、pstack 流の1件あたり ÷ script 流の1件あたり。

| 数                  | script 件数 | script 1件あたり | pstack 件数 | pstack 1件あたり | 参考の窓の件数 | 参考の窓の1件あたり | 1件あたりの倍率 |
| ------------------- | ----------- | ---------------- | ----------- | ---------------- | -------------- | ------------------- | --------------- |
| long_delegation     | 3           | 0.05             | 20          | 0.23             | 5              | 0.06                | 5.12            |
| verify_unobserved   | 88          | 1.33             | 101         | 1.17             | 88             | 1.00                | 0.88            |
| verify_flaky        | 0           | 0.00             | 7           | 0.08             | 4              | 0.05                | -               |
| verify_count        | 133         | 2.02             | 264         | 3.07             | 194            | 2.20                | 1.52            |
| shipped             | 66          | -                | 86          | -                | 88             | -                   | -               |
| lead_median_seconds | 707         | -                | 1898        | -                | 1143           | -                   | -               |
| lead_max_seconds    | 4666        | -                | 17968       | -                | 9201           | -                   | -               |

## 悪化の出どころ

`verify` と `long-delegation` の出来事は、役の欄を持たない。そこで、そのタスクの `flow_stage` の区間（`start`〜`end`）に出来事の時刻が入るかで役を引いた。役は `label` の先頭の語。入る区間が無ければ「区間の外」、2つ以上なら「重なり」とした（重なりは0件だった）。`verify` は記録の時刻で引いた。`long-delegation` は、同じ `agent` の最初の `agent` の出来事（最初の呼び出し）の時刻で引いた。数えたのは台帳の欄だけで、会話の中身は読んでいない。

### verify_unobserved

同じ（タスク、最後の `claim`、`key`）の `verify` を時刻順に並べ、1回目と2回目以降に分けた。`key` は作業ツリーの中身の木で、2回目以降は同じ中身の打ち直しにあたる。各欄は「`stages` に `unobserved` を含む回 / `verify` の全回数」。

| 役       | script 1回目 | script 2回目以降 | pstack 1回目 | pstack 2回目以降 |
| -------- | ------------ | ---------------- | ------------ | ---------------- |
| 区間の外 | 0 / 0        | 6 / 6            | 3 / 9        | 4 / 7            |
| 実装     | 41 / 74      | 0 / 0            | 16 / 102     | 3 / 4            |
| 検証     | 0 / 0        | 0 / 0            | 4 / 11       | 71 / 129         |
| 直し     | 15 / 27      | 26 / 26          | 0 / 2        | 0 / 0            |

- pstack 流: `unobserved` を含む `verify` 101 回のうち、検証の区間の2回目以降が 71 回（70%）。役を問わない2回目以降は 78 回（77%）
- pstack 流の検証の区間の2回目以降 71 回のうち、同じ鍵の1回目が実装の区間にあったのは 68 回、直しの区間は 1 回、区間の外は 2 回
- script 流: `unobserved` を含む `verify` 88 回のうち、検証の区間の2回目以降は0回（検証の役が無い）。役を問わない2回目以降は 32 回（36%）で、1回目が 56 回（実装 41・直し 15）

同じ木の打ち直しが `unobserved` になる仕組みは、検証コマンドの側にある。`scripts/dev/lib/check-record.ts` の `planRerun` は、控えの木が同じなら前に通った段を飛ばす。`scripts/dev/check.ts` の `stageVerdicts` は、飛ばした段を `unobserved` にする。検証役が、全段の通った木で `tw verify` を打ち直すと、どの段も打たない `verify` が台帳に1回足される。検証の区間の2回目以降 129 回のうち 58 回は `unobserved` を含まない。その理由は台帳の欄からは分からない。

`unobserved` になった段の内訳は次のとおり。pstack 流の2回目以降は、検査の段がそろって飛ばされている。script 流の1回目は `test:e2e` だけが多い。

| 段               | script 1回目 | script 2回目以降 | pstack 1回目 | pstack 2回目以降 |
| ---------------- | ------------ | ---------------- | ------------ | ---------------- |
| architecture-map | 9            | 27               | 5            | 75               |
| format:check     | 0            | 26               | 1            | 74               |
| lint             | 9            | 27               | 5            | 75               |
| test             | 11           | 27               | 10           | 76               |
| test:document    | 0            | 3                | 0            | 2                |
| test:e2e         | 56           | 32               | 21           | 73               |
| token-limit      | 0            | 26               | 1            | 74               |
| typecheck        | 9            | 27               | 5            | 75               |

### long_delegation

`long_delegation` は、歩数が100を超えた委譲の数。

| 役       | script | pstack |
| -------- | ------ | ------ |
| 区間の外 | 0      | 2      |
| 実装     | 3      | 18     |

### 所要

窓の中で送り出した着手ごとに、役ごとの `flow_stage` の秒を足し、その中央値を出した。括弧の中は、その役の区間がある着手の数。

| 役       | script       | pstack       |
| -------- | ------------ | ------------ |
| 受け入れ | 82（66 件）  | -            |
| 実装     | 349（66 件） | 613（85 件） |
| 振り返り | 13（66 件）  | -            |
| 検証     | -            | 430（86 件） |
| 直し     | 144（38 件） | 342（2 件）  |
| 設計     | -            | 396（84 件） |

## 見立て

確度は、数をそのまま読んだものを「測った」、数から筋の通る説明を組んだものを「推した」、数の裏づけが弱いものを「推測」と書く。

- 所要（推した）: 増分の大半は、pstack 流で足した2つの役（設計・検証）と、長くなった実装による。中央値で、設計 396 秒と検証 430 秒の和が 826 秒、実装の差が 264 秒。全体の中央値の差は 1191 秒。時期の差を見込んで参考の窓の 1143 秒を基準線にしても、1898 秒は 1.66 倍で上限を外れる
- `verify_per_task`（測った・推した）: 増分は、検証役の同じ木の打ち直しによる。検証の区間の2回目以降の 129 回を除くと、pstack 流は `verify` 135 回・`verify_per_task` 1.5 回で、基準線の 2.0 回を下回る
- `verify_unobserved`（測った）: 送り出し1件あたりでは pstack 流が少なく、悪化は pstack 流に寄らない。script 流どうしでも、1件あたりは参考の窓の 1.00 回から基準線の窓の 1.33 回へ、T0 より前に上がっていた。中身は違う。pstack 流の 70% は検証役の打ち直しで、script 流は1回目の `test:e2e` と直しの打ち直しが多い
- `long_delegation`（推した）: pstack 流に寄る。script 流は参考の窓と基準線の窓で 0.06 と 0.05 で、pstack 流は 0.23。20 件のうち 18 件が実装の区間に入る。実装役が全部 opus xhigh で走り、歩数が増えた、という説明は推測
- `lead_max_seconds`（推測）: 17968 秒と 4666 秒（参考の窓は 9201 秒）。最大は1件で決まり、script 流どうしでも2倍ほど違う。流れの差とは言えない
- `verify_flaky`（推測）: 7 回と 0 回（参考の窓は 4 回）。件数が小さく、揺れるテストは時期の差を受けやすい。流れの差とは言えない
- `ship_verify_failed`（測った）: 件数では1件外れるが、送り出し1件あたりは同じ水準
- 差し戻し（測った）: pstack 流は 2 回で、許容を大きく下回る。関門が違うので、変更の出来がよくなったとは言えない

## 判断の材料

続ける・戻す・検証役の打ち直しを替える、の3つについて、数に起きることを並べる。どれを採るかは書かない。

| 選ぶもの                                                     | 数に起きること                                                                                                                                                                                                                                      | この数で言えないこと                                                                                                                                          |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pstack 流を続ける                                            | 基準1・基準2 は今の数のまま外れる。所要の中央値は 2.68 倍、`long_delegation` は1件あたり 5.1 倍。差し戻しは少ないまま                                                                                                                               | 差し戻しが少ないのが関門の差か出来の差か                                                                                                                      |
| script 流に戻す                                              | 数は基準線の窓（所要の中央値 707 秒・`verify_per_task` 2.0 回・`long_delegation` 0.05 件）の水準に戻る見込み（推した）                                                                                                                              | 時期の差の分。script 流どうしでも所要の中央値は 707 秒と 1143 秒で違う                                                                                        |
| 検証役の `tw verify` の打ち直しを `tw verify-check` に替える | `verify-check` は読むだけで、台帳に `verify` を書かない。検証の区間の2回目以降の 129 回が消えると、pstack 流は `verify_per_task` 1.5 回、`unobserved` を含む回 30 回（1件あたり 0.35 回）になる。全体の `verify_per_task` は基準線の 2.0 回を下回る | 主ブランチが進んでいると `verify-check` は `NOT_VERIFIED` を返し、打ち直しが要る。上の数は減る量の上限。所要と `long_delegation` は変わらない見込み（推した） |

## 付録

### 打ったコマンド

`N` は、T0 から now までの日数（3.05 日）の切り上げで 4。`--days 4` の current の窓は [now − 4日, now) で、T0 をまたぐ。script 流の current（送り出し 15 件）は T0 より前の出来事なので、基準線には使っていない。突き合わせには、同じ窓で `column_between` を呼んだ値を使った。

2026-12-05T16:58:51Z〜16:59:29Z に打った。

```text
$ tw metrics --days 4 --flow script
PERIOD	4d	current	previous
shipped	15	119
lead_median_seconds	700	891
lead_max_seconds	2063	4666
verify_per_task	1.7	2.3
verify_failed	5	26
verify_real	5	22
verify_flaky	0	4
verify_infra	0	0
verify_unobserved	9	159
verify_blocked	0	0
ship_verify_failed	2	4
reclaim	1	9
reflection_none_ratio	89% (17/19)	91% (114/125)
fix_within_7d	0% (0/15)	0% (0/119)
revert_within_7d	0	0
long_delegation	1	6
long_handback	0	5
$ tw metrics --days 4 --flow pstack
PERIOD	4d	current	previous
shipped	86	0
lead_median_seconds	1898	-
lead_max_seconds	17968	-
verify_per_task	3.0	-
verify_failed	19	0
verify_real	12	0
verify_flaky	7	0
verify_infra	0	0
verify_unobserved	101	0
verify_blocked	0	0
ship_verify_failed	4	0
reclaim	3	0
reflection_none_ratio	-	-
fix_within_7d	0% (0/86)	-
revert_within_7d	0	0
long_delegation	20	0
long_handback	2	0
```

2026-12-05T16:59:34Z〜16:59:51Z に打った。

```text
$ tw metrics --stages --days 4 --flow script
OPEN_TOTAL	0
STAGE	計画	haiku	normal	2	10	15
STAGE	計画	opus	normal	6	6	15
STAGE	計画	sonnet	normal	11	7	17
STAGE	委譲	haiku	normal	4	168	255
STAGE	委譲	opus	normal	23	230	1605
STAGE	委譲	sonnet	normal	35	115	646
STAGE	検証	haiku	normal	2	154	175
STAGE	検証	opus	normal	7	9	145
STAGE	検証	sonnet	normal	16	123	140
STAGE	受け入れ	haiku	normal	2	20	22
STAGE	受け入れ	opus	normal	6	204	273
STAGE	受け入れ	sonnet	normal	12	116	537
STAGE	レビュー	haiku	normal	2	20	21
STAGE	レビュー	opus	normal	8	56	266
STAGE	レビュー	sonnet	normal	17	32	535
STAGE	振り返り	haiku	normal	2	12	15
STAGE	振り返り	opus	normal	6	14	21
STAGE	振り返り	sonnet	normal	11	14	25
STAGE	合流	opus	normal	1	1	1
STAGE	合流	sonnet	normal	3	2	4
STAGE	送り出し	haiku	normal	2	59	116
STAGE	送り出し	opus	normal	6	8	122
STAGE	送り出し	sonnet	normal	11	127	515
STAGE	反映	haiku	normal	2	6	6
STAGE	反映	opus	normal	6	6	12
STAGE	反映	sonnet	normal	11	6	15
$ tw metrics --stages --days 4 --flow pstack
OPEN_TOTAL	0
STAGE	計画	haiku	normal	5	11	26
STAGE	計画	opus	normal	7	16	2655
STAGE	計画	sonnet	normal	75	11	1113
STAGE	委譲	haiku	normal	13	313	786
STAGE	委譲	opus	normal	30	600	3429
STAGE	委譲	sonnet	normal	229	357	8900
STAGE	検証	haiku	normal	15	48	254
STAGE	検証	opus	normal	21	129	288
STAGE	検証	sonnet	normal	224	96	508
STAGE	レビュー	haiku	normal	5	377	574
STAGE	レビュー	opus	normal	7	488	1178
STAGE	レビュー	sonnet	normal	77	418	5034
STAGE	合流	sonnet	normal	1	12	12
STAGE	送り出し	haiku	normal	5	365	940
STAGE	送り出し	opus	normal	7	125	211
STAGE	送り出し	sonnet	normal	75	166	651
STAGE	反映	haiku	normal	5	6	10
STAGE	反映	opus	normal	7	7	21
STAGE	反映	sonnet	normal	75	6	42
```

### 数えたスクリプト

リポジトリの根で打つ。vendor の `core` を import して台帳と Beads を読むだけで、何も書かない。`NOW` を変えなければ、何度打っても同じ数が出る。出力の表が、この文書の表の元。

```bash
python3 - <<'EOF'
import collections
import os
import statistics
import sys
from datetime import datetime, timezone

ROOT = os.getcwd()
sys.path.insert(0, os.path.join(ROOT, "vendor/tsukumo-plugins/skills/task-model/scripts/core"))

import beads
import flow_journal
import ledger
import metrics

NOW = datetime(2026, 12, 5, 16, 59, 0, tzinfo=timezone.utc)
DIFFICULTIES = ("haiku", "sonnet", "opus")
ROWS = (*DIFFICULTIES, "全体")
FLOWS = ("script", "pstack")
LEAD_LIMIT = 1.25
REJECT_ALLOWANCE = 2
SHIP_FLOOR = {"haiku": 2, "sonnet": 5, "opus": 1}

read, skipped = metrics.read_events(ledger.ledger_root(cwd=ROOT))
events = [e for e in read if e.at < NOW]
T0 = min(e.at for e in events if e.kind == "claim" and e.fields.get("flow") == "pstack")
L = NOW - T0
WINDOW = {"pstack": (T0, NOW), "script": (T0 - L, T0)}
EARLIER = (T0 - 2 * L, T0 - L)

last_claim = {}
for e in events:
    if e.kind == "claim":
        last_claim[e.task] = e
flow_events = {flow: metrics.filter_by_flow(events, flow) for flow in FLOWS}
flow_of = {t: metrics.flow_of(events, t) for t in {e.task for e in events}}


def difficulty_of(task):
    claim = last_claim.get(task)
    return str(claim.fields.get("difficulty")) if claim else "?"


def subset(flow, row):
    pool = flow_events[flow]
    return pool if row == "全体" else [e for e in pool if difficulty_of(e.task) == row]


def inside(evs, window):
    start, end = window
    return [e for e in evs if start <= e.at < end]


number = metrics.leading_number


def minutes(seconds):
    return "-" if seconds is None else f"{seconds:.0f}（{seconds / 60:.1f} 分）"


def rejects(evs, window):
    return sum(
        1
        for e in inside(evs, window)
        if e.kind == "flow_stage" and e.fields.get("stage") == "review" and e.fields.get("verdict") == "reject"
    )


def count_kind(evs, window, kind):
    return sum(1 for e in inside(evs, window) if e.kind == kind)


cells = {}
for flow in FLOWS:
    for row in ROWS:
        evs = subset(flow, row)
        column = metrics.column_between(evs, *WINDOW[flow])
        column["rejects"] = str(rejects(evs, WINDOW[flow]))
        column["flow_stopped"] = str(count_kind(evs, WINDOW[flow], "flow_stopped"))
        column["release"] = str(count_kind(evs, WINDOW[flow], "release"))
        column["verify_count"] = str(count_kind(evs, WINDOW[flow], "verify"))
        cells[(flow, row)] = column


def cell(flow, row, name):
    return cells[(flow, row)][name]


def table(header, rows):
    lines = ["| " + " | ".join(header) + " |", "| " + " | ".join("---" for _ in header) + " |"]
    lines.extend("| " + " | ".join(str(c) for c in r) + " |" for r in rows)
    print("\n".join(lines))
    print()


moved = sorted(
    {
        e.task
        for e in events
        if e.kind == "claim" and e.at < T0 and flow_of[e.task] == "pstack"
    }
)
moved_ships = sum(
    1
    for e in inside(events, WINDOW["script"])
    if e.task in moved and e.kind == "ship" and e.fields.get("result") == "SHIPPED"
)
print("## 前提")
print(f"- now: {NOW.isoformat()}")
print(f"- T0: {T0.isoformat()}")
print(f"- L: {L}")
print(f"- pstack の窓: [{WINDOW['pstack'][0].isoformat()}, {WINDOW['pstack'][1].isoformat()})")
print(f"- script の窓: [{WINDOW['script'][0].isoformat()}, {WINDOW['script'][1].isoformat()})")
print(f"- 読んだ出来事: {len(read)}（now より前 {len(events)}、壊れた行 {skipped}）")
print(f"- T0 より前に着手し、最後の着手が pstack 流のタスク: {len(moved)} 件（script の窓の送り出し {moved_ships} 件は script 側に入らない）")
script_after = sum(1 for e in inside(events, WINDOW["pstack"]) if e.kind == "claim" and e.fields.get("flow") != "pstack")
print(f"- T0 以降の pstack でない着手: {script_after} 件")
print()

print("## 基準1 所要の中央値")
rows = []
for row in ROWS:
    base, now_ = number(cell("script", row, "lead_median_seconds")), number(cell("pstack", row, "lead_median_seconds"))
    ratio = now_ / base if base and now_ is not None else None
    verdict = "-" if ratio is None else ("満たす" if ratio <= LEAD_LIMIT else f"外れる（上限を {ratio - LEAD_LIMIT:+.2f} 倍）")
    rows.append(
        [row, cell("script", row, "shipped"), cell("pstack", row, "shipped"), minutes(base), minutes(now_),
         "-" if ratio is None else f"{ratio:.2f}", verdict]
    )
table(["難しさ", "script 件数", "pstack 件数", "script 中央値（秒）", "pstack 中央値（秒）", "倍率", "判定"], rows)

print("## 基準2a verify_per_task")
rows = []
for row in ROWS:
    base, now_ = number(cell("script", row, "verify_per_task")), number(cell("pstack", row, "verify_per_task"))
    verdict = "-" if base is None or now_ is None else ("満たす" if now_ <= base else f"外れる（{now_ - base:+.1f} 回）")
    rows.append([row, cell("script", row, "verify_per_task"), cell("pstack", row, "verify_per_task"), verdict])
table(["難しさ", "script", "pstack", "判定"], rows)

print("## 基準2b ship_verify_failed")
rows = []
for row in ROWS:
    base, now_ = int(cell("script", row, "ship_verify_failed")), int(cell("pstack", row, "ship_verify_failed"))
    ships = (int(cell("script", row, "shipped")), int(cell("pstack", row, "shipped")))
    per = [f"{n / s:.3f}" if s else "-" for n, s in zip((base, now_), ships)]
    verdict = "満たす" if now_ <= base else f"外れる（{now_ - base:+d} 件）"
    rows.append([row, base, now_, per[0], per[1], verdict])
table(["難しさ", "script 件数", "pstack 件数", "script 1件あたり", "pstack 1件あたり", "判定"], rows)

print("## 基準3 差し戻し")
rows = []
for row in ROWS:
    base, now_ = int(cell("script", row, "rejects")), int(cell("pstack", row, "rejects"))
    s_ship, p_ship = int(cell("script", row, "shipped")), int(cell("pstack", row, "shipped"))
    allowed = base * p_ship / s_ship + REJECT_ALLOWANCE if s_ship else None
    verdict = "-" if allowed is None else ("満たす" if now_ <= allowed else f"外れる（{now_ - allowed:+.1f} 回）")
    rows.append([row, base, s_ship, now_, p_ship, "-" if allowed is None else f"{allowed:.1f}", verdict])
table(["難しさ", "script 差し戻し", "script 件数", "pstack 差し戻し", "pstack 件数", "許容（按分 + 2）", "判定"], rows)

print("## 基準4 切り戻しの代わりの数")
rows = []
for row in ROWS:
    rows.append(
        [row]
        + [cell(flow, row, name) for name in ("flow_stopped", "release", "reclaim") for flow in FLOWS]
    )
table(
    ["難しさ", "flow_stopped script", "flow_stopped pstack", "release script", "release pstack", "reclaim script", "reclaim pstack"],
    rows,
)

print("## 10件の内訳の条件")
for flow in FLOWS:
    counts = {d: int(cell(flow, d, "shipped")) for d in DIFFICULTIES}
    ok = all(counts[d] >= SHIP_FLOOR[d] for d in DIFFICULTIES) and sum(counts.values()) >= 10
    print(f"- {flow}: " + "・".join(f"{d} {counts[d]}" for d in DIFFICULTIES) + f"（{'満たす' if ok else '満たさない'}）")
print()

print("## 流れの数")
earlier = metrics.column_between(flow_events["script"], *EARLIER)
earlier["verify_count"] = str(count_kind(flow_events["script"], EARLIER, "verify"))
columns = (cells[("script", "全体")], cells[("pstack", "全体")], earlier)
rows = []
for name in ("long_delegation", "verify_unobserved", "verify_flaky", "verify_count"):
    row = [name]
    for column in columns:
        ships = int(column["shipped"])
        row += [column[name], f"{int(column[name]) / ships:.2f}" if ships else "-"]
    s_per, p_per = (int(c[name]) / int(c["shipped"]) for c in columns[:2])
    row.append(f"{p_per / s_per:.2f}" if s_per else "-")
    rows.append(row)
for name in ("shipped", "lead_median_seconds", "lead_max_seconds"):
    rows.append([name] + [x for c in columns for x in (c[name], "-")] + ["-"])
table(
    ["数", "script 件数", "script 1件あたり", "pstack 件数", "pstack 1件あたり", "参考の窓の件数", "参考の窓の1件あたり", "1件あたりの倍率"],
    rows,
)
print(f"- 参考の窓: [{EARLIER[0].isoformat()}, {EARLIER[1].isoformat()})")
print()

kinds = {beads.to_task_id(i.bd_id): beads.kind_of(i) or "なし" for i in beads.list_issues(ROOT)}
print("## 内訳（窓の中の送り出し）")
mix_d = collections.Counter()
mix_k = collections.Counter()
for flow in FLOWS:
    for e in inside(flow_events[flow], WINDOW[flow]):
        if e.kind == "ship" and e.fields.get("result") == "SHIPPED":
            mix_d[(flow, difficulty_of(e.task))] += 1
            mix_k[(flow, kinds.get(e.task, "台帳に無い"))] += 1


def share(counter, flow, key):
    total = sum(v for (f, _k), v in counter.items() if f == flow)
    n = counter[(flow, key)]
    return f"{n}（{100 * n / total:.0f}%）" if total else "0"


table(["難しさ", "script", "pstack"], [[d, share(mix_d, "script", d), share(mix_d, "pstack", d)] for d in sorted({k for _f, k in mix_d})])
table(["種類", "script", "pstack"], [[k, share(mix_k, "script", k), share(mix_k, "pstack", k)] for k in sorted({k for _f, k in mix_k})])

spans = collections.defaultdict(list)
for e in events:
    if e.kind == "flow_stage":
        begin, end = flow_journal.parse_time(e.fields.get("start")), flow_journal.parse_time(e.fields.get("end"))
        label = str(e.fields.get("label") or "").split()
        if begin is not None and end is not None and label:
            spans[e.task].append((label[0], begin, end))


def role_at(task, at):
    matched = [role for role, begin, end in spans[task] if begin <= at <= end]
    if not matched:
        return "区間の外"
    return matched[0] if len(matched) == 1 else "重なり"


def claim_at(task, at):
    claims = [e.at for e in events if e.task == task and e.kind == "claim" and e.at <= at]
    return claims[-1] if claims else None


seen = collections.Counter()
first_role = {}
nth = {}
first_role_of = {}
for e in events:
    if e.kind == "verify":
        key = (e.task, claim_at(e.task, e.at), e.fields.get("key") or id(e))
        seen[key] += 1
        nth[id(e)] = "1回目" if seen[key] == 1 else "2回目以降"
        first_role_of[id(e)] = first_role.setdefault(key, role_at(e.task, e.at))

verify_role = collections.Counter()
verify_stage = collections.Counter()
rerun_first_role = collections.Counter()
for flow in FLOWS:
    for e in inside(flow_events[flow], WINDOW[flow]):
        if e.kind != "verify":
            continue
        role = role_at(e.task, e.at)
        unobserved = metrics._has_stage_value(e, "unobserved")
        verify_role[(flow, role, nth[id(e)], "全体")] += 1
        if unobserved:
            verify_role[(flow, role, nth[id(e)], "unobserved")] += 1
            if role == "検証" and nth[id(e)] == "2回目以降":
                rerun_first_role[(flow, first_role_of[id(e)])] += 1
            for stage, value in e.fields["stages"].items():
                if value == "unobserved":
                    verify_stage[(flow, stage, nth[id(e)])] += 1

print("## verify の役と何回目か（unobserved を含む回 / 全体）")
NTHS = ("1回目", "2回目以降")
roles = sorted({k[1] for k in verify_role})
table(
    ["役"] + [f"{flow} {n}" for flow in FLOWS for n in NTHS],
    [
        [role] + [f"{verify_role[(flow, role, n, 'unobserved')]} / {verify_role[(flow, role, n, '全体')]}" for flow in FLOWS for n in NTHS]
        for role in roles
    ],
)
for flow in FLOWS:
    total = sum(v for k, v in verify_role.items() if k[0] == flow and k[3] == "unobserved")
    rerun = verify_role[(flow, "検証", "2回目以降", "unobserved")]
    later = sum(v for k, v in verify_role.items() if k[0] == flow and k[2] == "2回目以降" and k[3] == "unobserved")
    print(
        f"- {flow}: unobserved を含む verify {total} 回。うち検証の区間の2回目以降 {rerun} 回"
        f"（{100 * rerun / total:.0f}%）、役を問わず2回目以降 {later} 回（{100 * later / total:.0f}%）"
        if total
        else f"- {flow}: unobserved を含む verify 0 回"
    )
for (flow, role), n in sorted(rerun_first_role.items()):
    print(f"- {flow}: 検証の区間の2回目以降の unobserved のうち、同じ鍵の1回目が {role} の区間: {n} 回")
kept = [
    e
    for e in inside(flow_events["pstack"], WINDOW["pstack"])
    if e.kind == "verify" and not (role_at(e.task, e.at) == "検証" and nth[id(e)] == "2回目以降")
]
print(
    f"- pstack: 検証の区間の2回目以降を除くと verify {len(kept)} 回・"
    f"verify_per_task {len(kept) / len({e.task for e in kept}):.1f}・"
    f"unobserved を含む回 {sum(1 for e in kept if metrics._has_stage_value(e, 'unobserved'))}"
)
print()

print("## unobserved になった段")
stages = sorted({k[1] for k in verify_stage})
table(
    ["段"] + [f"{flow} {n}" for flow in FLOWS for n in NTHS],
    [[stage] + [verify_stage[(flow, stage, n)] for flow in FLOWS for n in NTHS] for stage in stages],
)

first_agent_at = {}
for e in events:
    if e.kind == "agent":
        first_agent_at.setdefault(e.fields.get("agent"), e.at)
delegation_role = collections.Counter()
for flow in FLOWS:
    for e in inside(flow_events[flow], WINDOW[flow]):
        if e.kind == "long-delegation":
            at = first_agent_at.get(e.fields.get("agent"))
            delegation_role[(flow, "agent の出来事なし" if at is None else role_at(e.task, at))] += 1
print("## long_delegation の役")
table(
    ["役", "script", "pstack"],
    [[role, delegation_role[("script", role)], delegation_role[("pstack", role)]] for role in sorted({k[1] for k in delegation_role})],
)
role_seconds = collections.defaultdict(list)
for flow in FLOWS:
    for ship in inside(flow_events[flow], WINDOW[flow]):
        if ship.kind != "ship" or ship.fields.get("result") != "SHIPPED":
            continue
        run = metrics.shipped_run(events, ship) or []
        totals = collections.Counter()
        for e in run:
            if e.kind == "flow_stage" and isinstance(e.fields.get("seconds"), (int, float)):
                label = str(e.fields.get("label") or "").split()
                totals[label[0] if label else "?"] += e.fields["seconds"]
        for role, seconds in totals.items():
            role_seconds[(flow, role)].append(seconds)
print("## 送り出した着手ごとの役の区間の秒の和（中央値・件数）")
table(
    ["役", "script", "pstack"],
    [
        [role]
        + [
            f"{statistics.median(role_seconds[(flow, role)]):.0f}（{len(role_seconds[(flow, role)])} 件）" if role_seconds[(flow, role)] else "-"
            for flow in FLOWS
        ]
        for role in sorted({k[1] for k in role_seconds})
    ],
)
EOF
```
