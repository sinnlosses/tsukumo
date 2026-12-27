// 端末からの頼みの受け手。

import type { SessionCensus } from "../../../shared/session/session-census.ts"
import type { SessionSlot } from "../../../shared/session/session-slot.ts"
import type { ViewPresentation } from "../../host/core/view-presentation.ts"
import type { ReceiveResidentRequest, ResidentAnswer, ResidentRequest } from "./resident-request.ts"

type AddRequest = Extract<ResidentRequest, { readonly kind: "add" }>

/** 頼みを断るときの定型文。届いた値を混ぜない。 */
const RESIDENT_REFUSAL = {
  cwdMissing: "作業ディレクトリが無い（実在するディレクトリの絶対パスだけを受ける）",
  cwdBusy: "作業ツリーを作っているか消している最中は、セッションを加えられない",
  addFailed: "セッションを起こせなかった",
} as const

export type ResidentCommandPorts = {
  /** 絶対パスで、実在するディレクトリを指すか。 */
  readonly isExistingDirectory: (cwd: string) => Promise<boolean>
  /** セッションを起こすあいだ `cwd` を占有する。返すのは解放の関数で、占有できなければ undefined。 */
  readonly occupyForOpening: (cwd: string) => Promise<(() => void) | undefined>
  /** 新規のセッションを1件起こしてレジストリに加え、番号を返す。起こせなければ投げる。 */
  readonly addSession: (request: Pick<AddRequest, "cwd" | "env">) => Promise<SessionSlot>
  /** 開いているタブに、その件を選ばせる。 */
  readonly selectSlot: (slot: SessionSlot) => void
  /** その件を選ぶ URL を、頼んだ端末の環境のホストで前に出す。投げない。 */
  readonly present: (
    slot: SessionSlot,
    env: AddRequest["env"],
  ) => Promise<{ readonly url: string; readonly view: ViewPresentation }>
  readonly census: () => SessionCensus
  /** サーバの終了が始まっているか。始まったあとに加えた件は、サーバごと消える。 */
  readonly isStopping: () => boolean
  /** 新しいサーバへ引き継ぐあいだ、セッションの追加を断っているか。断られた端末は、所在を読み直して新しいサーバへ頼む。 */
  readonly isSealed: () => boolean
  /** サーバの終了を始める。終わりは待たない。 */
  readonly stop: () => void
  readonly reportFailure: (error: unknown) => void
}

export function createResidentReceiver(ports: ResidentCommandPorts): ReceiveResidentRequest {
  return (request) => {
    switch (request.kind) {
      case "add":
        return addAndPresent(ports, request)
      case "survey":
        return Promise.resolve({ kind: "surveyed", census: ports.census() })
      case "stop":
        ports.stop()
        return Promise.resolve({ kind: "stopping" })
    }
  }
}

async function addAndPresent(
  ports: ResidentCommandPorts,
  { cwd, env }: AddRequest,
): Promise<ResidentAnswer> {
  if (ports.isStopping() || ports.isSealed()) {
    return { kind: "stopping" }
  }
  if (!(await ports.isExistingDirectory(cwd))) {
    return { kind: "refused", reason: RESIDENT_REFUSAL.cwdMissing }
  }
  const release = await ports.occupyForOpening(cwd)
  if (release === undefined) {
    return { kind: "refused", reason: RESIDENT_REFUSAL.cwdBusy }
  }
  try {
    const slot = await ports.addSession({ cwd, env })
    if (ports.isStopping()) {
      return { kind: "stopping" }
    }
    ports.selectSlot(slot)
    return { kind: "added", slot, ...(await ports.present(slot, env)) }
  } catch (error) {
    if (ports.isSealed()) {
      return { kind: "stopping" }
    }
    ports.reportFailure(error)
    return { kind: "refused", reason: RESIDENT_REFUSAL.addFailed }
  } finally {
    release()
  }
}
