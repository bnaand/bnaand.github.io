/**
 * LIBVIO Spider - WebHTV QuickJS
 * 优化：初始化不联网；缓存域名；每次请求不再重复检测首页。
 * 分类路由：/show/{分类ID}--------{页码}---.html
 */

const NAV_URL = "https://libviogroup.github.io/";
const DEFAULT_HOSTS = [
  "https://www.libvios.com",
  "https://libviobd.com",
  "https://www.libvio.io",
  "https://libvio.host",
  "https://www.libvio.mov",
  "https://www.libhd.com",
  "https://www.libvio.in"
];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
const TIMEOUT = 4500;

let base = "";
let candidates = DEFAULT_HOSTS.slice();
let initialized = false;

function request(url, referer) {
  try {
    const r = req(url, {
      method: "get",
      timeout: TIMEOUT,
      redirect: 1,
      headers: {
        "User-Agent": UA,
        "Referer": referer || base || NAV_URL
      }
    });
    if (!r) return "";
    const code = Number(r.code || 200);
    if (code < 200 || code >= 400) return "";
    return String(r.content || "");
  } catch (e) {
    return "";
  }
}

function normalizeHost(value) {
  let s = String(value || "").trim();
  if (!s) return "";
  if (s.indexOf("//") === 0) s = "https:" + s;
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  const m = s.match(/^https?:\/\/(?:www\.)?(?:libvio|libvios|libviobd|libhd)\.[a-z]{2,}(?::\d+)?/i);
  return m ? m[0].replace(/\/$/, "") : "";
}

function addHost(value) {
  const h = normalizeHost(value);
  if (h && candidates.indexOf(h) < 0) candidates.push(h);
}

function readSavedHost() {
  try {
    const saved = local.get("libvio", "base");
    const h = normalizeHost(saved);
    if (h) {
      base = h;
      addHost(h);
    }
  } catch (e) {}
}

function discoverHosts() {
  // 导航页内容可能由前端脚本异步加载，因此只在备用域名都失败后再读取。
  const nav = request(NAV_URL, NAV_URL);
  if (!nav) return;
  const matches = nav.match(/(?:https?:\\?\/\\?\/)?(?:www\.)?(?:libvio|libvios|libviobd|libhd)\.[a-z]{2,}/gi) || [];
  for (let i = 0; i < matches.length; i++) addHost(matches[i]);
}

function isSitePage(html) {
  return !!html && (
    html.indexOf("stui-vodlist") >= 0 ||
    html.indexOf("stui-content") >= 0 ||
    html.indexOf("player_aaaa") >= 0
  );
}

function setHost(h) {
  base = h;
  try { local.set("libvio", "base", base); } catch (e) {}
}

function absolute(url) {
  const s = String(url || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.indexOf("//") === 0) return "https:" + s;
  if (!base) return s;
  return base.replace(/\/$/, "") + (s.charAt(0) === "/" ? "" : "/") + s;
}

/**
 * 请求当前域名。只有当前域名失败时才轮询备用域名。
 * 成功后记住域名，后续分类/搜索/详情不再请求首页做健康检查。
 */
function toPath(path) {
  const value = String(path || "/");
  if (/^https?:\\/\\//i.test(value)) {
    const m = value.match(/^https?:\\/\\/[^/]+(\\/[^#]*)?/i);
    return m && m[1] ? m[1] : "/";
  }
  return value.charAt(0) === "/" ? value : "/" + value;
}

function fetchPage(path) {
  const requestPath = toPath(path);
  if (!base && candidates.length) setHost(candidates[0]);

  if (base) {
    const html = request(base + requestPath, base + "/");
    if (isSitePage(html)) return html;
  }
  return failover(requestPath);
}

function failover(path) {
  const requestPath = toPath(path);
  for (let i = 0; i < candidates.length; i++) {
    const h = candidates[i];
    if (h === base) continue;
    const html = request(h + requestPath, h + "/");
    if (isSitePage(html)) {
      setHost(h);
      return html;
    }
  }

  // 只有默认候选全部失效时才读取发布页；只检测新发现的域名。
  const oldCount = candidates.length;
  discoverHosts();
  for (let i = oldCount; i < candidates.length; i++) {
    const h = candidates[i];
    const html = request(h + requestPath, h + "/");
    if (isSitePage(html)) {
      setHost(h);
      return html;
    }
  }
  return "";
}

function text(v) {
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
      const value = pdfh(html, rules[i]);
      if (value) return value;
    } catch (e) {}
  }
  return "";
}

function listFrom(html) {
  const result = [];
  if (!html) return result;

  let boxes = [];
  try { boxes = pdfa(html, ".stui-vodlist__box"); } catch (e) {}
  if (!boxes || !boxes.length) {
    try { boxes = pdfa(html, ".stui-vodlist li"); } catch (e) {}
  }

  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    const href = pick(box, [
      "a.stui-vodlist__thumb&&href",
      ".stui-vodlist__detail a&&href",
      "a&&href"
    ]);
    const name = text(pick(box, [
      ".stui-vodlist__detail .title&&Text",
      "a.stui-vodlist__thumb&&title",
      "h4 a&&Text",
      "a&&title"
    ]));
    const pic = pick(box, [
      "a.stui-vodlist__thumb&&data-original",
      "a.stui-vodlist__thumb img&&data-original",
      "img&&data-original",
      "img&&data-src",
      "img&&src"
    ]);
    const remark = text(pick(box, [
      ".pic-text&&Text",
      ".text-right&&Text"
    ]));

    if (!href || !name) continue;
    result.push({
      vod_id: absolute(href),
      vod_name: name,
      vod_pic: absolute(pic),
      vod_remarks: remark
    });
  }
  return result;
}

