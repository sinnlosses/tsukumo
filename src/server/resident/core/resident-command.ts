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
  /** 加わった件か、保存から戻す途中の件があるか。戻せなかった件は数えない。 */
  readonly hasSession: () => boolean
  /** `cwd` のプロジェクトを一覧に加え、プロジェクトを引けたかを返す。git の作業ツリーの外なら何も加えずに false。投げない。 */
  readonly enlistProject: (cwd: string) => Promise<boolean>
  /** ページの URL を、頼んだ端末の環境のホストで前に出す。`slot` を渡すと、その件を選ぶ URL にする。投げない。 */
  readonly present: (
    env: AddRequest["env"],
    slot?: SessionSlot,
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

/** `add` は1件ずつ順に受ける。並べて受けると、同時に届いた2件がどちらも、セッションが無いと見て加える。 */
export function createResidentReceiver(ports: ResidentCommandPorts): ReceiveResidentRequest {
  let lastAdd: Promise<unknown> = Promise.resolve()
  return (request) => {
    switch (request.kind) {
      case "add": {
        const answer = lastAdd.then(() => openAndPresent(ports, request))
        lastAdd = Promise.allSettled([answer])
        return answer
      }
      case "survey":
        return Promise.resolve({ kind: "surveyed", census: ports.census() })
      case "stop":
        ports.stop()
        return Promise.resolve({ kind: "stopping" })
    }
  }
}

/** セッションがあれば、プロジェクトだけを加えて前に出す。画面からプロジェクトを加えられない場所では、いつも加える。 */
async function openAndPresent(
  ports: ResidentCommandPorts,
  request: AddRequest,
): Promise<ResidentAnswer> {
  const { cwd, env } = request
  if (isClosing(ports)) {
    return { kind: "stopping" }
  }
  if (!(await ports.isExistingDirectory(cwd))) {
    return { kind: "refused", reason: RESIDENT_REFUSAL.cwdMissing }
  }
  if (ports.hasSession()) {
    const isEnlisted = await ports.enlistProject(cwd)
    if (isClosing(ports)) {
      return { kind: "stopping" }
    }
    if (isEnlisted) {
      return { kind: "kept", ...(await ports.present(env)) }
    }
  }
  return addAndPresent(ports, request)
}

function isClosing(ports: ResidentCommandPorts): boolean {
  return ports.isStopping() || ports.isSealed()
}

async function addAndPresent(
  ports: ResidentCommandPorts,
  { cwd, env }: AddRequest,
): Promise<ResidentAnswer> {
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
    return { kind: "added", slot, ...(await ports.present(env, slot)) }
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
