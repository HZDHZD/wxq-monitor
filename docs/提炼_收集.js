/* 本文件由 公告提炼.html 拆出，按函数名定位（行号会漂移） */
/* ====================  整篇局内判定  ==================== */
/* 公告没有「核心玩法更新」这种总标题时，靠章节名判断是否整篇都是局内内容 */
const INNER_SEC_RE = /棋手|英雄|天赋|装备|卡牌|效果牌|羁绊|技能|秘技|对局|战斗|数值|机制|商店|经济|等级|棋子|阵容|阵营|模块|符文|平衡|伤害|局内/;
const OUTER_SEC_RE = /系统|问题修复|修复|限时|活动|交易行|好友|钻石|王牌|称号|成就|会员|个人中心|流程|流水|名片|商城|通行证|奖励|赛事|观战|社交|战队|任务|邮件|充值|福利|签到|礼包|局外/;

function stripSecNo(name) {
  return clean(name).replace(/^[一二三四五六七八九十百]+、\s*/, '');
}

/* 分组出现在章节标题之前时，解析器会临时开一个「未分类」章节占位；
   判定和合并时把它当成没有章节名，否则整篇局内公告永远不会被自动合并 */
const PLACEHOLDER_SEC_RE = /^(未分类|其他|其它|正文)$/;

function isCoreName(name) {
  return stripSecNo(name).indexOf('核心玩法') >= 0;
}

function allInnerSections(sections) {
  return !!sections.length && innerSectionsEnd(sections) === sections.length;
}

/* 局内章节只可能是开头连续的一段：12.1 把「棋手调整 / 天赋调整 / 英雄调整 /
   装备调整 / 效果牌调整」都写成一级标题，后面才是「系统内容更新 / 问题修复」。
   合并只收前面这段局内章节，后面的局外章节原样留在后面，不能被一起吞掉 */
function innerSectionsEnd(sections) {
  let end = 0;
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    const sn = stripSecNo(s.name);
    /* 原文没有章节标题（占位/空名章节）：退回看分组名，全是局内才继续 */
    if (!sn || PLACEHOLDER_SEC_RE.test(sn)) {
      const gs = (s.groups || []).map(g => stripSecNo(g.name)).filter(Boolean);
      if (gs.length && gs.every(n => INNER_SEC_RE.test(n) && !OUTER_SEC_RE.test(n) && !isCoreName(n))) { end++; continue; }
      break;
    }
    if (isCoreName(sn) || OUTER_SEC_RE.test(sn) || !INNER_SEC_RE.test(sn)) break;
    end++;
  }
  return end;
}

/* 补一个「一、核心玩法更新」总章节，原章节降为分组，原分组降为三级标签 */
function mergeAsCore(sections) {
  const groups = [];
  sections.forEach(sec => {
    const secName = stripSecNo(sec.name);
    /* 原文本来就没有章节标题（只有「棋手调整」这类分组）：分组名原样保留，
       否则出图侧拿不到「棋手」分组名，棋手卡会全部丢掉立绘 */
    if (!secName || PLACEHOLDER_SEC_RE.test(secName)) {
      sec.groups.forEach(grp => {
        if (grp.items.length) groups.push({ name: clean(grp.name), items: grp.items.slice() });
      });
      return;
    }
    const g = { name: secName, items: [] };
    sec.groups.forEach(grp => {
      const nm = clean(grp.name);
      let list = grp.items.slice();
      if (nm && nm !== clean(sec.name)) {
        /* 只有一个条目的「名字」分组（12.1 的伽罗 / 御法斗篷 / 神明垂佑）：
           名字就是这张卡的标题，和「干将莫邪 · 法力值」保持同一种卡；
           只做成三级标签会让下面的条目挂到上一位英雄（伽罗的攻击距离跑到李信名下） */
        const named = list.filter(it => !it.sub);
        const isLabel = /(调整|优化|说明|规则|逻辑|方式)$/.test(nm) || /[·・]/.test(nm);
        if (!isLabel && named.length === 1 && list.length === 1 && !named[0].sub
          && !(Array.isArray(named[0].kids) && named[0].kids.length)) {
          const it = named[0];
          list = [Object.assign({}, it, { t: it.t ? nm + ' · ' + it.t : nm })];
        } else {
          /* 分组名一律作为三级标签，正文另起一条：
             即使下面只有一段说明（安琪拉、6级天赋领取逻辑调整），也不能并成标题卡，
             否则它和闹闹/弈星会差一级 */
          list.unshift({ t: nm, d: '', sub: true });
        }
      }
      list.forEach(it => g.items.push(it));
    });
    if (g.items.length) groups.push(g);
  });
  return groups.length ? [{ name: '一、核心玩法更新', groups }] : [];
}

/* 第一章标题统一成「核心玩法更新」，编号沿用原文（没有编号补「一、」）。
   只改本来就写着「核心玩法」的章节名（核心玩法调整 → 核心玩法更新）；
   「英雄调整 / 棋手调整」这类是分组名，不是章节名，按二级标题处理：
   整篇都是局内内容时由下面的合并逻辑套成「一、核心玩法更新 + 分组」，
   不在这里改名 */
