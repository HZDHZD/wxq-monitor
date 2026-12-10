/* 本文件由 公告提炼.html 拆出，按函数名定位（行号会漂移） */
/* ====================  基础工具  ==================== */
const API = 'https://apps.game.qq.com/wmp/v3.1/public/searchNews.php';
const $ = s => document.querySelector(s);

let curMeta = { date: '', server: '正式服', title: '' };

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function clean(s) {
  return String(s || '')
    /* 原文常带图标字体的私用区字符（U+E000–U+F8FF）和解码残留（U+FFFD），
       换到我们自己的字体后只会显示成方块，直接丢掉 */
    .replace(/[\uE000-\uF8FF\uFFFD]/g, '')
    .replace(/\s+/g, ' ')
    /* 原文的 &nbsp; 解码后是普通空格，常落在标点前（「排序。 。」「： ；」）：
       先吃掉标点前的空格，再把连续标点折叠，避免输出里出现空标点 */
    .replace(/\s+([，,。．.；;：:、！？!?）)】」》])/g, '$1')
    .replace(/([（(【「《])\s+/g, '$1')
    .replace(/([：:])\s*[；;]/g, '$1')
    .replace(/([。．.])\s*[。．.]/g, '$1')
    .replace(/([；;])\s*[；;]/g, '$1')
    .replace(/([，,])\s*[，,]/g, '$1')
    .trim();
}

/* 原句对照：条目后来又并进新的原文块时，把原句一起接上，
   出图页点「原文」能看到整条覆盖的全部句子 */
function addSrc(item, text) {
  if (!item || !text) return;
  const a = String(item.src || '').trim(), b = String(text || '').trim();
  if (!b || a === b) return;
  item.src = a ? a + '\n' + b : b;
}

/* 整篇原文：只按网页里的段落 / 换行拆成纯文本行，不做任何结构判断、不带标题分类。
   出图页右侧「原文」栏整段显示用，用户自己上下滚 */
let lastRawText = '';

function noticeRawText(html) {
  const host = document.createElement('div');
  host.innerHTML = html || '';
  const out = [];
  (function walk(node) {
    Array.from(node.childNodes).forEach(ch => {
      if (ch.nodeType === 3) {
        /* 只压空格、去图标乱码；句内空格保留（相邻标签之间的空格丢了会粘字） */
        const s = String(ch.nodeValue).replace(/[\uE000-\uF8FF\uFFFD]/g, '').replace(/\s+/g, ' ');
        if (s) out.push(s);
      } else if (ch.nodeName === 'BR') {
        out.push('\n');
      } else if (ch.nodeName === 'IMG') {
        /* 图片忽略 */
      } else {
        walk(ch);
        if (/^(P|DIV|SECTION|ARTICLE|MAIN|BLOCKQUOTE|H1|H2|H3|H4|LI|TR)$/.test(ch.nodeName)) out.push('\n');
      }
    });
  })(host);
  return out.join('').replace(/\n{3,}/g, '\n\n')
    .split('\n').map(s => clean(s)).filter(Boolean).join('\n');
}

/* 整篇原文的网页版：出图页右侧就是一个小窗，直接把公告正文的 HTML 渲染出来，
   加粗、分段、图片都还在，看着和原网页一样。
   只做必要的清理：去脚本/样式表、图片地址转绝对、表格图片限宽。
   BASE 用官网域名兜底，公告里的「//ossweb-img.qq.com/…」也能拼成 https */
const RAW_HTML_BASE = 'https://pvp.qq.com/';
let lastRawHtml = '';

function noticeRawHtml(html) {
  const host = document.createElement('div');
  host.innerHTML = html || '';
  host.querySelectorAll('script, style, link, meta, iframe, noscript').forEach(el => el.remove());
  Array.from(host.querySelectorAll('*')).forEach(el => {
    Array.from(el.attributes).forEach(a => {
      if (/^on/i.test(a.name)) el.removeAttribute(a.name);
      else if (a.name === 'style' && /display\s*:\s*none/i.test(a.value)) el.removeAttribute(a.name);
    });
  });
  host.querySelectorAll('img').forEach(img => {
    let src = (img.getAttribute('src') || '').trim();
    if (src) {
      if (src.indexOf('//') === 0) src = 'https:' + src;
      else if (src[0] === '/') src = RAW_HTML_BASE.replace(/\/$/, '') + src;
      else if (!/^(https?:|data:)/i.test(src)) {
        try { src = new URL(src, RAW_HTML_BASE).href; } catch (_) { /* 拼不出来就原样 */ }
      }
      img.setAttribute('src', src);
    }
    img.removeAttribute('width');
    img.removeAttribute('height');
  });
  host.querySelectorAll('table').forEach(t => {
    t.removeAttribute('width');
  });
  return host.innerHTML;
}

