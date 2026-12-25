// mermaid が描いた SVG の文字列から、文書の外を指す参照を外す。
// mermaid の securityLevel "strict" は、ラベルの外部 src の img・form の action・style の url() を通す。
// 押すまで要求を出さない `a` のリンクだけは、許可したスキームなら新しいタブで開く形で残す。

import { partition } from "remeda"

import { EXTERNAL_LINK_ATTRIBUTES, REPORT_LINK_SCHEMES } from "./external-link.ts"

/** 値を URL として読む属性。断片（`#…`）を指すものだけを残す。 */
const REFERENCE_ATTRIBUTES: ReadonlySet<string> = new Set([
  "src",
  "srcset",
  "href",
  "xlink:href",
  "poster",
  "action",
  "formaction",
  "data",
  "background",
  "ping",
])

/** `a` の行き先の属性。SVG2 の `a`（mermaid 13 が描く形）は `href`、SVG 1.1 の `a` は `xlink:href` に持つ。 */
const LINK_ATTRIBUTES: ReadonlySet<string> = new Set(["href", "xlink:href"])

/**
 * 外を読みうる CSS の字。逃がし（`\`）は `url(` を字面から隠せるので、含むだけで外す。
 * 外した残りにこの字が1つも無いことが、読み方の違うブラウザでも外を読まない保証になる。
 */
const EXTERNAL_CSS = /@import|image-set\(|\\|url\((?![\s"']*#)/i

/** `<template>` で不活性に読むので、外す前に取得は始まらない。 */
export function withoutExternalReferences(svg: string): string {
  const template = document.createElement("template")
  template.innerHTML = svg
  for (const element of template.content.querySelectorAll("*")) {
    const outward = element
      .getAttributeNames()
      .filter(
        (name) => REFERENCE_ATTRIBUTES.has(name) && !referenceOf(element, name).startsWith("#"),
      )
    const [links, others] = partition(outward, (name) => isReportLink(element, name))
    for (const name of others) {
      element.removeAttribute(name)
    }
    if (links.length > 0) {
      for (const [name, value] of Object.entries(EXTERNAL_LINK_ATTRIBUTES)) {
        element.setAttribute(name, value)
      }
    }
    const style = element.getAttribute("style")
    if (style !== null) {
      element.setAttribute("style", withoutExternalCss(style))
    }
  }
  for (const style of template.content.querySelectorAll("style")) {
    style.textContent = withoutExternalCss(style.textContent)
  }
  return template.innerHTML
}

function referenceOf(element: Element, name: string): string {
  return element.getAttribute(name)?.trim() ?? ""
}

/** スキームはブラウザが押したときと同じ URL の読み方で確かめる。相対の値は読めないので外れる。 */
function isReportLink(element: Element, name: string): boolean {
  if (element.localName !== "a" || !LINK_ATTRIBUTES.has(name)) {
    return false
  }
  const scheme = URL.parse(referenceOf(element, name))?.protocol.slice(0, -1)
  return REPORT_LINK_SCHEMES.some((allowed) => allowed === scheme)
}

/**
 * `{` `}` `;` で区切った断片のうち、外を読みうる字を含むものを、後ろの `;` ごと消す。
 * 文字列や注釈の中でも区切り・字として扱う（消しすぎても外を読む字は残らない）。
 */
function withoutExternalCss(css: string): string {
  const kept: string[] = []
  let start = 0
  for (let index = 0; index <= css.length; index += 1) {
    const char = css[index]
    if (char !== undefined && char !== "{" && char !== "}" && char !== ";") {
      continue
    }
    const segment = css.slice(start, index)
    const delimiter = char ?? ""
    if (!EXTERNAL_CSS.test(segment)) {
      kept.push(segment, delimiter)
    } else if (delimiter !== ";") {
      kept.push(delimiter)
    }
    start = index + 1
  }
  return kept.join("")
}