function renameFirstChapter(sections) {
  if (!sections || !sections.length) return sections;
  const s0 = sections[0];
  const nm = clean(s0.name || '');
  if (!/核心玩法/.test(nm)) return sections;
  const m = /^([一二三四五六七八九十百]+[、.．]|[0-9]{1,2}[、.．])\s*/.exec(nm);
  /* 不改原数组：切回「合并」时还要按原文名判断，不能被上一次改名污染 */
  const out = sections.slice();
  out[0] = Object.assign({}, s0, { name: (m ? m[1] : '一、') + '核心玩法更新' });
  return out;
}

/* 合并 / 不合并两条路的最终章节：只把开头连续的局内章节并成「核心玩法更新」 */
function finalSections(sections, merge) {
  if (!merge) return renameFirstChapter(sections);
  const end = innerSectionsEnd(sections) || sections.length;
  return mergeAsCore(sections.slice(0, end)).concat(sections.slice(end));
}

/* 原文解析结果保留一份，切换合并开关时重新渲染 */
let rawSections = [];
/* 上一次抓取/粘贴的原文与元信息，切换「长句精简」时按新开关重新解析 */
let lastNotice = { html: '', meta: null };

function prepareAndRender(sections, meta) {
  rawSections = sections;
  const bar = $('#scopeBar');
  const canMerge = sections.length > 0 && !sections.some(s => isCoreName(s.name));
  bar.hidden = !canMerge;
  if (canMerge) {
    /* 只合并开头连续的局内章节；后面接的局外章节（系统内容更新 / 问题修复）不算在合并范围内 */
    const end = innerSectionsEnd(sections);
    const prefix = sections.slice(0, end);
    const names = prefix.map(s => stripSecNo(s.name)).filter(Boolean);
    /* 纯上新公告（章节名全是「…更新」，没有调整语义，如 18891845）：不自动套核心章节 */
    const inner = !!prefix.length && !(names.length && names.every(n => /更新$/.test(n)));
    /* 只要有章节是「原文照抄」，就不自动合并：合并后这些章节的正文不会压缩、不会标金，
       层级和内容会对不上（S2 新章节名不在词表时最容易出现）。手动勾选仍然允许。
       只看会被合并的局内前缀：后面局外章节本来就该照抄 */
    const hasRaw = prefix.some(s => s.raw);
    const auto = inner && !hasRaw;
    $('#mergeCore').checked = auto;
    $('#scopeHint').textContent = auto
      ? '原文没有总章节，已自动合并；取消勾选则按原文拆章'
      : (inner && hasRaw)
        ? '有章节正文是原文照抄（未压缩），已取消自动合并；勾选合并后这些章节内容仍是原文'
        : '未识别为纯局内公告；勾选可强制合并';
  }
  render(finalSections(sections, canMerge && $('#mergeCore').checked), meta);
}

/* 纯文字 → 伪 HTML */
const GROUP_WORDS = /^(棋手调整|英雄调整|天赋调整|卡牌效果调整|装备调整|效果牌调整|羁绊调整|技能调整|战斗调整|数值调整|机制调整|问题修复|系统更新|限时活动|日常活动|交易行|好友系统|钻石狂潮|王牌对决|目标追求|流程调整|流水查询系统|荣耀会员名片|个人中心|称号系统|成就系统|王中王系统)$/;
function textToHtml(txt) {
  let html = '';
  txt.split(/\r?\n/).map(clean).filter(Boolean).forEach(line => {
    if (/^[一二三四五六七八九十]+、/.test(line)) html += '<h1>' + esc(line) + '</h1>';
    else if (GROUP_WORDS.test(line)) html += '<h2>' + esc(line) + '</h2>';
    else html += '<p>' + esc(line) + '</p>';
  });
  return html;
}

/* ====================  渲染  ==================== */
let totalCount = 0;

function render(sections, meta) {
  curMeta = meta;
  const list = $('#list');

  if (!sections.length) {
    list.innerHTML = '<div class="empty">没有解析到条目。</div>';
    $('#toolbar').classList.remove('on');
    return;
  }

  let html = '';
  totalCount = 0;
  sections.forEach(sec => {
    const n = sec.groups.reduce((a, g) => a + g.items.length, 0);
    totalCount += n;
    html += '<div class="sec" data-name="' + esc(sec.name) + '">';
    /* 整篇没有章节标题时解析出的是空名章节，别渲染成只有「N 条 / 只选本章」的空白栏 */
    if (sec.name) html += '<div class="secHead"><input type="checkbox" class="headCk ckSec" checked>' + esc(sec.name) + '<span class="n">' + n + ' 条</span><button type="button" class="onlySec">只选本章</button></div>';
    sec.groups.forEach(g => {
      html += '<div class="grp" data-name="' + esc(g.name) + '">';
      html += '<div class="grpHead"><input type="checkbox" class="headCk ckGrp" checked>' + esc(g.name) + '</div>';
      g.items.forEach(it => {
        const pics = Array.isArray(it.imgs) ? it.imgs.filter(Boolean) : [];
        html += '<label class="item" data-src="' + esc(it.src || '') + '"'
          + (pics.length ? ' data-imgs="' + esc(JSON.stringify(pics)) + '"' : '') + '>'
          + '<input type="checkbox" class="ck" checked>'
          + '<div class="body">'
          + '<div class="tline">'
          + '<input type="text" class="t" value="' + esc(it.t) + '">'
          + '<label class="subChk" title="作为三级标签渲染（独立胶囊）">'
          + '<input type="checkbox" class="sb"' + (it.sub ? ' checked' : '') + '>三级'
          + '</label>'
          + '</div>'
          + '<textarea class="d" rows="2">' + esc(it.d) + '</textarea>'
          + '</div></label>';
      });
      html += '</div>';
    });
    html += '</div>';
  });

  list.innerHTML = html;
  $('#toolbar').classList.add('on');
  document.querySelectorAll('textarea.d').forEach(autoGrow);
  refreshCount();
  syncHead();
}