/* 公告正文里的图片：相对地址补成绝对地址，规则和右侧原文栏一致 */
function absImgUrl(src) {
  let u = String(src || '').trim();
  if (!u) return '';
  if (u.indexOf('//') === 0) u = 'https:' + u;
  else if (u[0] === '/') u = RAW_HTML_BASE.replace(/\/$/, '') + u;
  else if (!/^(https?:|data:)/i.test(u)) {
    try { u = new URL(u, RAW_HTML_BASE).href; } catch (_) { /* 拼不出来就原样 */ }
  }
  return u;
}

/* 段落里出现的图片（按原文顺序）：图片本身没有文字，解析时单独收集，
   挂到它前面那条内容上，出图端画在卡片里 */
function picsIn(el) {
  if (!el || !el.querySelectorAll) return [];
  return Array.from(el.querySelectorAll('img'))
    .map(img => absImgUrl(img.getAttribute('src')))
    .filter(Boolean);
}

function setStatus(msg, type) {
  const el = $('#status');
  el.textContent = msg || '';
  el.className = type || '';
}

/* ====================  抓取  ==================== */
function newsIdFrom(input) {
  const s = String(input || '').trim();
  const m = s.match(/newsid=(\d+)/i);
  if (m) return m[1];
  if (/^\d+$/.test(s)) return s;
  return null;
}

/* 接口偶发返回裸 JSON（没有 var searchObj= 外壳），script 标签会当代码执行并报语法错；
   这时取不到正文，换一个随机参数重试一次基本就能拿到正常 JSONP */
function loadNews(id, attempt) {
  const tryNo = attempt || 0;
  return new Promise((resolve, reject) => {
    window.searchObj = null;
    const sc = document.createElement('script');
    sc.src = API + '?p0=389&source=web_pc&id=' + encodeURIComponent(id) + '&_=' + Date.now() + Math.floor(Math.random() * 1000);
    let done = false;
    const timer = setTimeout(() => finish(new Error('请求超时，请检查网络后重试')), 15000);
    function finish(err, val) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sc.remove();
      if (err && tryNo < 2) {
        setTimeout(() => { loadNews(id, tryNo + 1).then(resolve, reject); }, 700 + Math.random() * 300);
        return;
      }
      err ? reject(err) : resolve(val);
    }
    sc.onload = () => {
      const o = window.searchObj;
      if (o && o.msg && o.msg.sContent) finish(null, o.msg);
      else finish(new Error('接口未返回正文（可能公告已下架，或接口繁忙，请重试）'));
    };
    sc.onerror = () => finish(new Error('网络请求失败，可展开下方手动粘贴'));
    document.head.appendChild(sc);
  });
}

/* ====================  公告列表（自动取最新）  ==================== */
/* 列表接口要签名 sign = md5(密钥 + source + serviceId + 时间戳)，与监控脚本同一套。
   网页里没有 node，所以自带一份 md5（RFC 1321，已在 node 下与 crypto 对比一致） */
const LIST_API = 'https://apps.game.qq.com/cmc/cross';
const LIST_SECRET = '9784d353d1f9ca34a59b61752630dade';

