/* 本文件由 公告提炼.html 拆出，按函数名定位（行号会漂移） */
function buildDescRaw(lines, verbatim) {
  if (!lines.length) return '';
  const preIdx = [];
  lines.forEach((l, i) => { if (/^调整前/.test(l)) preIdx.push(i); });

  /* 全原文模式没有调整前/后时，原样逐行照抄：少合并、少猜测，
     编号行和「模式：」这类小标题都保留自己的行。
     原文手写的箭头（「2.23秒→1.2秒」「0/40->10/40」）只统一成「 → 」，
     和压缩出来的箭头写法一致，不改任何文字 */
  if (verbatim && !preIdx.length) {
    return lines.map(s => String(s).trim())
      .filter(Boolean)
      .map(s => s.replace(/[；;]\s*$/, '').replace(/\s*(?:→|->)\s*/g, ' → '))
      /* 原文用「新增：…」说明整条都是新加的：和压缩模式一样标成新增色 */
      .map(s => {
        if (/^[^：:\n]{0,10}新增机制[：:]/.test(s))
          return '【新增】' + (s.replace(/[。！？]$/, '') + '。【/新增】');
        if (!/^新增[：:]\s*/.test(s)) return s;
        const body = s.replace(/^新增[：:]\s*/, '');
        if (!body) return '';
        return '【新增】' + body.replace(/[。！？]$/, '') + '（新增）【/新增】。';
      })
      .join('\n');
  }

  const plain = () => {
    const rawParts = lines.map(s => String(s).trim()).filter(Boolean);
    /* 原文逐行成句（行末带 。！？）的，保留句末标点，避免压缩后标点和原文不一致
       （蔷薇加码、王中王中王、竞猜池）；行末分号只是并列分隔，去掉后统一用「；」 */
    const parts = rawParts.map(s =>
      /[。！？]$/.test(s) ? s : s.replace(/[；;。]\s*$/, '')
    ).filter(Boolean);
    if (!parts.length) return '';
    let body;
    if (parts.length > 1) {
      /* 首行是「梦幻引擎」这类短标签时要用冒号引出说明；
         用分号会读成两个并列的动作（「梦幻引擎；刷新…」） */
      const head = parts[0];
      /* 编号行（「1.优化了部分称号的描述」）不是标签，用冒号会读成
         「1.优化…：2.参与…」这种断不开的长句 */
      const isLabel = head.length <= 12 &&
        !/^[0-9]+[.、．]/.test(head) &&
        !/^[（(][0-9一二三四五六七八九十]+[）)]/.test(head) &&
        !/[。！？；，、：:（）()【】「」《》→]/.test(head);
      /* 标签后每条都是完整句子：原文就是逐行列举，保留换行和句号，
         不要压成「；」连成一段（庄小鱼的三条改动）；编号行同样逐行保留。
         标签行本身不带句号，判断时只看标签之后的正文行 */
      const bodyLines = isLabel ? rawParts.slice(1) : rawParts;
      const sentenceLines = bodyLines.length >= 2 &&
        bodyLines.every(s => /[。！？]$/.test(s));
      if (sentenceLines) {
        const rows = bodyLines
          .map(s => s.replace(/^[0-9]{1,2}[.、．](?![0-9])\s*/, '').trim());
        body = isLabel ? head + '：' + rows.join('\n') : rows.join('\n');
      } else {
        body = isLabel
          ? head + '：' + parts[1] + (parts.length > 2 ? '；' + parts.slice(2).join('；') : '')
          : parts.join('；');
      }
    } else {
      body = parts[0];
    }
    body = body
      /* 原文常是「活动说明：」单独一行接「1.…」，拼接后会多出「：；」 */
      .replace(/[：:]\s*；/g, m => m.replace('；', ''))
      /* 原文里手写的箭头（「2.23秒→1.2秒」）补齐空格，与压缩生成的箭头保持一致 */
      .replace(/\s*→\s*/g, ' → ')
      .replace(/(?:。\s*){2,}/g, '。')
      .replace(/[；;]\s*。/g, '。')
      /* 编号句保留了句号，后面若还接着并列分句，分号会被读成同一句 */
      .replace(/([。！？])\s*；/g, '$1')
      .replace(/[：:]\s*$/, '')
      .replace(/[；;。]\s*$/, '');
    /* 原文用「新增：…」说明整条都是新加的：改成句末「（新增）」，
       和「原有效果且新增效果（新增）」的读法一致，也比句首冒号更显眼 */
    if (/^新增[：:]\s*/.test(body)) {
      body = body.replace(/^新增[：:]\s*/, '');
      return body ? '【新增】' + body + '（新增）【/新增】' + (/[。！？]$/.test(body) ? '' : '。') : '';
    }
    /* 「基础技能新增机制：…」整条都是新加的机制：整句标新增色。
       原文自己已经写了「新增机制」，不再补「（新增）」，避免同一句里出现两次「新增」 */
    if (/^[^：:\n]{0,10}新增机制[：:]/.test(body)) {
      const b2 = /[。！？]$/.test(body) ? body : body + '。';
      return '【新增】' + b2 + '【/新增】';
    }
    /* 以「）】【」结尾的句子同样是完整一句，必须补句号 */
    return body ? body + (/[。！？]$/.test(body) ? '' : '。') : '';
  };

  /* 一张卡里有多个对照块时，块首的档位/模式名要单独占一行，否则上一块的
     新文和这一块的旧文会连成一段（苍「10级：狼魂普攻…」、炮击模式）；
     同一组里逐句对齐又各自退回两段式时，整组重建成一次「旧文 / ↓ 调整后 ↓ / 新文」，
     不能把旧文夹在两个 ↓ 中间（腰缠万贯） */
  const fallbackCount = s => (String(s).match(/↓\s*调整后\s*↓/g) || []).length;
  const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rebuildGroup = (before, after, added, notes) => {
    /* dLayout 只给整段收尾补一个句号：多行时每行自己先补好，否则除最后一行外
       都会丢掉句末标点（腰缠万贯的四句旧文） */
    const para = list => list.map(stripAdjust).filter(Boolean)
      .map(s => /[。！？；]$/.test(s) ? s : s + '。').join('\n');
    const b = para(before), a = para(after);
    if (!b || !a) return '';
    return joinDescNotes(withNewGroup(dLayout(b, a), added), notes);
  };
  const headOwnLine = (text, label) => {
    const lab = String(label || '').replace(/[；;。\s]+$/, '').replace(/[：:]\s*$/, '');
    if (!lab || lab.length > 24 || /[。！？\n]/.test(lab)) return text;
    const m = new RegExp('^' + escRe(lab) + '[：:]').exec(text);
    if (!m || text[m[0].length] === '\n') return text;
    return lab + '：\n' + text.slice(m[0].length);
  };

  /* 同一段里有多档（如「基础技能 … 10级 …」）：每档单独一行 */
  if (preIdx.length > 1) {
    const cuts = [0];
    preIdx.slice(1).forEach(bi => {
      /* 「调整后」紧挨着下一档的「调整前」时，切点必须在它后面，否则上一档丢调整后；
         只有中间隔了档位标签（如「10级」）才把标签留给下一档 */
      /* 一档到「调整后」行结束：「调整后」之后、下一档「调整前」之前的行
         （「第一次：」、模块更名这类标题）统一归下一档，不能粘到上一档句尾 */
      let lastA = -1;
      for (let k = bi - 1; k >= 0; k--) if (/^调整后/.test(String(lines[k] || ''))) { lastA = k; break; }
      const cut = lastA >= 0 ? Math.min(bi, lastA + 1) : bi;
      if (cut > cuts[cuts.length - 1]) cuts.push(cut);
    });
    cuts.push(lines.length);
    const segs = [];
    for (let k = 0; k < cuts.length - 1; k++) {
      const seg = lines.slice(cuts[k], cuts[k + 1]);
      const bi = seg.findIndex(s => /^调整前/.test(s));
      if (bi < 0) continue;
      const ai = seg.findIndex((s, i) => i > bi && /^调整后/.test(s));
      /* 只有调整前、没有调整后：保留原文，不能整档丢掉 */
      if (ai < 0) {
        const head = seg.slice(0, bi).map(s => s.replace(/[；;。\s]+$/, '')).filter(Boolean)
          .join('；').replace(/[：:]$/, '');
        const body = seg.slice(bi).map(s => stripAdjust(s.replace(/[；;。]\s*$/, ''))).filter(Boolean).join('；');
        if (body) segs.push({ text: head ? head + '：' + body + '。' : body + '。', label: '' });
        continue;
      }
      const sb = seg.slice(bi, ai), sp = splitDescNote(seg.slice(ai));
      const ng = splitNewGroup(sp.body);
      const sentenceLines = isSentenceLines(rawSideLines(sb), rawSideLines(ng.body));
      const main = verbatim
        ? arrowVerbatim(seg.slice(0, bi), sb, ng.body)
        : (composeLabeled(
          seg.slice(0, bi),
          sb.map(stripAdjust).filter(Boolean),
          ng.body.map(stripAdjust).filter(Boolean)
        ) || composeLinePairs(
          seg.slice(0, bi),
          sb.map(stripAdjust).filter(Boolean),
          ng.body.map(stripAdjust).filter(Boolean)
        ) || composeDesc(
          seg.slice(0, bi),
          sb.map(stripAdjust).filter(Boolean),
          ng.body.map(stripAdjust).filter(Boolean),
          { sentenceLines }
        ));
      let text = joinDescNotes(withNewGroup(main, ng.added), sp.notes);
      /* 这一档自己就退回了两段式（两句各退一次）：整档重建成一次对照 */
      if (fallbackCount(text) >= 2) text = rebuildGroup(sb, ng.body, ng.added, sp.notes) || text;
      segs.push({
        text,
        label: seg.slice(0, bi).map(s => String(s).trim()).filter(Boolean).join('；'),
      });
    }
    if (segs.length) {
      /* 整卡有多个对照块时才把块首标签另起一行；单块卡保持原样 */
      const multi = segs.reduce((n, x) => n + fallbackCount(x.text), 0) >= 2;
      return segs.map(x => multi ? headOwnLine(x.text, x.label) : x.text).join(multi ? '\n\n' : '\n');
    }
  }

  if (!preIdx.length) return plain();
  const bi = preIdx[0];
  const ai = lines.findIndex((s, i) => i > bi && /^调整后/.test(s));
  if (ai < 0) return plain();
  const sb = lines.slice(bi, ai), sp = splitDescNote(lines.slice(ai));
  const ng = splitNewGroup(sp.body);
  const sentenceLines = isSentenceLines(rawSideLines(sb), rawSideLines(ng.body));
  const main = verbatim
    ? arrowVerbatim(lines.slice(0, bi), sb, ng.body)
    : (composeLabeled(lines.slice(0, bi), sb.map(stripAdjust).filter(Boolean), ng.body.map(stripAdjust).filter(Boolean)) ||
      composeLinePairs(lines.slice(0, bi), sb.map(stripAdjust).filter(Boolean), ng.body.map(stripAdjust).filter(Boolean)) ||
      composeDesc(lines.slice(0, bi), sb.map(stripAdjust).filter(Boolean), ng.body.map(stripAdjust).filter(Boolean), { sentenceLines }));
  let out = joinDescNotes(withNewGroup(main, ng.added), sp.notes);
  /* 同一组里逐句对齐后冒出两个以上的 ↓：旧文夹在中间读不出哪句是新版，
     整组重建成一次「旧文 / ↓ 调整后 ↓ / 新文」 */
  if (fallbackCount(out) >= 2) out = rebuildGroup(sb, ng.body, ng.added, sp.notes) || out;
  return out;
}

