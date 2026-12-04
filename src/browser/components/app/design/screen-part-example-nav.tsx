// 見本帳の「画面の部品」のうち、画面のナビの帯とサイドバーの下端の帯の例。
// 顔は data: の SVG を FACE.url に入れてキャラクターの選び手に渡す。帯の中の「いまの作業」と動き方の操作子は、store の既定の値で描く。

import { createRef } from "react"

import { BUILTIN_BACKGROUND_MODELS } from "../../../../shared/session/background-model.ts"
import { parseSessionId } from "../../../../shared/session/session-id.ts"
import { BUILTIN_SPEAKING_PACE } from "../../../../shared/session/speaking-pace.ts"
import type {
  ScreenNavGate,
  ScreenNavParts,
  ScreenNavView,
} from "../../frame/screen-nav/hooks/use-screen-nav.ts"
import { PresentationalScreenNav } from "../../frame/screen-nav/presentational-screen-nav.tsx"
import { PresentationalSidebarFooter } from "../../frame/sidebar/components/presentational-sidebar-footer.tsx"
import type { SidebarFooterView } from "../../frame/sidebar/hooks/use-sidebar-footer.ts"
import type { ScreenPartExample } from "./screen-part-example-type.ts"

const noop = (): void => {}

const UNCHANGED_ITEM = { changed: false, resetTitle: "既定に戻す", onReset: noop }

// 帯の `data-screen="conversation"` は body ごと縦に固定する組み方へ切り替えるので、見本帳（縦に流れる1枚）では会話以外の画面を名乗らせる。

const FACE_IMAGE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#c98"/><circle cx="32" cy="32" r="18" fill="#fff"/></svg>',
  )

const FACE = { url: FACE_IMAGE, alt: "さくら" }

const SAMPLE_SESSION_ID = parseSessionId("00000000-0000")

function gate(
  label: string,
  icon: ScreenNavGate["icon"],
  screen: ScreenNavGate["screen"],
  active: boolean,
): ScreenNavGate {
  return {
    screen,
    label,
    icon,
    href: "#design",
    active,
    returnMark: undefined,
    disabled: false,
    title: undefined,
    onGo: noop,
  }
}

const PARTS: ScreenNavParts = {
  character: {
    face: FACE,
    label: "キャラクターを選ぶ（いまは さくら）",
    open: false,
    options: [{ name: "sakura", label: "さくら", face: FACE, inUse: true }],
    blocked: false,
    blockedTitle: undefined,
    onToggle: noop,
    close: noop,
    onPick: noop,
    toggleRef: noop,
    rootRef: createRef(),
  },
  sessionTag: {
    title: { kind: "project", project: "sample-project", room: "仕事部屋" },
    identity:
      SAMPLE_SESSION_ID === undefined
        ? { kind: "unknown" }
        : {
            kind: "known",
            sessionId: SAMPLE_SESSION_ID,
            shortId: "0000",
            startedLabel: "1/1 10:00〜",
          },
    open: false,
    onOpen: noop,
  },
  gates: [
    gate("仕事", "work", "conversation", false),
    gate("雑談", "chat", "conversation", false),
    gate("キャラクター", "character", "character", false),
    gate("トークン消費", "token", "token-usage", false),
    gate("実績", "achievement", "achievement", true),
  ],
  settings: {
    open: false,
    onOpen: noop,
    onClose: noop,
    items: {
      "color-ground": UNCHANGED_ITEM,
      "color-surface": UNCHANGED_ITEM,
      "color-ink": UNCHANGED_ITEM,
      veil: UNCHANGED_ITEM,
      blur: UNCHANGED_ITEM,
      fill: UNCHANGED_ITEM,
      model: UNCHANGED_ITEM,
      effort: UNCHANGED_ITEM,
      permissionMode: UNCHANGED_ITEM,
      figurePreference: UNCHANGED_ITEM,
      "background-recommendation": UNCHANGED_ITEM,
      "background-welcomeGreeting": UNCHANGED_ITEM,
      "background-chatConsolidation": UNCHANGED_ITEM,
      "background-characterGeneration": UNCHANGED_ITEM,
      revealSpeed: UNCHANGED_ITEM,
      motion: UNCHANGED_ITEM,
      waitingLine: UNCHANGED_ITEM,
      progressNudge: UNCHANGED_ITEM,
      launchSkill: UNCHANGED_ITEM,
    },
    colors: [
      {
        key: "ground",
        label: "地の色",
        value: "#f7f4ee",
        onChange: noop,
        changed: false,
        onReset: noop,
      },
    ],
    colorNotice: { kind: "none" },
    themeId: "night",
    onChooseTheme: noop,
    adjust: {
      veilPercent: 75,
      veilFollowsPack: true,
      onChangeVeilPercent: noop,
      blur: 12,
      onChangeBlur: noop,
      fill: 45,
      onChangeFill: noop,
    },
    sessionDefault: {
      model: "sonnet",
      onChangeModel: noop,
      effort: { kind: "known", value: "medium", options: ["low", "medium", "high"] },
      modelEffortSupport: [],
      onChangeEffort: noop,
      permissionMode: "default",
      onChangePermissionMode: noop,
      figurePreference: "chart",
      onChangeFigurePreference: noop,
    },
    backgroundModels: { values: BUILTIN_BACKGROUND_MODELS, onChange: noop },
    speakingPace: {
      values: BUILTIN_SPEAKING_PACE,
      onChangeWaitingLine: noop,
      onChangeProgressNudge: noop,
    },
    revealSpeed: { value: "standard", onChange: noop },
    motion: { value: "system", onChange: noop },
    launchSkill: { value: "", onChange: noop },
    onReplayFirstNotes: noop,
    pageReset: {
      look: { count: 0, onReset: noop },
      "session-default": { count: 0, onReset: noop },
      reveal: { count: 0, onReset: noop },
      "launch-skill": { count: 0, onReset: noop },
    },
    toggleRef: createRef(),
  },
}

