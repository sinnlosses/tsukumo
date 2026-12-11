// mermaid が描いた SVG の文字列から、文書の外を指す参照を外す。
// mermaid の securityLevel "strict" は、ラベルの外部 src の img・form の action・style の url() を通す。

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
    for (const name of element.getAttributeNames()) {
      if (REFERENCE_ATTRIBUTES.has(name) && !element.getAttribute(name)?.trim().startsWith("#")) {
        element.removeAttribute(name)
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
