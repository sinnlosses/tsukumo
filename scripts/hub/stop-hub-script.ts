// 格子のページの「全部止めて終わる」の `<script>` の断片を組む。確認のダイアログを開き、確かめたらハブへ止める頼みを送る。

/** `href` は止める頼みの URL（鍵入り）、`roomPorts` はハブが起こした子の部屋（止まる部屋）のポート。 */
export type HubStopAll = {
  readonly href: string
  readonly roomPorts: readonly number[]
}

/**
 * `roomGridScript` の中に埋め込み、そこで決まる `ports`・`roomStatuses`・`openRoomStatuses` を読む。
 * ダイアログを開くたびに、止まる部屋の数と、そのうち部屋から届いた語が作業中・答え待ちの数を数え直す。
 * 受けられたら閉じてよいことを出し、失敗なら理由を出してボタンを戻す。
 */
export function stopHubScript(stopAll: HubStopAll): string {
  return `  const stopAllHref = ${JSON.stringify(stopAll.href).replaceAll("<", "\\u003c")};
  const stopRoomPorts = ${JSON.stringify(stopAll.roomPorts)};
  const stopButton = document.querySelector(".stop-hub");
  const stopResult = document.querySelector(".stop-hub-result");
  const stopDialog = document.querySelector(".stop-hub-dialog");
  function stopHubMessage() {
    if (stopRoomPorts.length === 0) return "ハブが起こした部屋は無い。ハブだけを終える（ハブの外で起こした部屋は止めない）。";
    const busy = stopRoomPorts.filter((port) => {
      const index = ports.indexOf(port);
      return index !== -1 && openRoomStatuses.has(roomStatuses[index].status);
    }).length;
    return "ハブが起こした部屋 " + stopRoomPorts.length + " 個を止めて、ハブを終える。そのうち作業中・答え待ちは " + busy + " 個。";
  }
  stopButton.addEventListener("click", () => {
    stopDialog.querySelector(".stop-hub-message").textContent = stopHubMessage();
    stopDialog.showModal();
  });
  stopDialog.querySelector(".stop-hub-cancel").addEventListener("click", () => stopDialog.close());
  stopDialog.querySelector(".stop-hub-confirm").addEventListener("click", async () => {
    stopDialog.close();
    stopButton.disabled = true;
    let stopped = false;
    let message;
    try {
      const response = await fetch(new URL(stopAllHref, location.href), { method: "POST" });
      stopped = response.ok;
      message = response.ok ? "止めた。このタブは閉じてよい" : "止められなかった: " + (await response.text());
    } catch {
      message = "止められなかった: ハブに届かなかった";
    }
    stopResult.textContent = message;
    stopResult.hidden = false;
    stopButton.disabled = stopped;
  });`
}
