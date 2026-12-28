// 手順の部品の見本。題材はすべて架空。compare.html と撮影の道具が renderProcedure(器, 題材, 設定) を呼ぶ。
// 寸法と色は procedure.css が持つ。
globalThis.PROCEDURES = {
  short: {
    name: "短い手順（3手順）",
    title: "証明書の更新の手順",
    steps: [
      { title: "新しい証明書を取得する", duration: "約1分", command: "akari cert renew --domain shop.example.com", expected: "`renewed: shop.example.com` と表示される" },
      {
        title: "配信サーバーを再読み込みする",
        command: "sudo systemctl reload nginx",
        failures: [{ symptom: "`configuration file test failed`", remedy: "設定の誤りの行を表示し、修正してから、この手順をやり直す", command: "sudo nginx -t" }],
      },
      { title: "期限が延びたことを確認する", command: "akari cert show --domain shop.example.com", expected: "`expires` が 90 日後の日付になる" },
    ],
  },
  long: {
    name: "長い手順（8手順・分岐あり）",
    title: "kagami の導入と動作確認の手順",
    steps: [
      { title: "社内 VPN に接続する", detail: "最後の動作確認が終わるまで、接続したままにする。" },
      { title: "古い版を削除する", when: "1.x が入っているときだけ", irreversible: true, detail: "1.x の設定も同時に消える。", command: "brew uninstall kagami@1" },
      {
        title: "Homebrew に配布元を追加する",
        command: "brew tap example/kagami",
        failures: [
          { symptom: "`Permission denied (publickey)`", remedy: "SSH 鍵を作り、公開鍵を社内 GitHub の設定画面に登録してから、この手順をやり直す", command: "ssh-keygen -t ed25519" },
        ],
      },
      { title: "本体をインストールする", duration: "約3分", command: "brew install kagami" },
      {
        title: "ログインする",
        command: "kagami login",
        expected: "ブラウザが開き、社内アカウントの認証画面が出る",
        failures: [{ symptom: "ブラウザが開かない", remedy: "表示されるコードを手で入力する", command: "kagami login --device" }],
      },
      { title: "作業フォルダを登録する", detail: "`~/work` は使うフォルダに置き換える。", command: "kagami init ~/work" },
      { title: "サンプルを取り込む", when: "初めて使うときだけ", command: "kagami sample pull --into ~/work/sample" },
      {
        title: "動作を確認する",
        command: "kagami doctor",
        expected: "5 項目がすべて `OK` になる",
        failures: [
          { symptom: "`proxy: NG`", remedy: "VPN が切れているので、接続し直す", backTo: "社内 VPN に接続する" },
          { symptom: "`token: NG`", remedy: "認証の期限が切れているので、ログインし直す", backTo: "ログインする" },
        ],
      },
    ],
  },
  done: {
    name: "実行済みの手順（5手順中3番目で失敗）",
    title: "予約データベースの移行の手順",
    steps: [
      { title: "書き込みを止める", result: "ok", command: "yoyaku maintenance on" },
      { title: "バックアップを取る", result: "ok", duration: "4分12秒", command: "yoyaku db dump --out before.sql", expected: "`before.sql` ができる" },
      {
        title: "列を追加する",
        result: "ng",
        irreversible: true,
        command: "yoyaku db migrate --to 42",
        failures: [{ symptom: "`lock timeout (30s)`", remedy: "夜間の集計が表を使っている。集計が終わる 3:00 以降に、この手順をやり直す", command: "yoyaku db migrate --to 42 --lock-timeout 120" }],
      },
      { title: "件数を照合する", command: "yoyaku db count --table booking", expected: "移行の前と同じ 482,310 件になる" },
      { title: "書き込みを再開する", command: "yoyaku maintenance off" },
    ],
  },
}