function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight + 6, 260) + 'px';
}

function refreshCount() {
  const sel = document.querySelectorAll('.item .ck:checked').length;
  $('#count').textContent = '已选 ' + sel + ' / ' + totalCount + ' 条';
}

/* 章节 / 分组复选框：跟随下面条目的勾选状态 */
function syncHead() {
  document.querySelectorAll('.grp').forEach(g => {
    const all = Array.from(g.querySelectorAll('.item .ck'));
    const on = all.filter(c => c.checked).length;
    const cb = g.querySelector('.ckGrp');
    if (!cb) return;
    cb.checked = all.length > 0 && on === all.length;
    cb.indeterminate = on > 0 && on < all.length;
  });
  document.querySelectorAll('.sec').forEach(s => {
    const all = Array.from(s.querySelectorAll('.item .ck'));
    const on = all.filter(c => c.checked).length;
    const cb = s.querySelector('.ckSec');
    if (!cb) return;
    cb.checked = all.length > 0 && on === all.length;
    cb.indeterminate = on > 0 && on < all.length;
  });
}

/* ====================  收集 / 导出  ==================== */
function collect() {
  const sections = [];
  document.querySelectorAll('.sec').forEach(secEl => {
    const sec = { name: secEl.dataset.name, groups: [] };
    secEl.querySelectorAll('.grp').forEach(gEl => {
      const items = [];
      gEl.querySelectorAll('.item').forEach(itEl => {
        if (!itEl.querySelector('.ck').checked) return;
        const t = itEl.querySelector('.t').value.trim();
        const d = itEl.querySelector('.d').value.trim();
        const sub = !!itEl.querySelector('.sb').checked;
        /* 原句随条目一起带出去，出图页点「原文」不用再联网 */
        const src = String(itEl.dataset.src || '').trim();
        /* 条目对应的原文图片，出图端画在卡片里 */
        let imgs = [];
        try { imgs = JSON.parse(itEl.dataset.imgs || '[]'); } catch (_) { /* 脏数据就当没图 */ }
        imgs = (Array.isArray(imgs) ? imgs : []).filter(Boolean);
        /* 三级标签只画胶囊，说明文字要另起一条，否则会被静默丢掉 */
        if (sub && t) {
          items.push({ t, d: '', sub: true });
          if (d) items.push(src ? { t: '', d, src } : { t: '', d });
          /* 图片跟着说明走；没有说明时跟着标签本身 */
          if (imgs.length) items[items.length - 1].imgs = imgs;
        }
        else if (t || d) {
          const item = src ? { t, d, src } : { t, d };
          if (imgs.length) item.imgs = imgs;
          items.push(item);
        }
      });
      if (items.length) sec.groups.push({ name: gEl.dataset.name, items });
    });
    if (sec.groups.length) sections.push(sec);
  });
  return {
    date: curMeta.date,
    server: curMeta.server,
    title: curMeta.title,
    sections
  };
}

/* ====================  导出前把棋手组的技能收成 kids  ==================== */
/* 提炼出来的棋手组是平铺的（棋手、技能、技能…）。出图只能靠「上一条是棋手
   就挂」猜归属，容易把皮肤公告也吞进去。这里在导出 JSON 前按名单收一次：
   1) 技能名在名单里查得到 → 挂给名单里的那位棋手
   2) 组合名（【机枪模式】 · 裂伤弹）拆开分别查，同属一人才挂
   3) 名单没有（本版本新增的技能）→ 挂给该组上一位棋手
   皮肤/商城公告、三级标签、「…调整」结尾的规则标题都不挂 */
const SHOP_NOTICE_RE = /(皮肤|商城|点券|折扣|售卖|限时|礼包|上架)/;
/* 棋手表（LEX.lords）和英雄牌表（LEX.heroes）是分开的两份名单。
   两边会重名（镜、安琪拉…），所以先看分组名是「棋手调整」还是「英雄调整」，
   再用对应那份名单认人，不能靠名字本身猜 */
