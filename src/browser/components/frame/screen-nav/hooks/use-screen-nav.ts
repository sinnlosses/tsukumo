// 画面のナビの帯のロジック。
// いま出している画面・口（仕事/雑談は会話の画面の2つの口）・モデル/許可モードの操作子・狭い画面の頭と引き出しを、見た目が受け取れる形まで畳んで返す。
//
// 口は `<a href>` だが、移動は `onGo` が `enterScreen` で href と同じ hash を書く（既定の動作は `ScreenNavGate` が止める）。
//
// 動き方の操作子（仕事/雑談の口・モデル・許可モード）の表示はサーバから届いた値だけに従い、押した側へ先に倒さない。
//
// 帯の部品の値は1つの束（`ScreenNavParts`）で配る。狭い画面でも同じ部品が頭の1段目に並ぶ。

import { useRef, type RefObject } from "react"

import { FRAME_ERROR_REASON } from "../../../../../shared/frame-error-reason.ts"
import { roomName } from "../../../../domain/room.ts"
import {
  WORK_WORD_LABEL,
  workToneOf,
  type WorkTone,
} from "../../../../features/current-work/current-work-state.ts"
import { useCurrentWork } from "../../../../features/current-work/use-current-work.ts"
import { useExternalSync } from "../../../../hooks/use-external-sync.ts"
import { usePhoneWidth } from "../../../../hooks/use-phone-width.ts"
import { SCREEN_NAV_ITEMS, type NavScreen, type Screen } from "../../../../stores/location-hash.ts"
import { useNavDrawer, type NavDrawerTab } from "../../../../stores/nav-drawer.ts"
import { startNewSession } from "../../../../stores/new-session-return.ts"
import { enterScreen, useScreen, useScreenHref } from "../../../../stores/screen.tsx"
import { useSessionOverview } from "../../../../stores/session-overview.ts"
import { useSessionSidebar } from "../../../../stores/session-sidebar.ts"
import { useRestartRefused, useSession } from "../../../../stores/session.ts"
import { useSettingsRequest } from "../../../../stores/settings-request.ts"
import { returnFocus } from "../../../../utils/focus-return.ts"
import { SETTINGS_GEAR_DOM_ID } from "../domain/settings-gear-dom-id.ts"
import { useCharacterPicker, type ScreenNavCharacterPicker } from "./use-character-picker.ts"
import type { PhoneHeadSource } from "./use-phone-head.ts"
import { useProjectName } from "./use-project-name.ts"
import {
  useSessionSwitcher,
  type ScreenNavSessionSwitcher,
  type ScreenNavSessionTag,
} from "./use-session-switcher.ts"

/** 口に添える絵の種類。絵そのものは口の部品が引く。 */
type ScreenNavGateIcon = "work" | "chat" | "character" | "token" | "achievement" | "report"

/**
 * 帯に並ぶ口1つ。「いまの画面か」「押せるか」は畳んで渡す（部品は判定を持たない）。
 * 仕事・雑談の口はどちらも会話の画面への口で、`onGo` が違うモードなら `session.setChatMode` を送る。
 */
export type ScreenNavGate = {
  readonly screen: Screen
  readonly label: string
  readonly icon: ScreenNavGateIcon
  /** リンクの役割・フォーカス・Enter のために持つ。移動には使わない。 */
  readonly href: string
  readonly active: boolean
  /**
   * 会話の画面にいないあいだ、裏で生きているセッションのモードの口に付く戻り先の印。
   * 点の色の種類と状態の語を持つ（色だけで伝えないため、語は読み上げ名とツールチップに出す）。
   */
  readonly returnMark?: {
    readonly tone: WorkTone
    readonly word: string
  }
  /** `restartRefused` の間の、いまと違うモードの口。 */
  readonly disabled: boolean
  /**
   * `disabled` のときだけ理由を持つ。
   * `aria-disabled` の要素はブラウザ既定のツールチップに頼れないので、`title` に定型文を出す。
   */
  readonly title?: string
  /** 押したとき（どのボタン・修飾キーでも）。同じタブのまま移り、同じモードの口・モードを持たない口では何も送らない。 */
  readonly onGo: () => void
}

/** 帯に並ぶ部品の値ひとそろい。狭い画面での並べ方は CSS が決めるので、値の配り方は1本で足りる。 */
export type ScreenNavParts = {
  readonly character: ScreenNavCharacterPicker
  readonly sessionTag: ScreenNavSessionTag
  readonly gates: readonly ScreenNavGate[]
  readonly settings: ScreenNavSettingsGearView
}

