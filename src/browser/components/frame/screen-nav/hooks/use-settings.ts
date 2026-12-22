// 帯の右端の歯車で開く設定の中身のロジック。
// 画面の色と演出の速さは別のフックが持ち、ここは新しいセッションの既定を持って束ねる。
//
// - 既定はサーバが覚える値（`~/.tsukumo/state.json`。`session.setSessionDefault` で送り、`SessionState.sessionDefault` を読む）
// - 送るのは利用者が変えた欄だけ。触っていない欄を画面の値で送ると、同じホームの別の tsukumo が書いた欄を古い値へ戻す
//
// 既定は次に起こすときから効くので、送ってもいまのセッションのモデル・許可モードは変わらない（帯のドロップダウンはセッション限りの別物）。
//
// 呼ぶのは開いているあいだだけマウントされるダイアログの本体なので、ここで持つ state（色の注意書きなど）は開くたびに空で始まる。
// 開閉は帯（`ScreenNavSettingsGearView`）が持つ。

import type {
  BackgroundModelRole,
  BackgroundModels,
} from "../../../../../shared/session/background-model.ts"
import { BUILTIN_BACKGROUND_MODELS } from "../../../../../shared/session/background-model.ts"
import {
  isEffortLevel,
  isModelAlias,
  type ModelAlias,
} from "../../../../../shared/session/run-setting-value.ts"
import {
  BUILTIN_SESSION_DEFAULT,
  isFigurePreference,
  isReportBodyForm,
  isSessionDefaultPermissionMode,
  type FigurePreference,
  type ReportBodyForm,
  type SessionDefault,
  type SessionDefaultPermissionMode,
} from "../../../../../shared/session/session-default.ts"
import type { ModelEffortSupport } from "../../../../../shared/session/session-event-setting.ts"
import {
  BUILTIN_SPEAKING_PACE,
  isProgressNudgeSilence,
  isWaitingLineDelay,
  type SpeakingPace,
} from "../../../../../shared/session/speaking-pace.ts"
import type { AppearanceTheme } from "../../../../domain/appearance-color.ts"
import { resolveEffortSelect, type EffortSelect } from "../../../../domain/effort-label.ts"
import { useEventListener } from "../../../../hooks/use-event-listener.ts"
import { useMountEffect } from "../../../../hooks/use-mount-effect.ts"
import { useFirstNoteSeen } from "../../../../stores/first-note-seen.ts"
import { useSession } from "../../../../stores/session.ts"
import {
  settingItems,
  settingPageResets,
  type ResetFaceKey,
  type ScreenNavSettingsItem,
  type ScreenNavSettingsReset,
  type SettingItemKey,
} from "../domain/settings-item.ts"
import { useAppearanceAdjust, type ScreenNavSettingsAdjust } from "./use-appearance-adjust.ts"
import {
  useAppearanceColor,
  type ScreenNavSettingsColor,
  type ScreenNavSettingsColorNotice,
} from "./use-appearance-color.ts"
import {
  useHubListWidthSetting,
  type ScreenNavSettingsHubListWidth,
} from "./use-hub-list-width-setting.ts"
import {
  useLaunchSkillSetting,
  type ScreenNavSettingsLaunchSkill,
} from "./use-launch-skill-setting.ts"
import {
  useMotionPreferenceSetting,
  type ScreenNavSettingsMotion,
} from "./use-motion-preference-setting.ts"
import { usePreferenceSave, type ScreenNavSettingsSaveNotice } from "./use-preference-save.ts"
import {
  useRevealSpeedSetting,
  type ScreenNavSettingsRevealSpeed,
} from "./use-reveal-speed-setting.ts"

export type {
  ResetFaceKey,
  ScreenNavSettingsItem,
  ScreenNavSettingsReset,
  SettingItemKey,
} from "../domain/settings-item.ts"