/* 调整后内容后面还挂着一条独立说明（盘古「优化了1500层神力效果的描述…」）：
   它不是调整后的数值，另起一行，别用「；」并进同一条箭头 */
const DESC_NOTE_RE = /^(优化|修复|说明|注明|调整了|新增了|补充|统一|修正|(?:部分|其他|相关|以上|此外|同时|另外)[^。！？]{0,12}(?:调整|优化|修复|说明|修正|统一|更新))/;
function splitDescNote(list) {
  let n = 0;
  while (list.length - n > 1 && DESC_NOTE_RE.test(String(list[list.length - 1 - n]).trim())) n++;
  return n ? { body: list.slice(0, list.length - n), notes: list.slice(list.length - n) } : { body: list, notes: [] };
}
function joinDescNotes(main, notes) {
  if (!notes.length) return main;
  return [main].concat(notes.map(s => String(s).trim())).filter(Boolean).join('\n');
}

/* 「调整后」里原文自己写着「新增…」（新增潮声和鸣、海的馈赠）：这几行不是对
   调整前的替换，是另外加的机制，和调整前拼箭头会跨句、套括号。
   从这一行往后收，遇到现有识别器认得出的标签就停——认得出来说明是已有内容
   （技能名 / 档位标签 / 三级标签），不是这次新加的；认不出的新名字继续留在组里 */
function splitNewGroup(list) {
  const i = list.findIndex(s => /^新增/.test(String(s).trim()));
  if (i < 0) return { body: list, added: [] };
  let j = i + 1;
  for (; j < list.length; j++) {
    const t = String(list[j]).trim();
    const lead = t.split(/[：:]/)[0].trim();
    if (TIER_LABEL_RE.test(t) || SUB_RE.test(t)
      || (lexLookup(lead) || {}).kind === 'skill') break;
  }
  return { body: list.slice(0, i).concat(list.slice(j)), added: list.slice(i, j) };
}
/* 新增组单独成段；整组标新增色，出图端按区间上色 */
function withNewGroup(main, added) {
  if (!added.length) return main;
  const rows = added.map(s => String(s).trim()).filter(Boolean)
    .map(s => /[。！？]$/.test(s) ? s : s + '。');
  if (!rows.length) return main;
  return (main ? main.replace(/\s+$/, '') + '\n' : '') + '【新增】' + rows.join('\n') + '【/新增】';
}

