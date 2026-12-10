﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿﻿/* 本文件由 出图.html 拆出，按函数名定位（行号会漂移） */
/* 线上版本由 同步到线上.bat 从本地复制到仓库 docs 并推送 */
/* =======================  基础工具  ======================= */
const FONT = '"PingFang SC","Microsoft YaHei","Hiragino Sans GB","Source Han Sans SC",sans-serif';

function rr(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function setFont(ctx, size, weight) {
  ctx.font = `${weight || 400} ${Math.max(1, Math.round(size))}px ${FONT}`;
}

// 逐字换行，中英文混排友好
/* 中文标点禁则：这些字符不能出现在行首 / 行尾 */
const NO_START = '，。、；：！？）】》」』”’%,.;:!?)]}';
const NO_END = '（【《「『“‘([{';

/* 同一段文字在试页、二分字号、绘制当前页时会重复量很多次。
   只缓存「文字 + 实际字体 + 宽度」完全一致的换行结果；每次整篇 render 清空，
   不跨公告保留。存取都复制数组，调用方即使改动返回值也不会污染缓存。 */
const WRAP_CACHE_MAX = 5000;
let wrapTextCache = new Map();
function clearWrapTextCache() {
  wrapTextCache.clear();
}

function wrapText(ctx, text, maxWidth) {
  text = stripMarks(String(text == null ? '' : text)
    /* 数字和量词之间不留空格，避免「4 张」被拆成「4」「张」两行 */
    .replace(/(\d)\s+([张枚名点级秒个件次位只层星辰费])/g, '$1$2'));
  const cacheKey = JSON.stringify([
    ctx.font, maxWidth,
    ctx.fontKerning || '', ctx.fontStretch || '', ctx.fontVariantCaps || '',
    ctx.letterSpacing || '', ctx.wordSpacing || '', ctx.textRendering || '',
    text
  ]);
  const cached = wrapTextCache.get(cacheKey);
  if (cached) return cached.slice();
  const out = [];
  text.split('\n').forEach(para => {
    /* 说明一律顶格：去掉每行行首的缩进（含空格、Tab、全角空格、不间断空格） */
    para = para.replace(/^[\s\u3000\u00a0]+/, '');
    if (para === '') { out.push(''); return; }
    const body = para;
    const lim = Math.max(1, maxWidth);
    /* 数字/百分比/×1.5 这类英文数字串作为一个整体，避免被拆成两行；
       数字后面紧跟的量词（4张、30点、8枚）和「→ 新值」也绑在一起，避免单位被甩到下一行 */
    const NUM = '×?[A-Za-z0-9]+(?:[.,:+\\-/%×=][A-Za-z0-9]+)*%?[张枚名点级秒个件次位只层星辰费]?';
    /* 常见双字词整词绑定，避免「提高」被拆成「提」「高了」这种看起来像缩进的行；长词放前面优先匹配 */
    const WORD = '已觉醒|刷新出|召唤出|抽取出|提高了|提升了|降低了|减少了|增加了|获得了|提高|提升|降低|减少|增加|获得|召唤|刷新|抽取|选择|持续|立即|额外|同时|并且|战斗|回合|准备|购买|出售|使用|消耗|恢复|造成|受到|替换|变成|视为|保留|移除|摧毁|发现|等级|费用|能量|概率|效果|技能|天赋|英雄|单位|卡牌';
    const tokens = body.match(new RegExp('\\s*→\\s*' + NUM + '|' + NUM + '|新增[：:]|' + WORD + '|[\\s\\S]', 'g')) || [];
    let cur = '';
    for (const tk of tokens) {
      const test = cur + tk;
      if (ctx.measureText(test).width > lim && cur !== '') {
        /* 标点避头：收尾类标点不放到下一行行首，允许轻微压出边界 */
        if (NO_START.indexOf(tk) >= 0) { cur = test; continue; }
        /* 行尾不留开括号 / 开引号，带到下一行 */
        let carry = '';
        while (cur.length > 1 && NO_END.indexOf(cur[cur.length - 1]) >= 0) {
          carry = cur[cur.length - 1] + carry;
          cur = cur.slice(0, -1);
        }
        out.push(cur);
        /* 换行后去掉行首空白（「→ 新值」整体换行时前面会带着空格） */
        cur = (carry + tk).replace(/^[\s\u3000\u00a0]+/, '');
        while (ctx.measureText(cur).width > lim && cur.length > 1) {
          let cut = cur.length - 1;
          while (cut > 1 && ctx.measureText(cur.slice(0, cut)).width > lim) cut--;
          out.push(cur.slice(0, cut));
          cur = cur.slice(cut);
        }
      } else cur = test;
    }
    if (cur !== '') out.push(cur);
  });
  const lines = out.length ? out : [''];
  if (wrapTextCache.size >= WRAP_CACHE_MAX) {
    const oldest = wrapTextCache.keys().next().value;
    wrapTextCache.delete(oldest);
  }
  wrapTextCache.set(cacheKey, lines.slice());
  return lines;
}

/* 「觉醒前 / 觉醒后」各占一行，避免挤在同一段 */
function splitAwaken(text) {
  return String(text == null ? '' : text)
    .replace(/([；;。])\s*觉醒后/g, '$1\n觉醒后')
    /* 【炮击模式】【机枪模式】这类并列小节各占一行：
       句读后紧跟的方括号标签另起一行，避免多个模式被分号挤成一段 */
    .replace(/([；;。])\s*(?=【(?!新增|\/新增|改|\/改))/g, '$1\n');
}

/* 成对标记：新增内容 / 数值变化。
   绘制前先剥离标记，同时记下剥离后纯文本里的高亮区间，
   保证换行测量与绘制用的是同一份文字。 */
const MARK_OPEN = '【新增】';
const MARK_CLOSE = '【/新增】';
const VAL_OPEN = '【改】';
const VAL_CLOSE = '【/改】';
/* 整段被删掉的内容：画成灰色 + 删除线 */
const DEL_OPEN = '【删】';
const DEL_CLOSE = '【/删】';
/* 图标字体的私用区字符（U+E000–U+F8FF）与解码残留（U+FFFD），
   我们的字体没有对应字形，只会画成方块，绘制前统一丢掉 */
const ICON_CHARS = /[\uE000-\uF8FF\uFFFD]/g;

function stripMarks(text) {
  return String(text == null ? '' : text)
    .split(MARK_OPEN).join('')
    .split(MARK_CLOSE).join('')
    .split(VAL_OPEN).join('')
    .split(VAL_CLOSE).join('')
    .split(DEL_OPEN).join('')
    .split(DEL_CLOSE).join('')
    .replace(ICON_CHARS, '');
}

/* 剥离标记 → { plain, spans（新增）, vals（数值变化）, dels（整段删除） }，区间都基于 plain */
function parseMarks(text) {
  const s = String(text == null ? '' : text).replace(ICON_CHARS, '');
  const buf = [];
  const spans = [], vals = [], dels = [];
  let open = -1, openV = -1, openD = -1, i = 0;
  while (i < s.length) {
    if (s.startsWith(MARK_OPEN, i)) {
      if (open < 0) open = buf.length;
      i += MARK_OPEN.length;
      continue;
    }
    if (s.startsWith(MARK_CLOSE, i)) {
      if (open >= 0) { spans.push([open, buf.length]); open = -1; }
      i += MARK_CLOSE.length;
      continue;
    }
    if (s.startsWith(VAL_OPEN, i)) {
      if (openV < 0) openV = buf.length;
      i += VAL_OPEN.length;
      continue;
    }
    if (s.startsWith(VAL_CLOSE, i)) {
      if (openV >= 0) { vals.push([openV, buf.length]); openV = -1; }
      i += VAL_CLOSE.length;
      continue;
    }
    if (s.startsWith(DEL_OPEN, i)) {
      if (openD < 0) openD = buf.length;
      i += DEL_OPEN.length;
      continue;
    }
    if (s.startsWith(DEL_CLOSE, i)) {
      if (openD >= 0) { dels.push([openD, buf.length]); openD = -1; }
      i += DEL_CLOSE.length;
      continue;
    }
    buf.push(s[i]);
    i++;
  }
  /* 漏写结束标记时，从开始标记一直着色到结尾，避免整段失去标记 */
  if (open >= 0) spans.push([open, buf.length]);
  if (openV >= 0) vals.push([openV, buf.length]);
  if (openD >= 0) dels.push([openD, buf.length]);
  return { plain: buf.join(''), spans, vals, dels };
}

/* 人工标金：把输入框里选中的一段文字包成【改】…【/改】（和自动标金同一种金色）。
   选中的文字整段已经在【改】里，再点一次就取消。
   ss/se 是输入框原文（含标记字符）的下标，内部先换算成纯文本下标。
   返回 { text, start, end }：新文本 + 标金后该段文字在新文本里的下标，供还原选区 */
function toggleValMarks(raw, ss, se) {
  const s = String(raw == null ? '' : raw);
  const S = Math.max(0, Math.min(ss, se)), E = Math.max(ss, se);
  const plain = [], keep = [], toPlain = [];
  const TOK = [MARK_OPEN, MARK_CLOSE, DEL_OPEN, DEL_CLOSE, VAL_OPEN, VAL_CLOSE];
  let pi = 0, i = 0;
  while (i < s.length) {
    const tok = TOK.find(t => s.startsWith(t, i));
    if (tok) {
      /* 标记字符本身也显示在输入框里，选择边界可能落在标记中间：贴到标记起点 */
      for (let k = 0; k < tok.length; k++) toPlain[i + k] = pi;
      if (tok !== VAL_OPEN && tok !== VAL_CLOSE) keep.push({ pos: pi, text: tok });
      i += tok.length;
      continue;
    }
    toPlain[i] = pi;
    plain.push(s[i]);
    pi++; i++;
  }
  toPlain[s.length] = pi;
  const ps = toPlain[S] == null ? pi : toPlain[S];
  const pe = toPlain[E] == null ? pi : toPlain[E];
  if (pe <= ps) return { text: s, start: S, end: E };

  const vals = parseMarks(s).vals.slice();
  const hit = vals.find(([a, b]) => ps >= a && pe <= b);
  let ranges;
  if (hit) {
    /* 选中整段已有的金色 → 取消；只选中一部分则保留原段，按新增处理 */
    ranges = vals.filter(r => r !== hit);
  } else {
    ranges = vals.concat([[ps, pe]])
      .sort((x, y) => x[0] - y[0])
      .reduce((out, r) => {
        const last = out[out.length - 1];
        if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
        else out.push([r[0], r[1]]);
        return out;
      }, []);
  }

  /* 其他标记（新增 / 删除）留在原来的纯文本位置上，只重写【改】 */
  const byPos = new Map();
  keep.forEach(m => {
    if (!byPos.has(m.pos)) byPos.set(m.pos, []);
    byPos.get(m.pos).push(m.text);
  });
  const opens = new Map(), closes = new Map();
  ranges.forEach(([a, b]) => {
    opens.set(a, (opens.get(a) || 0) + 1);
    closes.set(b, (closes.get(b) || 0) + 1);
  });
  let out = '';
  const at = [];
  for (let p = 0; p <= plain.length; p++) {
    for (let k = 0; k < (closes.get(p) || 0); k++) out += VAL_CLOSE;
    const ms = byPos.get(p);
    if (ms) out += ms.join('');
    for (let k = 0; k < (opens.get(p) || 0); k++) out += VAL_OPEN;
    at[p] = out.length;
    if (p < plain.length) out += plain[p];
  }
  return { text: out, start: at[ps], end: at[pe] };
}

/* 人工标删：把输入框里选中的一段文字包成【删】…【/删】（出图端画灰字 + 删除线）。
   选中的文字整段已经在【删】里，再点一次就取消；只选中一部分时把两段并成一段。
   和标金一样，只重写【删】，【新增】/【改】留在原来的纯文本位置上 */
function toggleDelMarks(raw, ss, se) {
  const s = String(raw == null ? '' : raw);
  const S = Math.max(0, Math.min(ss, se)), E = Math.max(ss, se);
  const plain = [], keep = [], toPlain = [];
  const TOK = [MARK_OPEN, MARK_CLOSE, DEL_OPEN, DEL_CLOSE, VAL_OPEN, VAL_CLOSE];
  let pi = 0, i = 0;
  while (i < s.length) {
    const tok = TOK.find(t => s.startsWith(t, i));
    if (tok) {
      /* 标记字符本身也显示在输入框里，选择边界可能落在标记中间：贴到标记起点 */
      for (let k = 0; k < tok.length; k++) toPlain[i + k] = pi;
      if (tok !== DEL_OPEN && tok !== DEL_CLOSE) keep.push({ pos: pi, text: tok });
      i += tok.length;
      continue;
    }
    toPlain[i] = pi;
    plain.push(s[i]);
    pi++; i++;
  }
  toPlain[s.length] = pi;
  const ps = toPlain[S] == null ? pi : toPlain[S];
  const pe = toPlain[E] == null ? pi : toPlain[E];
  if (pe <= ps) return { text: s, start: S, end: E };

  const dels = parseMarks(s).dels.slice();
  /* 「（删除）」跟着删除线一起管理：它属于删除标记的一部分（灰色 + 删除线）。
     重建前先把区间里/区间后紧挨着的「（删除）」字样抹掉，最后由关门标记统一补回，
     这样取消删除时不会留下一个孤零零的「（删除）」 */
  const LBL = '（删除）';
  const plainStr = plain.join('');
  /* 「（删除）」是删除标记自带的注记，反复标删/取消时可能连写多个。
     这里把区间内部、以及区间后面紧跟的注记全部当成标记的一部分抹掉，
     最后由关门标记统一补一个，避免越点越多 */
  const blankLabels = (a, b) => {
    for (let q = a; q < b; q++) {
      if (plainStr.slice(q, q + LBL.length) === LBL) {
        for (let k = q; k < q + LBL.length; k++) plain[k] = '';
      }
    }
    let y = b;
    while (plainStr.slice(y, y + LBL.length) === LBL) {
      for (let k = y; k < y + LBL.length; k++) plain[k] = '';
      y += LBL.length;
    }
  };
  dels.forEach(([a, b]) => blankLabels(a, b));
  /* 取消判定：只要选中范围基本落在已有的【删】区间里（多带一两个字符、
     或把【/删】标记一起圈进来都算），就直接撤销这一整段 */
  const ov = dels.filter(([a, b]) => Math.min(pe, b) > Math.max(ps, a));
  const covered = ov.reduce((n, [a, b]) => n + Math.min(pe, b) - Math.max(ps, a), 0);
  let ranges;
  if (ov.length && covered >= (pe - ps) * 0.8) {
    ranges = dels.filter(r => !ov.includes(r));
  } else {
    ranges = dels.concat([[ps, pe]])
      .sort((x, y) => x[0] - y[0])
      .reduce((out, r) => {
        const last = out[out.length - 1];
        if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
        else out.push([r[0], r[1]]);
        return out;
      }, []);
  }
  /* 新划的区间里如果也带着「（删除）」，一并抹掉；抹完没有正文的区间直接丢掉 */
  ranges.forEach(([a, b]) => blankLabels(a, b));
  ranges = ranges.filter(([a, b]) => plain.slice(a, b).join('') !== '');

  const byPos = new Map();
  keep.forEach(m => {
    if (!byPos.has(m.pos)) byPos.set(m.pos, []);
    byPos.get(m.pos).push(m.text);
  });
  const opens = new Map(), closes = new Map();
  ranges.forEach(([a, b]) => {
    opens.set(a, (opens.get(a) || 0) + 1);
    closes.set(b, (closes.get(b) || 0) + 1);
  });
  let out = '';
  const at = [], beforeClose = [];
  for (let p = 0; p <= plain.length; p++) {
    /* 选区末端贴在关门标记之前：否则下一次点按钮会把【/删】一起圈进去 */
    beforeClose[p] = out.length;
    for (let k = 0; k < (closes.get(p) || 0); k++) out += LBL + DEL_CLOSE;
    const ms = byPos.get(p);
    if (ms) out += ms.join('');
    for (let k = 0; k < (opens.get(p) || 0); k++) out += DEL_OPEN;
    at[p] = out.length;
    if (p < plain.length) out += plain[p];
  }
  return { text: out, start: at[ps], end: beforeClose[pe] };
}

/* 人工标新增：把输入框里选中的一段文字包成【新增】…（新增）【/新增】。
   选中的文字整段已经在【新增】里，再点一次就取消；只选中一部分时把两段并成一段。
   和标金/标删一样，只重写【新增】，【删】/【改】留在原来的纯文本位置上 */
function toggleNewMarks(raw, ss, se) {
  const s = String(raw == null ? '' : raw);
  const S = Math.max(0, Math.min(ss, se)), E = Math.max(ss, se);
  const plain = [], keep = [], toPlain = [];
  const TOK = [MARK_OPEN, MARK_CLOSE, DEL_OPEN, DEL_CLOSE, VAL_OPEN, VAL_CLOSE];
  let pi = 0, i = 0;
  while (i < s.length) {
    const tok = TOK.find(t => s.startsWith(t, i));
    if (tok) {
      for (let k = 0; k < tok.length; k++) toPlain[i + k] = pi;
      if (tok !== MARK_OPEN && tok !== MARK_CLOSE) keep.push({ pos: pi, text: tok });
      i += tok.length;
      continue;
    }
    toPlain[i] = pi;
    plain.push(s[i]);
    pi++; i++;
  }
  toPlain[s.length] = pi;
  const ps = toPlain[S] == null ? pi : toPlain[S];
  const pe = toPlain[E] == null ? pi : toPlain[E];
  if (pe <= ps) return { text: s, start: S, end: E };

  const spans = parseMarks(s).spans.slice();
  const LBL = '（新增）';
  const plainStr = plain.join('');
  const blankLabels = (a, b) => {
    for (let q = a; q < b; q++) {
      if (plainStr.slice(q, q + LBL.length) === LBL) {
        for (let k = q; k < q + LBL.length; k++) plain[k] = '';
      }
    }
    let y = b;
    while (plainStr.slice(y, y + LBL.length) === LBL) {
      for (let k = y; k < y + LBL.length; k++) plain[k] = '';
      y += LBL.length;
    }
  };
  spans.forEach(([a, b]) => blankLabels(a, b));
  const ov = spans.filter(([a, b]) => Math.min(pe, b) > Math.max(ps, a));
  const covered = ov.reduce((n, [a, b]) => n + Math.min(pe, b) - Math.max(ps, a), 0);
  let ranges;
  if (ov.length && covered >= (pe - ps) * 0.8) {
    ranges = spans.filter(r => !ov.includes(r));
  } else {
    ranges = spans.concat([[ps, pe]])
      .sort((x, y) => x[0] - y[0])
      .reduce((out, r) => {
        const last = out[out.length - 1];
        if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
        else out.push([r[0], r[1]]);
        return out;
      }, []);
  }
  ranges.forEach(([a, b]) => blankLabels(a, b));
  ranges = ranges.filter(([a, b]) => plain.slice(a, b).join('') !== '');

  const byPos = new Map();
  keep.forEach(m => {
    if (!byPos.has(m.pos)) byPos.set(m.pos, []);
    byPos.get(m.pos).push(m.text);
  });
  const opens = new Map(), closes = new Map();
  ranges.forEach(([a, b]) => {
    opens.set(a, (opens.get(a) || 0) + 1);
    closes.set(b, (closes.get(b) || 0) + 1);
  });
  let out = '';
  const at = [], beforeClose = [];
  for (let p = 0; p <= plain.length; p++) {
    beforeClose[p] = out.length;
    for (let k = 0; k < (closes.get(p) || 0); k++) out += LBL + MARK_CLOSE;
    const ms = byPos.get(p);
    if (ms) out += ms.join('');
    for (let k = 0; k < (opens.get(p) || 0); k++) out += MARK_OPEN;
    at[p] = out.length;
    if (p < plain.length) out += plain[p];
  }
  return { text: out, start: at[ps], end: beforeClose[pe] };
}

/* 人工标括号：把输入框里选中的一段文字包成 [ … ]（英文方括号）。
   选中文字的外层已经是 [ … ] 时再点一次即取消，两个方括号一起去掉；
   选中区间本身带着 [ ] 也按取消处理。方括号就是普通文字，出图时原样绘制。
   选择边界落在标记字符中间时贴到标记外侧，避免把【新增】等标记切开 */
function toggleBracket(raw, ss, se) {
  const s = String(raw == null ? '' : raw);
  const TOK = [MARK_OPEN, MARK_CLOSE, DEL_OPEN, DEL_CLOSE, VAL_OPEN, VAL_CLOSE];
  /* 返回覆盖下标 i 的标记区间 [起点, 终点)；i 不在标记内部时起点=终点=i */
  const tokAt = i => {
    for (let p = Math.max(0, i - 5); p < i; p++) {
      const t = TOK.find(t => s.startsWith(t, p) && p + t.length > i);
      if (t) return [p, p + t.length];
    }
    return [i, i];
  };
  let S = Math.max(0, Math.min(ss, se)), E = Math.max(ss, se);
  /* 起点落在标记内部 → 贴到标记起点；终点落在标记内部 → 贴到标记终点 */
  S = tokAt(S)[0];
  E = tokAt(E)[1];
  if (E <= S) return { text: s, start: ss, end: se };

  /* 取消：选中区间外面正好是一对方括号 */
  if (S > 0 && E < s.length && s[S - 1] === '[' && s[E] === ']') {
    return {
      text: s.slice(0, S - 1) + s.slice(S, E) + s.slice(E + 1),
      start: S - 1,
      end: E - 1
    };
  }
  /* 取消：选中区间自己就带着一对方括号 */
  if (s[S] === '[' && s[E - 1] === ']' && s.slice(S + 1, E - 1).indexOf('[') < 0
      && s.slice(S + 1, E - 1).indexOf(']') < 0) {
    return {
      text: s.slice(0, S) + s.slice(S + 1, E - 1) + s.slice(E),
      start: S,
      end: E - 2
    };
  }
  return {
    text: s.slice(0, S) + '[' + s.slice(S, E) + ']' + s.slice(E),
    start: S + 1,
    end: E + 1
  };
}

/* 与 wrapText 相同的预处理：数字和量词之间不留空格、剥离新增标记 */
function descPrepared(text) {
  return parseMarks(String(text == null ? '' : text)
    .replace(/(\d)\s+([张枚名点级秒个件次位只层星辰费])/g, '$1$2'));
}

function prepDesc(text) {
  return descPrepared(text).plain;
}

/* 需要着色的区间：成对标记 + 兼容旧写法「新增：…」到下一个分句符。
   s 是剥离标记后的纯文本，known 是同一份纯文本上由成对标记解析出的区间；
   s 里已经没有【新增】，必须靠 known 判断「（新增）」是否已被成对标记覆盖 */
function newSpans(s, known) {
  const out = (known || parseMarks(s).spans).map(sp => [sp[0], sp[1]]);
  /* 「…获得攻击力且【新增】临时等级+1」：承接新增内容的「且 / 并 / 还 /
     同时」也属于新增，区间向前扩展，读者一眼能看到新增从连词开始 */
  out.forEach(sp => {
    const head = s.slice(Math.max(0, sp[0] - 2), sp[0]);
    const m = head.match(/(?:同时|并且|且|并|还)$/);
    if (m) sp[0] -= m[0].length;
  });
  const re = /新增[：:]/g;
  let m;
  while ((m = re.exec(s))) {
    let end = s.length;
    for (let i = m.index + m[0].length; i < s.length; i++) {
      if ('；;。\n'.indexOf(s[i]) >= 0) { end = i; break; }
    }
    out.push([m.index, end]);
  }
  /* 只写了可见标签「（新增）」、漏了成对标记时兜底：
     新增的是一句括号说明（「持续5秒（不可叠加）（新增）」）就从括号本身开始，
     否则从最近的「且 / 并 / 同时 / 还」或分句符之后开始着色到「（新增）」末尾；
     连词本身属于新增，要包含进来 */
  const reTag = /（新增）/g;
  while ((m = reTag.exec(s))) {
    if (out.some(sp => m.index >= sp[0] && m.index < sp[1])) continue;
    let start = 0;
    const noteM = /（[^（）]{1,60}）$/.exec(s.slice(0, m.index));
    if (noteM) {
      start = m.index - noteM[0].length;
    } else {
      for (let i = m.index - 1; i >= 0; i--) {
        if ('；;。，,、：:\n'.indexOf(s[i]) >= 0) { start = i + 1; break; }
        if (s.startsWith('同时', i)) { start = i; break; }
        if ('且并还'.indexOf(s[i]) >= 0) { start = i; break; }
      }
    }
    while (start < m.index && /\s/.test(s[start])) start++;
    out.push([start, m.index + m[0].length]);
  }
  return out;
}

/* 换行后的每行 → 在原文中的下标区间（wrapText 的行都是原文的连续片段） */
function lineRanges(s, lines) {
  const out = [];
  let pos = 0;
  lines.forEach(l => {
    if (!l) { out.push([pos, pos]); return; }
    let i = s.indexOf(l, pos);
    if (i < 0) { out.push([-1, -1]); return; }
    pos = i + l.length;
    out.push([i, pos]);
  });
  return out;
}

/* 多块卡的分隔：块与块之间用空行分开，每块左侧画一个「上 / 左 / 下」三条边的
   浅灰细框（右侧不封口），读起来像分节，不像重点标注；
   上下边只拉到块首那一行的实际宽度（自适应） */
/* cutEnd / cutStart：这一块被分页从中间切开，切边不画横线（只留左竖），
   避免「半块」看起来像一个完整块 */
function blockDecor(ctx, lines, x, y, lh, fs, cutEnd, cutStart, src, rgs) {
  /* 框只包「调整前 → 调整后」这一对：按原文逻辑行定位，旧文上面一行是框外
     （档位名 / 说明），新文下面一行也在框外（新增说明等）。
     一个箭头一个框，单对照的卡也画，不再依赖空行分块 */
  const segs = [];
  let pos = 0;
  String(src || '').split('\n').forEach(t => { segs.push({ t, a: pos, b: pos + t.length }); pos += t.length + 1; });
  const isArrow = t => /^↓\s*调整后\s*↓$/.test(String(t || '').trim());
  const lineAt = ch => {
    for (let i = 0; i < rgs.length; i++) {
      const [a, b] = rgs[i];
      if (a >= 0 && ch >= a && ch < b) return i;
    }
    for (let i = 0; i < rgs.length; i++) if (rgs[i][0] >= ch) return i;
    return -1;
  };
  const frames = [];
  /* 一个块里只有一个「↓ 调整后 ↓」时，框要包住整块（旧文可能有多行，
     新文也可能有多行）；仍跳过块首的档位/说明标签和块尾的新增说明 */
  const isPureLabel = t => {
    const s = String(t || '').trim();
    return s.length <= 16 && /[：:]$/.test(s) && !/[。！？；，,、]/.test(s);
  };
  const isTailNote = t => /^(新增|优化|修复|说明|注[：:]|补充|调整了)/.test(String(t || '').trim());
  const arrowAt = [];
  segs.forEach((sg, i) => { if (isArrow(sg.t)) arrowAt.push(i); });
  arrowAt.forEach(i => {
    const oldSeg = segs[i - 1], newSeg = segs[i + 1];
    if (!oldSeg || !newSeg || !oldSeg.t.trim() || !newSeg.t.trim()) return;
    let a = i - 1, b = i + 1;
    let bs = i, be = i;
    while (bs > 0 && segs[bs - 1].t.trim()) bs--;
    while (be < segs.length - 1 && segs[be + 1].t.trim()) be++;
    if (arrowAt.filter(x => x >= bs && x <= be).length === 1) {
      a = bs; b = be;
      while (a < b && isPureLabel(segs[a].t)) a++;
      while (b > a && (isPureLabel(segs[b].t) || isTailNote(segs[b].t))) b--;
    }
    const ra = lineAt(segs[a].a), rb = lineAt(segs[b].b - 1);
    if (ra >= 0 && rb >= ra) frames.push([ra, rb]);
  });
  if (!frames.length) return;
  const left = x - fs * 0.34;
  const r = fs * 0.30;
  ctx.save();
  ctx.strokeStyle = 'rgba(31,78,121,0.55)';
  ctx.lineWidth = Math.max(3, fs * 0.09);
  frames.forEach(([a, b], fi) => {
    /* 上下边只拉到框内首行（旧文第一行）的宽度，不横贯整块；
       再设三个字的上限，首行是长句时也不会被拉成整行。
       中文冒号的字宽带一大段右侧留白，按字宽量会越过去，改用墨迹右边界 */
    const mt = ctx.measureText(lines[a]);
    const ink = (isFinite(mt.actualBoundingBoxRight) && mt.actualBoundingBoxRight > 0)
      ? mt.actualBoundingBoxRight : mt.width;
    const right = x + Math.min(ink + fs * 0.10, fs * 3);
    /* 上下留白对称：字形只占行高的一部分，行顶到字顶、字底到行底要各留一段。
       上边抬到 0.19lh、下边收到 0.81lh，两边视觉间距一致，也不会贴住上一行的档位名 */
    const y0 = y + a * lh - lh * 0.19;
    const y1 = y + b * lh + lh * 0.81;
    /* 续页开头即使是被切块的剩余句，也不会有箭头/框；这里出现的框都是完整的一对，
       所以上边照画。只有本页末尾被切开的最后一对，才不封下边 */
    const top = true;
    const bottom = !(cutEnd && fi === frames.length - 1);
    ctx.beginPath();
    if (top) {
      ctx.moveTo(right, y0);
      ctx.lineTo(left + r, y0);
      ctx.quadraticCurveTo(left, y0, left, y0 + r);
      ctx.lineTo(left, y1 - (bottom ? r : 0));
    } else {
      ctx.moveTo(left, y0);
      ctx.lineTo(left, y1 - (bottom ? r : 0));
    }
    if (bottom) {
      ctx.quadraticCurveTo(left, y1, left + r, y1);
      ctx.lineTo(right, y1);
    }
    ctx.stroke();
  });
  ctx.restore();
}

/* 档位标签：行首这些词只加粗到冒号为止（光杆标签整行加粗）。
   用 700 字重真加粗，再横向压缩回正常字宽，保持换行与分页 */
const DESC_LABEL_RE = /^(\s*)((?:[0-9]{1,3}级(?:技能|被动|普攻|主动|大招|奥义|效果|伤害)?|基础技能|被动技能|主动技能|技能前摇|技能后摇|攻击速度|攻击距离|攻击力|生命值|法力值|护盾|技能范围|冷却|消耗|技能任务|秘技任务|专属任务|技能|秘技|专属|被动|主动|奥义|绝技|觉醒|连携)(?:[：:]|$))/;

function descBoldLabel(line) {
  let rest = String(line || '');
  let out = '';
  for (let i = 0; i < 3; i++) {
    const m = rest.match(DESC_LABEL_RE);
    if (!m) break;
    out += m[0];
    rest = rest.slice(m[0].length);
  }
  return out;
}

/* 用与技能子条目相同的 700 字重画标签；按正常字宽横向压缩，保持原来的换行与分页 */
function descBoldLabelPaint(ctx, text, x, y, fs, color) {
  if (!text) return 0;
  const wN = ctx.measureText(text).width;
  ctx.save();
  setFont(ctx, fs, 700);
  const wB = ctx.measureText(text).width || wN;
  ctx.translate(x, y);
  ctx.scale(wB > 0 ? wN / wB : 1, 1);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
  return wN;
}

/* 说明文字按「新增」/【改】数值标记绘制，换行结果与 wrapText 完全一致。
   数值标记可再垫一层底色（valBg），先铺背景再写字，避免遮住相邻文字 */
function drawDescLines(ctx, lines, text, x, y, lh, base, hi, val, valBg, del, cutEnd, cutStart) {
  const pr = descPrepared(text);
  const src = pr.plain;
  const spans = newSpans(src, pr.spans);
  const vals = pr.vals;
  const dels = pr.dels;
  const cVal = val || hi;
  const cDel = del || '#9a9a9a';
  /* 「（删除）」这个注记只变灰、不划删除线（划掉会看成「不是删除」） */
  const lbls = [];
  dels.forEach(([a, b]) => {
    if (src.slice(b - 4, b) === '（删除）') lbls.push([b - 4, b]);
    else if (src.slice(b, b + 4) === '（删除）') lbls.push([b, b + 4]);
  });
  const rgs = lineRanges(src, lines);
  const fsz = /(\d+(?:\.\d+)?)px/.exec(ctx.font);
  const fs = fsz ? parseFloat(fsz[1]) : Math.round(lh * 0.65);
  blockDecor(ctx, lines, x, y, lh, fs, cutEnd, cutStart, src, rgs);
  lines.forEach((l, n) => {
    const rg = rgs[n];
    const mark = rg[0] >= 0 && (spans.length || vals.length || dels.length);
    if (l) {
      const lb = descBoldLabel(l);
      let lbW = 0;
      if (lb) {
        let lc = base;
        if (rg[0] >= 0) {
          const lead = lb.match(/^\s*/)[0].length;
          const gi = rg[0] + lead;
          if (spans.some(sp => gi >= sp[0] && gi < sp[1])) lc = hi;
          if (vals.some(v => gi >= v[0] && gi < v[1])) lc = cVal;
          if (dels.some(d => gi >= d[0] && gi < d[1]) || lbls.some(d => gi >= d[0] && gi < d[1])) lc = cDel;
        }
        lbW = descBoldLabelPaint(ctx, lb, x, y, fs, lc);
      }
      const rest = l.slice(lb ? lb.length : 0);
      if (!mark) {
        if (rest) {
          ctx.fillStyle = base;
          ctx.fillText(rest, x + lbW, y);
        }
      } else {
        /* 先按「颜色 + 是否数值 + 是否划删除线」切段 */
        const runs = [];
        let run = '', cur = null, curVal = false, curDel = false;
        for (let k = lb ? lb.length : 0; k < l.length; k++) {
          const gi = rg[0] + k;
          let col = spans.some(sp => gi >= sp[0] && gi < sp[1]) ? hi : base;
          const isVal = vals.some(v => gi >= v[0] && gi < v[1]);
          if (isVal) col = cVal;
          const isDel = dels.some(d => gi >= d[0] && gi < d[1]);
          const isLbl = lbls.some(d => gi >= d[0] && gi < d[1]);
          if (isDel || isLbl) col = cDel;
          const strike = isDel && !isLbl;
          if (cur === null) { cur = col; curVal = isVal; curDel = strike; run = l[k]; }
          else if (col === cur && isVal === curVal && strike === curDel) run += l[k];
          else {
            runs.push({ t: run, c: cur, v: curVal, d: curDel });
            cur = col; curVal = isVal; curDel = strike; run = l[k];
          }
        }
        if (run) runs.push({ t: run, c: cur, v: curVal, d: curDel });

        /* 数值段垫底色（左右各留一点内边距）；已删除的段不垫 */
        if (valBg) {
          const px = fs * 0.10, py = fs * 0.10, bh = fs * 1.18, br = fs * 0.26;
          let bx = x + lbW;
          runs.forEach(r => {
            const w = ctx.measureText(r.t).width;
            if (r.v && !r.d) {
              ctx.fillStyle = valBg;
              rr(ctx, bx - px, y - py, w + px * 2, bh, br);
              ctx.fill();
            }
            bx += w;
          });
        }

        /* 再写字；删除段横划一道删除线 */
        let cx = x + lbW;
        runs.forEach(r => {
          ctx.fillStyle = r.c;
          ctx.fillText(r.t, cx, y);
          const w = ctx.measureText(r.t).width;
          if (r.d) {
            ctx.strokeStyle = r.c;
            ctx.lineWidth = Math.max(1, fs * 0.05);
            ctx.beginPath();
            ctx.moveTo(cx, y + fs * 0.56);
            ctx.lineTo(cx + w, y + fs * 0.56);
            ctx.stroke();
          }
          cx += w;
        });
      }
    }
    y += lh;
  });
  return y;
}

/* 把条目按列数排成行：每行高度取该行最高块 */
function layoutGrid(items, cols, colW, measure) {
  const rows = [];
  for (let i = 0; i < items.length; i += cols) {
    const cells = items.slice(i, i + cols).map((it, k) => ({ it, idx: i + k, h: measure(it, colW) }));
    rows.push({ cells, h: Math.max(...cells.map(c => c.h)) });
  }
  return rows;
}

/* =======================  公告原文图片  ======================= */
/* 原文配图要画进 canvas，导出 PNG 靠 toBlob：图片跨域会让 canvas 变「脏」、导出直接失败，
   所以图片一律带 crossOrigin 加载。图床不放行 CORS 的（腾讯公告图床只给官网域名）走一次图片代理，
   代理回来的图同样可以导出；拿不到的图就只画文字，不画裂图 */
const NOTICE_IMGS = Object.create(null);        /* 原地址 → 已加载的 <img> */
const NOTICE_IMG_TASKS = Object.create(null);   /* 原地址 → 加载中的 Promise */
const NOTICE_IMG_FAIL = Object.create(null);    /* 两次都失败的地址，不再反复重试 */
const NOTICE_IMG_BAD_HOST = Object.create(null);

function noticeImgProxy(url) {
  return 'https://wsrv.nl/?url=' + encodeURIComponent(url) + '&output=png';
}

function loadNoticeImg(u) {
  const url = String(u || '').trim();
  if (!url) return Promise.resolve(null);
  if (NOTICE_IMGS[url]) return Promise.resolve(NOTICE_IMGS[url]);
  if (NOTICE_IMG_FAIL[url]) return Promise.resolve(null);
  if (NOTICE_IMG_TASKS[url]) return NOTICE_IMG_TASKS[url];
  let host = '';
  try { host = new URL(url, location.href).host; } catch (_) { /* 相对地址按当前页算 */ }
  const task = new Promise(resolve => {
    const attempt = (src, viaProxy) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';
      im.onload = () => { NOTICE_IMGS[url] = im; delete NOTICE_IMG_TASKS[url]; resolve(im); };
      im.onerror = () => {
        if (!viaProxy) {
          if (host) NOTICE_IMG_BAD_HOST[host] = true;
          attempt(noticeImgProxy(url), true);
          return;
        }
        NOTICE_IMG_FAIL[url] = true;
        delete NOTICE_IMG_TASKS[url];
        resolve(null);
      };
      im.src = src;
    };
    const useProxy = !!NOTICE_IMG_BAD_HOST[host];
    attempt(useProxy ? noticeImgProxy(url) : url, useProxy);
  });
  NOTICE_IMG_TASKS[url] = task;
  return task;
}

