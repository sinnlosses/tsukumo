// 機能ごとの組み立てが共有する、サーバに1つの値。
// 2つ以上の組み立てが読むものだけを置き、1つの組み立てしか読まないものは、その組み立ての中で作るか引数に渡す。
// セッションごとに決まる値は `SessionWorkplace` が持つ。

import type { ChatArchive } from "../server/chat/core/archive/chat-archive-port.ts"
import type { ThrowawayQueryRecorder } from "../server/core/query/throwaway-query.ts"
import type { FakeSession } from "../server/session-driver/adapter/fake/fake-session.ts"
import type { SessionSlot } from "../shared/session/session-slot.ts"

export type WiringDriver =
  | { readonly kind: "sdk" }
  | {
      readonly kind: "fake"
      readonly session: FakeSession
      /** 名指しする場面を番号の順に並べたもの（{@link fakeSceneOf}）。空なら依頼を受けるまで `opening` だけ。 */
      readonly scenes: readonly string[]
      /** 名指しした場面の手を流す個数の上限。undefined ＝ 全部流す。 */
      readonly sceneUntil?: number
    }

/** 番号のセッションに流す場面。並びより大きい番号は最後の場面を使う。 */
export function fakeSceneOf(scenes: readonly string[], slot: SessionSlot): string | undefined {
  return scenes[slot - 1] ?? scenes.at(-1)
}

export type WiringContext = {
  /** サーバの時計（エポックミリ秒）。 */
  readonly now: () => number
  /** 駆動の種類。`fake` は疑似セッションを持ち、claude を起こさない。 */
  readonly driver: WiringDriver
  /** 会話のアーカイブの口。書く側（セッションの管理）と読む側（起こすとき・定着）で1つを共有する。 */
  readonly chatArchive: ChatArchive
  /** 使い捨ての問い合わせの足跡を残す口。疑似セッションでは何も書かない。 */
  readonly throwawayQuery: ThrowawayQueryRecorder
}
