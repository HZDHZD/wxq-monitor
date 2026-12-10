/* 本文件由 公告提炼.html 拆出，按函数名定位（行号会漂移） */
/* 英雄/棋手后面单独成段的属性行常带「调整」后缀（玄雍士兵攻击速度调整）：
   它仍然是这名角色的属性，要并回角色说明，不能另起子条目 */
const ATTR_ADJ_LABEL_RE = /^.{0,10}(?:攻击速度|攻击力|生命值|法力值|护盾|技能范围|冷却|消耗|物理防御|法术防御|伤害|等级)(?:调整|优化)$/;

function parseNotice(html) {
  const host = document.createElement('div');
  host.innerHTML = html;
  const sections = [];
  let sec = null, grp = null;
  /* 棋手分组内跨分块共用的角色名（平铺公告按「调整前/调整后」切块解析） */
  let grpState = { role: '', scope: '' };
  /* 当前章节是否全原文模式 */
  let secRaw = false;
  /* 「新增天赋」这类小标题管住后面连续的内容，直到出现「天赋调整」一类的标题。
     注意整组不一定是新增（「天赋新增及调整」里既有新增天赋也有调整天赋），
     所以没被小标题关掉的条目还要看内容：带调整前/调整后的不算新增 */
  let markNew = false;
  /* 当前分组里最近一条加粗条目（英雄/棋手），用于把「10级」「攻击力」这类补充行挂回去 */
  let lastHeroItem = null;
  /* 同一张卡里有两个以上的对照块（「↓ 调整后 ↓」）时，块与块之间必须留空行：
     出图端只认空行分块，没有空行就画不出三边框。
     只在两边都已经是对照块时才插空行，单块卡（腰缠万贯）和觉醒前/后这类同块并列保持原样 */
  const hasAdj = s => /↓\s*调整后\s*↓/.test(String(s || ''));
  /* 多块卡的块首标签（主动：/ 10级：/ 被动技能：）单独成行，
     免得三边框的上横被后面一长句拉满 */
  const splitHeadLabel = s => {
    const str = String(s == null ? '' : s);
    const i = str.indexOf('：');
    if (i < 1 || i > 6) return str;
    const lab = str.slice(0, i);
    if (/[，。；、！？\n]/.test(lab)) return str;
    if (str.slice(i + 1).startsWith('\n')) return str;
    return lab + '：\n' + str.slice(i + 1).replace(/^[ \t\u3000]+/, '');
  };
  const joinCard = (a, b) => {
    const add = String(b == null ? '' : b);
    if (!a) return add;
    const prev = String(a).replace(/\s+$/, '');
    if (hasAdj(prev) && hasAdj(add))
      return splitHeadLabel(prev) + '\n\n' + splitHeadLabel(add);
    return prev + '\n' + add;
  };
  /* 一行一个 <p>、全文没有 <br> 的公告（18863590）：逐 P 解析会把每行都当成新条目，
     先把同一分组内连续的行攒成一块，再统一判断标题和正文 */
  const flat = !host.querySelector('br') && host.querySelectorAll('p').length >= 3;
  /* 原文用 <h2> 分层时，分组标题在 h2 里，段首整行加粗就是条目；
     没有 h2 的公告才靠段首加粗当分组标题 */
  const hasH2 = !!host.querySelector('h2');
  /* 原文没有任何加粗信息（纯文本粘贴），或整篇没有标题标签（加粗只用来标分类、
     条目名本身没加粗）时，才允许按短名猜标题 */
  const guessNames = (flat && !host.querySelector('strong, b')) || !host.querySelector('h1, h2, h3');
  /* 整篇既没有标题标签、也没有任何加粗（维护类短公告，如 18850153 / 18838517）：
     段落会走到「还没有章节」那一步被整篇丢掉，这里改成按纯文本兜底。
     只在这种整篇无标题无加粗的情况下生效，其它公告的解析路径不受影响 */
  const bare = !host.querySelector('h1, h2, h3') && !host.querySelector('strong, b');
  /* 纯文本兜底要跳过的固定套话：问候、更新时间 / 范围 / 方式、结尾致谢、引导句 */
  /* 官方接口一般写【更新时间】，手工粘贴纯文本时常写成「更新时间：」；
     括号做成可选，只按行首匹配，避免误伤正文中段提到这些词的行 */
  const BARE_SKIP_RE = /^(亲爱的玩家|我们计划|我们已于|【?\s*(?:更新时间|更新范围|更新方式|更新内容|维护时间)\s*】?\s*[：:]?|此次为|感谢|以下为本次更新内容[：:]?$)/;
  /* 整篇没有章节标题（10.20 体验服这类只写「棋手调整 / 英雄调整」分组）：
     全文就是第一章，长句也要走全原文 / 就地精简 */
  const onlyChapter = !host.querySelector('h1');
  /* 章节全是局内调整（棋手调整 / 天赋调整 / 英雄调整 / 装备调整）：
     合并后会套成「一、核心玩法更新」，整篇就是第一章，各章都要压缩、标金，
     不能因为排在第二章以后就退回照抄原文（18915134） */
  const h1Names = Array.from(host.querySelectorAll('h1')).map(x => clean(x.textContent));
  const innerAll = h1Names.length > 1
    && !h1Names.some(n => /核心玩法/.test(n) || OUTER_SEC_RE.test(n))
    && h1Names.every(n => INNER_SEC_RE.test(n));
  /* 第一篇有名字的章节就是第一章（局内），沿用原来的全原文 / 精简逻辑；
     后面的章节都是局外，完全照抄原文：不配对调整前后、不压箭头、不标金 */
  let coreOpened = false;
  let flatBuf = [];
  /* 还没落到条目上的图片：原文开头的图、或分组刚开还没条目时的图，挂给下一条 */
  let pendingPics = [];

  /* 12.1 起官方把「天赋调整 / 英雄调整 / 装备调整 / 效果牌调整」也写成一级标题：
     局内板块不止第一章，章节名命中局内词表的同样要压缩、标金，不能退成照抄 */
  const innerSecName = nm => INNER_SEC_RE.test(nm) && !OUTER_SEC_RE.test(nm) && !/核心玩法/.test(nm);
  const openSec = name => {
    const nm = clean(name);
    const isFirst = !coreOpened;
    if (nm && !/^(未分类|其他|其它|正文)$/.test(nm)) coreOpened = true;
    secRaw = (isFirst || innerAll || innerSecName(nm)) ? (onlyChapter || RAW_SEC_RE.test(nm)) : 'plain';
    sec = { name, groups: [], raw: secRaw === 'plain' };
    sections.push(sec);
    grp = null;
    lastHeroItem = null;
  };
  const openGrp = name => {
    if (!sec) openSec('未分类');
    grp = { name: titleNorm(name), items: [] };
    sec.groups.push(grp);
    grpState = { role: '', scope: '' };
    lastHeroItem = null;
  };

  /* 「棋手 + 技能」两级标题的判定：章节名带「棋手」最准；整篇没有章节名时
     退回看分组名（「棋手调整」），否则技能名会被当成正文 */
  const chessScope = () => /棋手/.test((sec && sec.name) || '') || /棋手/.test((grp && grp.name) || '');

  const isNewScope = l => (l.bold || l.text.length <= 8) && NEW_SCOPE_RE.test(clean(l.text));
  const isEndScope = l => {
    const t = clean(l.text);
    return l.bold && t.length <= 14 && !/[。！？；：，、]$/.test(t) && END_SCOPE_RE.test(t);
  };

  /* 原文常把「调整前 / 调整后」拆成两个段落，先攒齐整组，再交给 buildDesc 配对 */
  let adjLines = null;
  /* 与 adjLines 一一对应的原话（归一化之前），只给「原文」栏用 */
  let adjSrc = null;
  /* 标题段里就地切开时（「毒奶 / 降低…伤害。 / 调整前：…」），后面的数值
     属于刚生成的这条标题，不能另起一张无标题卡 */
  let adjOwner = false;
  const flushAdj = () => {
    if (!adjLines || !adjLines.length) { adjLines = null; adjSrc = null; adjOwner = false; return; }
    const blk = adjLines;
    /* 钻石狂潮整组原文照抄：单独成段的「调整前 / 调整后」也要走 plain，
       不能沿用章节级的 secRaw（否则绕过组级规则，照样压箭头、标金） */
    const adjRaw = plainGroupName(grp && grp.name) ? 'plain' : secRaw;
    const d = buildDesc(blk, adjRaw);
    adjLines = null;
    const own = adjOwner;
    adjOwner = false;
    if (!grp || !d) { adjSrc = null; return; }
    const last = grp.items[grp.items.length - 1];
    const blkSrc = (adjSrc || blk).join('\n');
    adjSrc = null;
    /* 英雄卡后面的「卡牌效果调整」小节 + 调整前/后块：并回英雄卡，不单独留小节 */
    if (last && last.sub && lastHeroItem && grp.items[grp.items.length - 2] === lastHeroItem
      && /觉醒[前后][：:]/.test(blkSrc)) {
      lastHeroItem.d = (lastHeroItem.d ? String(lastHeroItem.d).replace(/\s+$/, '') + '\n' : '') + last.t + '\n' + d;
      addSrc(lastHeroItem, blkSrc);
      grp.items.pop();
      return;
    }
    if (last && last.t && !last.d && !last.sub) { last.d = d; addSrc(last, blkSrc); }
    /* 「调整后」单独成段、前一段是同一个条目的「调整前」：并回去重压箭头，
       否则两版会拆成两张卡，数值也压不成箭头（神机） */
    else if (last && last.t && !last.sub && last._raw && /^调整后/.test(blk[0])
      && last._raw.some(s => /^调整前/.test(s)) && !last._raw.some(s => /^调整后/.test(s))) {
      const raw = last._raw.concat(blk);
      last.d = buildDesc(raw, adjRaw) || d;
      last._raw = raw;
      last._cont = false;
      addSrc(last, blkSrc);
    }
    else if (own && last && last.t && !last.sub) {
      last.d = joinCard(last.d, d);
      addSrc(last, blkSrc);
    }
    /* 上一段以「…做如下调整：」收尾时，调整前/后就是它的续写，不能另起一张无标题卡 */
    else if (last && !last.sub && last._cont) {
      const base = (last.d || '').replace(/[。；;]\s*$/, '');
      /* 续写是多行块（按玩法/编号分行）时另起一行，用冒号引出；
         单句续写仍接在原句后面 */
      last.d = /\n/.test(d) ? base + (/[：:]$/.test(base) ? '\n' : '：\n') + d : base + '。' + d;
      last._cont = false;
      addSrc(last, blkSrc);
    }
    else grp.items.push(blkSrc ? { t: '', d, src: blkSrc } : { t: '', d });
  };

  /* 统一入库：补充行挂回所属英雄，并处理「新增：」作用域 */
  const pushItems = list => {
    list.forEach(it => {
      /* 二级标题是英雄名时，这一组的第一条就是这名英雄的卡：后面单独的
         「10级：/100级：/攻击力：」要挂回它 */
      const namedHero = grp._nameItemKind === 'hero' && !grp.items.length && !it.sub;
      const isHero = it._hero || namedHero;
      delete it._hero;
      if (isHero) {
        lastHeroItem = it;
      } else if (lastHeroItem && it.t && !it.sub && grp.items[grp.items.length - 1] === lastHeroItem) {
        const t = it.t.trim();
        /* S2：英雄卡的「卡牌效果」单独成段，并回上一张英雄卡，不单独成卡 */
        if (/^(?:新增：)?卡牌效果$/.test(t)) {
          const body = String(it.d || '').trim();
          const line = '卡牌效果' + (body ? '：\n' + body : '');
          lastHeroItem.d = lastHeroItem.d
            ? String(lastHeroItem.d).replace(/\s+$/, '') + '\n' + line
            : line;
          addSrc(lastHeroItem, it.src || line);
          return;
        }
        /* 「10级 / 攻击力 / 基础技能」这类档位补进上一条英雄的说明，不当标题。
           但「调整英雄受击回复法力值」这类动作开头的是独立条目，不能因为末尾
           含「法力值」就并入上一张英雄卡；「玄雍士兵攻击速度调整」这种属性名
           不是动作开头，仍按属性续行并回。 */
        if (t.length <= 20 && !ACTION_HEAD_RE.test(t) && !/[。！？；，、：:]/.test(t)
          && (TIER_LABEL_RE.test(t) || ATTR_ADJ_LABEL_RE.test(t))) {
          /* 按原文来：原文把标签和内容写在同一行才直接接，否则标签独占一行 */
          const body = String(it.d || '');
          const escT = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const inlineLab = new RegExp('(^|\\n)' + escT + '[：:][^\\n]').test(String(it.src || ''));
          const line = t + (body ? '：' + (inlineLab ? '' : '\n') + body : '');
          lastHeroItem.d = joinCard(lastHeroItem.d, line);
          addSrc(lastHeroItem, it.src || line);
          return;
        }
      }
      /* 英雄卡的「觉醒前/觉醒后」没有单独标签时，也并回上一张英雄卡；
         中间只剩一个「卡牌效果调整」小节时，把小节一起并回英雄 */
      if (!it.t && it.d && /^觉醒[前后][：:]/.test(String(it.d).trim())) {
        const prev = grp.items[grp.items.length - 1];
        let label = '';
        if (prev && prev.sub && prev !== lastHeroItem && grp.items[grp.items.length - 2] === lastHeroItem) {
          label = prev.t;
          grp.items.pop();
        }
        if (lastHeroItem && grp.items[grp.items.length - 1] === lastHeroItem) {
          const add = (label ? label + '\n' : '') + String(it.d).trim();
          lastHeroItem.d = (lastHeroItem.d ? String(lastHeroItem.d).replace(/\s+$/, '') + '\n' : '') + add;
          addSrc(lastHeroItem, it.src || add);
          return;
        }
      }
      /* 同一小节再来一段只有档位标签、没有标题的调整块（女娲第二个
         「技能调整 / 40级」）：并回最近一条已经写过这个标签的条目，
         中间可能隔着「500层神力效果」这种已经挂在这名英雄下的小节 */
      if (!it.t && it.d) {
        const lab = String(it.d).trim().split('\n')[0].trim();
        if (lab && lab.length <= 12 && !/[。！？；，、：:]/.test(lab)) {
          for (let k = grp.items.length - 1; k >= 0; k--) {
            const own = grp.items[k];
            if (own.sub || !own.t || !String(own.d || '').includes(lab)) continue;
            own.d = joinCard(own.d, String(it.d).trim());
            addSrc(own, it.src || String(it.d).trim());
            own._cont = false;
            return;
          }
        }
      }
      /* 「品阶调整 4→5」这类整段补充，属于上一张英雄卡，不单独成卡（18966664 李信） */
      if (!it.t && it.d && lastHeroItem && grp.items[grp.items.length - 1] === lastHeroItem
        && /^(品阶|品质|价格|星级|费用|等级)调整(?:\s|[：:]|$)/.test(String(it.d).trim())) {
        lastHeroItem.d = joinCard(lastHeroItem.d, String(it.d).trim());
        addSrc(lastHeroItem, it.src || String(it.d).trim());
        lastHeroItem._cont = false;
        return;
      }
      /* 英雄条目后面单独成段的档位 / 属性行并回这名英雄，不另起空标题卡：
         「10级：…」「10级技能：…」「机械仆从攻击速度：…」（18915134 的梦奇 / 米莱狄） */
      if (!it.t && it.d && lastHeroItem && grp.items[grp.items.length - 1] === lastHeroItem
        && /^([0-9]{1,3}级(?:技能|被动|普攻|主动|大招|奥义|效果|伤害)?|基础技能|被动技能|主动技能|技能|(?:卡牌效果|技能|天赋|基础技能|被动技能|主动技能|专属)(?:调整|强化|效果调整)|[^：:]{0,10}(攻击速度|攻击力|生命值|法力值|护盾|技能范围|冷却|消耗|能量|物理防御|法术防御|伤害)(?:调整|优化)?)(?:[：:]|\n|$)/.test(String(it.d).trim())) {
        lastHeroItem.d = joinCard(lastHeroItem.d, String(it.d).trim());
        addSrc(lastHeroItem, it.src || String(it.d).trim());
        lastHeroItem._cont = false;
        return;
      }
      /* 上一条只有标题、正文还在下一段：原文常把加粗标题单独放一段，
         中间还可能夹一个只有图片的空段，正文不能另起一张无标题卡。
         三级标签同样适用（「备战时间调整」+ 回合表、「技能调整」+ 对照），
         否则会拆成「空壳标签 + 无名卡」两张 */
      if (!it.t && it.d && grp.items.length) {
        const prev = grp.items[grp.items.length - 1];
        if (prev.t && !prev.d) {
          prev.d = String(it.d);
          prev._raw = prev._raw || [];
          prev._cont = !!it._cont;
          addSrc(prev, it.src || String(it.d));
          return;
        }
      }
      /* 「详细规则：/调整如下：」后面的编号列表常被原文拆成多个段落：
         编号续行（2.、3.）和冒号续行并回上一条，否则会散成一堆无标题卡片，
         而且上一条会以悬空的冒号结尾 */
      if (!it.t && it.d && grp.items.length) {
        const prev = grp.items[grp.items.length - 1];
        if (!prev.sub && prev.d) {
          /* buildDesc 会把行首编号去掉，续段的编号要看原始行（_num） */
          const num = it._num ? String(it._num) : (String(it.d).match(/^([0-9]+)[.、．]/) || [])[1];
          const prevHasNum = n => new RegExp('(^|[；;。：:\\s])' + (n - 1) + '[.、．]').test(prev.d);
          /* plain() 会把「…做如下调整：」补成句号，所以悬空冒号要看 _cont 标记 */
          const colonTail = !!prev._cont || /[：:]\s*$/.test(prev.d);
          if ((num && Number(num) > 1 && prevHasNum(Number(num))) || colonTail) {
            const add0 = String(it.d).replace(/^[；;。\s]+/, '');
            /* 编号被 buildDesc 去掉时补回原文编号，各条编号保持一致 */
            const add = num && !/^[0-9]{1,2}[.、．]/.test(add0) ? num + '.' + add0 : add0;
            /* 编号续行（2. / 3.）单独起一行，不能挂在上一句分号后面 */
            const sep = /^[0-9]{1,2}[.、．]/.test(add) && secRaw ? '\n' : '；';
            prev.d = colonTail
              ? String(prev.d).replace(/\s+$/, '') + add
              : String(prev.d).replace(/[。；;]\s*$/, '') + sep + add;
            addSrc(prev, it.src || add);
            /* 续段本身仍以冒号收尾时继续等待下一段 */
            prev._cont = /[：:]\s*$/.test(add);
            return;
          }
        }
      }
      if (!it.t && !it.d) return;
      /* 带「调整前 / 调整后」的条目是在改老内容，不是新增，标签再怎么写都不能当新增
         （正文此时已经压成箭头，所以要看原始行 _raw）。
         局外章节（secRaw = 'plain'）原来不加前缀，导致「新增天赋」整段看不出是新增
         （18915134 的帝临 / 勇冠三军 / 孙尚香），现在一律加：前缀只是标题标记，
         不影响正文照抄原文 */
      const rawAdj = Array.isArray(it._raw) ? it._raw.join('') : String(it.d || '');
      if (markNew && it.t && !it.sub && !it._noNewMark && !/^新增[：:]/.test(it.t)
        && !/调整前|调整后/.test(rawAdj)) {
        /* 前面已有「新增：」时，天赋名里的冒号改用间隔号，避免一行两个冒号 */
        it.t = '新增：' + it.t.replace(/^([^：:]{1,12})[：:]\s*(\S.{0,12})$/, '$1 · $2');
      }
      /* 之前攒下的图片挂到这一条上（原文开头的图、或分组刚开时的图） */
      const pre = [];
      if (pendingPics.length) { pre.push(...pendingPics); pendingPics = []; }
      if (grp._pics && grp._pics.length) { pre.push(...grp._pics); grp._pics = []; }
      if (pre.length) it.imgs = (it.imgs || []).concat(pre);
      grp.items.push(it);
    });
  };

  /* 图片没有文字，按原文顺序挂到它前面那条内容上；前面还没有条目时挂给下一条 */
  const attachPics = imgs => {
    const list = (imgs || []).filter(Boolean);
    if (!list.length) return;
    let last = null;
    if (grp && grp.items.length) {
      for (let k = grp.items.length - 1; k >= 0; k--) {
        /* 三级标签卡只是胶囊，图片挂在它前面的内容卡上 */
        if (!grp.items[k].sub) { last = grp.items[k]; break; }
      }
    }
    if (last) { last.imgs = (last.imgs || []).concat(list); return; }
    if (grp) { grp._pics = (grp._pics || []).concat(list); return; }
    pendingPics = pendingPics.concat(list);
  };

  /* 平铺公告：把攒下的连续行按「标题 + 正文」一次分条。
     「调整前 / 调整后」不单独切块：它们和「10级：…」这类档位行属于同一条正文，
     交给 buildDesc 统一配对，不能按行切碎（否则安琪拉/海诺的数值永远压不成箭头） */
  const flushFlat = () => {
    if (!flatBuf.length) return;
    const buf = flatBuf;
    flatBuf = [];
    if (!grp) return;
    pushItems(makeItems(buf, grp.name, chessScope(), true, markNew, guessNames, secRaw, grpState, grpState));
  };

  /* 正文偶尔整体包在 <div>/<section> 里：遇到容器继续向内遍历，
     否则整篇公告会被当成空内容 */
  const walk = node => Array.from(node.children).forEach(el => {
    const tag = el.tagName;
    if (/^(DIV|SECTION|ARTICLE|MAIN|BLOCKQUOTE)$/.test(tag)) { walk(el); return; }
    if (tag === 'H1') { flushFlat(); flushAdj(); markNew = false; openSec(clean(el.textContent)); return; }
    if (tag === 'H2' || tag === 'H3') {
      flushFlat();
      flushAdj();
      const nm = clean(el.textContent);
      markNew = NEW_SCOPE_RE.test(nm);
      /* 「天赋调整：春风化雨」：冒号前半截正好是当前分组名，说明它不是新分组，
         只是这个分组下的三级标签（18891351）。别新开一个同名分组 */
      const mColon = nm.match(/^(.{2,12})[：:](.+)$/);
      if (mColon && grp && grp.name && clean(mColon[1]) === clean(grp.name)) {
        grp.items.push({ t: mColon[2].trim(), d: '', sub: true });
        return;
      }
      /* 二级标题也可能本身就是条目名（18915134 的「闹闹」其实是棋手名、
         18891351 的「【战术·借势】」是香香的技能）：先开一个空名分组，
         解析完再把这些分组折回条目（foldNameGroups） */
      const lk = lexLookup(nm);
      if (lk) {
        openGrp('');
        grp._nameItem = nm;
        grp._nameItemKind = lk.kind;
      } else if (newCharTitle(nm)) {
        /* 「新棋手：安琪拉上线」：这类二级标题本身是新增角色的标题，
           不是分组名。开空名分组并记下标题，交给 foldNameGroups 折成父卡（18891845） */
        openGrp('');
        grp._nameItem = nm;
      } else {
        openGrp(nm);
      }
      return;
    }
    if (tag !== 'P') return;
    /* 这一段的图片单独收集，段落解析完再挂到它前面那条内容上 */
    const pPics = picsIn(el);
    (() => {
    let lines = linesOf(el, secRaw === 'plain');
    /* 整篇无标题无加粗的短公告：先去掉问候 / 更新时间 / 致谢这类套话，
       再去掉套话后这一篇就没有可解析内容时才继续走下面的兜底 */
    if (bare) {
      lines = lines.filter(l => !BARE_SKIP_RE.test(l.text.trim()));
      if (!lines.length) return;
    }
    /* 有的公告整篇没有 H1/H2/H3，分类标题只是段落首行的整行加粗
       （「棋手调整 / 天赋调整 / 英雄调整…」）。整行加粗、够短、没有句末标点、
       以「调整 / 更新 / 修复 / 说明」收尾的首行按分组标题处理 */
    const head = lines[0];
    /* 「拍卖优化」这类以「优化」收尾的标题：只在核心玩法章里、且下一段是
       1./2./3. 列表时才当分组；其它章的「夺宝优化」等仍是普通条目 */
    const nextEl = el.nextElementSibling;
    const optHead = /(优化|改动)$/.test(head ? head.text : '')
      && !!sec && /核心玩法/.test(sec.name)
      && !!nextEl && /^[1１][.、．]/.test(clean(nextEl.textContent || ''));
    /* 同一分组名又在段首重复出现（「天赋调整 / 技能突破：亚瑟 / 调整前…」）：
       这是分组标签，不是条目名；丢掉这一行并结束「新增」作用域，
       否则真正的条目名会被当成正文第一行，标题变成重复的分组名 */
    if (head && grp && clean(grp.name) === clean(head.text)
      && head.text.length <= 14 && !/[。！？；：，、]$/.test(head.text)) {
      markNew = false;
      lines = lines.slice(1);
      if (!lines.length) return;
    }
    /* 分类标题偶尔漏加粗（11.13 的「效果牌调整」）：整行就是一个分类名、
       后面还跟着内容时，同样按分组处理，否则这两条会被上一位英雄吞掉 */
    const CATEGORY_HEAD_RE = /^(棋手|英雄|天赋|卡牌效果|装备|效果牌|羁绊|技能|战斗|数值|机制|商店|经济|系统|功能|对局|玩法|活动|问题|平衡)(调整|更新|修复|优化)$/;
    /* 板块名本身不带调整/更新动词（「基础系统」「大厅布局」「战斗表现」）：
       整行就是模块标题、后面还跟着内容，同样按分组处理，否则会被上一组吞掉 */
    const MODULE_HEAD_RE = /(系统|功能|界面|布局|表现|体验|玩法)$/;
    const isCatName = t => CATEGORY_HEAD_RE.test(t) || MODULE_HEAD_RE.test(t);
    /* 角色小节标签（技能调整 / 卡牌效果调整 / 技能强化…）后面紧跟对照行
       （调整前 / 觉醒后）时，这一小段没有自己的名字，属于上一条角色卡，
       不能新开分组；后面跟的是名字时才是分类标题（天赋调整 / 卡牌效果调整 + 苍）。
       分组名不参与判断：英雄更新 / 英雄调整 / 无分组 都能认 */
    const SUB_OWNER_RE = /^(技能|卡牌效果|基础技能|被动技能|主动技能|技能效果|专属|秘技)(调整|强化|效果调整)$/;
    const CMP_LABEL_RE = /^(?:调整前|调整后|觉醒前|觉醒后)(?:[：:]|$)/;
    const prevHasCard = !!grp && grp.items.some(it => !it.sub);
    /* 小节标签后面跟的是正文（不是名字/档位）时，仍属于上一条角色卡：
       「技能调整」+「灵体额外增加200点…」不能新开分组（18966664 大司命） */
    const subOwnerBody = !!head && SUB_OWNER_RE.test(head.text.trim()) && lines.length >= 2
      && prevHasCard && !CMP_LABEL_RE.test(String(lines[1].text || '').trim())
      && !lexLookup(clean(lines[1].text)) && !specialLookup(clean(lines[1].text))
      && !/^[0-9]{1,3}级/.test(clean(lines[1].text))
      && clean(lines[1].text).length > 14;
    const subOwner = (!!head && SUB_OWNER_RE.test(head.text.trim()) && lines.length >= 2
      && CMP_LABEL_RE.test(String(lines[1].text || '').trim()) && prevHasCard) || subOwnerBody;
    /* 紧跟档位行（40级技能强化）的标签同样不是分组，交给现有流程并回上一条 */
    const tierOwner = !!head && SUB_OWNER_RE.test(head.text.trim()) && lines.length >= 2
      && /^[0-9]{1,3}级|^(?:基础技能|被动技能|主动技能|技能强化)$/.test(String(lines[1].text || '').trim())
      && prevHasCard;
    const plainCatHead = !!head && !head.bold && lines.length >= 2
      && isCatName(head.text.trim())
      && !(grp && clean(grp.name) === head.text.trim())
      && !subOwner && !tierOwner;
    const boldHead = !!head && head.bold && head.bold === head.text && head.text.length <= 14
      && !/[。！？；：，、]$/.test(head.text)
      /* 原文用 <h2> 分层时，段首加粗默认是条目（「招募功能」+ 同段正文）；
         但整行加粗且独占一段、后面另起列表的仍是分组标题（「拍卖优化」）。
         没有 h2 的旧公告照旧靠段首加粗分组 */
      && (!hasH2 || lines.length === 1)
      /* 整篇还没有章节（没有 h1）时，首行加粗短名就是分类标题：
         「活动优化」「王牌对决」「新手体验」这类不以调整/更新/修复收尾的
         也要开分组，否则这一段会被整段丢掉（18885635 / 18873181） */
      && (END_SCOPE_RE.test(head.text) || MODULE_HEAD_RE.test(head.text) || optHead || !sec
          /* 已知分组名（交易行 / 钻石狂潮 / 限时活动…）：加粗独占一段首行时就是分组标题，
             和「效果牌调整」同级，不能当成一张卡（11.24 钻石狂潮后面跟着整段效果牌） */
          || GROUP_WORDS.test(head.text.trim()))
      && !(grp && clean(grp.name) === head.text);
    if (subOwner) {
      /* 标签挂到当前组，后面几行交给 makeItems / pushItems 并回上一条卡 */
      flushFlat(); flushAdj();
      grp.items.push({ t: head.text.trim(), d: '', sub: true });
      lines = lines.slice(1);
    } else if (boldHead || plainCatHead) {
      flushFlat(); flushAdj();
      /* 「天赋调整：春风化雨」：冒号前半截正好是当前分组名，说明它只是这个
         分组下的三级标签，不能新开一个同名分组（18891351） */
      const mColon = head.text.match(/^(.{2,12})[：:](.+)$/);
      if (mColon && grp && grp.name && clean(mColon[1]) === clean(grp.name)) {
        grp.items.push({ t: mColon[2].trim(), d: '', sub: true });
        lines = lines.slice(1);
        if (!lines.length) return;
      } else if (!plainCatHead && grp && (!grp.items.length
        || (grp.items[grp.items.length - 1].sub && !grp.items[grp.items.length - 1]._roster)
        || SUB_LABEL_RE.test(head.text.trim()))) {
        /* 刚开的分组还没有条目、或紧挨着的上一条是三级标签：接着来的加粗
           小标题是它的下级，不能再开一个同级分组（18916493「英雄调整 →
           英雄技能调整 / 卡牌效果调整」）。只看紧邻的上一条，避免一个标签
           把后面所有普通条目都拖成下级 */
        grp.items.push({ t: head.raw || head.text, d: '', sub: true });
        lines = lines.slice(1);
        if (!lines.length) return;
      } else {
        /* 没有章节可挂时开一个空名章节：出图侧空章节名不画章节条 */
        if (!sec) openSec('');
        markNew = NEW_SCOPE_RE.test(head.text);
        openGrp(head.text);
        lines = lines.slice(1);
        if (!lines.length) return;
      }
    }
    if (!lines.length) return;
    /* 整篇无标题无加粗时没有章节可挂：开一个空名章节接住内容，
       否则这些段落会全部被丢掉（维护类短公告） */
    if (!sec) { if (!bare) return; openSec(''); }
    /* 章节下面还没有分组时开一个空名分组：不要拿章节名当分组名，
       否则「二、娱乐玩法更新」会出现章节、分组两条同名标题 */
    if (!grp) openGrp('');
    if (flat) { flatBuf.push(...lines); return; }

    /* 「调整前 / 调整后」段落先攒着，遇到下一个普通段落或新标题时再统一配对。
       局外章节原样照抄，不做配对 */
    if (secRaw !== 'plain' && /^调整[前后]/.test(lines[0].text)) {
      adjLines = (adjLines || []).concat(lines.map(l => l.text));
      adjSrc = (adjSrc || []).concat(lines.map(l => l.raw || l.text));
      return;
    }
    flushAdj();

    /* 标题段里夹着独立的「调整前」行（如「虞姬 / 调整前 / 觉醒前…」）：
       先把标题落成条目，后半段与下一段的「调整后」配对，避免拆成两张卡 */
    const markIdx = secRaw === 'plain' ? -1 : lines.findIndex((l, k) => k > 0 && /^调整[前后][：:]?$/.test(l.text));
    if (markIdx > 0) {
      pushItems(makeItems(lines.slice(0, markIdx), grp.name, chessScope(), false, markNew, guessNames, secRaw, undefined, grpState));
      adjLines = lines.slice(markIdx).map(l => l.text);
      adjSrc = lines.slice(markIdx).map(l => l.raw || l.text);
      adjOwner = true;
      return;
    }

    /* 段落首行的整行标题只决定作用域，不作为条目内容 */
    if (isNewScope(lines[0])) { markNew = true; lines = lines.slice(1); }
    else if (isEndScope(lines[0])) { markNew = false; }
    if (!lines.length) return;

    /* 局外：原文有时把「调整后 / 改动后 / 觉醒后」单独写成一个没有标题的段
       （神机：改动前在上一条里，改动后另起一段）。它仍是上一条的对照内容，
       原文照抄地接在上一条后面；拆成空标题卡会看不出一一对应。
       原文这一行常常不带冒号（「调整后」独占一行，18915134 的虞姬 / 大乔），
       所以行尾也要认 */
    const afterM = !lines[0].bold && lines[0].text.match(/^(调整|觉醒|改动)后(?:[：:]|$)/);
    if (secRaw === 'plain' && afterM && grp.items.length) {
      const last = grp.items[grp.items.length - 1];
      if (last && !last.table && new RegExp(afterM[1] + '前(?:[：:]|\\n|$)').test(String(last.d || ''))) {
        last.d = String(last.d).replace(/\s+$/, '') + '\n' +
          lines.map(l => String(l.text).trim()).filter(Boolean).join('\n');
        return;
      }
    }

    pushItems(makeItems(lines, grp.name, chessScope(), false, markNew, guessNames, secRaw, undefined, grpState));
    })();
    if (pPics.length) attachPics(pPics);
  });
  walk(host);

  flushFlat();
  flushAdj();

  /* 把「标题其实是条目名」的分组折回条目 */
  foldNameGroups(sections);

  return sections
    .map(s => ({
      name: s.name,
      /* 这一章是不是「原文照抄」（局外章）：导出端据此决定要不要自动合并，
         避免出现「章节合并了但正文没压缩 / 没标金」 */
      raw: !!s.raw,
      groups: s.groups
        .filter(g => g.items.length)
        .map(g => ({ name: g.name, items: g.items.map(it => { delete it._cont; delete it._raw; delete it._num; delete it._noNewMark; delete it._roster; return it; }) }))
    }))
    .filter(s => s.groups.length);
}

