// 歯車から届いた値を覚え、読み直した組を画面へ流すイベントにする配線。

import {
  readRememberedBackgroundModels,
  readRememberedGearPreferences,
  readRememberedSessionDefault,
  readRememberedSpeakingPace,
  writeRememberedBackgroundModels,
  writeRememberedGearPreference,
  writeRememberedSessionDefault,
  writeRememberedSpeakingPace,
} from "../server/session/adapter/remembered-default.ts"
import type { BackgroundModels } from "../shared/session/background-model.ts"
import type { GearPreferenceChange } from "../shared/session/gear-preference.ts"
import type { SessionDefault } from "../shared/session/session-default.ts"
import type { SessionEvent } from "../shared/session/session-event.ts"
import type { SpeakingPace } from "../shared/session/speaking-pace.ts"

/**
 * 歯車から届いた「新しいセッションの既定」の変えた欄を覚え、読み直した組を画面へ流すイベントを返す（ほかの部屋が覚えた欄もそのまま運ぶ）。
 * 覚えられなかったときは undefined（手続きが断る）。
 */
export function rememberSessionDefault(change: Partial<SessionDefault>): SessionEvent | undefined {
  return writeRememberedSessionDefault(change)
    ? { kind: "session-default-changed", sessionDefault: readRememberedSessionDefault() }
    : undefined
}

/** 歯車から届いた「裏方のモデル」の変えた役を覚え、読み直した組を画面へ流すイベントを返す（{@link rememberSessionDefault} と同じ）。 */
export function rememberBackgroundModels(
  change: Partial<BackgroundModels>,
): SessionEvent | undefined {
  return writeRememberedBackgroundModels(change)
    ? { kind: "background-models-changed", backgroundModels: readRememberedBackgroundModels() }
    : undefined
}

/** 歯車から届いた「話しかける間合い」の変えた欄を覚え、読み直した組を画面へ流すイベントを返す。動いているセッションの待ちの一言の間は変わらない。 */
export function rememberSpeakingPace(change: Partial<SpeakingPace>): SessionEvent | undefined {
  return writeRememberedSpeakingPace(change)
    ? {
        kind: "speaking-pace-changed",
        speakingPace: readRememberedSpeakingPace(),
        scope: "remembered",
      }
    : undefined
}

/** 歯車から届いた1欄を覚え、読み直した6欄を画面へ流すイベントを返す（ほかのページが覚えた欄もそのまま運ぶ）。 */
export function rememberGearPreference(change: GearPreferenceChange): SessionEvent | undefined {
  return writeRememberedGearPreference(change)
    ? { kind: "gear-preferences-changed", gearPreferences: readRememberedGearPreferences().values }
    : undefined
}
