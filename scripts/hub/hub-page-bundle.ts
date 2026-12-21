// ハブのページの組み立て物（`dist/hub/`）を起動時に読んだ結果を、待ち受けに進むか終わるかに直す。外の世界に触らない。

import type {
  StoredBundleResult,
  UiBundle,
} from "../../src/server/view-server/adapter/build/bundle.ts"

/** 無ければ起動の前提不足で終わる。古ければ端末に知らせて続ける（画面は動く）。 */
type HubPageBundleStart =
  | { readonly kind: "ready"; readonly bundle: UiBundle; readonly notice?: string }
  | { readonly kind: "exit"; readonly code: 1; readonly reason: string }

export function hubPageBundleStart(stored: StoredBundleResult): HubPageBundleStart {
  if (stored.kind === "missing") {
    return {
      kind: "exit",
      code: 1,
      reason: `ハブのページの組み立て物を読めない\n${stored.reason}\n`,
    }
  }
  return stored.outdated
    ? {
        kind: "ready",
        bundle: stored.bundle,
        notice:
          "ハブのページの組み立て物がソースより古い（pnpm run build で組み直すと次の起動から映る）\n",
      }
    : { kind: "ready", bundle: stored.bundle }
}