function md5(str) {
  function toBytes(s) {
    const out = [];
    for (let i = 0; i < s.length; i++) {
      let c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xc0 | (c >> 6), 0x80 | (c & 63)); }
      else if (c < 0xd800 || c >= 0xe000) { out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
      else {
        i++;
        c = 0x10000 + (((c & 0x3ff) << 10) | (s.charCodeAt(i) & 0x3ff));
        out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      }
    }
    return out;
  }
  const add32 = (a, b) => (a + b) & 0xffffffff;
  const rol = (n, c) => (n << c) | (n >>> (32 - c));
  const bytes = toBytes(str);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 0; i < 8; i++) bytes.push(Math.floor(bitLen / Math.pow(2, 8 * i)) & 0xff);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const K = [];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
  for (let off = 0; off < bytes.length; off += 64) {
    const M = [];
    for (let i = 0; i < 16; i++) {
      M[i] = bytes[off + i * 4] | (bytes[off + i * 4 + 1] << 8) | (bytes[off + i * 4 + 2] << 16) | (bytes[off + i * 4 + 3] << 24);
    }
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = add32(add32(F, A), add32(K[i], M[g]));
      A = D; D = C; C = B;
      B = add32(B, rol(F, S[(i >> 4) * 4 + (i % 4)]));
    }
    a0 = add32(a0, A); b0 = add32(b0, B); c0 = add32(c0, C); d0 = add32(d0, D);
  }
  const hex = n => {
    let s = '';
    for (let i = 0; i < 4; i++) s += ((n >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
    return s;
  };
  return hex(a0) + hex(b0) + hex(c0) + hex(d0);
}

function loadNewsList(limit, attempt) {
  /* 这个列表接口偶发断流（JSONP script 直接 onerror 或超时），失败就重试两次，
     否则出图页的「最近公告」下拉会只剩「最近…」
     另外它会间歇性返回裸 JSON（无 var userobj= 外壳），script 执行会报语法错，
     实测连续 3 次都可能是裸 JSON，所以放宽到 6 次、每次换随机参数 */
  const tryNo = attempt || 0;
  return new Promise((resolve, reject) => {
    const ts = String(Math.round(Date.now() / 1000));
    const sign = md5(LIST_SECRET + 'web_pc' + '389' + ts);
    const q = [
      'serviceId=389', 'withtop=yes', 'logic=or', 'typeids=1,2', 'sortby=sIdxTime',
      'r1=userobj', 'start=0', 'limit=' + (limit || 12), 'source=web_pc',
      'filter=channel', 'exclusiveChannel=40', 'exclusiveChannelSign=' + sign,
      'time=' + ts, 'chanid=7061'
    ].join('&');
    window.userobj = null;
    const sc = document.createElement('script');
    sc.src = LIST_API + '?' + q + '&_=' + Date.now();
    let done = false;
    const timer = setTimeout(() => finish(new Error('公告列表请求超时')), 15000);
    function finish(err, val) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sc.remove();
      if (err && tryNo < 9) {
        /* 每次换随机参数；裸 JSON 会成串出现（实测连续 8~10 次、持续约 10 秒），
           所以重试要逐步拉长间隔，跨过这段窗口再回落 */
        /* 单次间隔封顶 2 秒：10 次重试总耗时约 14 秒，要留在出图页 25 秒的等待窗口内 */
        const wait = Math.min(2000, Math.round(600 * Math.pow(1.35, tryNo))) + Math.round(Math.random() * 300);
        setTimeout(() => { loadNewsList(limit, tryNo + 1).then(resolve, reject); }, wait);
        return;
      }
      err ? reject(err) : resolve(val);
    }
    sc.onload = () => {
      const o = window.userobj;
      if (o && o.status === 0 && o.data && o.data.items) {
        finish(null, o.data.items.map(it => ({
          id: String(it.iNewsId || ''),
          title: String(it.sTitle || '').trim(),
          time: it.sIdxTime || '',
          channels: listChannels(it)
        })).filter(it => it.id));
      } else {
        finish(new Error('公告列表接口返回异常（接口偶发返回非 JSONP 数据，请重试）'));
      }
    };
    sc.onerror = () => finish(new Error('公告列表请求失败'));
    document.head.appendChild(sc);
  });
}

/* 列表接口每条公告带的频道：体验服公告挂在「体验服专区」（7343 / 7344） */
function listChannels(it) {
  return ((it && it.sChannelInfoJson) || [])
    .map(c => String((c && c.sChannelId) || ''))
    .filter(Boolean);
}

/* 服务器判定唯一入口：体验服专区频道 > 详情标签 140206 > 标题含「体验服」。
   三层都没有就是正式服。列表项只有自动抓最新时才有；9.29 开服公告这类
   标签为空、只带频道，靠第一层或标题兜底 */
function judgeServer(msg, listItem) {
  const ch = (listItem && listItem.channels) || [];
  if (ch.indexOf('7343') >= 0 || ch.indexOf('7344') >= 0) return '体验服';
  const tags = String((msg && msg.sTagIds) || '').split(',');
  if (tags.some(t => t.trim() === '140206')) return '体验服';
  if (/体验服/.test((msg && msg.sTitle) || '')) return '体验服';
  return '正式服';
}

/* 标题归一化：只去行首装饰符号（●○■□◆◇等）。
   注意：数字编号（1.、2.4.）和中文编号（一、）是层级信息，不是垃圾，这里不能删 */
function titleNorm(s) {
  let t = clean(s);
  t = t.replace(/^[●○◯■□◆◇▪▫※★☆\s]+/, '');
  return t.trim();
}

/* 最新一篇「更新公告」：跳过「预告」类（只有时间地点，没有正文调整） */
function pickLatest(list) {
  const upd = (list || []).filter(it => /更新/.test(it.title));
  const main = upd.filter(it => !/预告/.test(it.title));
  return main[0] || upd[0] || (list || [])[0] || null;
}