const NAV: ScreenNavView = {
  current: "achievement",
  parts: PARTS,
  switcher: {
    open: false,
    onClose: noop,
    rows: [],
    blocked: false,
    blockedTitle: undefined,
    onSwitch: noop,
    onStartNew: noop,
  },
  drawer: {
    open: false,
    toggleRef: createRef(),
    onOpen: noop,
    onClose: noop,
    tabs: [
      { tab: "turns", label: "やり取り" },
      { tab: "tasks", label: "タスク" },
      { tab: "usage", label: "使用量" },
    ],
    tab: "turns",
    onSelectTab: noop,
    newSession: { disabled: false, title: undefined, onStart: noop },
  },
  headSource: undefined,
  ref: createRef(),
}

const FOOTER: SidebarFooterView = {
  ref: createRef(),
  panel: { kind: "closed" },
  detailId: "design-sidebar-footer-detail",
  onToggle: noop,
  contextUsage: { kind: "pending" },
  planUsage: { state: { kind: "pending" }, source: { kind: "none" }, fetching: false, retry: noop },
  contextGauge: {
    id: "context",
    word: "コンテキスト",
    label: "ctx",
    ariaLabel: "コンテキスト 7%",
    percentageText: "7%",
    fillWidth: 7,
    compact: { kind: "at", position: 80 },
    warn: false,
    busy: false,
    source: { kind: "after", finishedTurnCount: 3 },
  },
  planGauge: {
    fiveHour: {
      id: "five-hour",
      word: "5時間",
      label: "5h",
      ariaLabel: "5時間 24%",
      percentageText: "24%",
      fillWidth: 24,
      compact: { kind: "none" },
      warn: false,
      busy: false,
      source: { kind: "after", finishedTurnCount: 3 },
    },
    sevenDay: {
      id: "seven-day",
      word: "7日",
      label: "7d",
      ariaLabel: "7日 61%",
      percentageText: "61%",
      fillWidth: 61,
      compact: { kind: "none" },
      warn: true,
      busy: false,
      source: { kind: "after", finishedTurnCount: 3 },
    },
    models: [
      {
        id: "model:Fable",
        word: "7日 Fable",
        label: "Fable",
        ariaLabel: "7日 Fable 42%",
        percentageText: "42%",
        fillWidth: 42,
        compact: { kind: "none" },
        warn: false,
        busy: false,
        source: { kind: "after", finishedTurnCount: 3 },
      },
    ],
  },
}

export const NAV_EXAMPLES: readonly ScreenPartExample[] = [
  {
    frame: "bar",
    path: "frame/screen-nav/presentational-screen-nav.tsx",
    render: () => (
      <PresentationalScreenNav
        {...NAV}
        slots={{ turns: undefined, tasks: undefined, usage: undefined }}
      />
    ),
  },
  {
    frame: "popup",
    path: "frame/sidebar/components/presentational-sidebar-footer.tsx",
    render: () => (
      <>
        <PresentationalSidebarFooter {...FOOTER} />
        <PresentationalSidebarFooter {...FOOTER} panel={{ kind: "open", meter: "seven-day" }} />
      </>
    ),
  },
]
