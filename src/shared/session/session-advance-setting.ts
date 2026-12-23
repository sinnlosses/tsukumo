// セッションの情報と設定の変更のイベントを畳む表。

import type { CharacterInfo } from "../character-pack/character.ts"
import { commandCandidates } from "./command-suggestion.ts"
import { isModelAlias } from "./run-setting-value.ts"
import type { SessionEventFoldsOf } from "./session-advance-fold-table.ts"
import { permissionModeValue } from "./session-info.ts"
import {
  withAcceptedMark,
  withConfirmedMark,
  withConfirmedValue,
  withUserAcceptedMark,
} from "./setting-mark-fold.ts"
import { originOf } from "./setting-mark.ts"

export const SETTING_FOLDS = {
  "session-info": (state, event) => ({
    ...state,
    session:
      event.permissionMode !== undefined
        ? { kind: "running", sessionId: event.sessionId, permissionMode: event.permissionMode }
        : { kind: "identified", sessionId: event.sessionId },
    // `model` は `session` とは独立に更新する（`SessionInfo` の doc コメント）。
    model: event.model,
    cwd: event.cwd,
    slashCommands: commandCandidates(event.slashCommands, event.terminalSlashCommands),
    skillNames: event.skillNames,
    agentNames: event.agentNames,
  }),
  "command-descriptions": (state, event) => ({ ...state, commandDescriptions: event.descriptions }),
  plan: (state, event) => ({ ...state, plan: event.plan }),
  // `MODEL_ALIASES` に完全一致するときだけ先回りで更新する（`/model best` のような tsukumo が知らない値では状態を変えず、次の `init` を待つ）。
  // `session.kind` は見ない（`running` に絞ると、切り替えても数秒で古い値に戻って見える。`SessionInfo` の doc コメント）。
  "model-changed": (state, event, at) =>
    withAcceptedMark(
      isModelAlias(event.model) ? { ...state, model: event.model } : state,
      "model",
      event.model,
      originOf(state.model),
      at,
    ),
  "model-effort-support": (state, event) => ({ ...state, modelEffortSupport: event.models }),
  "effort-changed": (state, event, at) =>
    withAcceptedMark(
      { ...state, effort: event.effort },
      "effort",
      event.effort,
      originOf(state.effort),
      at,
    ),
  // 許可モードは次の `init` か見届けまで `session` の値が変わらないので、切り替える前に効いていた値が残っている。
  // 画面は見届ける前の印の値を出す。
  // `init` が届く前の切り替える前の値は、画面がその間に出している起こした既定。
  "permission-mode-changed": (state, event, at) =>
    withUserAcceptedMark(
      state,
      "permissionMode",
      event.mode,
      originOf(
        state.session.kind === "running"
          ? permissionModeValue(state.session.permissionMode)
          : state.sessionDefault.permissionMode,
      ),
      at,
    ),
  "setting-confirmed": (state, event, at) =>
    withConfirmedMark(withConfirmedValue(state, event), event, at),
  "character-changed": (state, event) => {
    // `kind` と `packs` を外すと、残りがちょうど `CharacterInfo`。
    // 項目を1つずつ手で写さないことで、`CharacterInfo` に項目が増えても畳み込みが黙って落とさない（`satisfies` で残りの形を検査する）。
    const { kind: _kind, packs, ...character } = event
    return { ...state, character: character satisfies CharacterInfo, characterPacks: packs }
  },
  "chat-mode-changed": (state, event) => ({ ...state, chatMode: event.chat }),
  "chat-topics-changed": (state, event) => ({ ...state, chatTopics: event.topics }),
  "remembered-lines-changed": (state, event) => ({ ...state, rememberedLines: event.lines }),
  "items-changed": (state, event) => ({ ...state, items: event.items, itemSeats: event.seats }),
  "session-default-changed": (state, event) => ({
    ...state,
    sessionDefault: event.sessionDefault,
  }),
  "background-models-changed": (state, event) => ({
    ...state,
    backgroundModels: event.backgroundModels,
  }),
  "speaking-pace-changed": (state, event) => ({
    ...state,
    speakingPace:
      event.scope === "launch"
        ? { remembered: event.speakingPace, launchedWaitingLine: event.speakingPace.waitingLine }
        : { ...state.speakingPace, remembered: event.speakingPace },
  }),
  "gear-preferences-changed": (state, event) => ({
    ...state,
    gearPreferences: event.gearPreferences,
  }),
} satisfies SessionEventFoldsOf<
  | "session-info"
  | "command-descriptions"
  | "plan"
  | "model-changed"
  | "model-effort-support"
  | "effort-changed"
  | "permission-mode-changed"
  | "setting-confirmed"
  | "character-changed"
  | "chat-mode-changed"
  | "chat-topics-changed"
  | "remembered-lines-changed"
  | "items-changed"
  | "session-default-changed"
  | "background-models-changed"
  | "speaking-pace-changed"
  | "gear-preferences-changed"
>
