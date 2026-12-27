/**
 * LIBVIO Spider for WebHTV / QuickJS
 * - 域名候选：优先发布页提取，其次备用域名
 * - 支持：首页、分类、搜索、详情、选集、播放
 *
 * 注意：影视站域名及页面结构可能变化；如果站点改版，需要更新解析规则。
 */

const NAV_URL = "https://libviogroup.github.io/";
const DEFAULT_HOSTS = [
  "https://libvio.host",
  "https://www.libvios.com",
  "https://www.libvio.io",
  "https://libviobd.com",
  "https://www.libvio.mov",
  "https://www.libhd.com",
  "https://www.libvio.in"
];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

let base = "";
let candidates = [];
let initialized = false;

function reqText(url, referer) {
  try {
    const r = req(url, {
      method: "get",
      timeout: 15000,
      redirect: 1,
      headers: {
        "User-Agent": UA,
        "Referer": referer || base || NAV_URL
      }
    });
    if (!r || Number(r.code) < 200 || Number(r.code) >= 400) return "";
    return String(r.content || "");
  } catch (e) {
    return "";
  }
}

function addCandidate(value) {
  let s = String(value || "").trim();
  if (!s) return;
  if (s.indexOf("//") === 0) s = "https:" + s;
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  const m = s.match(/^https?:\/\/(?:www\.)?(?:libvio|libvios|libviobd|libhd)\.[a-z]{2,}(?::\d+)?/i);
  if (!m) return;
  const normalized = m[0].replace(/\/$/, "");
  if (candidates.indexOf(normalized) < 0) candidates.push(normalized);
}

