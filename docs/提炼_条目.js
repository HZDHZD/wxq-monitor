/* 本文件由 公告提炼.html 拆出，按函数名定位（行号会漂移） */
/* 「换帅 购买费用提升至4阶能量，品阶上调为5阶。」：效果牌公告常把牌名和说明
   写在同一行、中间只隔一个空格。当前分组是效果牌调整，或前半截就是效果牌名单里的
   名字时，按第一个空格拆成「牌名 / 说明」，否则两张牌会挤成一张无标题卡 */
const EFFECT_NAME_RE = /^[\u4e00-\u9fa5·・]{2,8}$/;
function splitEffectLine(text, grpName) {
  const m = String(text || '').trim().match(/^([\u4e00-\u9fa5·・]{2,8})[\s\u3000]+(\S{4,})$/);
  if (!m) return null;
  const name = m[1];
  if (!EFFECT_NAME_RE.test(name) || NOT_NAME_RE.test(name)
    || ACTION_HEAD_RE.test(name) || TIER_LABEL_RE.test(name)) return null;
  const lk = lexLookup(name);
  if (!/效果牌/.test(grpName || '') && !(lk && lk.kind === 'effect')) return null;
  return { name, rest: m[2] };
}
/* 名册行：「名字：说明」。名字限 2~12 个汉字/间隔号、不能带数字和句读，
   也不是档位词（10级/攻击力/技能）、结构标签（调整前/后）或动作词（删除/优化…）。
   一张卡正文从第一行起连续 ≥3 行都是这种行时，这张卡是小标题 + 名册
   （新增建木装备 11 件、段位奖励提升 5 档…），要拆成「标签 + 每行一张子卡」 */
const ROSTER_NAME_RE = /^[\u4e00-\u9fa5·・]{2,12}$/;
function rosterChild(line) {
  /* 名册常带序号（1.商店效果牌刷新优化：…），序号不算名字的一部分 */
  const m = String(line || '').trim().replace(/^[0-9]{1,2}[.、．](?![0-9])\s*/, '').match(/^([^：:，。；、]{2,12})[：:]\s*(\S.{1,})$/);
  if (!m) return null;
  const base = m[1].trim();
  if (!ROSTER_NAME_RE.test(base)) return null;
  if (NOT_NAME_RE.test(base) || ACTION_HEAD_RE.test(base)) return null;
  if (TIER_LABEL_RE.test(base) || SUB_RE.test(base) || SUB_SECTION_RE.test(base)) return null;
  return { name: base, rest: m[2].trim() };
}
/* 「6级专属天赋现改为3选1」说的是规则变化，本身不是条目名；
   紧跟其后的短名（潮起潮落）才是。说明句留在正文第一行 */
const CHANGE_LEAD_RE = /(?:改为|改成|调整为|更新为|变为|变成)/;
/* 「新棋手：安琪拉上线」「新增棋手-太乙」统一显示成「新增棋手安琪拉」：
   保留新增身份；「上线 / 登场」是叙述词，不进标题。查名单 / 挂技能 / 查立绘
   一律用 coreName 取本名 */
function newCharTitle(t) {
  const m = String(t || '').trim().match(/^((?:新增|新)?(?:棋手|英雄))[-－—:：]\s*(.+)$/);
  if (!m) return '';
  return (/棋手/.test(m[1]) ? '新增棋手' : '新增英雄')
    + m[2].replace(/(?:正?式?上线|登场)$/, '').trim();
}
/* 未加粗的短名要当标题，必须同时满足三段证据（逐段判断，不再只看整篇开关）：
   1) 下一行不是名单里的名字 —— 否则本行只是引导语，名字在下一行
      （「修改了部分天赋的投放回合」+「穹顶之下」）；
   2) 本行不像叙述句 —— 带「了 / 着 / 过」的是陈述句，不是标题；
   3) 本行不是档位 / 属性标签（10级：/ 攻击力：/ 法力值：），它们属于上一条英雄卡 */