const LORD_NAME_SET = new Set((((typeof window !== 'undefined' && window.LEX) || {}).lords || []).map(lexNorm));
const HERO_NAME_SET = new Set(Object.keys(((typeof window !== 'undefined' && window.LEX) || {}).heroes || {}).map(lexNorm));
/* 「新增棋手-太乙」这类标题保留新增身份，但查名单 / 挂技能要用本名：
   去掉「新增棋手 / 新增英雄」前缀再比对，避免标题带前缀就认不出棋手 */
function coreName(t) {
  return String(t || '').trim().replace(/^(?:新增|新)?(?:棋手|英雄)[-－—:：\s]*/, '').trim();
}
function skillOwner(t) {
  const hit = lexLookup(t);
  if (hit && hit.kind === 'skill') return hit.owner || '';
  const parts = String(t).replace(/[【】]/g, '').split(/[·・]/).map(s => s.trim()).filter(Boolean);
  if (parts.length < 2) return '';
  let owner = '';
  for (const p of parts) {
    const h = lexLookup(p);
    if (!h || h.kind !== 'skill') return '';
    if (owner && h.owner !== owner) return '';
    owner = h.owner || owner;
  }
  return owner;
}
/* 「棋手 · 技能」：前半是棋手名时拆开，按「该棋手的卡 + 技能」处理。
   否则这类组合名会走进「新技能」兜底，全被挂到上一位棋手身上 */
function splitLordSkill(t) {
  const m = String(t || '').trim().match(/^(.+?)\s*[·・]\s*(.+)$/);
  if (!m) return null;
  const h = lexLookup(m[1].trim());
  return h && h.kind === 'lord' ? { who: m[1].trim(), skill: m[2].trim() } : null;
}
/* 小节标签 + 纯名字 + 调整对（11.27「6级专属天赋现改为3选1 / 潮起潮落 / 调整前…」）：
   这类名字不是独立条目，而是标签下面的行内小节。并回上一条正文，
   保持「标签在上、名字：正文在下」的原文顺序，避免被提成标题后标签跑到标题下面 */