/* 条目能画的图（只认加载成功的；续页尾段不重复画，避免跨页出现两张一样的图） */
function itemImgs(it) {
  if (!it || it.splitTail || !Array.isArray(it.imgs)) return [];
  return it.imgs
    .map(u => NOTICE_IMGS[String(u || '').trim()])
    .filter(im => im && im.naturalWidth);
}

/* 一篇公告里所有图片地址（含棋手技能子条目） */
function noticeImgUrls(sections) {
  const out = [];
  const seen = Object.create(null);
  const take = it => {
    (Array.isArray(it && it.imgs) ? it.imgs : []).forEach(u => {
      const s = String(u || '').trim();
      if (s && !seen[s]) { seen[s] = true; out.push(s); }
    });
    (Array.isArray(it && it.kids) ? it.kids : []).forEach(take);
  };
  (sections || []).forEach(sec => (sec.groups || []).forEach(g => (g.items || []).forEach(take)));
  return out;
}

/* 导入后先把图拉下来；加载完成会自动重排（图片高度要算进卡片） */
function preloadNoticeImgs(sections) {
  const urls = noticeImgUrls(sections);
  if (!urls.length) return Promise.resolve();
  return Promise.all(urls.map(loadNoticeImg)).then(() => { scheduleRender(); });
}

/* 导出前等所有图加载完，否则导出的是没图的版面 */
function noticeImgsReady() {
  return Promise.all(Object.keys(NOTICE_IMG_TASKS).map(u => NOTICE_IMG_TASKS[u]));
}