/* 原文用「1./2./3.」分条：编号不是内容，去掉后每条单独一行。
   数字后面必须不是数字，避免把「1.5倍」「2.23秒」当成编号 */
function splitNumberedRules(s) {
  const re = /(^|[；;。：:\n])\s*([0-9]{1,2})[.、．](?![0-9])\s*/g;
  if ((String(s).match(re) || []).length < 2) return s;
  /* 编号前的标点是上一条的句末标点，换行时原样保留；
     原文逐条列举用「；」收尾的，拆行后每条都要带着分号，否则读起来像被截断。
     编号前原本有空行的（一张卡里多组对照之间的块边界）保留一个空行，
     不能和编号一起去掉，否则上一组的新文和下一组的旧文会连成一段 */
  const br = m => (m.match(/\n/g) || []).length >= 2 ? '\n\n' : '\n';
  return String(s).replace(re, (m, sep) => {
    if (sep === '\n') return br(m);
    if (/[；;。]/.test(sep)) return sep + br(m);
    /* 冒号后原本就换行的（「内容迭代：」+ 编号列表）保持换行，不能把编号列表粘回标题行 */
    return sep + (/\n/.test(m) ? br(m) : '');
  });
}

/* 活动类长段落里「入口 / 时间 / 兑换 / 说明 / 注」各自成行，避免一长串分号读不清 */
function splitActivityLines(s) {
  return String(s).replace(
    /[；;]\s*(?=(?:活动入口|祈愿时间|兑换时间|兑换说明|活动时间|活动说明|注)[：:])/g,
    '\n'
  );
}

/* ———【改】标记：只标「真正变化」的数值 ———
   判断依据是「调整前/调整后」两侧原文的数值对比，不靠出图端猜：
   · 两侧都出现过的同一数值 = 没变（暴君「100%暴击率」、安琪拉「每0.1秒」）；
   · 只在一侧出现的 = 变了，被删掉的也算（「2/3/4/5 → 2/3/4」里的 5）；
   · 用「/」「、」串起来的数组整串标，两侧都标（「2/3/4/5 → 2/3/4」全标）；
   · 【新增】区间里的数字是新加的，不标。 */
const VAL_OPEN = '【改】';
const VAL_CLOSE = '【/改】';
const VAL_NUM_SRC = '[0-9]+(?:\\.[0-9]+)?%?';
/* 「1~2阶」这种波浪号区间也当成一个整体：拆成 1 和 2 两个值会让右侧原文里的
   「1~2阶英雄」撞上左侧要标的 2，把真变化判成没变（限制性进化「获得2 → 3张」） */
const VAL_ARR_SRC = VAL_NUM_SRC + '(?:[\\/、~～]' + VAL_NUM_SRC + ')+';
/* 数字带上紧跟的量词/单位一起比较：「2张 → 3张」能对上，「10级」这种档位标签
   两侧写法一致也不会被误伤（只比数字本身时，右侧别处的 2 会把左侧的「2张」当成没变）。
   紧跟着「+」的记成「100+」：复合值「100+150%」里的 100 和另一侧的「100点」是同一个值 */
const VAL_UNIT = '张枚名点级阶秒个件次位只层星辰费倍元钻米格波';
const valKey = (tok, next) => tok + (next === '+' || next === '＋' ? '+'
  : (next && VAL_UNIT.indexOf(next) >= 0 ? next : ''));
/* 两侧比一个数：单位写法不同但值没变的不算变化（「100点」↔ 复合值里的「100+」）。
   只给「自己带量词」或「自己是复合值」的开口子，光秃秃的「2」不和「2阶」认亲，
   「100%」也不和「100+」认亲（百分比和固定值是两回事） */
function numHit(set, key, isComp) {
  if (set.has(key)) return true;
  const bare = (key.match(/^[0-9]+(?:\.[0-9]+)?/) || [key])[0];
  if (isComp) {
    for (const k of set) {
      const tail = k.slice(bare.length);
      if (k !== bare && k.slice(0, bare.length) === bare && tail.length === 1
        && VAL_UNIT.indexOf(tail) >= 0) return true;
    }
    return false;
  }
  const tail = key.slice(bare.length);
  return tail.length === 1 && VAL_UNIT.indexOf(tail) >= 0 && set.has(bare + '+');
}
function descNums(s) {
  const out = new Set();
  /* 数组已由 descArrs 单独判定，先挖掉，避免数组里的成员干扰单个数字的比较 */
  const text = String(s).replace(new RegExp(VAL_ARR_SRC, 'g'), ' ');
  const re = new RegExp(VAL_NUM_SRC, 'g');
  let m;
  while ((m = re.exec(text))) out.add(valKey(m[0], text[m.index + m[0].length] || ''));
  return out;
}
function descArrs(s) {
  return new Set(String(s).match(new RegExp(VAL_ARR_SRC, 'g')) || []);
}
/* 箭头全部落在方括号内时，方括号圈的是「被替换的那一段」，两侧数字按位置
   一一对应；两侧数字序列完全一致说明这些值两版都写着、属于共用内容，
   不能按「只在一侧出现」标金（撕裂「[撕裂：达到2层时…5%… → 伤口：达到
   2层时…5%…]」两侧都是 2层/5%，不该标）。
   2026-12-01 用户口径：只比数字本体、不比紧跟的单位——「指定1名」对「周围1格」
   数值都是 1，值没变就不标金（单位不同也按同值处理） */