function mergeLabeledInline(items) {
  for (let i = items.length - 1; i >= 1; i--) {
    const it = items[i], prev = items[i - 1];
    if (!it || !prev || !it.t || it.sub || !it.d || !prev.d) continue;
    const t = String(it.t).trim();
    if (!/^[\u4e00-\u9fa5]{2,8}$/.test(t)) continue;
    const lines = String(it.d).split('\n');
    const head = String(lines[0] || '').trim();
    /* 标签句：短、含「改为/调整为/更新为」、不是完整句子（句末无标点） */
    if (!/改为|调整为|更新为/.test(head)) continue;
    if (head.length > 14 || /[。！？；，]/.test(head)) continue;
    const rest = lines.slice(1).join('\n').trim();
    if (!rest) continue;
    const label = head.replace(/[：:]\s*$/, '');
    prev.d = String(prev.d).replace(/\s+$/, '') + '\n\n' + label + '\n' + t + '：' + rest;
    if (it.src) prev.src = (prev.src ? prev.src + '\n' : '') + it.src;
    items.splice(i, 1);
  }
}
function nestChessKids(sections) {
  (sections || []).forEach(sec => (sec.groups || []).forEach(g => {
    if (Array.isArray(g.items)) mergeLabeledInline(g.items);
    /* 棋手花名册不止「棋手调整」一种写法：官方还写「棋手更新」「新棋手：XX上线」。
       只放宽棋手侧；英雄组仍只认「英雄调整」——英雄是一人一条、技能写在同一条正文里，
       放宽「英雄更新」会把还没进名单的新英雄挂到上一位身上（18949781 会误挂 15 条） */
    const gname = String(g.name || '').trim();
    const secName = String(sec.name || '').trim();
    /* 棋手和英雄会重名（镜、安琪拉…），按分组名判断是哪一边，再用对应名单认人 */
    const isHeroGroup = /英雄/.test(gname);
    const NAMES = isHeroGroup ? HERO_NAME_SET : LORD_NAME_SET;
    /* 棋手组还要认特殊库里的「棋手:名字」：新版本刚上线、素材里还没有的棋手
       由 learnChessNames 记进特殊库，同一次解析就要能挂技能。
       英雄组仍只看英雄名单，避免「镜」这类两边都有的名字认错边 */
    /* 组合名「前缀·名单里的名字」（叛誓者·牛魔、神巫·云中君）：后半才是英雄本名，
       按后半认人；整条仍保留完整标题，不能挂到上一位英雄名下 */
    const lastPart = name => {
      const p = String(name).replace(/[【】]/g, '').split(/[·・]/).map(s => s.trim()).filter(Boolean);
      return p.length > 1 ? p[p.length - 1] : '';
    };
    /* 「新增棋手-太乙」这类标题：前缀本身就说明这是一名棋手，必须当锚点，
       否则后面的技能会被挂到上一位棋手名下；查名单一律用 coreName 取本名 */
    const hasPlayerPrefix = name => /^(?:新增|新)?(?:棋手|英雄)[-－—:：\s]*\S/.test(String(name || '').trim());
    const isAnchor = name => {
      const core = coreName(name);
      return hasPlayerPrefix(name)
        || NAMES.has(lexNorm(core))
        || NAMES.has(lexNorm(lastPart(core)))
        || (!isHeroGroup && (lexLookup(core) || {}).kind === 'lord')
        /* 英雄组里「前缀·名字」是卡名（叛誓者·牛魔 / 神巫·云中神君）：
           新赛季卡的名字不一定已进名单，但仍然是一张独立的英雄卡，
           不能挂到上一位英雄名下 */
        || (isHeroGroup && !!lastPart(core));
    };
    const anchorKey = name => lexNorm(coreName(name));
    /* 技能候选：短名、不是商店公告、不是分类级标题、不是档位 */
    const skillish = it => {
      const t = String(it.t || '').trim();
      return t && !it.sub && t.length <= 14
        && !SHOP_NOTICE_RE.test(t)
        && !/^.{0,6}(调整|更新|修复|说明|优化)$/.test(t)
        && !/^[0-9]+级/.test(t);
    };
    /* 棋手花名册不再只认「棋手调整 / 棋手更新」：
       标题带「棋手」，组里已经有棋手名、后面又跟着技能，就按花名册处理
       （「棋手优化」「棋手新增」这类新写法也能收技能）。
       英雄组仍只认「英雄调整」——英雄是一人一条、技能写在同一条正文里，
       放宽会把还没进名单的新英雄挂到上一位身上（18949781 会误挂 15 条） */
    const chessHead = /棋手/.test(gname) || /棋手/.test(secName);
    const legacyChess = (/棋手/.test(gname) && (/(调整|更新)$/.test(gname) || /^(?:新|新增)棋手/.test(gname)))
      || (/棋手/.test(secName) && (/(调整|更新)$/.test(secName) || /^(?:新|新增)棋手/.test(secName)));
    const chessPair = it => {
      const p = splitLordSkill(String(it.t || ''));
      return !!p && (isAnchor(p.who) || NAMES.has(lexNorm(p.who)));
    };
    const chessEvidence = chessHead && (
      g.items.some(chessPair)
      || g.items.some((it, i) => skillish(it) && g.items.slice(0, i).some(p => p.t && isAnchor(p.t)))
    );
    const isChessRoster = legacyChess || chessEvidence
      || g.items.some(it => /^新增棋手/.test(String(it.t || '')));
    if (!(isChessRoster || /英雄调整/.test(gname)) || !Array.isArray(g.items)) return;
    const lordAt = new Map();
    g.items.forEach(it => {
      if (!it.t) return;
      if (isAnchor(it.t) && !lordAt.has(anchorKey(it.t))) lordAt.set(anchorKey(it.t), it);
    });
    const out = [];
    let lastLord = null;
    /* 技能的原句并进棋手卡的原句：一条「原文」就能看到这位棋手的全部官方描述 */
    const pushKid = (parent, kid) => {
      parent.kids = parent.kids || [];
      parent.kids.push(kid);
      if (kid.src) addSrc(parent, kid.src);
    };
    g.items.forEach(it => {
      if (it.sub || !it.t) { out.push(it); return; }
      if (isAnchor(it.t)) {
        it.kids = it.kids || [];
        lordAt.set(anchorKey(it.t), it);
        lastLord = it;
        out.push(it);
        return;
      }
      let target = null;
      /* 技能名单只有棋手的，英雄组不做技能名匹配，直接走「上一位英雄」兜底 */
      const owner = isHeroGroup ? '' : skillOwner(it.t);
      if (owner) {
        const ownCard = lordAt.get(lexNorm(owner)) || null;
        /* 名单和位置冲突：技能紧跟在哪张棋手卡后面，就按位置挂给谁
           （2026-12-01 用户确认「挂嬴律」，名单只作为提示，由自查报出来） */
        target = (ownCard && lastLord && ownCard !== lastLord) ? lastLord : ownCard;
      }
      if (!owner && !isHeroGroup) {
        const pair = splitLordSkill(it.t);
        if (pair) {
          /* 「棋手 · 技能」：棋手卡还没出现过就地补一张，卡里只留技能名 */
          const key = lexNorm(pair.who);
          target = lordAt.get(key) || null;
          if (!target) {
            target = { t: pair.who, d: '', kids: [] };
            lordAt.set(key, target);
            lastLord = target;
            out.push(target);
          }
          target.kids = target.kids || [];
          pushKid(target, { t: pair.skill, d: it.d || '', src: it.src || '' });
          return;
        }
      }
      /* 名单里没有的新棋手（新版本才上线）：短名单独成卡并成为后续技能的归属，
         否则它的技能会全部变成散条；已知技能名在上面的 skillOwner 已拦下 */
      if (!target && !owner && it.t.length <= 3
        && !SHOP_NOTICE_RE.test(it.t)
        && !/(调整|更新|修复|说明|优化)$/.test(it.t)
        && !/^[0-9]/.test(it.t)) {
        it.kids = it.kids || [];
        lordAt.set(lexNorm(it.t), it);
        lastLord = it;
        out.push(it);
        return;
      }
      /* 「鬼谷子 先知图腾」：标题开头是另一个已知角色名时，这条属于那个角色，
         不能挂在上一位英雄名下（上一条是苍，挂过去会读成苍的改动） */
      if (!target && !owner) {
        const mSelf = it.t.match(/^(.{2,10}?)[\s·・、]+(.+)$/);
        const who = mSelf && mSelf[1].trim();
        if (who && isAnchor(who) && (!lastLord || lexNorm(lastLord.t) !== lexNorm(who))) {
          const key = lexNorm(who);
          target = lordAt.get(key) || null;
          if (!target) {
            target = { t: who, d: '', kids: [] };
            lordAt.set(key, target);
            out.push(target);
          }
          lastLord = target;
          target.kids = target.kids || [];
          pushKid(target, { t: mSelf[2].trim(), d: it.d || '', src: it.src || '' });
          return;
        }
      }
      if (!target && lastLord && skillish(it)) target = lastLord;
      if (target) {
        target.kids = target.kids || [];
        pushKid(target, { t: it.t, d: it.d || '', src: it.src || '' });
        return;
      }
      out.push(it);
    });
    g.items = out;
  }));
  return sections;
}