function lineTitleEvidence(lines, i) {
  const t = String(lines[i].text || '').trim();
  const nx = i + 1 < lines.length ? String(lines[i + 1].text || '').trim() : '';
  if (nx && (lexLookup(nx) || specialLookup(nx))) return false;
  if (/[了着过]/.test(t)) return false;
  if (TIER_LABEL_RE.test(t.replace(/[：:]\s*$/, ''))) return false;
  return true;
}
/* 一行一段（flat）的公告默认把后面的行并进上一条正文，避免每行都成一张无标题卡。
   但「名字行」本身必须另起一条，否则整章塌成一张长卡（18839641 安琪拉）。
   只放行两种逐段强证据，不做整篇开关：
   1) 这一行是名单 / 特殊库里的名字（棋手、技能、天赋、效果牌、装备…）；
   2) 「【短名】」或「“短名”模块」形态，且下一行就紧接「调整前 / 调整后」（结构化证据，
      名单里还没有的新模块也能认出来）。 */
function flatNameStart(lines, i) {
  const t = String(lines[i].text || '').trim();
  if (!t) return false;
  if (STRUCT_LABEL_RE.test(t) || TIER_LABEL_RE.test(t) || NOT_NAME_RE.test(t)) return false;
  if (lexLookup(t) || specialLookup(t)) return true;
  const nx = i + 1 < lines.length ? String(lines[i + 1].text || '').trim() : '';
  const pair = /^(调整|觉醒|改动|修改)[前后]\s*[：:]/.test(nx);
  const bracketed = /^【[^】]{1,10}】$/.test(t) && !/^【[0-9]+阶】/.test(t);
  const quoted = /^[“"][^”"]{1,10}[”"](?:模块|强化|天赋|技能|秘技|专属)?$/.test(t);
  return pair && (bracketed || quoted);
}
/* 分组级「原文照抄」：钻石狂潮原文自带「调整前 / 调整后」、字多且常整段重写，
   整组按局外原文照抄（不压缩、不压箭头、不标金、不补新增前缀）。只看分组名，
   不看公告号 / 日期。解析端两条路都要认：行内词条（makeItems）和
   「调整前 / 调整后 单独成段」（提炼_公告.js 的 flushAdj） */
function plainGroupName(name) {
  return /钻石狂潮/.test(String(name || ''));
}
/* 「问题修复」按行拆条的判定：分组名含「修复」最准，官方还写过「优化与问题修复」
   「修复内容」「问题修正」，所以连同「修正」一起认。不做正文形态推断——
   「玩法内容」这类局外分组里也是修复句，按形态拆会把整段照抄变成一行一张卡 */
function isFixList(grpName) {
  return /修复|修正/.test(String(grpName || ''));
}
function makeItems(lines, grpName, allowSkill, flat, newScope, guessNames, verbatim, state, scopeState) {
  if (plainGroupName(grpName)) verbatim = 'plain';
  /* 「问题修复」原文每一行就是一条，逐条拆开，不能拼成一段。
     分组名只认「修复 / 修正」二字（官方还写过「优化与问题修复」「修复内容」） */
  if (isFixList(grpName)) {
    const out = [];
    lines.forEach(l => {
      const t = l.text.trim();
      if (!t) return;
      /* 整行加粗的短标题（「钻石狂潮」）是这一组的小标题，
         不能当成一条修复内容单独占一张无标题卡 */
      if (l.bold && l.bold === t && t.length <= 14 && !/[。！？；：，、]$/.test(t)) {
        out.push({ t, d: '', sub: true });
        return;
      }
      if (!out.length || FIX_VERB_RE.test(t)) out.push({ t: '', d: t, src: l.raw || t });
      else {
        /* 上一行已经是一句完整的话（以句号结尾）而这一行也独立成句时补分号，
           避免两条修复粘成一句；真正的 <br> 续行（两侧都无句末标点）仍然直接拼 */
        const prevD = out[out.length - 1].d;
        const cont = /^[的着了过并且或与及和、，,）)】」…—]/.test(t) || /[（(【「]$/.test(prevD);
        const sep = (!cont && !/[。！？；;]$/.test(prevD) && /[。！？；;]$/.test(t)) ? '；' : '';
        out[out.length - 1].d = prevD + sep + t;
        addSrc(out[out.length - 1], l.raw || t);
      }
    });
    return out;
  }
  const items = [];
  /* 棋手分组里最近一个「角色 · 天赋」的角色名：同一角色的第二个天赋原文常常
     只写天赋名（马可「重点照顾」），出图时要靠角色名复用同一张立绘。
     平铺公告会把「调整前 / 调整后」切成分块逐块解析，角色名必须跨块记住 */
  let chessRole = (state && state.role) || '';
  let i = 0;
  let forcedStart = false;   /* 三级标签之后的一行必须另起条目，不能并入标签 */
  /* 「新增天赋」段一行一条：上一行以句号收尾、本行是「名称：说明」时另起一条，
     否则三条新增天赋会被并成一张无标题卡 */
  const startAt = i => isStartLine(lines, i)
    || (newScope && i > 0 && /[。！？；]$/.test(lines[i - 1].text.trim())
      /* 「调整后：…」也长得像「名称：说明」，但它只是上一条的对照段，
         认成条目名会让整条「调整后」内容脱离上一条、调整前那半句也压不成箭头 */
      && !NOT_NAME_RE.test(lines[i].text.trim())
      && NEW_ITEM_LINE_RE.test(lines[i].text.trim()));
  /* 棋手标题下面直接写「技能：日积月累」「秘技：超级扭蛋机」「专属：作弊扭蛋」：
     这些行必须另起一条技能。上一行是加粗棋手名时 isStartLine 恒为 false，
     只靠 startAt 永远拆不出来 */
  const skillStart = i => allowSkill
    && /^(技能|秘技|专属)[：:]\s*\S/.test(String(lines[i].text).trim());
  while (i < lines.length) {
    /* 一行一个 <p> 的公告：编号行属于上一条的正文，不能新起条目。
       「技能：/秘技：/专属：+名字」除外：它们是棋手标题下的技能条目，
       要留给下面的 skillStart 另起一条（否则技能整段并进棋手卡，kids=0） */
    if (flat && items.length && !flatNameStart(lines, i)) {
      const cur = items[items.length - 1];
      if (!cur.sub && !skillStart(i) && (ATTR_HEAD_RE.test(lines[i].text)
        || /^[0-9]{1,2}[.、．](?![0-9])/.test(lines[i].text)
        /* 「专属」下面的特性小标题（落英汲取：枫之洪流：…）也属于上一条正文 */
        || /^[^：:]{1,10}[：:]$/.test(lines[i].text.trim())
        || (lines[i].bold && /^[^：:]{1,10}[：:]$/.test(lines[i].bold.trim())))) {
        (cur._extra = cur._extra || []).push(lines[i].text);
        i++;
        forcedStart = false;
        continue;
      }
    }
    /* 三级标签独占一条，后续条目单独解析 */
    const headTitle = numHeadTitle(lines[i].text);
    if (isSubLabel(lines, i) || headTitle) {
      /* 标题保留原文编号（用户 2026-12-02 确认编号要留着）；
         headTitle 只用来判断「这是不是编号标题」，不再拿它替换显示文本 */
      let t = lines[i].text.trim();
      /* 同一组里多个阵营/牌类都有「新增 / 调整」：带上父级名字，避免重名小节 */
      if (headTitle && scopeState && scopeState.scope) t = scopeState.scope + ' · ' + headTitle;
      /* 与分组同名的小标题不重复渲染 */
      if (t !== clean(grpName || '')) items.push({ t, d: '', sub: true });
      if (scopeState && /(?:阵营|效果牌)$/.test(t)) scopeState.scope = t;
      forcedStart = true;
      i++;
      continue;
    }
    if (!forcedStart && !startAt(i) && !skillStart(i) && !splitEffectLine(lines[i].text, grpName)
      && !(flat && flatNameStart(lines, i))) {
      if (!items.length) {
        items.push({ t: '', d: '', _lines: [lines[i].text], _srcLines: [lines[i].raw || lines[i].text] });
      } else {
        const cur = items[items.length - 1];
        /* 平铺公告的续行直接归到上一条正文，不做「无标题条目」拆分 */
        if (flat) {
          (cur._extra = cur._extra || []).push(lines[i].text);
          (cur._srcExtra = cur._srcExtra || []).push(lines[i].raw || lines[i].text);
        } else {
          cur._lines = cur._lines || [];
          cur._lines.push(lines[i].text);
          cur._srcLines = cur._srcLines || [];
          cur._srcLines.push(lines[i].raw || lines[i].text);
        }
      }
      i++;
      continue;
    }

    forcedStart = false;
    const first = lines[i];
    let name = '', rawName = '', fromColon = false, presetRest = null, nameNew = false, nameFromNext = false;
    const effLine = splitEffectLine(first.text, grpName);
    const cardTitle = cardTitleText(first.text);
    if (cardTitle) {
      /* S2 的整行标题：【1阶】妲己 保留阶数；烽火令【1阶】【2能量】【通用】
         只把牌名当标题，阶数/能量/阵营放正文第一行；旧名→新名 整行保留 */
      const tagM = cardTitle.match(/^([\u4e00-\u9fa5·]{2,10})((?:【[^】]{1,8}】)+)$/);
      if (tagM) {
        name = tagM[1];
        rawName = cardTitle;
        presetRest = tagM[2];
      } else {
        name = cardTitle;
        rawName = name;
      }
    } else if (CHANGE_LEAD_RE.test(first.text.trim())
      && first.text.trim().length <= 14 && !/[。！？；]$/.test(first.text.trim())
      && !/^\s*(?:调整前|调整后|改动前|改动后|改前|改后)\s*[：:]/.test(first.text)
      && i + 1 < lines.length
      && (lexLookup(lines[i + 1].text.trim()) || specialLookup(lines[i + 1].text.trim()))) {
      /* 说明句 + 下一行名字：「6级专属天赋现改为3选1 / 潮起潮落」。
         说明句当正文第一行，下一行当标题，避免拼成「说明 · 名字」 */
      name = lines[i + 1].text.trim();
      rawName = name;
      presetRest = first.text.trim();
      nameFromNext = true;
    } else if (newCharTitle(first.text.trim())) {
      /* 「新增棋手-太乙」「新棋手：武凤上线」：标题保留新增身份，本名留给
         查名单 / 挂技能时用 coreName 取 */
      name = newCharTitle(first.text.trim());
      rawName = first.text.trim();
    } else if (skillStart(i)) {
      /* 棋手标题下的「技能：日积月累」「秘技：超级扭蛋机」「专属：作弊扭蛋」：
         必须另起一条，才能收进棋手的 kids。标题保留原文前缀（技能：/秘技：/专属：），
         与安琪拉这类无父卡公告保持一致，不做特判 */
      name = first.text.trim();
      rawName = name;
    } else if (first.bold) {
      name = first.bold;
      rawName = name;
    } else if (newScope && NEW_ITEM_LINE_RE.test(first.text)) {
      /* 「新增天赋」段没有加粗名，条目名直接写在「名称：说明」的冒号前 */
      const m = first.text.match(/^([^：:，。；]{2,12})[：:]\s*(\S.*)$/);
      if (m) {
        name = m[1].trim();
        presetRest = m[2].trim();
        /* 「技能突破：亚瑟：获得…」：前缀天赋名之后紧跟角色名，一并作为标题 */
        if (TALENT_HEAD_RE.test(name)) {
          const m2 = presetRest.match(/^([^：:，。；]{1,10})[：:]\s*(\S.*)$/);
          if (m2) {
            name += '：' + m2[1].trim();
            presetRest = m2[2].trim();
          } else if (presetRest.length <= 8 && !/[，。；：]/.test(presetRest)) {
            /* 「技能突破：亚瑟」后面直接换行写说明：角色名并进标题，
               不能留在正文第一行（18916493 的「新增：技能突破 / 亚瑟」） */
            name += ' · ' + presetRest;
            presetRest = '';
          }
        }
        rawName = name;
      }
    } else if (/[：:]\s*$/.test(first.text)) {
      const t0 = first.text.replace(/[：:]\s*$/, '').trim();
      if (t0.length <= 12 && !/[。；]/.test(t0)) { name = t0; rawName = t0; fromColon = true; }
    } else if (effLine) {
      name = effLine.name;
      rawName = name;
      presetRest = effLine.rest;
    } else if (!flat && /（新增）$/.test(first.text.trim())) {
      /* 「处决标记（新增）」：原文用「（新增）」表示这是新条目，名字在括号前。
         名单里查得到就用名单写法（香香 · 处决标记），查不到也照名字出标题
         （新版本才加的技能，素材名单里还没有） */
      const mNew = first.text.trim().match(/^【?(.{2,12}?)】?（新增）$/);
      if (mNew && !/[。！？；，、：:]/.test(mNew[1])) {
        const lk2 = lexLookup(mNew[1]);
        name = lk2
          ? (lk2.kind === 'skill' && lk2.owner ? lk2.owner + ' · ' + lk2.name : lk2.name)
          : mNew[1].trim();
        rawName = mNew[0];
        nameNew = true;
      }
    } else if ((guessNames || lineTitleEvidence(lines, i)) && (SHORT_RE.test(first.text) || NAME_LINE_RE.test(first.text)) && !NOT_NAME_RE.test(first.text)) {
      /* 整篇没有加粗信息（纯文本粘贴）/ 整篇没有标题时照旧靠「短名」猜；
         有加粗的公告里默认不猜，但个别小标题本身没加粗（新增初始卡包 /
         新传说皮肤：武凤 璇玑紫微）要按逐段证据认标题，见 lineTitleEvidence */
      rawName = first.text;
      name = rawName;
      /* 左半截本身就是分类标签时照抄官方冒号：已知标签词（技能 / 天赋 / 觉醒…），
         以及以「皮肤」结尾的品类名（新传说皮肤：武凤 璇玑紫微）。
         只有「角色名：技能名」这类才改成间隔号 */
      const m0 = name.match(/^([^：:]{1,12})[：:]\s*(\S.{0,12})$/);
      if (m0) {
        const left = m0[1].trim(), right = m0[2].trim();
        name = (TALENT_HEAD_RE.test(left) || /皮肤$/.test(left)) ? left + '：' + right : left + ' · ' + right;
      }
    } else if (!flat && looksLikeEndingName(first.text) && i < lines.length - 1) {
      /* 没加粗的短名后面还跟着正文：这行是条目名，不是正文的第一句
         （「王中王匹配逻辑调整」+ 说明段落） */
      name = first.text.trim();
      rawName = name;
    } else if (!flat && lines.length > 1 && parenNoteName(first.text)) {
      /* 「逆天改命（沈梦溪）」：括号备注是名字的补充（天赋所属角色），整行就是条目名。
         本段只有这一行时不当标题，避免把正文字句整行吃掉 */
      name = first.text.trim();
      rawName = name;
    } else if ((!flat || flatNameStart(lines, i)) && (lexLookup(first.text) || specialLookup(first.text) || looksLikeItemName(first.text.trim()))) {
      /* 名字没加粗的条目：先查官方名单（蒙恬 / 亚连 / 镜 / 蒙犽 / 苍、丢盔弃甲），
         查不到再退回「短名」判断 */
      name = first.text.trim();
      rawName = name;
    }
    /* flat 公告里靠结构证据认出来的名字（【短名】/“短名”模块，名单里还没有）：
       前面的分支都不认它，整行直接当标题，避免出现无标题卡 */
    if (flat && !name && flatNameStart(lines, i)) {
      name = first.text.trim();
      rawName = name;
    }

    /* 「天赋调整：春风化雨」这类条目名重复了分组名，去掉前缀只留条目名 */
    const gp = clean(grpName || '');
    if (gp && name.indexOf(gp + '：') === 0) name = name.slice(gp.length + 1).trim();

    let rest = presetRest != null ? presetRest
      : ((name && !fromColon) ? first.text.replace(rawName || name, '').trim() : '');
    let skill = '', j = i + (nameFromNext ? 2 : 1);
    /* 只有棋手「角色 + 技能」才把下一行短名并入标题；
       英雄调整里紧跟的「基础技能 / 攻击力 / 10级」是属性档位，留在正文 */
    if (allowSkill && name && j < lines.length) {
      const nx = lines[j];
      /* 只有确认是棋手（名单里的 lords）或下一行本身在名单里，才把下一行并进标题；
         棋手名查不到时下一行是正文（「秘技任务-海的拥抱 / 现在第1回合进度为1」） */
      const ownerLk = lexLookup(name);
      /* 技能名自带中文引号（「“打扫战场”模块」）：引号和名单归一化时一样不算内容，
         判「短名」前先去掉，否则会被当成正文并进上一条，模块名就丢了 */
      const nxName = nx.text.replace(/[“”"「」『』‘’]/g, '');
      const nxSpecial = specialLookup(nx.text.trim());
      if (!nx.bold && (SHORT_RE.test(nxName) || !!nxSpecial) && !NOT_NAME_RE.test(nx.text) && !/[。！？；：:]$/.test(nx.text)
        && ((ownerLk && ownerLk.kind === 'lord') || !!lexLookup(nx.text.trim()) || !!nxSpecial)
        && !TIER_LABEL_RE.test(nx.text.trim())
        && !(flat && /[：:]/.test(nx.text))) {
        skill = nx.text;
        j++;
      }
    }

    const body = [];
    if (!name) body.push(first.text);
    else if (rest) body.push(rest);
    for (; j < lines.length; j++) {
      /* 「技能 / 初始法力值 / 10级」这类档位标签属于上一条：上一句已经收尾也
         不另起一张只有标签名的卡，交给正文按「标签：内容」排。
         效果牌组里另一张「牌名 说明」行也要另起一张，不能并进上一条正文 */
      if ((startAt(j) || skillStart(j) || !!splitEffectLine(lines[j].text, grpName)
        || (flat && flatNameStart(lines, j)))
        && !(!lines[j].bold && TIER_LABEL_RE.test(lines[j].text.trim()))) break;
      body.push(lines[j].text);
    }

    let full = name ? (skill ? name + ' · ' + skill : name) : '';
    /* 后一个天赋没有角色名时继承上一条的角色（马可 → 马可 · 重点照顾）；
       带「·」的是新角色，档位标签和三级标签不算天赋名 */
    if (allowSkill && name && !skill && chessRole && name !== chessRole
      && !/[·・]/.test(name) && !TIER_LABEL_RE.test(name) && !SUB_RE.test(name)
      && !NOT_NAME_RE.test(name)) {
      full = chessRole + ' · ' + name;
    }
    if (allowSkill && name && skill) chessRole = name;
    if (state) state.role = chessRole;
    /* 名册型容器：卡片正文从第一行起连续 ≥3 行都是「名字：说明」时，
       这张卡其实是「小标题 + 一长串条目」（新增建木装备 11 件、段位奖励提升 5 档…）。
       拆成一张标签卡（保留小标题）+ 每行一张子卡；正文先有叙述句的不算名册，保持原样。
       子卡标题只写名字，不加「新增：」（父标签已经说明是新增） */
    if (name && !skill && body.length >= 3 && rosterChild(body[0]) && rosterChild(body[1])) {
      let k = 0;
      while (k < body.length && rosterChild(body[k])) k++;
      /* 正文必须整段都是名册行：后面还挂着「6.取消了…」这类说明时不拆，
         免得把收尾说明粘到最后一条名下（宁可整段不拆，也不张冠李戴） */
      if (k >= 3 && k === body.length) {
        items.push({ t: String(full).replace(/\s*·\s*/g, ' · '), d: '', sub: true, src: rawName || name, _roster: true });
        for (const line of body) {
          const kid = rosterChild(line);
          items.push({
            t: kid.name,
            d: buildDesc([kid.rest], verbatim),
            src: line,
            _raw: [line],
            _noNewMark: true,
          });
        }
        i = j;
        continue;
      }
    }
    /* 记住这一条是不是英雄条目（加粗，或名字命中英雄名单），
       后面单独的「10级 / 攻击力」要挂回这个英雄。
       档位标签（「10级技能」这种）加粗也不能算英雄，否则它自己会变成英雄条目，
       后面的档位就挂不回真正的英雄了 */
    const tierHeroName = TIER_TITLE_RE.test(String(name)) ? String(name).replace(/^【[0-9]+阶】/, '').trim() : '';
    const nk = name ? lexLookup(tierHeroName || name) : null;
    const desc = buildDesc(body, verbatim);
    /* 行首编号会被 buildDesc 去掉：记下原编号，后面的编号续段靠它并回上一条 */
    const numM = String(first.text).match(/^([0-9]{1,2})[.、．](?![0-9])/);
    /* 阵营 / 效果牌分类作为父级，供后面的编号小节带上名字 */
    if (scopeState && /(?:阵营|效果牌)$/.test(String(full).trim())) scopeState.scope = String(full).trim();
    /* 「天赋名 · 英雄名」这种卡（永不失约 · 百里守约）后面跟着的「10级 / 攻击力」
       也属于它，按英雄卡处理，否则档位会被拆成一张标题为「10级」的独立卡 */
    const dotTail = String(full).split(/·|・/).pop().trim();
    const dotLk = dotTail && dotTail !== String(full) ? lexLookup(dotTail) : null;
    items.push({
      t: full.replace(/\s*·\s*/g, ' · '),
      d: nameNew && verbatim !== 'plain' ? wrapNewBody(desc) : desc,
      /* 这一条吃掉的原文行，出图页右侧「原文」栏直接显示这些句子。
         raw = 归一化之前的原话（「改动前」不会被改成「调整前」） */
      src: lines.slice(i, j).map(l => l.raw || l.text).join('\n'),
      _hero: (!!first.bold || !!tierHeroName || (!!nk && nk.kind === 'hero')
        || (!!dotLk && dotLk.kind === 'hero')) && !TIER_LABEL_RE.test(full.trim()),
      /* 原文以冒号收尾（「…做如下调整：」），说明后面还有续段 */
      _cont: /[：:]\s*$/.test((body[body.length - 1] || '').trim()),
      /* 正文原始行：「调整后」单独成段时并回上一条重新压箭头要用 */
      _raw: body,
      _num: numM ? Number(numM[1]) : 0
    });
    i = j;
  }
  return items.map(it => {
    if (!it.t && it._lines) {
      it._cont = /[：:]\s*$/.test(String(it._lines[it._lines.length - 1] || '').trim());
      it.d = buildDesc(it._lines, verbatim);
      it.src = (it._srcLines || it._lines).join('\n');
    }
    /* 平铺公告攒下来的正文：一行一行保留，编号和技能行不要挤成一句 */
    if (it._extra && it._extra.length) {
      const add = it._extra
        .map(l => /[：:]$/.test(String(l).trim()) ? String(l).trim() : buildDesc([l], verbatim))
        .filter(Boolean).join('\n');
      it.d = it.d ? String(it.d).replace(/\s+$/, '') + '\n' + add : add;
      addSrc(it, (it._srcExtra || it._extra).join('\n'));
    }
    delete it._lines;
    delete it._srcLines;
    delete it._extra;
    delete it._srcExtra;
    return it;
  });
}

/* 第一章（名字里带「核心玩法」，写成「更新」或「调整」都算）用全原文：
   只压成「旧 → 新」，不删减改写。整段插入/调序压不动时，交回压缩算法按句对齐 */
const RAW_SEC_RE = /核心玩法/;

/* 二级标题其实是条目名（棋手 / 英雄 / 天赋 / 技能）时，把它并进这一组的第一条：
   「闹闹」+「朋友多多」→「闹闹 · 朋友多多」；组里没有独立名字时直接当标题
   （「安琪拉」+ 说明段落 →「安琪拉」）。技能名带上所属棋手（香香 · 战术·借势） */
function foldNameGroups(sections) {
  sections.forEach(sec => {
    (sec.groups || []).forEach(g => {
      const nm = g._nameItem;
      if (!nm) return;
      delete g._nameItem;
      delete g._nameItemKind;
      const lk = lexLookup(nm);
      const head = newCharTitle(nm)
        || (lk && lk.kind === 'skill' && lk.owner ? lk.owner + ' · ' + nm : nm);
      const first = g.items.find(it => !it.sub && (it.t || it.d));
      if (!first) return;
      if (!first.t) first.t = head;
      else if (first.t !== head) first.t = head + ' · ' + first.t;
    });
  });
}