function clearSameBracketVals(s) {
  const seqNums = str => {
    const out = [];
    const re = new RegExp(VAL_ARR_SRC + '|' + VAL_NUM_SRC, 'g');
    let m;
    while ((m = re.exec(str))) out.push(m[0]);
    return out;
  };
  return String(s).split('\n').map(line => {
    if (line.indexOf('→') < 0) return line;
    const spans = [];
    let d = 0, st = -1;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '[') { if (!d) st = i; d++; }
      else if (line[i] === ']' && d) { d--; if (!d && st >= 0) { spans.push([st, i + 1]); st = -1; } }
    }
    if (!spans.length) return line;
    /* 只要有一个箭头落在方括号外，就不能整行清金（括号外本来就该按共用内容处理） */
    for (let i = 0; i < line.length; i++) {
      if (line[i] !== '→') continue;
      if (!spans.some(([a, b]) => i >= a && i < b)) return line;
    }
    let any = false, allSame = true;
    spans.forEach(([a, b]) => {
      const inner = line.slice(a, b);
      if (inner.indexOf('→') < 0) return;
      any = true;
      const parts = inner.slice(1, -1).replace(/【\/?改】/g, '').split('→');
      const seqs = parts.map(seqNums);
      if (!seqs.length || !seqs.every(q => q.length === seqs[0].length && q.every((v, i) => v === seqs[0][i]))) allSame = false;
    });
    return any && allSame ? line.replace(/【\/?改】/g, '') : line;
  }).join('\n');
}
function markChangedVals(text, lines) {
  let t = String(text || '');
  if (!t) return t;
  /* 整句两版的大改写（bigRewrite）：区间内不清理已有标记，
     避免 renderBigRewrite 自己标好的【改】被抹掉（下面按同一套规则补标） */
  const findBigs = s => {
    const arr = [];
    for (let bi = 0; bi >= 0;) {
      bi = s.indexOf(BIG_OPEN, bi);
      if (bi < 0) break;
      const bc = s.indexOf(BIG_CLOSE, bi);
      if (bc < 0) break;
      arr.push([bi, bc + BIG_CLOSE.length]);
      bi = bc + BIG_CLOSE.length;
    }
    return arr;
  };
  const scrub = s => s.split(VAL_OPEN).join('').split(VAL_CLOSE).join('');
  /* 被删掉的内容属于旧版原话：它不能证明「新版里还有这个数」 */
  const stripDel = s => String(s).replace(/【删】[\s\S]*?【\/删】/g, '');
  const preBig = findBigs(t);
  if (preBig.length) {
    let out = '', last = 0;
    for (const [a, b] of preBig) {
      out += scrub(t.slice(last, a)) + t.slice(a, b);
      last = b;
    }
    t = out + scrub(t.slice(last));
  } else {
    /* 重复跑时先清掉上一次的标记，避免套娃 */
    t = scrub(t);
  }
  /* 大改写区间（BIG）整段不标金：两版几乎全重写（弹簧、香香），
     箭头两侧本来就不是「同一个值的替换」，标了只会满屏金色；
     区间内渲染器自己标的【改】（局部数值箭头，如武则天「0.75 → 0.4」）保留 */
  const bigRanges = findBigs(t);
  const inBig = p => bigRanges.some(r => p >= r[0] && p < r[1]);
  const valRanges = [];
  let vi = 0;
  while ((vi = t.indexOf(VAL_OPEN, vi)) >= 0) {
    const vc = t.indexOf(VAL_CLOSE, vi);
    if (vc < 0) { valRanges.push([vi, t.length]); break; }
    valRanges.push([vi, vc + VAL_CLOSE.length]);
    vi = vc + VAL_CLOSE.length;
  }
  const inVal = p => valRanges.some(r => p >= r[0] && p < r[1]);
  const src = (lines || []).map(s => String(s));
  const pIdx = [];
  src.forEach((s, i) => { if (/^调整前/.test(s)) pIdx.push(i); });
  const pairs = [];
  for (let k = 0; k < pIdx.length; k++) {
    const p = pIdx[k];
    const next = k + 1 < pIdx.length ? pIdx[k + 1] : src.length;
    let a = -1;
    for (let i = p + 1; i < next; i++) if (/^调整后/.test(src[i])) { a = i; break; }
    if (a < 0) continue;
    /* 下一档的档位标签（「10级」）不属于本档的调整后，算进去会把档位数字当成变化 */
    let end = next;
    if (k + 1 < pIdx.length && next - 1 > a) {
      const lb = src[next - 1];
      if (!/[。；;，,、]$/.test(lb) && lb.length <= 14) end = next - 1;
    }
    pairs.push([src.slice(p, a).join(''), src.slice(a, end).join('')]);
  }
  if (!pairs.length) {
    /* 原文自己写着「由 7点 降低至 5点」这类增减说法（没有调整前/调整后）：
       两个数字都算变化，其余原样返回 */
    const cmpAt = [];
    const cmpRe = new RegExp('(?:由|从)?\\s*(' + VAL_NUM_SRC + ')([^，。；]{0,8}?)(降低至|降低到|下调至|提升至|提高至|上调至|增加至|增至|调整为|改为|变为|变成)\\s*(' + VAL_NUM_SRC + ')', 'g');
    let cm;
    while ((cm = cmpRe.exec(t))) {
      /* 档位标签不是旧值：「10级：狐火伤害提升至65」里的 10 是标题，
         旧值与动词之间夹着冒号，说明这句不是「旧值 → 新值」的对照。
         真对照中间只隔量词（由7点降低至5点 / 从4格提升至6格 / 原200级调整为999级） */
      if (/[：:]/.test(cm[2])) continue;
      const i1 = cm.index + cm[0].indexOf(cm[1]);
      const i2 = cm.index + cm[0].length - cm[4].length;
      cmpAt.push([i1, i1 + cm[1].length], [i2, i2 + cm[4].length]);
    }
    if (cmpAt.length) {
      let out0 = '', last0 = 0, m0;
      const re0 = new RegExp(VAL_NUM_SRC, 'g');
      while ((m0 = re0.exec(t))) {
        const p = m0.index;
        if (!cmpAt.some(r => p >= r[0] && p < r[1])) continue;
        out0 += t.slice(last0, p) + VAL_OPEN + m0[0] + VAL_CLOSE;
        last0 = p + m0[0].length;
      }
      return (out0 + t.slice(last0)).split('\uE000').join('').split('\uE001').join('')
        .split(BIG_OPEN).join('').split(BIG_CLOSE).join('');
    }
    /* 原文既没有「调整前/调整后」、也没有「由…降低至…」，只写了「能量消耗：8 → 6」：
       箭头两侧本身就是两版，继续往下按箭头比较 */
  }
  const lTxt = pairs.map(x => x[0]).join('\n');
  const rTxt = pairs.map(x => x[1]).join('\n');
  const lNum = pairs.length ? descNums(lTxt) : new Set();
  const rNum = pairs.length ? descNums(rTxt) : new Set();
  const lArr = pairs.length ? descArrs(lTxt) : new Set();
  const rArr = pairs.length ? descArrs(rTxt) : new Set();
  /* 左段数值是不是「被压缩省略的共有内容」，只查它对应的那个分句的调整后原文。
     查整段调整后会把别的分句里的同值算进来：海诺神杖的 150% 撞上子杖还写着的
     150%，于是被判成没变。两侧分句数一致时按分句配对，否则退回整档 */
  const ctxs = [], looseL = [], looseR = [];
  pairs.forEach(([b, a]) => {
    const bs = splitClauses(b), as = splitClauses(a);
    /* 两侧全部分句都记下来：档位标签（「10级：」）配对时直接按标签找，
       不受分句数是否对得齐影响 */
    bs.forEach(x => looseL.push(x));
    as.forEach(x => looseR.push(x));
    if (bs.length && bs.length === as.length) {
      const map = alignClauses(bs, as);
      bs.forEach((x, i) => ctxs.push({ l: x, r: as[map[i]] }));
    } else {
      /* 分句数对不齐（多档段落里各档的逗号数量不同）：退到句号级配对。
         否则整档原文只能当一整条上下文，相似度永远达不到门槛，
         查不到「这句调整前」就只好拿整段调整后的数字来比，
         武则天 10级「100+ → 80+」会被 100级 里的 100+ 吃掉，标不出来 */
      const bss = splitSentences(b).map(x => x.t), ass = splitSentences(a).map(x => x.t);
      if (bss.length > 1 && bss.length === ass.length) {
        const map = alignClauses(bss, ass);
        bss.forEach((x, i) => ctxs.push({ l: x, r: ass[map[i]] }));
      }
      /* 连句数也对不上（一侧多一句衰减说明）：ctxs 为空，查上下文时
         直接按相似度在 looseL / looseR 里找最像的一句 */
    }
  });
  const ctxRight = (segTxt, tier, tierTxt) => {
    const pick = (list, txt) => {
      let best = null, bestSc = 0;
      list.forEach(x => {
        const sc = clauseSim(txt, x);
        if (sc > bestSc) { bestSc = sc; best = x; }
      });
      return { best, bestSc };
    };
    /* 同一档位（「10级：」）的调整后原文优先：档位行里的数值段很短，
       靠相似度匹配不到原句，但档位标签能把它们对起来 */
    if (tier) {
      const same = looseR.filter(x => new RegExp('^' + tier + '[：:]').test(x));
      if (same.length) {
        const r = pick(same, tierTxt || segTxt);
        if (r.bestSc >= 0.3) return r.best;
      }
    }
    if (ctxs.length) {
      let best = null, bestSc = 0;
      ctxs.forEach(c => {
        const sc = clauseSim(segTxt, c.l);
        if (sc > bestSc) { bestSc = sc; best = c; }
      });
      return bestSc >= 0.5 ? best.r : null;
    }
    const r = pick(looseR, segTxt);
    return r.bestSc >= 0.5 ? r.best : null;
  };
  /* 箭头右侧的分句要找的是同一对里的「调整前」，拿调整后的自己比永远相等 */
  const ctxLeft = (segTxt, tier, tierTxt) => {
    const pick = (list, txt) => {
      let best = null, bestSc = 0;
      list.forEach(x => {
        const sc = clauseSim(txt, x);
        if (sc > bestSc) { bestSc = sc; best = x; }
      });
      return { best, bestSc };
    };
    if (tier) {
      const same = looseL.filter(x => new RegExp('^' + tier + '[：:]').test(x));
      if (same.length) {
        const r = pick(same, tierTxt || segTxt);
        if (r.bestSc >= 0.3) return r.best;
      }
    }
    if (ctxs.length) {
      let best = null, bestSc = 0;
      ctxs.forEach(c => {
        const sc = clauseSim(segTxt, c.r);
        if (sc > bestSc) { bestSc = sc; best = c; }
      });
      return bestSc >= 0.5 ? best.l : null;
    }
    const r = pick(looseL, segTxt);
    return r.bestSc >= 0.5 ? r.best : null;
  };
  if (t.indexOf('→') < 0) return t.split(BIG_OPEN).join('').split(BIG_CLOSE).join('');
  /* 方括号区间：压缩器用它圈住「被替换的那一段」 */
  const brSpans = [];
  {
    let d = 0, st = -1;
    for (let i = 0; i < t.length; i++) {
      if (t[i] === '[') { if (!d) st = i; d++; }
      else if (t[i] === ']' && d) { d--; if (!d && st >= 0) { brSpans.push([st, i + 1]); st = -1; } }
    }
  }
  /* 箭头两侧各自划段比较：默认只跟紧挨箭头的那一个分句比，避免同一句里别处
     出现过的同值把标记吃掉（海诺「150+150% → 100+200%」里的 100）。
     一个箭头横跨多个分句时（「A；B → A'；B'」）只比相邻分句会拿错参照，
     于是右侧没变的数值被当成新增（香香「每拥有1名不低于10级的4-5阶英雄，
     攻击力+30 → 每拥有1名4-5阶英雄，攻击力+20」）：这时把两侧各自切开，
     按内容相似度一一配对，配对不成才退回相邻分句 */
  const segs = [];
  /* 紧挨箭头的数值段：左侧取末尾、右侧取开头，中间可以夹「+」（30+100%）。
     一条里有多个箭头时只看这一小段，否则左段会把下一个箭头的旧值包进来 */
  const trailRun = (s0, s1) => {
    const raw = t.slice(s0, s1), s = raw.replace(/\s+$/, '');
    const m = /(?:[0-9]+(?:\.[0-9]+)?[%％]?\+)*[0-9]+(?:\.[0-9]+)?[%％]?$/.exec(s);
    if (!m || !m[0]) return null;
    return { a: s0 + m.index, b: s0 + m.index + m[0].length };
  };
  const leadRun = (s0, s1) => {
    const raw = t.slice(s0, s1), s = raw.replace(/^\s+/, '');
    const m = /^(?:[0-9]+(?:\.[0-9]+)?[%％]?\+)*[0-9]+(?:\.[0-9]+)?[%％]?/.exec(s);
    if (!m || !m[0]) return null;
    return { a: s0 + (raw.length - s.length), b: s0 + (raw.length - s.length) + m[0].length };
  };
  const pushPair = (la, lb, ra, rb) => {
    const lineTxt = t.slice(lineStart(lb), lineEnd(lb));
    const multi = lineTxt.indexOf('→') !== lineTxt.lastIndexOf('→');
    /* 就地改写的行（整句只写一遍、箭头两边只放新值）：箭头旁边就是变化的那一小段，
       后面的共用文字（「…（至少1级）」）不属于右侧新值，不能拿来比 */
    const inline = /[\uE000\uE001]/.test(lineTxt);
    /* 整句重写（两侧几乎不共用文字、本身就是一整句）：箭头两侧的数字没有
       一一对应关系，右侧整段都是新内容，逐个标金会满屏金色（弹簧）。
       与 BIG 区间同一口径：这种整段当大改写，整段不标金。
       要在截数值段之前按整段判，截成「50%」「4」这种小串就没法比了 */
    const lTxtR = t.slice(la, lb), rTxtR = t.slice(ra, rb);
    const lLen = bwEffLen(lTxtR), rLen = bwEffLen(rTxtR);
    /* 「整句重写」要求两版长度相近：压缩后箭头右侧常常只剩新增的短尾巴
       （安琪拉「每0.1秒造成10% → 5+10%」），右边天然比左边短很多，
       相似度低是正常压缩，不是重写，不能因此不标金 */
    /* 箭头正好落在数值上（左边以数值结尾、右边以数值开头，安琪拉「每0.1秒造成10% → 5+10%」）：
       这是同一个值的位置在改，不是整句重写，照常标金 */
    const atVal = /[0-9%％]$/.test(lTxtR.trim()) && /^[0-9]/.test(rTxtR.trim());
    const rew = !inline && !atVal && lLen >= 15 && rLen >= 15 &&
      Math.abs(lLen - rLen) / Math.max(lLen, rLen) <= 0.4 &&
      bwSim(lTxtR, rTxtR) < 0.35;
    if ((multi || inline) && !/[\/、]/.test(t.slice(la, rb))) {
      const lr0 = trailRun(la, lb), rr0 = leadRun(ra, rb);
      if (lr0) { la = lr0.a; lb = lr0.b; }
      if (rr0) { ra = rr0.a; rb = rr0.b; }
    }
    /* 方括号只圈「被替换的那一段」：箭头落在方括号里时，比较范围裁到括号内，
       括号外（两版共用文字、后面挂着的删除说明）的数字不参与「另一边有没有这个值」。
       否则「[50+100% → 100+200%]…【删】…100%…【/删】」里删除句的 100%
       会把左侧真变化的 100% 判成没变（鲁班七号 10 级） */
    const br = brSpans.find(([a, b]) => lb >= a && lb < b);
    if (br) {
      la = Math.max(la, br[0] + 1);
      ra = Math.max(ra, br[0] + 1);
      lb = Math.min(lb, br[1] - 1);
      rb = Math.min(rb, br[1] - 1);
    }
    const lt = t.slice(la, lb), rt = t.slice(ra, rb);
    const tier = tierAt(la);
    /* 档位行（「10级：」）里数值段被截成了一小串「100+100%」，
       拿它去比相似度匹配不到原句；带上档位前缀再查 */
    const seenTxt = tier ? t.slice(lineStart(la), lb) : lt;
    /* 箭头旁边只剩一个数字（潮汐「额外等级+5 → +3」）：数字拿去和分句比，
       最长公共子串占短句的比例永远是 1（「5」在「英雄等级+5」里），
       会配到第一个含这个数字的分句，右边的同值把它吃掉就漏标。
       这种短数值段直接用箭头所在分句的文字去配对 */
    const bare = COMPRESS_CFG.ctxBareClause && !tier && !/[\u4e00-\u9fa5]/.test(lt);
    let lr = bare ? null : ctxRight(lt, tier, tier ? seenTxt : null);
    if (bare) {
      let k = la;
      while (k > 0 && !/[，,；;。：:\n→]/.test(t[k - 1])) k--;
      const q = t.slice(k, lb).replace(/【[^】]*】/g, '');
      if (q !== lt) lr = ctxRight(q);
    }
    /* 被删掉的那段属于旧版，不参与「另一侧有没有这个数」的判断 */
    const ltN = stripDel(lt), rtN = stripDel(rt);
    const ln = descNums(ltN), lr2 = descArrs(ltN), rn = descNums(rtN), rr2 = descArrs(rtN);
    /* 找不到对应的调整后分句时留空，交给后面的整段数值集合回退；
       不能拿右侧那一小段来比（「→ 回合开始时」里没有数字，会把左侧没变的
       「1张」判成变化，大改写区间里就会凭空标金） */
    segs.push({ a: la, b: lb, side: 'L', num: ln, arr: lr2, otherNum: rn, otherArr: rr2, rew,
      /* 【…】是牌面标签（【5能量】【4阶】），里面的数字不是这条数值的内容：
         远洋宝藏「从5件 → 4件」的 5 会被标签【5能量】吃掉，判成没变 */
      afterNum: lr === null ? null : descNums(lr.replace(/【[^】]*】/g, '')),
      afterArr: lr === null ? null : descArrs(lr.replace(/【[^】]*】/g, '')) });
    segs.push({ a: ra, b: rb, side: 'R', num: rn, arr: rr2, otherNum: ln, otherArr: lr2, rew,
      afterNum: null, afterArr: null });
  };
  const lineStart = p => { let i = p; while (i > 0 && !/[。！？\n]/.test(t[i - 1])) i--; return i; };
  const lineEnd = p => { let i = p; while (i < t.length && !/[。！？\n]/.test(t[i])) i++; return i; };
  /* 当前数值所在那一行的档位标签（「10级：」）：同一档位才能互相参照 */
  const tierAt = p => {
    const m = t.slice(lineStart(p), p + 24).match(/^([0-9]{1,3}级|基础技能|被动技能|主动技能|专属|秘技)[：:]/);
    return m ? m[1] : '';
  };
  /* 把一段原文按逗号/分号切成小分句，返回字符区间；括号里的标点不切 */
  const spans = (s0, s1) => {
    const out = [];
    let st = s0, depth = 0;
    for (let i = s0; i < s1; i++) {
      const ch = t[i];
      if (OPEN_BR.includes(ch)) depth++;
      else if (CLOSE_BR.includes(ch) && depth) depth--;
      else if (!depth && /[，；]/.test(ch)) { if (t.slice(st, i).trim()) out.push({ a: st, b: i }); st = i + 1; }
    }
    if (t.slice(st, s1).trim()) out.push({ a: st, b: s1 });
    return out;
  };
  const arRe = /→/g;
  let am;
  while ((am = arRe.exec(t))) {
    const ap = am.index;
    const l0 = lineStart(ap), r0 = lineEnd(ap);
    let done = false;
    /* 整条里只有一个箭头，才可能是一个跨分句的箭头 */
    if (t.slice(l0, r0).split('→').length === 2) {
      const lc = spans(l0, ap), rc = spans(ap + 1, r0);
      if (lc.length >= 2 && lc.length === rc.length) {
        const lts = lc.map(x => t.slice(x.a, x.b));
        const rts = rc.map(x => t.slice(x.a, x.b));
        const map = alignClauses(lts, rts);
        /* 至少有一对分句高度相似，才认定两侧是并列结构，否则宁可退回相邻分句 */
        if (lts.some((x, i) => clauseSim(x, rts[map[i]]) >= 0.7)) {
          lc.forEach((x, i) => pushPair(x.a, x.b, rc[map[i]].a, rc[map[i]].b));
          done = true;
        }
      }
    }
    if (!done) {
      /* 一条里出现多个箭头时（就地标变化），分段要停在箭头处，
         否则左段会把下一个箭头的旧值也包进来，那个旧值就被当成没变 */
      /* 换行也是边界：右段越过换行会把下一行的行首标签（「回合8：」）吞进来，
         没有「调整前/调整后」可对照时，标签里的数字会被当成变化标金 */
      let ls = ap;
      while (ls > 0 && !/[，；。：→\n]/.test(t[ls - 1])) ls--;
      let re2 = ap + 1;
      while (re2 < t.length && !/[，；。：→\n]/.test(t[re2])) re2++;
      pushPair(ls, ap, ap + 1, re2);
    }
  }
  const segAt = pos => {
    for (let k = 0; k < segs.length; k++) if (pos >= segs[k].a && pos < segs[k].b) return segs[k];
    return null;
  };
  /* 把整段压缩后的文本切成小分句（括号里的标点不切），给落在箭头分段之外的
     数字找「它自己这句话」 */
  const clauses = [];
  {
    let st = 0, depth = 0;
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (OPEN_BR.includes(ch)) depth++;
      else if (CLOSE_BR.includes(ch) && depth) depth--;
      else if (!depth && /[，；。！？\n]/.test(ch)) {
        if (t.slice(st, i).trim()) clauses.push({ a: st, b: i });
        st = i + 1;
      }
    }
    if (t.slice(st).trim()) clauses.push({ a: st, b: t.length });
  }
  const clauseAt = pos => {
    for (let k = 0; k < clauses.length; k++) {
      if (pos >= clauses[k].a && pos < clauses[k].b) return t.slice(clauses[k].a, clauses[k].b);
    }
    return '';
  };
  /* 数字在箭头的哪一侧：往前找最近的换行（左）或箭头（右） */
  const sideAt = pos => {
    for (let i = pos - 1; i >= 0; i--) {
      const ch = t[i];
      if (ch === '\n') return 'L';
      if (ch === '→') return 'R';
    }
    return 'L';
  };
  /* 【新增】区间里的数字是新加的，不按「变化」标色 */
  const NEW_O = '【新增】', NEW_C = '【/新增】';
  const nov = [];
  let oi = 0;
  while ((oi = t.indexOf(NEW_O, oi)) >= 0) {
    const c = t.indexOf(NEW_C, oi);
    if (c < 0) { nov.push([oi, t.length]); break; }
    nov.push([oi, c + NEW_C.length]);
    oi = c + NEW_C.length;
  }
  const inNew = p => nov.some(r => p >= r[0] && p < r[1]);
  /* 整段被删掉的内容（【删】…【/删】）出图端已经画灰加删除线，
     里面的数字不再标金，否则一截灰字里冒出金色反而更乱 */
  const dels = [];
  let di = 0;
  while ((di = t.indexOf(DEL_OPEN, di)) >= 0) {
    const dc = t.indexOf(DEL_CLOSE, di);
    if (dc < 0) { dels.push([di, t.length]); break; }
    dels.push([di, dc + DEL_CLOSE.length]);
    di = dc + DEL_CLOSE.length;
  }
  const inDel = p => dels.some(r => p >= r[0] && p < r[1]);
  /* 【5能量】【4阶】这类牌面标签：把整个标签当一个值来比，
     标签没变（两侧都有「5能量」）就不标；标签变了才标里面的数字 */
  const tagAt = p => {
    const o = t.lastIndexOf('【', p), c = t.indexOf('】', p);
    if (o < 0 || c < p) return null;
    const text = t.slice(o + 1, c);
    /* 只认短标签（【5能量】【4阶】）；中间隔着正文或箭头的不算 */
    if (text.length > 10 || /[，。；：、\n→]/.test(text)) return null;
    return { a: o, b: c, text };
  };
  const tagChanged = (p, tag) => {
    const l = lTxt.replace(/\s/g, ''), r = rTxt.replace(/\s/g, '');
    /* 标题带下来的牌面标签（远洋宝藏【4阶】【日落海】）两版原话里都没有，不算变化 */
    if (!l.includes(tag.text) && !r.includes(tag.text)) return false;
    const other = sideAt(p) === 'R' ? l : r;
    return !other.includes(tag.text);
  };
  /* 方括号是压缩器给「被替换的那一段」划的边界：括号外的文字两版都写，
     属于共用上下文。一行里的箭头全都落在方括号里时，括号外的数字不是被替换的值，
     不按「只在一侧出现」标金（并购红利「[达到上限时 → 单回合内合成第4次时]随机获得1张…」） */
  const inBracketAt = p => brSpans.some(([a, b]) => p >= a && p < b);
  const sharedOutside = p => {
    if (!brSpans.length || inBracketAt(p)) return false;
    const ls = lineStart(p), le = lineEnd(p);
    let arrows = 0;
    for (let i = ls; i < le; i++) {
      if (t[i] !== '→') continue;
      if (!inBracketAt(i)) return false;
      arrows++;
    }
    return arrows > 0;
  };
  const marks = [];
  const re = new RegExp(VAL_ARR_SRC + '|' + VAL_NUM_SRC, 'g');
  let m;
  while ((m = re.exec(t))) {
    const tok = m[0], pos = m.index;
    const isArr = /[\/、~～]/.test(tok);
    const key = isArr ? tok : valKey(tok, t[pos + tok.length] || '');
    const isComp = !isArr && /^[+＋]/.test(t[pos + tok.length] || '');
    let mark = false;
    /* 「40级：」「100级：」「10级技能：」是档位标签，不是数值，
       跨分句配对时别把它当成变化 */
    /* 「6级天赋现在会计算…」这种等级称谓写在调整前/后之外，
       它只是说明对象，不是被改的数值；不查另一档里的同值来标 */
    const tierHead = /^[0-9]+(?:\.[0-9]+)?$/.test(tok)
      && /^级[\u4e00-\u9fa5]/.test(t.slice(pos + tok.length))
      && (pos === 0 || /[。；，、：\n]/.test(t[pos - 1]))
      && !segAt(pos);
    if (!inBig(pos) && !inVal(pos) && !inNew(pos) && !inDel(pos) && !tierHead && !sharedOutside(pos) && !/^\s*级[^\n。，；]{0,6}[：:]/.test(t.slice(pos + tok.length))) {
      const sg = segAt(pos);
      const tag = tagAt(pos);
      if (tag) {
        /* 牌面标签（【5能量】【4阶】）：整个标签一起比，标签没变就不标 */
        if (tagChanged(pos, tag)) mark = true;
      } else if (sg && sg.rew) {
        /* 整句重写：两侧数字没有对应关系，不标 */
      } else if (sg && sg.otherNum) {
        /* 左段的数字：右侧同一箭头里也写了、或它对应的那句调整后原文里本来就有
           （被压缩省略的共有内容，如暴君「200%攻速、100%暴击率并无敌 → 70%伤害减免」）→ 不算变化。
           右侧同理：两侧共有的句尾只写一次、落在箭头后面时，左段里就没有它，
           回「调整前」原文那一句里查一次（西施「…并眩晕周围的敌方单位2秒」两侧都没变） */
        const hit = x => (isArr ? x.has(tok) : numHit(x, key, isComp));
        const coR = sg.side === 'R' ? ctxLeft(clauseAt(pos), tierAt(pos)) : null;
        /* 数字就在方括号里（方括号只圈被替换的那一段）：两侧按位置一一对应，
           不再回原文分句里找同值——同一句里别的分句也写着这个数时（海诺
           「[150+150% → 100+200%]」撞上子杖的「100+150%」）会被当成没变 */
        const bracketed = inBracketAt(pos);
        /* 「10级：」这种档位标签不是数值，别拿它当「左侧本来就有这个数」 */
        const after = bracketed ? null : sg.side === 'R'
          ? (coR === null ? null
            : (isArr ? descArrs(coR) : descNums(coR.replace(/[0-9]+级[^0-9。，；]{0,6}[：:]/g, ''))))
          /* 匹配到的调整后分句里一个数字都没有时，回整段调整后不比：
             这段匹配往往是错的（乘胜追击「→ 回合开始时」），
             拿它比会把左侧没变的「1张」判成变化 */
          : (isArr ? (sg.afterArr && sg.afterArr.size ? sg.afterArr : rArr)
            : (sg.afterNum && sg.afterNum.size ? sg.afterNum : rNum));
        mark = !hit(isArr ? sg.otherArr : sg.otherNum) && !(after && hit(after));
      } else {
        /* 数字落在箭头分段之外（箭头所在的分句和这个数字不在同一句，
           蒙犽「每枚造成30+100%…。多枚导弹… → 多枚导弹…」）：左侧找它
           自己这句话对应的调整后原文、右侧找调整前，再比。拿整档文本比会被
           别处写着的同值吃掉，10级：30+100% 会把主技能的 100% 判成没变 */
        const cl = clauseAt(pos);
        const co = sideAt(pos) === 'R' ? ctxLeft(cl, tierAt(pos)) : ctxRight(cl, tierAt(pos));
        if (co !== null) {
          mark = isArr ? !descArrs(co).has(tok) : !numHit(descNums(co), key, isComp);
        } else {
          mark = isArr ? lArr.has(tok) !== rArr.has(tok)
            : numHit(lNum, key, isComp) !== numHit(rNum, key, isComp);
        }
      }
    }
    if (mark) marks.push({ a: pos, b: pos + tok.length });
  }
  /* 数字标记合并输出：紧挨的并成一段 */
  marks.sort((x, y) => x.a - y.a);
  const merged = [];
  marks.forEach(r => {
    const prev = merged[merged.length - 1];
    if (prev && r.a <= prev.b) prev.b = Math.max(prev.b, r.b);
    else merged.push({ a: r.a, b: r.b });
  });
  let out = '', last = 0;
  merged.forEach(r => {
    if (r.a < last) return;
    out += t.slice(last, r.a) + VAL_OPEN + t.slice(r.a, r.b) + VAL_CLOSE;
    last = r.b;
  });
  return clearSameBracketVals((out + t.slice(last)).split('\uE000').join('').split('\uE001').join('')
    .split(BIG_OPEN).join('').split(BIG_CLOSE).join(''));
}