;(() => {
  const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
  const ICON = {
    copy: svg('<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>'),
    check: svg('<path d="M20 6 9 17l-5-5"/>'),
    back: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    open: svg('<path d="m9 18 6-6-6-6"/>'),
  }
  const RESULT = { ok: "✓ 通過", ng: "✕ 失敗", unobserved: "？ 未確認", blocked: "⊘ 停止" }
  const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
  const inline = (text) => escape(text).replace(/`([^`]+)`/g, "<code>$1</code>")
  const command = (text) =>
    text ? `<div class="pc-command"><pre><code>${text.split(" ").map((word) => `<span>${escape(word)}</span>`).join(" ")}</code></pre><button type="button" class="pc-copy" data-text="${escape(text)}" aria-label="コマンドをコピー">${ICON.copy}</button></div>` : ""

  const failure = (item, fold, titles, open) => {
    const symptom = `<span class="pc-symptom">${inline(item.symptom)}</span>`
    const back = titles.indexOf(item.backTo)
    const link = back < 0 ? "" : `<button type="button" class="pc-back" data-to="${back}">${ICON.back}<span class="pc-number">${back + 1}</span>${escape(item.backTo)}</button>`
    const remedy = `<p>${inline(item.remedy)}</p>${command(item.command)}${link}`
    return fold
      ? `<details class="pc-failure" ${open ? "open" : ""}><summary><span class="pc-open">${ICON.open}</span><span class="pc-key">失敗時</span>${symptom}</summary><div class="pc-remedy">${remedy}</div></details>`
      : `<div class="pc-failure"><div class="pc-failure-head"><span class="pc-key">失敗時</span>${symptom}</div><div class="pc-remedy">${remedy}</div></div>`
  }

  const step = (item, index, { option, tick }, titles) => {
    const number = tick
      ? `<button type="button" class="pc-number" aria-pressed="false" aria-label="手順${index + 1} を済みにする"><span class="pc-digit">${index + 1}</span><span class="pc-ticked">${ICON.check}</span></button>`
      : `<span class="pc-number">${index + 1}</span>`
    const word = RESULT[item.result]
    const side = [
      item.duration ? `<span class="pc-duration">${escape(item.duration)}</span>` : "",
      word ? `<span class="pc-result" data-result="${item.result}">${word}</span>` : "",
    ].join("")
    const failures = (item.failures ?? []).map((f) => failure(f, option === "c", titles, item.result === "ng")).join("")
    return `<li class="pc-step" ${item.result ? `data-result="${item.result}"` : ""}>
      <div class="pc-rail">${number}</div>
      <div class="pc-main">
        <div class="pc-head"><span class="pc-title">${inline(item.title)}</span>
          ${item.when ? `<span class="pc-when">${escape(item.when)}</span>` : ""}
          ${item.irreversible ? `<span class="pc-irreversible">⚠ 戻せない</span>` : ""}
          ${side ? `<span class="pc-side">${side}</span>` : ""}</div>
        ${item.detail ? `<p>${inline(item.detail)}</p>` : ""}
        ${command(item.command)}
        ${item.expected ? `<p class="pc-expected"><span class="pc-key">成功時</span>${inline(item.expected)}</p>` : ""}
      </div>
      ${failures ? `<div class="pc-failures">${failures}</div>` : ""}
    </li>`
  }

  globalThis.renderProcedure = (target, procedure, options) => {
    target.innerHTML = `<div class="pc" data-option="${options.option}">
      <ol class="pc-list">${procedure.steps.map((s, i) => step(s, i, options, procedure.steps.map((x) => x.title))).join("")}</ol></div>`
    target.onclick = (event) => {
      const copy = event.target.closest(".pc-copy")
      if (copy) {
        navigator.clipboard?.writeText(copy.dataset.text)
        copy.innerHTML = ICON.check
        setTimeout(() => (copy.innerHTML = ICON.copy), 1200)
      }
      const back = event.target.closest(".pc-back")
      if (back) {
        const to = target.querySelectorAll(".pc-step")[back.dataset.to]
        to.scrollIntoView({ block: "center", behavior: "smooth" })
        to.querySelector(".pc-title").animate([{ background: "var(--accent)", color: "#1b1720" }, {}], 1200)
      }
      const number = event.target.closest("button.pc-number")
      if (number) {
        const on = number.getAttribute("aria-pressed") !== "true"
        number.setAttribute("aria-pressed", String(on))
        number.closest(".pc-step").toggleAttribute("data-ticked", on)
      }
    }
  }
})()