/** 新しいセッションの既定の操作子。表示はサーバから届いた値だけに従い、押した側へ先に倒さない。 */
type ScreenNavSettingsSessionDefault = {
  readonly model: ModelAlias
  readonly onChangeModel: (value: string) => void
  /**
   * effort。帯の判定（`resolveEffortSelect`）をそのまま使う。
   * 対応表（`modelEffortSupport`）は駆動が起動直後に届けるモデル横断の一覧なので、ここで選んでいる既定のモデルの対応も同じ関数で引ける。
   */
  readonly effort: EffortSelect
  /** モデルの吊り下げのカードの行に「effort なし」を添えるための対応表。 */
  readonly modelEffortSupport: readonly ModelEffortSupport[]
  readonly onChangeEffort: (value: string) => void
  readonly permissionMode: SessionDefaultPermissionMode
  readonly onChangePermissionMode: (value: string) => void
  readonly figurePreference: FigurePreference
  readonly onChangeFigurePreference: (value: string) => void
  readonly reportBodyForm: ReportBodyForm
  readonly onChangeReportBodyForm: (value: string) => void
}

/** 裏方のモデルの操作子。表示はサーバから届いた値だけに従い、押した側へ先に倒さない。 */
type ScreenNavSettingsBackgroundModels = {
  readonly values: BackgroundModels
  readonly onChange: (role: BackgroundModelRole, value: string) => void
}

/** 話しかける間合いの操作子。表示はサーバから届いた覚えた値だけに従う。 */
type ScreenNavSettingsSpeakingPace = {
  readonly values: SpeakingPace
  readonly onChangeWaitingLine: (value: string) => void
  readonly onChangeProgressNudge: (value: string) => void
}

export type ScreenNavSettings = {
  readonly colors: readonly ScreenNavSettingsColor[]
  readonly colorNotice: ScreenNavSettingsColorNotice
  readonly themeId: AppearanceTheme["id"] | "custom"
  readonly onChooseTheme: (theme: AppearanceTheme) => void
  readonly adjust: ScreenNavSettingsAdjust
  readonly sessionDefault: ScreenNavSettingsSessionDefault
  readonly backgroundModels: ScreenNavSettingsBackgroundModels
  readonly speakingPace: ScreenNavSettingsSpeakingPace
  readonly revealSpeed: ScreenNavSettingsRevealSpeed
  readonly motion: ScreenNavSettingsMotion
  readonly launchSkill: ScreenNavSettingsLaunchSkill
  readonly hubListWidth: ScreenNavSettingsHubListWidth
  /** `state.json` に覚えるのを断られた理由。保存先が `state.json` の面の頭に出す。 */
  readonly saveNotice: ScreenNavSettingsSaveNotice
  /** 覚えた「初回の説明を見た」を消し、説明をまた初回として出す。 */
  readonly onReplayFirstNotes: () => void
  /** 「既定に戻す」を持つページごとの口。 */
  readonly pageReset: Readonly<Record<ResetFaceKey, ScreenNavSettingsReset>>
  /** 項目ごとの「既定と違うか」と戻す口。 */
  readonly items: Readonly<Record<SettingItemKey, ScreenNavSettingsItem>>
}