function buildDesc(lines, verbatim) {
  /* 局外章节：公告原文原样照抄，不合并、不压箭头、不补标点、不标金 */
  if (verbatim === 'plain') {
    return lines.map(s => String(s).trim()).filter(Boolean).join('\n');
  }
  let out = splitNumberedRules(splitActivityLines(buildDescRaw(lines, verbatim)));
  /* 箭头统一出口：一句里并排多个箭头时补方括号（盘古） */
  out = finalizeArrows(out);
  /* 并列连词「并」后面那一项被替换时（「…100%暴击率并无敌 → 70%伤害减免」）：
     连词留作两项之间的分隔，被替换的那一项用方括号划出来，
     否则读成「并无敌」整体换成了 70% */
  out = out.replace(/并\s*([^，。；\n\[\]]{1,14}?)\s*→\s*([^，。；\n\[\]]+?)\s*(?=[，。；]|\n|$)/g,
    (m, l, r) => '并[' + l + ' → ' + r + ']');
  if (verbatim) {
    /* 全原文照抄时，编号小标题（2.战术特性 / 3.武器特性）另起一行，不跟在分号后面 */
    out = out.replace(/；\s*(?=[0-9]{1,2}[.、．])/g, '\n');
    /* 压缩算法已经标好「【新增】…（新增）【/新增】」的，别再按「（新增）」整行重标一遍
       （光棱塔会把前半句也吞进新增区间） */
    if (out.indexOf('【新增】') < 0) out = markLiteralNew(out);
  }
  const marked = markChangedVals(out, lines);
  /* 分隔行统一整行金色：整段重写路径会二次标金，箭头自带的【改】在清理时被洗掉；
     这里按整行兜底，不管走哪条压缩路径，箭头都不会掉色 */
  return marked.split('\n').map(ln =>
    /^\s*↓\s*调整后\s*↓\s*$/.test(ln) ? '【改】' + ln.trim() + '【/改】' : ln
  ).join('\n');
}

