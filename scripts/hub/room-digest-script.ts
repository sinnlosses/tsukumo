// 格子のページの script に差す、サイドバーの行の様子の要求と受け口の断片。
// 主の script の `frames`（マスの iframe の並び）・`roomReadyMessageKind`・描画の関数 `drawRoomDigest` を使う。
// 様子は会話の中身を含むので、`roomDigests`（JS のメモリ）にだけ置き、ストレージ・サーバ・`console`・`innerHTML` へ出さない。

import {
  GRID_DIGEST_REQUEST_MESSAGE_KIND,
  GRID_ROOM_DIGEST_MESSAGE_KIND,
  GRID_ROOM_SEGMENTS,
} from "../../src/browser/lib/grid-key.ts"

/**
 * 部屋の READY を受けたら、その iframe のオリジン宛てで様子を求め、届いた様子は境界で確かめてから
 * `roomDigests`（添字は `frames` と同じ並びの番号）に置く。合わない様子は捨てる。
 */
export function roomDigestScript(): string {
  return `  const digestRequestMessageKind = ${JSON.stringify(GRID_DIGEST_REQUEST_MESSAGE_KIND)};
  const roomDigestMessageKind = ${JSON.stringify(GRID_ROOM_DIGEST_MESSAGE_KIND)};
  const roomSegments = new Set(${JSON.stringify(GRID_ROOM_SEGMENTS)});
  const roomDigests = new Map();
  function isOptionalString(value) {
    return value === undefined || typeof value === "string";
  }
  function originOfUrl(url) {
    try {
      return new URL(url).origin;
    } catch {
      return undefined;
    }
  }
  function readRoomProgress(progress) {
    if (progress?.kind === "none") return { kind: "none" };
    if (progress?.kind !== "shown") return undefined;
    const { segments, position, headLabel, elapsed, estimate } = progress;
    if (!Array.isArray(segments) || !segments.every((segment) => roomSegments.has(segment))) return undefined;
    if (typeof headLabel !== "string" || typeof elapsed !== "string") return undefined;
    if (!isOptionalString(position) || !isOptionalString(estimate)) return undefined;
    return {
      kind: "shown",
      segments: [...segments],
      ...(position === undefined ? {} : { position }),
      headLabel,
      elapsed,
      ...(estimate === undefined ? {} : { estimate }),
    };
  }
  function readRoomDigest(digest, frameOrigin) {
    if (typeof digest?.speaker !== "string" || !isOptionalString(digest.latestSpeech)) return undefined;
    const { faceUrl } = digest;
    if (faceUrl !== undefined && (typeof faceUrl !== "string" || originOfUrl(faceUrl) !== frameOrigin)) return undefined;
    const progress = readRoomProgress(digest.progress);
    if (progress === undefined) return undefined;
    return {
      speaker: digest.speaker,
      ...(faceUrl === undefined ? {} : { faceUrl }),
      progress,
      ...(digest.latestSpeech === undefined ? {} : { latestSpeech: digest.latestSpeech }),
    };
  }
  addEventListener("message", (event) => {
    const index = frames.findIndex((frame) => frame.contentWindow === event.source);
    if (index === -1) return;
    const frame = frames[index];
    const frameOrigin = new URL(frame.src).origin;
    if (event.data?.kind === roomReadyMessageKind) {
      frame.contentWindow.postMessage({ kind: digestRequestMessageKind }, frameOrigin);
      return;
    }
    if (event.data?.kind !== roomDigestMessageKind) return;
    const digest = readRoomDigest(event.data.digest, frameOrigin);
    if (digest === undefined) return;
    roomDigests.set(index, digest);
    drawRoomDigest(index);
  });`
}