/* ====================  导出自查  ==================== */
/* 结果随 JSON 带给出图页显示，只提示不改内容。
   文本：局外每条正文行都要能在公告原文里找到（防解析改写 / 漏行）
   归属：技能挂到的棋手和名单里的归属是否一致 */
function auditNorm(s) {
  return String(s || '')
    .replace(/[\uE000-\uF8FF\uFFFD]/g, '')
    .replace(/\s+/g, '')
    .replace(/([，,。．.；;：:、])\1+/g, '$1');
}
function auditNotice(data) {
  const out = { text: null, own: [] };
  if (!lastNotice.html) return out;
  const d = document.createElement('div');
  d.innerHTML = String(lastNotice.html).replace(/<br\s*\/?>/gi, '\n');
  const raw = auditNorm(d.textContent || '');
  if (raw) {
    let total = 0;
    const bad = [];
    data.sections.forEach((sec, si) => {
      if (!sec.raw) return;                  /* 压缩过的章节正文和原文不同，逐字比对全是假报警（18915134） */
      sec.groups.forEach((g, gi) => g.items.forEach((it, ii) => {
        String(it.d || '').split('\n').forEach(line => {
          const n = auditNorm(line);
          if (!n) return;
          total++;
          if (!raw.includes(n) && bad.length < 20) {
            bad.push({ si, gi, ii, sec: sec.name, item: it.t,
              msg: `${it.t || '无标题'}：${line.trim().slice(0, 40)}` });
          }
        });
      }));
    });
    out.text = { total, bad };
  }
  data.sections.forEach((sec, si) => sec.groups.forEach((g, gi) => {
    if (!/棋手/.test(g.name || '')) return;
    g.items.forEach((it, ii) => {
      (it.kids || []).forEach(k => {
        if (out.own.length >= 20) return;
        const owner = skillOwner(k.t);
        const name = String(it.t || '').split(/[·・|｜\-—–\s]/)[0].replace(/【.*?】/g, '');
        /* 只报“名单主人和这张卡对不上”的冲突；
           现在按位置挂，名单只作提示，所以措辞是“已按位置挂到…请确认”，不再说“挂错” */
        const msg = owner && name && !name.includes(owner)
          ? `${it.t} → ${k.t}：名单说属于「${owner}」，已按位置挂到「${name}」，请确认` : '';
        if (msg) out.own.push({ si, gi, ii, msg });
      });
    });
  }));
  /* 名字没进名单：新出的棋手 / 英雄 / 天赋常被当成普通正文拆散，也容易漏立绘。
     列出来提醒人工确认、顺手补名单（条目名末尾是「调整 / 修复」这类的是正文标题，不报） */
  out.unknown = [];
  const seen = new Set();
  const NAME_TAIL_RE = /(调整|更新|修复|说明|优化|新增|开启|关闭)$/;
  data.sections.forEach((sec, si) => sec.groups.forEach((g, gi) => {
    if (!/棋手|英雄|天赋/.test(g.name || '')) return;
    g.items.forEach((it, ii) => {
      if (out.unknown.length >= 12) return;
      const t = String(it.t || '').trim();
      if (!t) return;
      const nm = t.split(/\s*[·・|｜]\s*/)[0].replace(/【.*?】/g, '').trim();
      if (!nm || nm.length < 2 || nm.length > 12) return;
      if (!/^[\u4e00-\u9fa5A-Za-z0-9\-\s]+$/.test(nm)) return;
      if (NAME_TAIL_RE.test(nm) || NOT_NAME_RE.test(nm) || STRUCT_LABEL_RE.test(nm)
        || TIER_LABEL_RE.test(nm) || SUB_RE.test(nm)) return;
      if (lexLookup(nm) || seen.has(nm)) return;
      seen.add(nm);
      out.unknown.push({ si, gi, ii, msg: `${t}：可能拆错，或名单里还没有这个名字` });
    });
  }));
  /* 第一章会压缩，逐句比对全是误报；只核对“开头是不是从整句开始”：
     压缩不删任何未变整句（变化前的未变分句也保留），正文开头只可能落在
     句首 / 整句边界；从半句中间开始说明段首上下文丢了。
     另外，第一句很短、又带数字的独立属性行（如「法术防御力+20」）
     整句丢了也要报。多行对照排成两段式的，单独列成「请看一眼」 */
  out.content = [];
  out.look = [];
  const dClean = s => String(s || '').replace(/【\/?(?:改|新增)】/g, '');
  const norm = s => String(s || '').replace(/[\s\u3000，,。；;：:、！？!?（）()【】\[\]]/g, '');
  const countSide = s => String(s || '').split('\n')
    .map(x => x.trim()).filter(Boolean)
    .filter(x => !/^[^，。；：:]{1,16}[：:]$/.test(x)).length;
  const auditItem = (it, si, gi, ii, label) => {
    const src = String(it.src || ''), d = dClean(it.d);
    if (!src || !d) return;
    const srcPlain = src.replace(/<[^>]+>/g, '');
    let flagged = false;
    /* 开头对不上整句：d 的前几个汉字在原文里只出现在逗号后面 */
    const open = (d.replace(/^[^\u4e00-\u9fa5]+/, '').match(/^[\u4e00-\u9fa5]{4,}/) || [''])[0].slice(0, 8);
    if (open) {
      let p = srcPlain.indexOf(open), found = false, atStart = false;
      while (p >= 0) {
        found = true;
        /* 只吃掉空格/全角空格，换行要保留：条目名单独一行时，正文从行首开始也算整句 */
        const before = srcPlain.slice(0, p).replace(/[ \t\u3000]+$/, '');
        if (!before || /[。！？；\n]$/.test(before) || /(?:调整[前后]|新增|删除)[：:]$/.test(before)) {
          atStart = true; break;
        }
        p = srcPlain.indexOf(open, p + 1);
      }
      if (found && !atStart) {
        flagged = true;
        out.content.push({ si, gi, ii, msg: `${label}：开头可能少了一句（现在从「${open}…」开始）` });
      }
    }
    /* 第一句很短、带数字的独立属性行：整句丢了就报（御法斗篷） */
    const lines = src.split('\n').map(s => s.trim()).filter(Boolean);
    const bi = lines.findIndex(l => /^调整前/.test(l));
    const first = bi >= 0
      ? lines[bi].replace(/^调整前[：:]\s*/, '')
      : (lines.find(l => !/^调整后/.test(l) && !/^[^，。；]{0,8}$/.test(l)) || '');
    const sent1 = String(first).split('。')[0].trim();
    if (!flagged && sent1 && sent1.replace(/\s/g, '').length <= 12 && /\d/.test(sent1)) {
      const oldD = d.replace(/\[([^\[\]]*?)\s*→\s*[^\[\]]*\]/g, '$1')
        .replace(/(\d+(?:\.\d+)?%?)\s*→\s*\d+(?:\.\d+)?%?/g, '$1');
      if (!norm(oldD).includes(norm(sent1))) {
        out.content.push({ si, gi, ii, msg: `${label}：开头可能少了「${sent1}」` });
      }
    }
    if (/↓\s*调整后\s*↓/.test(d)) {
      const seg = d.split(/↓\s*调整后\s*↓/);
      const nb = countSide(seg[0]), na = countSide(seg[1]);
      if (nb > 1 || na > 1) {
        out.look.push({ si, gi, ii,
          msg: `${label}：多行对照排成两段（旧 ${nb} 行 / 新 ${na} 行），确认顺序` });
      }
    }
  };
  data.sections.forEach((sec, si) => {
    if (sec.raw) return;                     /* 照抄章节已由 text 逐行比对；压缩章节查开头和多行对照 */
    sec.groups.forEach((g, gi) => (g.items || []).forEach((it, ii) => {
      const kids = it.kids || [];
      if (kids.length) kids.forEach(k => auditItem(k, si, gi, ii, `${it.t} → ${k.t}`));
      else auditItem(it, si, gi, ii, it.t || '无标题');
    }));
  });
  /* 章节名不在内外词表里：正文是按原文照抄的，不会压缩，但要让用户知道 */
  data.sections.forEach((sec, si) => {
    if (!si) return;
    const nm = clean(sec.name || '');
    if (!nm || PLACEHOLDER_SEC_RE.test(nm) || isCoreName(nm)
      || INNER_SEC_RE.test(nm) || OUTER_SEC_RE.test(nm)) return;
    out.look.push({ si, msg: `章节「${nm}」没认出来，已按原文照抄` });
  });
  out.content = out.content.slice(0, 12);
  out.look = out.look.slice(0, 8);
  return out;
}

