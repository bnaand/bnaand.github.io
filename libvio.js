/**
 * LIBVIO Spider for WebHTV / QuickJS
 * Keep home() network-free so categories remain visible even when a domain is unavailable.
 */
const HOSTS = [
  "https://www.libvios.com",
  "https://www.libvio.io",
  "https://libviobd.com",
  "https://www.libvio.app",
  "https://www.libvio.mov",
  "https://www.libvio.in"
];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/122.0.0.0 Safari/537.36";
const TIMEOUT = 7000;
let host = "";

function init(ext) {
  host = "";
  try {
    const saved = local.get("libvio", "host");
    if (saved && /^https?:\/\//i.test(saved)) host = saved.replace(/\/$/, "");
  } catch (e) {}
  if (!host) host = HOSTS[0];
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

function request(url, referer) {
  try {
    const r = req(url, {
      method: "get",
      timeout: TIMEOUT,
      redirect: 1,
      headers: { "User-Agent": UA, "Referer": referer || host + "/" }
    });
    if (!r || Number(r.code || 0) < 200 || Number(r.code || 0) >= 400) return "";
    return String(r.content || "");
  } catch (e) {
    return "";
  }
}

function getPage(path) {
  const candidates = [];
  if (host) candidates.push(host);
  for (let i = 0; i < HOSTS.length; i++) {
    if (HOSTS[i] !== host) candidates.push(HOSTS[i]);
  }
  for (let i = 0; i < candidates.length; i++) {
    const h = candidates[i];
    const html = request(h + (path.charAt(0) === "/" ? path : "/" + path), h + "/");
    if (html && (html.indexOf("stui-vodlist") >= 0 || html.indexOf("stui-content") >= 0)) {
      host = h;
      try { local.set("libvio", "host", host); } catch (e) {}
      return html;
    }
  }
  return "";
}

function decodeHtml(s) {
  return String(s || "")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;|&#160;/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, " ")
    .replace(/&#(\d+);/g, function(_, n) { return String.fromCharCode(Number(n)); })
    .trim();
}

function attr(tag, name) {
  const re = new RegExp("(?:^|\\s)" + name + "\\s*=\\s*([\"'])([\\s\\S]*?)\\1", "i");
  const m = String(tag || "").match(re);
  return m ? decodeHtml(m[2]) : "";
}

function abs(url) {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (url.indexOf("//") === 0) return "https:" + url;
  return (host || HOSTS[0]) + (url.charAt(0) === "/" ? "" : "/") + url;
}

function parseList(html) {
  const list = [];
  if (!html) return list;
  const re = /<a\b[^>]*class=["'][^"']*stui-vodlist__thumb[^"']*["'][^>]*>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const tag = m[0];
    const href = attr(tag, "href");
    let name = attr(tag, "title");
    let pic = attr(tag, "data-original") || attr(tag, "data-src");
    if (!pic) {
      const tail = html.slice(re.lastIndex, Math.min(html.length, re.lastIndex + 1200));
      const im = tail.match(/<img\b[^>]*>/i);
      if (im) pic = attr(im[0], "data-original") || attr(im[0], "data-src") || attr(im[0], "src");
    }
    if (!name) {
      const tail = html.slice(re.lastIndex, Math.min(html.length, re.lastIndex + 1800));
      const title = tail.match(/class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\//i);
      if (title) name = title[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    }
    if (!href || !name) continue;
    list.push({
      vod_id: abs(href),
      vod_name: decodeHtml(name),
      vod_pic: abs(pic),
      vod_remarks: ""
    });
  }
  return list;
}

function result(list, pg) {
  return JSON.stringify({ list: list || [], page: pg, pagecount: (list && list.length >= 12) ? pg + 1 : pg, total: list ? list.length : 0 });
}

function homeVod() {
  return JSON.stringify({ list: parseList(getPage("/")) });
}

function category(tid, pg, filter, extend) {
  const page = Math.max(1, parseInt(pg || "1", 10));
  const html = getPage("/type/" + encodeURIComponent(tid) + "-" + page + ".html");
  return result(parseList(html), page);
}

function search(key, quick, pg) {
  const page = Math.max(1, parseInt(pg || "1", 10));
  const path = "/search/-------------.html?wd=" + encodeURIComponent(key || "") + "&page=" + page;
  return result(parseList(getPage(path)), page);
}

function detail(id) {
  const url = abs(String(id || ""));
  const html = getPage(url.replace(/^https?:\/\/[^/]+/i, "") || "/");
  if (!html) return JSON.stringify({ list: [] });
  const title = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [,""])[1].replace(/<[^>]+>/g, " ").trim();
  return JSON.stringify({ list: [{
    vod_id: url, vod_name: decodeHtml(title), vod_pic: "", vod_content: "",
    vod_play_from: "", vod_play_url: ""
  }] });
}

function play(flag, id, flags) {
  return JSON.stringify({ parse: 1, url: abs(String(id || "")), header: { "User-Agent": UA, "Referer": host + "/" } });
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