/** 帯の右端の歯車と、押すと開く設定のダイアログの開閉。 */
export type ScreenNavSettingsGearView = {
  readonly open: boolean
  readonly onOpen: () => void
  /** Esc・×・背景のどれで閉じたときも、開いた口（取れなければ歯車）へフォーカスを戻す。 */
  readonly onClose: () => void
}

/** 引き出しの切り替えのタブ1つ。 */
type NavDrawerTabView = {
  readonly tab: NavDrawerTab
  readonly label: string
}

/**
 * 引き出しの下端の「＋ 新しいやり取り」。
 * `restartRefused` の間は何も送らないことは `onStart` の中で決めていて、部品は「送るかどうか」を持たない。
 */
type NavDrawerNewSession = {
  readonly disabled: boolean
  /** `disabled` のときだけ理由を持つ。 */
  readonly title?: string
  readonly onStart: () => void
}

/** 狭い画面の頭の ≡ と、押すと右から出る引き出し（広い画面では頭ごと描かない）。 */
export type NavDrawerView = {
  readonly open: boolean
  /** 閉じたときにフォーカスを戻す先（≡）。 */
  readonly toggleRef: RefObject<HTMLButtonElement | null>
  /** ≡ を押したとき。開いているあいだ ≡ は覆いの下にあって押せないので、開くだけ。 */
  readonly onOpen: () => void
  /** `<dialog>` が閉じたとき（覆い・Esc・中から閉じる）。 */
  readonly onClose: () => void
  readonly tabs: readonly NavDrawerTabView[]
  readonly tab: NavDrawerTab
  readonly onSelectTab: (tab: NavDrawerTab) => void
  readonly newSession: NavDrawerNewSession
}

export type ScreenNavView = {
  /** いま出している画面。狭い画面での帯の置き方を CSS が決めるのに使う。 */
  readonly current: Screen
  readonly parts: ScreenNavParts
  /** 札を押すと開く切り替え画面（帯の外に1つだけ描く）。 */
  readonly switcher: ScreenNavSessionSwitcher
  readonly drawer: NavDrawerView
  /** 狭い画面の頭の材料。広い画面では頭を描かないので `undefined`。 */
  readonly headSource?: PhoneHeadSource
  /** 帯の外側を押したかを見るための入れ物（いまの作業の一覧を閉じる判定に使う）。 */
  readonly ref: RefObject<HTMLElement | null>
}

/** タブの字。雑談中は「タスク」の席が「話題」になる。 */
const TAB_LABELS = {
  turns: "やり取り",
  tasks: "タスク",
  memory: "記憶",
  usage: "使用量",
} satisfies Record<NavDrawerTab, string>

/** 会話を除く画面の口の絵。会話は仕事・雑談の2つに割れるので、並びの側が決める。 */
const OTHER_SCREEN_ICONS = {
  conversation: "work",
  character: "character",
  "token-usage": "token",
  achievement: "achievement",
  report: "report",
} satisfies Record<NavScreen, ScreenNavGateIcon>

/**
 * 帯の門の並び。仕事・雑談はどちらも会話の画面で、押すとモードも決まる。
 * `chat` は会話の画面の門だけが読む。ほかの画面の字は画面の一覧（`SCREEN_NAV_ITEMS`）のまま。
 */
const GATE_LIST = [
  { screen: "conversation", label: "仕事", icon: "work", chat: false },
  { screen: "conversation", label: "雑談", icon: "chat", chat: true },
  ...SCREEN_NAV_ITEMS.filter((item) => item.screen !== "conversation").map((item) => ({
    screen: item.screen,
    label: item.label,
    icon: OTHER_SCREEN_ICONS[item.screen],
    chat: false,
  })),
] satisfies readonly {
  readonly screen: Screen
  readonly label: string
  readonly icon: ScreenNavGateIcon
  readonly chat: boolean
}[]

const CHAT_TASKS_LABEL = "話題"

/** タブの並び。記憶は仕事中だけ出す。 */
const TAB_ORDER = {
  work: ["turns", "tasks", "memory", "usage"],
  chat: ["turns", "tasks", "usage"],
} as const satisfies Record<"work" | "chat", readonly NavDrawerTab[]>

