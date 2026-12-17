// 高さの低い窓の立ち絵の段と本文の配分 — 見本の場面を組み立てる。本文・セリフはすべて架空。
// 引数の意味は scene.html の先頭の注釈。

const query = new URLSearchParams(location.search)
const plan = query.get("plan") ?? "now"
const width = Number(query.get("w") ?? "700")
const height = Number(query.get("h") ?? "450")
const floor = Number(query.get("floor") ?? "163")
const frame = document.getElementById("frame")

/** 今のアプリの狭い配置の実測（2026-12-18、場面 report-blocks）。 */
const HEAD = 109
const DISPATCH = 114
const STAGE = 174
/** 段を縮める・畳む境目。読める高さ（本文の上端から段の上端まで）が floor を下回る窓の高さ。 */
const threshold = HEAD + STAGE + DISPATCH + floor
const short = height < threshold

/** 段の形。full 今の段・compact 顔と2行の吹き出し・none 畳む。 */
const stageKind = plan === "a" && short ? "none" : plan === "b" && short ? "compact" : "full"
/** 段を本文に重ねるか（c だけ重ねない）。 */
const overlay = plan !== "c"

const icon = (name) => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`

const SPEECH = "書けたよ！目盛りは設定ファイルへ移す案にしたのだ。未確定の2点は下の節にまとめてあるよ。"

const body = `
<main class="body" data-probe="body" aria-label="本文">
  <div class="content">
    <section class="turn">
      <p class="request">候補の比較とファイルの一覧の見え方を確かめたい（架空の依頼）</p>
      <p class="stamp">00:05</p>
    </section>
    <p class="trail">${icon("chev-right")}<span>作業の経過 0 件 · セリフ 1 件</span></p>
    <article class="report">
      <div class="tools"><button type="button" aria-label="書き出す">${icon("download")}</button><span class="sep"></span><button type="button" aria-label="広げる">${icon("expand")}</button></div>
      <p class="conclusion" data-probe="conclusion">架空の結論: 目盛りは設定ファイルへ移す案を採る。</p>
      <h2>目盛りの置き場所は設定ファイル（架空）</h2>
      <p>目盛りの幅と刻みは、いまは描く部品の中に数で書いてある。設定ファイルの <code>scale.toml</code> へ移すと、部品を直さずに刻みを替えられる。</p>
      <p>読み込みは起動のときに1回だけ行い、値が欠けていれば今の既定の値で描く。既定の値は設定ファイルの見本にも書き写す。</p>
      <h2>目盛りの読み替えは2点が未確定（架空）</h2>
      <p>単位の換算と、刻みが細かすぎるときの間引き方は、まだ決めていない。どちらも次の依頼で見本を出して選んでもらう。</p>
    </article>
  </div>
</main>`

const fullStage = `
<section class="stage full${overlay ? " over" : ""}" data-probe="stage" aria-label="キャラクター">
  <div class="portrait"><img src="../../../../characters/karakasa/proud.png" alt="唐傘の立ち絵（得意気）" /></div>
  <div class="voice">
    <p class="balloon">${SPEECH}</p>
    <p class="stamp">00:05</p>
  </div>
</section>`

const compactStage = `
<section class="stage compact over" data-probe="stage" aria-label="キャラクター">
  <img class="face" src="../../../../characters/karakasa/face.png" alt="唐傘の顔" />
  <button class="balloon" type="button" aria-expanded="false" title="押すと全文"><span class="clamp">${SPEECH}</span></button>
</section>`

const stage = stageKind === "full" ? fullStage : stageKind === "compact" ? compactStage : ""

frame.dataset.plan = plan
frame.dataset.stage = stageKind
frame.style.setProperty("--w", `${width}px`)
frame.style.setProperty("--h", `${height}px`)
frame.style.setProperty("--shot", `url(now-${width}x${height}.png)`)
frame.innerHTML = `
<div class="head" data-probe="head" role="img" aria-label="頭（今の画面の撮影）"></div>
<div class="middle${overlay ? " layered" : ""}">${body}${stage}</div>
<div class="dispatch" data-probe="dispatch" role="img" aria-label="入力欄（今の画面の撮影）"></div>`

/** 撮影の場が読む寸法。本文の読める高さは、本文の上端から段の上端（段が無ければ入力欄の上端）まで。 */
const rectOf = (name) => document.querySelector(`[data-probe="${name}"]`)?.getBoundingClientRect()
window.sceneMetrics = () => {
  const bodyRect = rectOf("body")
  const stageRect = rectOf("stage")
  const dispatchRect = rectOf("dispatch")
  const conclusion = rectOf("conclusion")
  const limit = stageRect ? stageRect.top : dispatchRect.top
  return {
    plan, width, height, floor, threshold, stage: stageKind,
    bodyTop: bodyRect.top,
    stageTop: stageRect?.top,
    stageHeight: stageRect?.height ?? 0,
    readable: Math.round(limit - bodyRect.top),
    conclusion: { top: conclusion.top, bottom: conclusion.bottom, visible: conclusion.bottom <= limit },
  }
}