function discoverCandidates() {
  candidates = [];
  const nav = reqText(NAV_URL, NAV_URL);
  if (nav) {
    const urls = nav.match(/https?:\\?\/\\?\/(?:www\.)?(?:libvio|libvios|libviobd|libhd)\.[a-z]{2,}[^"'\\s<>]*/gi) || [];
    urls.forEach(addCandidate);
    const domains = nav.match(/(?:www\.)?(?:libvio|libvios|libviobd|libhd)\.[a-z]{2,}/gi) || [];
    domains.forEach(addCandidate);
  }
  DEFAULT_HOSTS.forEach(addCandidate);
}

function looksLikeLibvio(html) {
  return !!html && (
    html.indexOf("stui-vodlist") >= 0 ||
    html.indexOf("stui-content") >= 0 ||
    html.indexOf("player_aaaa") >= 0 ||
    html.toLowerCase().indexOf("libvio") >= 0
  );
}

function chooseHost() {
  if (!candidates.length) discoverCandidates();
  for (let i = 0; i < candidates.length; i++) {
    const html = reqText(candidates[i] + "/", candidates[i] + "/");
    if (looksLikeLibvio(html)) {
      base = candidates[i];
      try { local.set("libvio", "base", base); } catch (e) {}
      return true;
    }
  }
  base = "";
  return false;
}

function ensureHost() {
  if (!initialized) init({});
  if (base) {
    const html = reqText(base + "/", base + "/");
    if (looksLikeLibvio(html)) return true;
  }
  return chooseHost();
}

function abs(url) {
  const s = String(url || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  if (!base) return s;
  return base.replace(/\/$/, "") + (s.charAt(0) === "/" ? "" : "/") + s;
}

function txt(v) {
  return String(v || "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function pick(html, rules) {
  for (let i = 0; i < rules.length; i++) {
    try {
      const v = pdfh(html, rules[i]);
      if (v) return v;
    } catch (e) {}
  }
  return "";
}

function listFrom(html) {
  const out = [];
  let boxes = [];
  try { boxes = pdfa(html, ".stui-vodlist__box"); } catch (e) {}
  if (!boxes || !boxes.length) {
    try { boxes = pdfa(html, ".stui-vodlist li"); } catch (e) {}
  }
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    const href = pick(b, [
      "a.stui-vodlist__thumb&&href",
      ".stui-vodlist__detail a&&href",
      "a&&href"
    ]);
    const name = txt(pick(b, [
      ".stui-vodlist__detail .title&&Text",
      "a.stui-vodlist__thumb&&title",
      "h4 a&&Text",
      "a&&title"
    ]));
    const pic = pick(b, [
      "a.stui-vodlist__thumb&&data-original",
      "img&&data-original",
      "img&&data-src",
      "img&&src"
    ]);
    const remark = txt(pick(b, [
      ".pic-text&&Text",
      ".text-right&&Text"
    ]));
    if (!href || !name) continue;
    out.push({
      vod_id: abs(href),
      vod_name: name,
      vod_pic: abs(pic),
      vod_remarks: remark
    });
  }
  return out;
}

function emptyPage(page) {
  return JSON.stringify({ list: [], page: page || 1, pagecount: page || 1, limit: 20, total: 0 });
}

function init(ext) {
  initialized = true;
  base = "";
  candidates = [];
  if (ext && typeof ext === "object" && ext.host) addCandidate(ext.host);
  discoverCandidates();
  try {
    const saved = local.get("libvio", "base");
    if (saved) {
      const valid = candidates.indexOf(saved) >= 0;
      if (valid) base = saved;
    }
  } catch (e) {}
}

function home(filter) {
  return JSON.stringify({
    class: [
      { type_id: "1", type_name: "电影" },
      { type_id: "2", type_name: "电视剧" },
      { type_id: "3", type_name: "综艺" },
      { type_id: "4", type_name: "动漫" }
    ],
    filters: {}
  });
}

function homeVod() {
  if (!ensureHost()) return JSON.stringify({ list: [] });
  const html = reqText(base + "/", base + "/");
  return JSON.stringify({ list: listFrom(html) });
}

function category(tid, pg, filter, extend) {
  if (!ensureHost()) return emptyPage(pg);
  const page = Math.max(1, parseInt(pg || "1", 10));
  const urls = [
    base + "/show/" + tid + "-----------.html?page=" + page,
    base + "/type/" + tid + "-" + page + ".html",
    base + "/type/" + tid + ".html?page=" + page
  ];
  let html = "";
  for (let i = 0; i < urls.length; i++) {
    html = reqText(urls[i], base + "/");
    if (looksLikeLibvio(html) && listFrom(html).length) break;
  }
  const list = listFrom(html);
  return JSON.stringify({
    list: list,
    page: page,
    pagecount: list.length >= 12 ? page + 1 : page,
    limit: 20,
    total: list.length
  });
}

function search(key, quick, pg) {
  if (!ensureHost()) return emptyPage(pg);
  const page = Math.max(1, parseInt(pg || "1", 10));
  const url = base + "/search/-------------.html?wd=" +
    encodeURIComponent(key || "") + "&page=" + page;
  const html = reqText(url, base + "/");
  const list = listFrom(html);
  return JSON.stringify({
    list: list,
    page: page,
    pagecount: list.length >= 12 ? page + 1 : page,
    limit: 20,
    total: list.length
  });
}

function detail(id) {
  if (!ensureHost()) return JSON.stringify({ list: [] });
  const url = abs(id);
  const html = reqText(url, base + "/");
  if (!html) return JSON.stringify({ list: [] });

  const vod = {
    vod_id: url,
    vod_name: txt(pick(html, [
      ".stui-content__detail h1&&Text",
      ".stui-content__detail .title&&Text",
      "h1&&Text"
    ])),
    vod_pic: abs(pick(html, [
      ".stui-content__thumb img&&data-original",
      ".stui-content__thumb img&&src",
      ".stui-content__thumb&&data-original"
    ])),
    vod_year: "",
    vod_area: "",
    vod_actor: "",
    vod_director: "",
    vod_content: txt(pick(html, [
      ".detail-content&&Text",
      ".stui-content__desc&&Text",
      ".stui-pannel_bd .desc&&Text"
    ])),
    vod_play_from: "",
    vod_play_url: ""
  };

  const playlistNodes = [];
  try {
    const nodes = pdfa(html, ".stui-content__playlist");
    for (let i = 0; i < nodes.length; i++) playlistNodes.push(nodes[i]);
  } catch (e) {}
  if (!playlistNodes.length) {
    try {
      const nodes = pdfa(html, ".stui-pannel_bd");
      for (let i = 0; i < nodes.length; i++) {
        if (String(nodes[i]).indexOf("<a") >= 0) playlistNodes.push(nodes[i]);
      }
    } catch (e) {}
  }

  const sources = [];
  const playlists = [];
  for (let i = 0; i < playlistNodes.length; i++) {
    const node = playlistNodes[i];
    let links = [];
    try { links = pdfa(node, "li a"); } catch (e) {}
    if (!links.length) continue;
    const eps = [];
    for (let j = 0; j < links.length; j++) {
      const href = pick(links[j], ["a&&href"]);
      const name = txt(pick(links[j], ["a&&Text"]));
      if (href) eps.push((name || ("第" + (j + 1) + "集")) + "$" + abs(href));
    }
    if (eps.length) {
      sources.push("线路" + (sources.length + 1));
      playlists.push(eps.join("#"));
    }
  }

  vod.vod_play_from = sources.join("$$$");
  vod.vod_play_url = playlists.join("$$$");
  return JSON.stringify({ list: [vod] });
}

function play(flag, id, flags) {
  if (!ensureHost()) {
    return JSON.stringify({ parse: 1, url: abs(id), header: { "User-Agent": UA } });
  }
  const url = abs(id);
  const html = reqText(url, base + "/");
  if (!html) {
    return JSON.stringify({ parse: 1, url: url, header: { "User-Agent": UA, "Referer": base + "/" } });
  }

  let raw = "";
  try {
    const m = html.match(/player_aaaa\s*=\s*(\{[\s\S]*?\})\s*;/);
    if (m) raw = m[1];
  } catch (e) {}

  if (raw) {
    try {
      const data = JSON.parse(raw);
      let media = String(data.url || "");
      const enc = parseInt(data.encrypt || "0", 10);
      if (enc === 1) media = decodeURIComponent(media);
      if (enc === 2) {
        try { media = atob(media); } catch (e) {}
      }
      if (media && /^https?:\/\//i.test(media)) {
        const direct = /\.(m3u8|mp4|mpd)(\?|$)/i.test(media);
        return JSON.stringify({
          parse: direct ? 0 : 1,
          url: media,
          header: { "User-Agent": UA, "Referer": base + "/" }
        });
      }
    } catch (e) {}
  }

  return JSON.stringify({
    parse: 1,
    url: url,
    header: { "User-Agent": UA, "Referer": base + "/" }
  });
}

function sniffer() { return true; }
function isVideo(url) { return /\.(m3u8|mp4|mpd|flv)(\?|$)/i.test(url || ""); }

export default {
  init: init,
  home: home,
  homeVod: homeVod,
  category: category,
  detail: detail,
  search: search,
  play: play,
  sniffer: sniffer,
  isVideo: isVideo
};
