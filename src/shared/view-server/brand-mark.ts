// tsukumo の図柄（耳のある端末と「>_」）。ファビコンとサイドバーの頭が同じ絵を使う。
// `assets/logo.png` は 16px まで縮めると潰れるので、線の少ない形に描き起こしている。

const BRAND_MARK_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">',
  // 外側の縁は、白いタブの上でも本体の輪郭を残すためのもの。
  '<path d="M1.5 9V2.3C1.5 1 2.9.4 3.9 1.2L9 5.3h6l5.1-4.1c1-.8 2.4-.2 2.4 1.1v17.2a3.3 3.3 0 0 1-3.3 3.3H4.8a3.3 3.3 0 0 1-3.3-3.3z" fill="#e9e8f0" stroke="#4a5068" stroke-width="1.2"/>',
  '<path d="M1.5 6V2.3C1.5 1 2.9.4 3.9 1.2l3 2.4zM22.5 6V2.3c0-1.3-1.4-1.9-2.4-1.1l-3 2.4z" fill="#4a5068"/>',
  '<rect x="3.75" y="8.25" width="16.5" height="12.3" rx="2" fill="#121822"/>',
  '<path d="m7 11.4 3.4 3-3.4 3M12.8 17.4h4.2" fill="none" stroke="#5eead0" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
  "</svg>",
].join("")

/** 図柄の data URL。CSP の `img-src data:` で読めるので、配る経路を持たない。 */
export const BRAND_MARK_URL = `data:image/svg+xml,${encodeURIComponent(BRAND_MARK_SVG)}`