function pageResult(list, page) {
  return JSON.stringify({
    list: list,
    page: page,
    pagecount: list.length >= 12 ? page + 1 : page,
    limit: 20,
    total: list.length
  });
}

function init(ext) {
  initialized = true;
  base = "";
  candidates = DEFAULT_HOSTS.slice();

  if (ext && typeof ext === "object" && ext.host) addHost(ext.host);
  readSavedHost();
}

function home(filter) {
  return JSON.stringify({
    class: [
      { type_id: "19", type_name: "最近更新" },
      { type_id: "1", type_name: "电影" },
      { type_id: "2", type_name: "电视剧" },
      { type_id: "3", type_name: "综艺" },
      { type_id: "4", type_name: "动漫" }
    ],
    filters: {}
  });
}

function homeVod() {
  const html = fetchPage("/");
  return JSON.stringify({ list: listFrom(html) });
}

function category(tid, pg, filter, extend) {
  const page = Math.max(1, parseInt(pg || "1", 10));
  // Libvio 苹果 CMS / Stui 分类真实路由格式
  const path = "/show/" + tid + "--------" + page + "---.html";
  const html = fetchPage(path);
  return pageResult(listFrom(html), page);
}

function search(key, quick, pg) {
  const page = Math.max(1, parseInt(pg || "1", 10));
  const path = "/search/-------------.html?wd=" +
    encodeURIComponent(key || "") + "&page=" + page;
  const html = fetchPage(path);
  return pageResult(listFrom(html), page);
}

function detail(id) {
  const html = fetchPage(absolute(id));
  if (!html) return JSON.stringify({ list: [] });

  const url = absolute(id);
  const vod = {
    vod_id: url,
    vod_name: text(pick(html, [
      ".stui-content__detail h1&&Text",
      ".stui-content__detail .title&&Text",
      "h1&&Text"
    ])),
    vod_pic: absolute(pick(html, [
      ".stui-content__thumb img&&data-original",
      ".stui-content__thumb img&&src"
    ])),
    vod_year: "",
    vod_area: "",
    vod_actor: "",
    vod_director: "",
    vod_content: text(pick(html, [
      ".detail-content&&Text",
      ".stui-content__desc&&Text",
      ".stui-pannel_bd .desc&&Text"
    ])),
    vod_play_from: "",
    vod_play_url: ""
  };

  let playlists = [];
  try { playlists = pdfa(html, ".stui-content__playlist"); } catch (e) {}

  const from = [];
  const playUrls = [];
  for (let i = 0; i < playlists.length; i++) {
    let links = [];
    try { links = pdfa(playlists[i], "li a"); } catch (e) {}
    const episodes = [];
    for (let j = 0; j < links.length; j++) {
      const href = pick(links[j], ["a&&href"]);
      const name = text(pick(links[j], ["a&&Text"]));
      if (href) episodes.push((name || ("第" + (j + 1) + "集")) + "$" + absolute(href));
    }
    if (episodes.length) {
      from.push("线路" + (from.length + 1));
      playUrls.push(episodes.join("#"));
    }
  }

  vod.vod_play_from = from.join("$$$");
  vod.vod_play_url = playUrls.join("$$$");
  return JSON.stringify({ list: [vod] });
}

function play(flag, id, flags) {
  const url = absolute(id);
  const html = fetchPage(url);
  if (html) {
    const m = html.match(/player_aaaa\s*=\s*(\{[\s\S]*?\})\s*;/);
    if (m) {
      try {
        const data = JSON.parse(m[1]);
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