/* 三级标签：整行加粗，且以「调整 / 更新 / 修复 / 说明」结尾 */
const SUB_RE = /(调整|更新|修复|说明)$/;
/* 分类小标题：原文即使漏了加粗，也仍然是三级标签，不能并进正文 */
const SUB_LABEL_RE = /^(英雄技能调整|卡牌效果调整|对局选人方式调整|受击回蓝调整)$/;
/* 问题修复列表里，以这些动词开头的行是新的一条，不能粘到上一条末尾 */
const FIX_VERB_RE = /^(修复|优化|调整|新增|删除|移除|修正|修改|解决|改善|更换|替换|更新|补充|完善|统一|提高|降低|增加|减少|缩短|延长)/;
/* 档位 / 属性标签（基础技能、10级、10级技能、攻击力…）：属于上一条英雄的说明，不能单独成条目 */
const TIER_LABEL_RE = /^(基础技能|技能|被动|技能前摇|技能后摇|[0-9]+级(?:技能|被动|普攻|主动|大招|奥义|效果|伤害)?|.{0,8}(攻击速度|攻击力|生命值|法力值|护盾|技能范围|冷却|消耗))$/;
/* 属性小标题（技能：/秘技：/专属：…）：属于上一条棋手的正文，不单独占一级 */
const ATTR_HEAD_RE = /^(技能|秘技|专属|被动|主动|奥义|绝技|觉醒|连携)[：:]/;
function isSubLabel(lines, i) {
  const l = lines[i];
  const t = l.text.trim();
  if (!t || t.length > 14) return false;
  /* 这类分类名本身就是小标题：不依赖加粗，也不要求同一段里还有下一行，
     原文经常把它单独放在一个 <p> 里 */
  if (SUB_LABEL_RE.test(t)) return true;
  /* S2 的编号小节（2.英雄调整 / 1.新增）不占一级标题 */
  if (numHeadTitle(t)) return true;
  if (i >= lines.length - 1) return false;
  if (!l.bold) return false;
  if (/[。！？；：，、]$/.test(t)) return false;
  /* 单独成段的加粗分类标题（商店效果牌 / 普通装备迭代 / 新增阵营：建木）：
     下一行是编号小节、整行卡牌标题或名单里的名字时，这一行只是小节标签。
     当前行本身是名单里的棋手/英雄时，它是条目名，不能降成小节 */
  const selfLk = lexLookup(t);
  if (i === 0 && l.bold && !(selfLk && (selfLk.kind === 'hero' || selfLk.kind === 'lord'))
    && (numHeadTitle(lines[1].text) || cardTitleText(lines[1].text) || lexLookup(lines[1].text))) return true;
  /* 「备战时间调整 / 段位调整」后面直接跟多行「对象：旧值 → 新值」时，
     标题是这张数值表卡的名字，不是罩住后续条目的三级标签。
     至少两行数据，避免把普通的一行说明误当表格；明确的结构小节仍优先保留。 */
  if (i === 0 && lines.length >= 3 && !SUB_SECTION_RE.test(t)) {
    let tableRows = 0;
    for (let k = 1; k < lines.length; k++) {
      if (/^[^：:]{1,16}[：:].*(?:→|->)/.test(lines[k].text.trim())) tableRows++;
    }
    if (tableRows >= 2) return false;
  }
  return SUB_RE.test(t);
}

