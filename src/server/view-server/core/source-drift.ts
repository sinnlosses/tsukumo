// ソースの指紋と、起動時の指紋との比べ。

/** ソースの置き場の中身から作った指紋。読めなかったときは `unavailable`。 */
export type SourceFingerprint =
  | { readonly kind: "known"; readonly hash: string }
  | { readonly kind: "unavailable" }

export type SourceDrift = "same" | "changed"

/** どちらかの指紋が取れなかったときは `whenUnavailable` を返す。 */
export function sourceDrift(
  atStartup: SourceFingerprint,
  now: SourceFingerprint,
  whenUnavailable: SourceDrift,
): SourceDrift {
  if (atStartup.kind !== "known" || now.kind !== "known") {
    return whenUnavailable
  }
  return atStartup.hash === now.hash ? "same" : "changed"
}