export function useSettings(): ScreenNavSettings {
  const sessionDefault = useSession((session) => session.state.sessionDefault)
  const backgroundModels = useSession((session) => session.state.backgroundModels)
  const speakingPace = useSession((session) => session.state.speakingPace.remembered)
  const modelEffortSupport = useSession((session) => session.state.modelEffortSupport)
  const dispatch = useSession((session) => session.dispatch)
  const save = usePreferenceSave()
  const color = useAppearanceColor(save.send)
  const adjust = useAppearanceAdjust(save.send)
  const revealSpeed = useRevealSpeedSetting(save.send)
  const motion = useMotionPreferenceSetting(save.send)
  const launchSkill = useLaunchSkillSetting(save.send)
  const hubListWidth = useHubListWidthSetting(save.send)
  const resetFirstNotes = useFirstNoteSeen((state) => state.resetAll)

  // 同じホームの別の tsukumo が書いた値を、画面が見えるようになったときに読み直させる（違う組だけがイベントで戻る）。
  function refreshRememberedDefaults(): void {
    void dispatch.session.refreshRememberedDefaults()
  }
  useMountEffect(refreshRememberedDefaults)
  useEventListener(document, "visibilitychange", () => {
    if (!document.hidden) {
      refreshRememberedDefaults()
    }
  })

  function sendSessionDefault(change: Partial<SessionDefault>): void {
    save.send((client) => client.session.setSessionDefault(change))
  }

  function sendBackgroundModels(change: Partial<BackgroundModels>): void {
    save.send((client) => client.session.setBackgroundModels(change))
  }

  function sendSpeakingPace(change: Partial<SpeakingPace>): void {
    save.send((client) => client.session.setSpeakingPace(change))
  }

  function onChangeBackgroundModel(role: BackgroundModelRole, value: string): void {
    // 知らない値は送らない（`<select>` の選択肢の外から来たときは何もしない）。
    if (isModelAlias(value)) {
      sendBackgroundModels({ [role]: value })
    }
  }

  function onChangeWaitingLine(value: string): void {
    if (isWaitingLineDelay(value)) {
      sendSpeakingPace({ waitingLine: value })
    }
  }

  function onChangeProgressNudge(value: string): void {
    if (isProgressNudgeSilence(value)) {
      sendSpeakingPace({ progressNudge: value })
    }
  }

  const pageReset = settingPageResets({
    look: {
      count: color.changedCount + adjust.changedCount + hubListWidth.changedCount,
      onReset: () => {
        color.onReset()
        adjust.onReset()
        hubListWidth.onReset()
      },
    },
    sessionDefault,
    backgroundModels,
    speakingPace,
    revealSpeed: { count: revealSpeed.changedCount, onReset: revealSpeed.onReset },
    motion: { count: motion.changedCount, onReset: motion.onReset },
    launchSkill: { count: launchSkill.changedCount, onReset: launchSkill.onReset },
    resetSessionDefault: () => {
      sendSessionDefault(BUILTIN_SESSION_DEFAULT)
      sendBackgroundModels(BUILTIN_BACKGROUND_MODELS)
    },
    resetSpeakingPace: () => {
      sendSpeakingPace(BUILTIN_SPEAKING_PACE)
    },
  })

  const items = settingItems({
    colors: color.colors,
    adjustItems: adjust.items,
    hubListWidth: { changed: hubListWidth.changedCount > 0, onReset: hubListWidth.onReset },
    sessionDefault,
    backgroundModels,
    speakingPace,
    revealSpeed: { changed: revealSpeed.changedCount > 0, onReset: revealSpeed.onReset },
    motion: { changed: motion.changedCount > 0, onReset: motion.onReset },
    launchSkill: { changed: launchSkill.changedCount > 0, onReset: launchSkill.onReset },
    sendSessionDefault,
    changeBackgroundModel: onChangeBackgroundModel,
    changeWaitingLine: onChangeWaitingLine,
    changeProgressNudge: onChangeProgressNudge,
  })

  return {
    items,
    colors: color.colors,
    colorNotice: color.colorNotice,
    themeId: color.themeId,
    onChooseTheme: color.onChooseTheme,
    adjust: adjust.adjust,
    pageReset,
    sessionDefault: {
      model: sessionDefault.model,
      onChangeModel: (value) => {
        // 知らない値は送らない（`<select>` の選択肢の外から来たときは何もしない）。
        if (isModelAlias(value)) {
          sendSessionDefault({ model: value })
        }
      },
      effort: resolveEffortSelect(sessionDefault.model, modelEffortSupport, sessionDefault.effort),
      modelEffortSupport,
      onChangeEffort: (value) => {
        if (isEffortLevel(value)) {
          sendSessionDefault({ effort: value })
        }
      },
      permissionMode: sessionDefault.permissionMode,
      onChangePermissionMode: (value) => {
        // 「全部許す」はここを通らない（選択肢にも無い）。
        if (isSessionDefaultPermissionMode(value)) {
          sendSessionDefault({ permissionMode: value })
        }
      },
      figurePreference: sessionDefault.figurePreference,
      onChangeFigurePreference: (value) => {
        if (isFigurePreference(value)) {
          sendSessionDefault({ figurePreference: value })
        }
      },
      reportBodyForm: sessionDefault.reportBodyForm,
      onChangeReportBodyForm: (value) => {
        if (isReportBodyForm(value)) {
          sendSessionDefault({ reportBodyForm: value })
        }
      },
    },
    backgroundModels: { values: backgroundModels, onChange: onChangeBackgroundModel },
    speakingPace: { values: speakingPace, onChangeWaitingLine, onChangeProgressNudge },
    revealSpeed: revealSpeed.revealSpeed,
    motion: motion.motion,
    launchSkill: launchSkill.launchSkill,
    hubListWidth: hubListWidth.hubListWidth,
    saveNotice: save.notice,
    onReplayFirstNotes: resetFirstNotes,
  }
}