export function useScreenNav(): ScreenNavView {
  const dispatch = useSession((session) => session.dispatch)
  const current = useScreen()
  const screenHref = useScreenHref()
  const chatMode = useSession((session) => session.state.chatMode)
  const restartRefused = useRestartRefused()
  const drawerOpen = useNavDrawer((state) => state.open)
  const drawerTab = useNavDrawer((state) => state.tab)
  const openDrawer = useNavDrawer((state) => state.openDrawer)
  const closeDrawer = useNavDrawer((state) => state.close)
  const selectTab = useNavDrawer((state) => state.selectTab)
  const settingsOpen = useSettingsRequest((state) => state.open)
  const settingsOpener = useSettingsRequest((state) => state.opener)
  const openSettings = useSettingsRequest((state) => state.openSettings)
  const closeSettings = useSettingsRequest((state) => state.closeSettings)
  const ref = useRef<HTMLElement>(null)
  const drawerToggleRef = useRef<HTMLButtonElement>(null)
  useExternalSync(() => {
    if (!settingsOpen) {
      return
    }
    return () => {
      returnFocus(SETTINGS_GEAR_DOM_ID, settingsOpener)
    }
  }, [settingsOpen, settingsOpener])
  const work = useCurrentWork(ref)
  const character = useCharacterPicker()
  const namedByRow = useSessionSidebar((state) => state.placement.kind === "beside")
  // 描いていた件が閉じたあとも、画面にはその件の中身が残っている。
  const shownSlot = useSessionOverview(({ shown }) =>
    shown.kind === "none" ? undefined : shown.slot,
  )
  const { tag: sessionTag, switcher } = useSessionSwitcher({
    room: shownSlot === undefined ? "" : roomName(shownSlot),
    project: useProjectName(),
    namedByRow,
  })
  const phoneWidth = usePhoneWidth()
  const headSource: PhoneHeadSource | undefined = phoneWidth
    ? {
        current,
        work,
        conversationHref: screenHref("conversation"),
      }
    : undefined

  const gates = GATE_LIST.map((entry): ScreenNavGate => {
    const isConversation = entry.screen === "conversation"
    const modeDiffers = isConversation && entry.chat !== chatMode
    const blocked = modeDiffers && restartRefused
    return {
      screen: entry.screen,
      label: entry.label,
      icon: entry.icon,
      href: screenHref(entry.screen),
      active: entry.screen === current && !modeDiffers,
      returnMark:
        isConversation && current !== "conversation" && !modeDiffers
          ? { tone: workToneOf(work.state), word: WORK_WORD_LABEL[work.state] }
          : undefined,
      disabled: blocked,
      title: blocked ? FRAME_ERROR_REASON.chatModeSwitchDuringTurn : undefined,
      onGo: () => {
        if (modeDiffers && !restartRefused) {
          void dispatch.session.setChatMode({ chat: entry.chat })
        }
        enterScreen(entry.screen)
      },
    }
  })

  const tabOrder: readonly NavDrawerTab[] = TAB_ORDER[chatMode ? "chat" : "work"]
  // 選んだタブが並びに無ければ「やり取り」を出す。店へは書き戻さない。
  const shownTab = tabOrder.includes(drawerTab) ? drawerTab : "turns"

  // `<dialog>` の `close` はどの閉じ方（覆い・Esc・中から閉じる）でも届くので、≡ へ戻すのはここ1箇所。
  function onCloseDrawer(): void {
    closeDrawer()
    drawerToggleRef.current?.focus()
  }

  return {
    current,
    parts: {
      character,
      sessionTag,
      gates,
      settings: {
        open: settingsOpen,
        onOpen: () => {
          openSettings()
        },
        onClose: closeSettings,
      },
    },
    switcher,
    drawer: {
      open: drawerOpen,
      toggleRef: drawerToggleRef,
      onOpen: openDrawer,
      onClose: onCloseDrawer,
      tabs: tabOrder.map((tab) => ({
        tab,
        label: tab === "tasks" && chatMode ? CHAT_TASKS_LABEL : TAB_LABELS[tab],
      })),
      tab: shownTab,
      onSelectTab: selectTab,
      newSession: {
        disabled: restartRefused,
        title: restartRefused ? FRAME_ERROR_REASON.sessionSwitchDuringTurn : undefined,
        onStart: () => {
          if (restartRefused) {
            return
          }
          closeDrawer()
          startNewSession({ focusBand: false })
        },
      },
    },
    headSource,
    ref,
  }
}