/* ====================  导出  ==================== */
/* 公告里第一次出现、名单里没有的新棋手，记成特殊库的「棋手:名字」。
   两种情形都认：
   1) 技能名还在素材里 → 「太乙 · 全体等级 · 彩色扭蛋」被并成一条，按技能归属反推棋手名
   2) 素材里连技能都没有 → 组里那条纯汉字短标题（2~5 字、有正文）就是新棋手名
   记下后本次重新解析一遍，立刻能挂技能；导出 JSON 带给出图端，导出图片时写回 特殊库.js。 */
function learnChessNames(sections) {
  const added = [];
  const lib = window.LEX_SPECIAL || (window.LEX_SPECIAL = []);
  const add = raw => {
    const t = String(raw || '').trim();
    /* 纯汉字 2~5 字才可能是棋手名；档位/结构/分类词一概不认 */
    if (!/^[\u4e00-\u9fa5]{2,5}$/.test(t)) return;
    if (NOT_NAME_RE.test(t) || STRUCT_LABEL_RE.test(t) || TIER_LABEL_RE.test(t) || SUB_RE.test(t)) return;
    if (lexLookup(t)) return;
    const tag = '棋手:' + t;
    if (lib.includes(tag)) return;
    lib.push(tag);
    added.push(t);
  };
  (sections || []).forEach(sec => (sec.groups || []).forEach(grp => {
    if (!/棋手/.test(grp.name || '')) return;
    let seenLord = false;
    (grp.items || []).forEach(it => {
      const t = String(it.t || '').trim();
      if (!t || it.sub) return;
      /* 「新增棋手太乙」或名单里的棋手先出现过之后，后面那些纯汉字短标题
         是它的技能（日积月累 / 超级扭蛋机…），不能再当新棋手收录，
         否则它们会被写成「棋手:技能名」，把技能从棋手名下抢走 */
      const core = coreName(t);
      /* 「棋手 · 技能」的棋手名也可能是名单里的（12.1 把棋手名并进了条目名
         「嬴律 · 最高决策者」）：左半截是已知棋手时同样算已经出现过棋手，
         后面的技能名才不会被误记成新棋手 */
      const splitM = /^([\u4e00-\u9fa5]{2,5})\s*[·・]\s*(.+)$/.exec(t);
      if (/^(?:新增|新)?(?:棋手|英雄)[-－—:：\s]*\S/.test(t)
        || LORD_NAME_SET.has(lexNorm(core)) || (lexLookup(core) || {}).kind === 'lord'
        || (splitM && (LORD_NAME_SET.has(lexNorm(splitM[1]))
          || (lexLookup(splitM[1]) || {}).kind === 'lord'))) {
        seenLord = true;
        return;
      }
      if (seenLord) return;
      /* 素材里技能名还在、棋手名没了：「新棋手 · 已有技能」会被解析并成一条，
         靠技能的名单归属反推棋手名（太乙 · 全体等级 · 彩色扭蛋） */
      const m = t.match(/^([\u4e00-\u9fa5]{2,5})\s*[·・]\s*(.+)$/);
      if (m && !lexLookup(m[1].trim()) && skillOwner(m[2].trim()) === m[1].trim()) {
        add(m[1]);
        return;
      }
      /* 素材里连技能名都没有：新棋手是组里的一条纯名字短标题，内容全在正文里。
         名单查不到、又不是档位词，就按新棋手收下 */
      if (!String(it.d || '').trim() && !(it.kids && it.kids.length)) return;
      add(t);
    });
  }));
  return added;
}

