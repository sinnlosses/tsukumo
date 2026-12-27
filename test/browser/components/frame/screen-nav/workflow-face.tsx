import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"

import { ScreenNav } from "../../../../../src/browser/components/frame/screen-nav/screen-nav.tsx"
import { INITIAL_SESSION_STATE } from "../../../../../src/shared/session/session-state.ts"
import type { WorkflowSettingView } from "../../../../../src/shared/workflow-setting/workflow-setting.ts"
import { typedElement } from "../../../../typed-element.ts"
import { EMPTY_NAV_DRAWER_SLOTS } from "../../../nav-drawer-slot.tsx"
import { queryClientWrapper } from "../../../query-client.tsx"
import {
  stubRpcFetch,
  rpcOutput,
  type RpcCall,
  type RpcFetchStub,
} from "../../../rpc-fetch-stub.ts"
import { putSession, type SentCommand } from "../../../session-store.ts"

// 設定のダイアログの「ワークフロー」の面を開くまでの足場。

export const REPOSITORY = {
  worktreeName: "架空の作業ツリー",
  configPath: "/架空/作業ツリー/.tw/config.toml",
}

export const STATE_FILE_PATH = "/架空/ホーム/state.json"

let rpcStub: RpcFetchStub | undefined

/** `afterEach` で呼ぶ。描いた面を片付け、差し替えた通信を戻す。 */
export function tearDownWorkflowFace(): void {
  cleanup()
  rpcStub?.restore()
  rpcStub = undefined
}

export function renderWorkflowFace(
  read: () => ReturnType<typeof rpcOutput>,
  onSet: (command: SentCommand) => unknown = () => undefined,
): SentCommand[] {
  const sent: SentCommand[] = []
  // 帯はほかの手続き（作業ディレクトリの名前など）も引くので、この面の読み取りにだけ `read` を返す。
  rpcStub = stubRpcFetch((call) => {
    switch (call.procedure) {
      case "workflowSetting/read":
        return read()
      case "repository/stateFilePath":
        return rpcOutput(STATE_FILE_PATH)
      default:
        return { kind: "pending" }
    }
  })
  putSession(INITIAL_SESSION_STATE, (command) => {
    sent.push(command)
    return onSet(command)
  })
  render(<ScreenNav drawer={EMPTY_NAV_DRAWER_SLOTS} />, { wrapper: queryClientWrapper() })
  openSettingsFace("ワークフロー")
  return sent
}

/** ここまでに呼ばれた `workflowSetting.read`（古い順）。 */
export function readCalls(): readonly RpcCall[] {
  return (rpcStub?.calls() ?? []).filter((call) => call.procedure === "workflowSetting/read")
}

export function openSettingsFace(face?: string): HTMLElement {
  fireEvent.click(
    typedElement(
      document.querySelector(".screen-nav > .screen-nav-settings .screen-nav-settings-toggle"),
      HTMLElement,
      "帯の歯車",
    ),
  )
  if (face !== undefined) {
    showSettingsFace(face)
  }
  return dialog()
}

/** 狭い幅では札を押して一覧を開いてから、ページを選ぶ。 */
export function showSettingsFace(face: string): void {
  if (screen.queryByRole("navigation", { name: "設定の項目" }) === null) {
    fireEvent.click(navChip())
  }
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "設定の項目" })).getByRole("button", {
      name: face,
    }),
  )
}

/** 狭い幅の札（一覧を開くボタン）。 */
export function navChip(): HTMLElement {
  return typedElement(dialog().querySelector("button[aria-haspopup]"), HTMLElement, "設定の札")
}

export function stepsView(current: readonly string[], candidates = 3): WorkflowSettingView {
  return {
    kind: "available",
    repository: REPOSITORY,
    sections: [
      {
        heading: { kind: "none" },
        fields: [
          {
            kind: "steps",
            key: "steps",
            label: "スキルの並び",
            description: "架空の並びの説明",
            values: [
              { value: "架空:甲", label: "甲", title: "架空の甲", description: "" },
              { value: "架空:乙", label: "乙", title: "架空の乙", description: "" },
              { value: "架空:丙", label: "丙", title: "架空の丙", description: "" },
            ].slice(0, candidates),
            current,
          },
        ],
      },
    ],
  }
}

export type GroupedCurrent = {
  readonly flow: "script" | "pstack"
  readonly steps: readonly string[]
}

/** 群を持つ tw の形。並びは流れが `script` のときだけ使い、最後の群は読み取り専用だけ。 */
export function groupedView(current: GroupedCurrent): WorkflowSettingView {
  return {
    kind: "available",
    repository: REPOSITORY,
    sections: [
      {
        heading: { kind: "shown", label: "架空の進め方", note: "架空の進め方の注" },
        fields: [
          {
            kind: "choice",
            key: "flow",
            label: "架空の流れ",
            description: "架空の流れの説明",
            values: [
              { value: "script", label: "架空のスクリプト", description: "" },
              { value: "pstack", label: "架空の別の流れ", description: "" },
            ],
            current: current.flow,
          },
          {
            kind: "steps",
            key: "steps",
            label: "スキルの並び",
            description: "架空の並びの説明",
            values: [
              { value: "架空:甲", label: "甲", title: "架空の甲", description: "" },
              { value: "架空:乙", label: "乙", title: "架空の乙", description: "" },
              { value: "架空:丙", label: "丙", title: "架空の丙", description: "" },
            ],
            current: current.steps,
            when: { key: "flow", values: ["script"] },
          },
        ],
      },
      {
        heading: { kind: "shown", label: "架空の検査", note: "架空の検査の注" },
        fields: [
          {
            kind: "command",
            key: "verify",
            label: "架空のコマンド",
            description: "架空のコマンドの説明",
            current: "架空の検証",
          },
        ],
      },
      {
        heading: { kind: "shown", label: "架空の固定値" },
        fields: [
          {
            kind: "readonly",
            key: "tracker",
            label: "架空の同期先",
            description: "架空の同期先の説明",
            current: "架空の値",
          },
          {
            kind: "readonly",
            key: "base_branch",
            label: "架空の主ブランチ",
            description: "架空の主ブランチの説明",
            current: "架空の枝",
          },
        ],
      },
    ],
  }
}

export function dialog(): HTMLElement {
  return screen.getByRole("dialog", { name: "設定" })
}

export function openMenu(title: string): HTMLElement {
  fireEvent.click(within(dialog()).getByRole("button", { name: `${title} の操作` }))
  return within(dialog()).getByRole("menu", { name: `${title} の操作` })
}

export function menuItem(title: string, label: string): HTMLElement {
  return within(openMenu(title)).getByRole("menuitem", { name: label })
}

export function bandButton(name: "保存" | "キャンセル"): HTMLElement {
  return within(dialog()).getByRole("button", { name })
}

export function bandText(): string | null {
  return typedElement(dialog().querySelector("footer"), HTMLElement, "下の帯").textContent
}

export async function stepList(): Promise<HTMLElement> {
  return within(dialog()).findByRole("list", { name: "スキルの並び" })
}

export function setCommands(sent: readonly SentCommand[]): SentCommand[] {
  return sent.filter((command) => command.procedure === "workflowSetting.set")
}