/* 整篇一起给：第一篇是第一章（局内），其余章节是局外原文。
   出图端只保留一个导入框，不再分两次导入、也不再经过 AI */
function wholeData() {
  let data = collect();
  /* 先认新棋手再挂技能：太乙这类人名的原始条目此时还是独立短标题 */
  const learned = learnChessNames(data.sections);
  nestChessKids(data.sections);
  if (learned.length) {
    data = collect();
    nestChessKids(data.sections);
    setStatus('已自动收录新棋手：' + learned.join('、'), 'ok');
  }
  data.learnedLords = learned;
  data.audit = auditNotice(data);
  /* 整篇原文一起带走：出图页右侧「原文」栏整段显示，自己滚着看 */
  if (lastRawText) data.rawText = lastRawText;
  /* 网页版原文：出图页右侧拿它渲染一个小窗，样式和原网页一致 */
  if (lastRawHtml) data.rawHtml = lastRawHtml;
  return data;
}

function downloadJSON() {
  const data = wholeData();
  if (!data.sections.length) { setStatus('没有勾选任何条目', 'err'); return; }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '公告.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  setStatus('已导出整篇（' + data.sections.length + ' 个章节）', 'ok');
}

async function copyJSON() {
  const data = wholeData();
  if (!data.sections.length) { setStatus('没有勾选任何条目', 'err'); return; }
  const txt = JSON.stringify(data, null, 2);
  try {
    await navigator.clipboard.writeText(txt);
    setStatus('整篇 JSON 已复制到剪贴板', 'ok');
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = txt; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove();
    setStatus('整篇 JSON 已复制', 'ok');
  }
}

