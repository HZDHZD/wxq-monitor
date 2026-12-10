/* 本文件由 公告提炼.html 拆出，按函数名定位（行号会漂移） */
/* ====================  压缩策略可调项（集中在这里，改这里就好） ==================== */
const COMPRESS_CFG = {
  /* 回退时中间那行分隔文字（整行金色） */
  fallbackSep: '↓ 调整后 ↓',
  /* 兼容旧配置位：变化段一律加方括号，这两个值现在只影响旧调用方的读取 */
  bracketMultiArrow: true,
  bracketAt: 2,
  /* 标金配对：箭头旁只剩一个数字时，改用箭头所在分句的文字去配对（关掉＝旧口径） */
  ctxBareClause: true,
};
/* 其余口径的单一来源：删除标记 DEL_OPEN/DEL_CLOSE 在 提炼_解析.js；
   【改】标记与标金粒度在 提炼_标金.js 的 VAL_OPEN / numHit。 */

/* ====================  可逆压缩核心 ====================
   输出只由下面几种记号组成，每种都有确定的还原语义：
     [旧 → 新]                  变化段；括号两侧都是完整片段，括号外的文字两版共用
     【删】旧（删除）【/删】      只存在于调整前
     【新增】新（新增）【/新增】  只存在于调整后
     ↓ 调整后 ↓                两段式；分隔行以上是旧文，以下是新文
   渲染出候选文字后，立刻用 cmpExpand 展开回两版原文逐字比对；文字（含数字）对不上
   就换写法，仍对不上退回两段式。这样公共前缀/后缀永远落在箭头外面，不会只写在一侧。 */

/* 一个数值 token：第N、小数、百分比、「/、~」数组、「+」串起来的复合值 */
const CMP_NUM = '第?[0-9]+(?:\\.[0-9]+)?[%％]?(?:[\\/／、~～][0-9]+(?:\\.[0-9]+)?[%％]?)*(?:[+＋][0-9]+(?:\\.[0-9]+)?[%％]?)*';
const CMP_TOKEN_RE = new RegExp(CMP_NUM + '|[A-Za-z]+|[\\s\\S]', 'g');
const CMP_VALUE_RE = new RegExp('^' + CMP_NUM + '$');
const CMP_OP_RE = /^[+＋\-−×*＊]$/;

function cmpTokens(s) {
  return String(s).match(CMP_TOKEN_RE) || [];
}
/* 有效字数（标点、空白、标记不算）：标金端判断「整句重写」时用 */
function bwEffLen(s) {
  return (String(s).match(/[^\s，。；：、！？（）()【】\[\]]/g) || []).length;
}
function bwLcsLen(x, y) {
  const m = x.length, n = y.length;
  let prev = new Array(n + 1).fill(0), cur = new Array(n + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) cur[j] = x[i - 1] === y[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    const t = prev; prev = cur; cur = t; cur.fill(0);
  }
  return prev[n];
}
function bwSim(x, y) {
  return (!x.length || !y.length) ? 0 : (2 * bwLcsLen(x, y)) / (x.length + y.length);
}
/* 两段文字最长的连续公共片段（字级）：太短说明两句话几乎没有成句的共同内容 */
function cmpCommonRun(x, y) {
  const xs = String(x), ys = String(y);
  const m = xs.length, n = ys.length;
  if (!m || !n) return 0;
  let prev = new Uint16Array(n + 1), cur = new Uint16Array(n + 1), best = 0;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      cur[j] = xs[i - 1] === ys[j - 1] ? prev[j - 1] + 1 : 0;
      if (cur[j] > best) best = cur[j];
    }
    const t = prev; prev = cur; cur = t; cur.fill(0);
  }
  return best;
}
/* 展开前只去掉【改】和不可见标记；【删】【新增】是还原语义的一部分，不能提前抹掉 */
function cmpScrub(s) {
  return String(s == null ? '' : s)
    .replace(/【\/?改】/g, '')
    .replace(/[\uE000-\uE004]/g, '');
}
/* 只用于比对：去掉所有标记、补白、标点，保留文字、数字和运算符 */
function cmpPlain(s) {
  return String(s == null ? '' : s)
    .replace(/【\/?(?:改|删|新增)】/g, '')
    .replace(/[\uE000-\uE004]/g, '');
}
function cmpSig(s) {
  return cmpPlain(s)
    .replace(/（新增）|（删除）/g, '')
    .replace(/[^\u4e00-\u9fa5A-Za-z0-9%＋+\-−×*＊/／~～]/g, '');
}

/* 整句最小改动对齐（不是只找最长公共片段）：
   匹配 0 分；替换 1 分；新开一段删除/新增 3 分、段内每字 1 分。
   这样「删两个字 + 保留四个字 + 补两个字」要开两段、代价 10 分，
   而整段替换只要 6 分——短语内部换位会自动合成一个 `[旧 → 新]`，
   不需要认识具体词，也没有「公共段多长才合并」的后处理阈值。 */
const CMP_SUB_COST = 1;
const CMP_GAP_OPEN = 3;
const CMP_GAP_EXT = 1;
const CMP_INF = 1e9;

function cmpBlocks(b, a) {
  const A = cmpTokens(b), B = cmpTokens(a);
  const n = A.length, m = B.length;
  /* 超长文本不做平方级对齐：调用方收到 null 会退回两段式 */
  if (n * m > 1500000) return null;
  const W = m + 1;
  const size = (n + 1) * W;
  const M = new Int32Array(size).fill(CMP_INF);
  const D = new Int32Array(size).fill(CMP_INF);
  const I = new Int32Array(size).fill(CMP_INF);
  M[0] = 0;
  for (let i = 1; i <= n; i++) D[i * W] = CMP_GAP_OPEN + (i - 1) * CMP_GAP_EXT;
  for (let j = 1; j <= m; j++) I[j] = CMP_GAP_OPEN + (j - 1) * CMP_GAP_EXT;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cur = i * W + j;
      const up = (i - 1) * W + j, left = i * W + j - 1, diag = (i - 1) * W + j - 1;
      M[cur] = Math.min(M[diag], D[diag], I[diag])
        + (A[i - 1] === B[j - 1] ? 0 : CMP_SUB_COST);
      D[cur] = Math.min(M[up] + CMP_GAP_OPEN, D[up] + CMP_GAP_EXT, I[up] + CMP_GAP_OPEN);
      I[cur] = Math.min(M[left] + CMP_GAP_OPEN, I[left] + CMP_GAP_EXT, D[left] + CMP_GAP_OPEN);
    }
  }
  /* 回溯：相同走 M；删除走 D；新增走 I */
  const ops = [];
  let i = n, j = m;
  const last = (n + 1) * W - 1;
  let st = (M[last] <= D[last] && M[last] <= I[last]) ? 'M' : (D[last] <= I[last] ? 'D' : 'I');
  while (i > 0 || j > 0) {
    if (st === 'M' && i > 0 && j > 0) {
      ops.push(A[i - 1] === B[j - 1]
        ? { k: 'same', t: A[i - 1] }
        : { k: 'sub', a: A[i - 1], b: B[j - 1] });
      i--; j--;
      const dg = i * W + j, best = Math.min(M[dg], D[dg], I[dg]);
      st = M[dg] === best ? 'M' : (D[dg] === best ? 'D' : 'I');
    } else if (st === 'D' && i > 0) {
      ops.push({ k: 'del', a: A[i - 1] });
      const up = (i - 1) * W + j;
      const best = Math.min(M[up] + CMP_GAP_OPEN, D[up] + CMP_GAP_EXT, I[up] + CMP_GAP_OPEN);
      st = M[up] + CMP_GAP_OPEN === best ? 'M' : (D[up] + CMP_GAP_EXT === best ? 'D' : 'I');
      i--;
    } else if (st === 'I' && j > 0) {
      ops.push({ k: 'ins', b: B[j - 1] });
      const left = i * W + j - 1;
      const best = Math.min(M[left] + CMP_GAP_OPEN, I[left] + CMP_GAP_EXT, D[left] + CMP_GAP_OPEN);
      st = M[left] + CMP_GAP_OPEN === best ? 'M' : (I[left] + CMP_GAP_EXT === best ? 'I' : 'D');
      j--;
    } else if (i > 0) { st = 'D'; }
    else { st = 'I'; }
  }
  ops.reverse();
  const raw = [];
  const push = (k, t) => {
    const lastRun = raw[raw.length - 1];
    if (lastRun && lastRun.k === k) { lastRun.t += t; return; }
    raw.push({ k, t });
  };
  ops.forEach(o => {
    if (o.k === 'same') push('same', o.t);
    else if (o.k === 'del') push('old', o.a);
    else if (o.k === 'ins') push('new', o.b);
    else { push('old', o.a); push('new', o.b); }
  });
  /* 相邻的 old/new 合成一个变化块 */
  let blocks = [];
  raw.forEach(r => {
    if (r.k === 'same') { blocks.push({ k: 'same', t: r.t }); return; }
    const last = blocks[blocks.length - 1];
    if (last && last.k === 'chg') {
      if (r.k === 'old') last.old += r.t; else last.new += r.t;
    } else blocks.push({ k: 'chg', old: r.k === 'old' ? r.t : '', new: r.k === 'new' ? r.t : '' });
  });
  /* 变化块两侧都是「数值 + 尾巴」时（左侧数值后还挂着一截文字、右侧只剩新数值）：
     把数值先对成一对，剩下的尾巴单独标删除/新增。否则整块含逗号会被判成
     「不能压箭头」，整条白退回两段式 */
  const splitNum = [];
  blocks.forEach(b => {
    if (b.k === 'chg' && b.old && b.new) {
      const mo = new RegExp('^(' + CMP_NUM + ')([\\s\\S]*)$').exec(b.old);
      const mn = new RegExp('^(' + CMP_NUM + ')([\\s\\S]*)$').exec(b.new);
      if (mo && mn && mo[1] !== mn[1] && (mo[2] || mn[2])) {
        splitNum.push({ k: 'chg', old: mo[1], new: mn[1] });
        if (mo[2]) splitNum.push({ k: 'chg', old: mo[2], new: '' });
        if (mn[2]) splitNum.push({ k: 'chg', old: '', new: mn[2] });
        return;
      }
    }
    splitNum.push(b);
  });
  blocks = splitNum;
  /* 只差标点的变化块不画箭头：标点只是排版，展开比对时也不计；
     并入两侧共用的文字，避免出现「【删】，（删除）【/删】」这种噪音 */
  const normed = [];
  blocks.forEach(b => {
    if (b.k === 'chg' && !/[\u4e00-\u9fa5A-Za-z0-9]/.test(b.old + b.new)) {
      const t = b.new || b.old;
      const last = normed[normed.length - 1];
      if (last && last.k === 'same') last.t += t;
      else normed.push({ k: 'same', t });
      return;
    }
    const last = normed[normed.length - 1];
    if (b.k === 'same' && last && last.k === 'same') { last.t += b.t; return; }
    normed.push(b);
  });
  blocks = normed;
  /* 两个变化块之间只隔着运算符（70+120% → 100+130%）时合成一个变化块：
     「+」两边的数一起换，不能拆成两个箭头 */
  for (let k = 1; k < blocks.length - 1; k++) {
    const gap = blocks[k], p = blocks[k - 1], q = blocks[k + 1];
    if (gap.k !== 'same' || p.k !== 'chg' || q.k !== 'chg') continue;
    if (!/^[\s+＋\-−×*＊]+$/.test(gap.t)) continue;
    p.old += gap.t + q.old;
    p.new += gap.t + q.new;
    blocks.splice(k, 2);
    k = Math.max(0, k - 2);
  }
  /* 变化段前面的正负号/连接号并进变化段（攻击力+10 → +20）：
     符号前不是数字时它是数值的一部分，留在公共前缀里会让右侧丢掉符号 */
  for (let k = 1; k < blocks.length; k++) {
    const ch = blocks[k], prev = blocks[k - 1];
    if (ch.k !== 'chg' || prev.k !== 'same' || !prev.t) continue;
    const sym = prev.t[prev.t.length - 1];
    if (!CMP_OP_RE.test(sym)) continue;
    if (/[0-9%％.．]/.test(prev.t[prev.t.length - 2] || '')) continue;
    if (!/^[0-9]/.test(ch.old) || !/^[0-9]/.test(ch.new)) continue;
    prev.t = prev.t.slice(0, -1);
    ch.old = sym + ch.old;
    ch.new = sym + ch.new;
  }
  return blocks;
}

const cmpDel = s => '【删】' + s + '（删除）【/删】';
const cmpAdd = s => '【新增】' + s + '（新增）【/新增】';

/* 渲染变化块；两侧都有文字时一律写成「[旧 → 新]」 */
function cmpRenderBlocks(blocks) {
  let out = '';
  for (const b of blocks) {
    if (b.k === 'same') { out += b.t; continue; }
    const o = b.old, n = b.new;
    if (!o) {
      /* 纯追加：句首标点是原句和追加内容之间的停顿，留在新增区间外面 */
      const lead = (n.match(/^[。！？；，、\s]+/) || [''])[0];
      if (lead) out += lead;
      if (n.slice(lead.length)) out += cmpAdd(n.slice(lead.length));
      continue;
    }
    if (!n) { out += cmpDel(o); continue; }
    /* 一侧只有标点/连接符（顿号换「和」这类）：不是数值替换，读成箭头会别扭，
       整条退回两段式 */
    if (!/[\u4e00-\u9fa5A-Za-z0-9]/.test(o) || !/[\u4e00-\u9fa5A-Za-z0-9]/.test(n)) return '';
    /* 跨句/带分句标点的替换不压箭头（一个箭头不能从一句话跨到另一句，也不能紧贴
       逗号分号），整条改走两段式；纯数组里的「、」属于数值本身，不算标点 */
    if (/[，,。；;：:\n]/.test(o + n)) return '';
    /* 方括号/箭头本身出现在被替换文字里时没法无歧义还原 */
    if (/[\[\]→]/.test(o + n)) return '';
    out += '[' + o + ' → ' + n + ']';
  }
  return out;
}

/* 展开：把压缩文字还原成 { before, after }；遇到无法唯一还原的写法返回 null */
function cmpExpand(text) {
  let t = cmpScrub(text);
  const sepRe = /\n?↓\s*调整后\s*↓\n?/;
  const segs = t.split(sepRe);
  if (segs.length > 2) return null;
  if (segs.length === 2) return { before: segs[0], after: segs[1] };
  let before = '', after = '', i = 0;
  while (i < t.length) {
    if (t.startsWith('【删】', i)) {
      const j = t.indexOf('【/删】', i + 3);
      if (j < 0) return null;
      before += t.slice(i + 3, j).replace(/（删除）$/, '');
      i = j + 4;
      continue;
    }
    if (t.startsWith('【新增】', i)) {
      const j = t.indexOf('【/新增】', i + 4);
      if (j < 0) return null;
      after += t.slice(i + 4, j).replace(/（新增）$/, '');
      i = j + 5;
      continue;
    }
    if (t[i] === '[') {
      const j = t.indexOf(']', i + 1);
      if (j < 0) return null;
      const inner = t.slice(i + 1, j);
      const ai = inner.indexOf('→');
      if (ai < 0 || inner.indexOf('→', ai + 1) >= 0) return null;
      before += inner.slice(0, ai).replace(/\s+$/, '');
      after += inner.slice(ai + 1).replace(/^\s+/, '');
      i = j + 1;
      continue;
    }
    before += t[i];
    after += t[i];
    i++;
  }
  return { before, after };
}

/* 校验一段输出能否逐字还原成两版原文（标点只作排版，不参与比对） */
function cmpVerify(out, b, a) {
  const r = cmpExpand(out);
  if (!r) return false;
  return cmpSig(r.before) === cmpSig(b) && cmpSig(r.after) === cmpSig(a);
}

/* 结构校验：变化块必须落在整句范围内，箭头两侧必须来自同序号分句。
   防的是「跨逗号借字」：划掉前半句、把新值接到后半句的数值上
   （炸弹伤害…，弹坑伤害… → 炸弹… 会把「弹坑」的 100% 借来配新值）。
   箭头两侧必须在两侧的同序号分句里；增删块不许切在数字和单位之间。 */
function cmpAlignOk(blocks) {
  const SEP = /[，,；;。！？]/;
  const bs = [], as = [];
  blocks.forEach(bl => {
    if (bl.k === 'same') { bs.push(bl.t); as.push(bl.t); }
    else { if (bl.old) bs.push(bl.old); if (bl.new) as.push(bl.new); }
  });
  const B = bs.join(''), A = as.join('');
  const clauseNo = (s, pos) => { let n = 0; for (let i = 0; i < pos && i < s.length; i++) if (SEP.test(s[i])) n++; return n; };
  /* 数字和量词被切开（80点 → 80【删】点）：这是把「数值+单位」拆到了标记两侧，
     读起来像换了单位，实为换数值。所有增删块都不许从这里下刀。 */
  const QTY = /[点层秒张个枚道格次件名位只条回合级星]/;
  const splitsQty = (s, pos, text) => {
    if (!text) return false;
    return pos > 0 && /[0-9%％]/.test(s[pos - 1]) && QTY.test(text[0]);
  };
  /* 整句删除 / 新增会把后面的分句序号整体挪位，箭头比对时按已删/已增的整句数折算 */
  const ANCHOR = /[，,；;。！？：:]/;
  const span = s => (String(s).match(/[，,；;。！？]/g) || []).length;
  const anchored = (s, pos, len) => pos <= 0 || ANCHOR.test(s[pos - 1]) || pos + len >= s.length || ANCHOR.test(s[pos + len]);
  /* 纯新增段：用来识别「搬家」——旧文原样出现在别处新增里，说明它只是挪了位置 */
  const insTexts = blocks.filter(bl => bl.k === 'chg' && !bl.old && bl.new).map(bl => bl.new);
  let pb = 0, pa = 0, dShift = 0, iShift = 0;
  for (const bl of blocks) {
    if (bl.k === 'same') { pb += bl.t.length; pa += bl.t.length; continue; }
    const o = bl.old || '', nw = bl.new || '';
    if (o && nw) {
      /* 箭头两侧必须来自两侧的同序号分句，否则就是把别的分句的数值借来配对 */
      if (clauseNo(B, pb) - dShift !== clauseNo(A, pa) - iShift) return false;
      /* 旧文整段原样出现在别处的新增里＝搬家，不是替换；给箭头会把位置读反
         （加时赛Ⅰ的那句搬到Ⅱ，却被配成「获得20%… → 持续15秒」） */
      if ((o.match(/[\u4e00-\u9fa5]/g) || []).length >= 4 && insTexts.some(t => t.indexOf(o) >= 0)) return false;
    } else if (o) {
      if (splitsQty(B, pb, o)) return false;
      if (anchored(B, pb, o.length)) dShift += span(o);
    } else if (nw) {
      if (splitsQty(A, pa, nw)) return false;
      if (anchored(A, pa, nw.length)) iShift += span(nw);
    }
    pb += o.length; pa += nw.length;
  }
  return true;
}

/* 分句级配对：句首对象名优先（公告总是先写对象再写内容），配不上的整句标删/增；
   同一段既有删又有增＝这段对不上，返回空串让调用方退回两段式。 */
function cmpClauses(b, a) {
  const bs = splitClausesSep(b), as = splitClausesSep(a);
  const n = bs.length, m = as.length;
  if (n < 2 && m < 2) return '';
  const cache = new Map();
  const pairAt = (i, j) => {
    const k = i + ',' + j;
    if (cache.has(k)) return cache.get(k);
    const out = cmpTry(bs[i].t, as[j].t);
    cache.set(k, out);
    return out;
  };
  /* 数字先抹成 #：回合8→回合4、35秒→20秒 仍是同一句，不能被当成不相似 */
  const maskNum = s => String(s).replace(/[0-9]+(?:[%％])?/g, '#');
  const labelOf = s => { const m = /^([^：:]{1,10})[：:]/.exec(String(s).trim()); return m ? m[1] : ''; };
  const score = (x, y) => {
    const X = maskNum(x), Y = maskNum(y);
    const L = Math.min(X.length, Y.length);
    let k = 0;
    while (k < L && X[k] === Y[k]) k++;
    /* 段名相同（「加时赛Ⅱ阶段：」对「加时赛Ⅱ阶段：」）优先于纯文本巧合 */
    const lb = labelOf(x), rb = labelOf(y);
    return k / Math.max(1, L) + 0.5 * clauseSim(X, Y) + (lb && lb === rb ? 1 : 0);
  };
  const NEG = -1e9;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(NEG));
  const bk = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
  dp[0][0] = 0;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const c0 = dp[i][j];
      if (c0 <= NEG / 2) continue;
      if (i < n && j < m) {
        const out = pairAt(i, j);
        const sc = score(bs[i].t, as[j].t);
        /* 相似度太低的两句不当同一件事：宁可整句删 + 整句增，也不要硬配 */
        if (out && sc >= 0.5) {
          const cc = c0 + sc;
          if (cc > dp[i + 1][j + 1]) { dp[i + 1][j + 1] = cc; bk[i + 1][j + 1] = ['m', i, j]; }
        }
      }
      if (i < n && c0 - 1 > dp[i + 1][j]) { dp[i + 1][j] = c0 - 1; bk[i + 1][j] = ['d', i]; }
      if (j < m && c0 - 1 > dp[i][j + 1]) { dp[i][j + 1] = c0 - 1; bk[i][j + 1] = ['i', j]; }
    }
  }
  if (dp[n][m] <= NEG / 2) return '';
  const steps = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    const s = bk[i][j];
    if (!s) return '';
    if (s[0] === 'm') { steps.unshift({ k: 'm', i: s[1], j: s[2] }); i--; j--; }
    else if (s[0] === 'd') { steps.unshift({ k: 'd', i: s[1] }); i--; }
    else { steps.unshift({ k: 'i', j: s[1] }); j--; }
  }
  /* 相邻的整句删除 / 新增合成一块，不按逗号拆碎 */
  const merged = [];
  steps.forEach(s => {
    const g = s.k === 'm' ? null : s.k;
    const last = merged[merged.length - 1];
    if (g && last && last.k === g) last.items.push(g === 'd' ? s.i : s.j);
    else merged.push(g ? { k: g, items: [g === 'd' ? s.i : s.j] } : { k: 'm', i: s.i, j: s.j });
  });
  /* 一侧整句删、另一侧整句增＝这段是重写，退回两段式；
     但删掉的句子原样出现在新增里是「搬家」，允许按删 + 增写出来 */
  const gapText = g => g.items.map((k, idx) => {
    const side = g.k === 'd' ? bs[k] : as[k];
    return side.t + (idx < g.items.length - 1 ? (side.sep || '，') : '');
  }).join('');
  const trimTail = s => String(s).replace(/[，,；;。！？：:\s]+$/, '').trim();
  const hasDel = merged.some(x => x.k === 'd'), hasIns = merged.some(x => x.k === 'i');
  if (hasDel && hasIns) {
    const insGaps = merged.filter(x => x.k === 'i').map(gapText).map(trimTail);
    const moved = merged.filter(x => x.k === 'd').every(g => {
      const t = trimTail(gapText(g));
      return t && insGaps.some(x => x.includes(t));
    });
    if (!moved) return '';
  }
  let out = '';
  for (const s of merged) {
    if (s.k === 'm') {
      const piece = pairAt(s.i, s.j);
      if (!piece) return '';
      out += piece + (as[s.j].sep || '');
    } else if (s.k === 'd') {
      let txt = '';
      s.items.forEach((k, idx) => {
        txt += bs[k].t;
        if (idx < s.items.length - 1) txt += bs[k].sep || '，';
      });
      out += cmpDel(txt) + (bs[s.items[s.items.length - 1]].sep || '');
    } else {
      let txt = '';
      s.items.forEach((k, idx) => {
        txt += as[k].t;
        if (idx < s.items.length - 1) txt += as[k].sep || '，';
      });
      out += cmpAdd(txt) + (as[s.items[s.items.length - 1]].sep || '');
    }
  }
  if (!/[。！？]$/.test(out)) out += '。';
  const tb = bs.map(x => x.t).join(''), ta = as.map(x => x.t).join('');
  return cmpVerify(out, tb, ta) ? out : '';
}

/* 相邻的变化块合成一个箭头（「[40 → 15]【删】点物理攻击力…【新增】临时等级」→ 一个大箭头）：
   中间没有被保留文字隔开、合成后两侧都有内容、且不含分句标点时才合并，
   避免把「数字+单位」拆到标记两侧 */
function cmpMergeChg(blocks) {
  const out = [];
  const flush = run => {
    if (run.length < 2) { out.push(...run); return; }
    const oldT = run.map(x => x.old || '').join('');
    const newT = run.map(x => x.new || '').join('');
    if (oldT && newT && !/[，,；;。！？]/.test(oldT) && !/[，,；;。！？]/.test(newT)) {
      out.push({ k: 'chg', old: oldT, new: newT });
    } else {
      out.push(...run);
    }
  };
  let run = [];
  blocks.forEach(bl => {
    if (bl.k === 'chg') { run.push(bl); return; }
    flush(run);
    run = [];
    out.push(bl);
  });
  flush(run);
  return out;
}

/* 箭头把并列连词吞进去了：一侧以「并/且/同时/还/以及/另外/此外」起头、另一侧不是。
   这是并列补充被当成同位置替换，读者看不出它还并到哪一句
   （「并携带3件适配装备 → 该等级每回合+40」）；连词是两侧公共文字时落在箭头外面，不受影响。
   命中时不画整条箭头，交给分句配对，仍不行就退回两段式。 */
const CMP_CONJ_LEAD = /^(并且|并|且|同时|还|以及|另外|此外)/;
function cmpSwallowsConj(blocks) {
  return blocks.some(x => x.k === 'chg' && x.old && x.new
    && ((CMP_CONJ_LEAD.test(x.old) && !CMP_CONJ_LEAD.test(x.new))
      || (CMP_CONJ_LEAD.test(x.new) && !CMP_CONJ_LEAD.test(x.old))));
}

/* 尝试压缩一对文字：成功返回可还原的压缩结果，失败返回空串（调用方退回两段式） */
function cmpTry(b0, a0) {
  const stripAdj = s => String(s || '').trim()
    .replace(/^调整[前后][：:]?\s*/, '')
    .replace(/[；;。\s]+$/, '');
  const b = stripAdj(b0), a = stripAdj(a0);
  if (!b || !a) return '';
  if (b === a) return b;
  const blocks = cmpBlocks(b, a);
  /* 超长文本不做平方级对齐，直接退回两段式 */
  if (!blocks) return '';
  /* 两版几乎没有成句的共同内容＝整段重写，两段式比满屏括号箭头清楚 */
  if (Math.min(b.length, a.length) >= 12 && cmpCommonRun(b, a) < 6) return '';
  /* 两侧都要改、且改动的字占到一半以上：两句话说的已经不是同一件事，
     零散对齐会把句子切成单字碎块；整条退回两段式。
     纯删除/纯追加不算（那是清楚的一侧标注，读得出来） */
  const changed = blocks.filter(x => x.k === 'chg' && x.old && x.new)
    .reduce((s, x) => s + Math.max(x.old.length, x.new.length), 0);
  if (Math.max(b.length, a.length) >= 16 && changed / Math.max(b.length, a.length) > 0.55) return '';
  /* 变化块很多、夹在中间的公共文字又很短：对齐被切碎了（每块只剩一两个字），
     拼出来虽然可还原但读不成句，退回两段式 */
  const chgN = blocks.filter(x => x.k === 'chg').length;
  const sameRuns = blocks.filter(x => x.k === 'same');
  if (chgN >= 4 && Math.max(b.length, a.length) >= 16
    && sameRuns.length && sameRuns.reduce((s, x) => s + x.t.length, 0) / sameRuns.length < 4) return '';
  if (blocks.filter(x => x.k === 'chg').length > 8) return '';
  /* 单个汉字的变化块（【删】的 / [的 → 牌]）：切得太碎，读起来像乱码；
     数值一直是有意义的单字（5 → 3），不受这条限制 */
  const tiny = s => !CMP_VALUE_RE.test(s) && String(s).replace(/\s/g, '').length < 2;
  if (blocks.some(x => x.k === 'chg' && ((x.old && tiny(x.old)) || (x.new && tiny(x.new))))) return '';
  const merged = cmpMergeChg(blocks);
  const out = cmpRenderBlocks(merged);
  if (out && cmpVerify(out, b, a)) {
    if (cmpAlignOk(merged) && !cmpSwallowsConj(merged)) return out;
    /* 整行对齐借了别的分句的字，或箭头把并列连词吞掉了：
       改用分句配对重写；仍不合格就退两段式 */
    const alt = cmpClauses(b, a);
    return (alt && cmpVerify(alt, b, a)) ? alt : '';
  }
  return '';
}

/* 两段式：内容一字不动，旧版、新版各成一段 */
function dLayout(b, a) {
  const para = s => {
    const t = String(s).trim().replace(/[。！？]$/, '').replace(/[，,、；;：:]+$/, '');
    if (!t) return '';
    if (/^[0-9.%％+\-−×\/、~～\s]+$/.test(t)) return t;
    return t + '。';
  };
  return para(b) + '\n【改】' + COMPRESS_CFG.fallbackSep + '【/改】\n' + para(a);
}
/* 两段式 + 前缀：前缀是两版共用的上下文，只在对照块上方出现一次，
   ↓ 下面直接写新文，不再重复标签 / 档位（2026-12-04 用户定） */
function layoutWithPrefix(pfx, b, a) {
  const lead = pfx ? pfx + '\n' : '';
  return dLayout(lead + b, a);
}

/* 一对文字的最终写法：可还原的压缩 → 两段式 */
function compressPair(b, a) {
  b = String(b == null ? '' : b);
  a = String(a == null ? '' : a);
  if (!b.trim() || !a.trim() || b.trim() === a.trim()) return b || a;
  const got = cmpTry(b, a);
  if (got) return got;
  return BIG_OPEN + dLayout(b, a) + BIG_CLOSE;
}

/* ====================  箭头统一出口 ==================== */
/* 复合值两侧相同的前缀提到方括号外（「[100+125% → 100+200%]」→「100+[125% → 200%]」）：
   括号里只剩真正变化的数值，读起来更直接，还原语义不变 */
function factorArrowPrefix(text) {
  return String(text || '').replace(
    /\[([0-9]+(?:\.[0-9]+)?[%％]?[+＋])([^\[\]\n]+?) → \1([^\[\]\n]+?)\]/g,
    '$1[$2 → $3]'
  );
}
/* 变化段在压缩时已经全部加过方括号；这里只做复合值前缀外提，
   不再改括号边界，避免把可还原的写法拆成有歧义的箭头 */
function finalizeArrows(text) {
  return factorArrowPrefix(text);
}

/* 原文一侧的行（去掉单独成行的「调整前/调整后」标签） */
function rawSideLines(arr) {
  return arr.map(s => String(s).trim())
    .filter(s => s && !/^调整[前后][：:]?$/.test(s));
}

/* 「调整前/调整后」两侧逐行都是完整句（以 。！？ 结尾）、行数也一一对应：
   原文就是按行列举，压缩后仍要一行一句，不能拼成一段 */
function isSentenceLines(rawBefore, rawAfter) {
  const full = arr => arr.length > 1 && arr.every(s => /[。！？]$/.test(s));
  return rawBefore.length === rawAfter.length && full(rawBefore) && full(rawAfter);
}

/* 前缀行拼成一段：上一行已经带收尾标点时不再补「；」 */
function composePrefix(prefixLines) {
  return (prefixLines || []).map(s => String(s).trim()).filter(Boolean)
    .reduce((all, s, i, arr) => {
      if (!i) return s;
      const prev = String(arr[i - 1]);
      if (/[：:]\s*$/.test(prev)) return all + '\n' + s;
      return all + (/[。！？；;，,、]\s*$/.test(prev) ? '' : '；') + s;
    }, '').replace(/[；;。\s]+$/, '').trim();
}
/* 前缀和正文第一个词重复（「初始法力值：初始法力值为60…」）：
   去掉正文里重复的标签，读成「初始法力值：60…」 */
function stripPfxDup(text, pfx) {
  if (!pfx || /[：:]/.test(pfx) || !String(text).startsWith(pfx)) return { text, cut: false };
  const tail = String(text).slice(pfx.length).replace(/^(?:为|是)\s*/, '');
  if (!tail || /^[，,。；;：:]/.test(tail)) return { text, cut: false };
  return { text: tail, cut: true };
}
/* 前缀 + 正文的排版（冒号/换行/句号），沿用原来的读法 */
function assemblePrefix(pfx, body, pfxEnd) {
  body = String(body).replace(/[：:；;]\s*$/, '');
  if (!body) return pfx ? pfx.replace(/[：:]\s*$/, '') + '。' : '';
  const dup = stripPfxDup(body, pfx);
  if (dup.cut) body = dup.text;
  const end = /[。！？][\uE003]*$/.test(body) ? '' : '。';
  if (!pfx) return body + end;
  if (pfxEnd) return pfx + '。' + body + end;
  if (/[，,、]$/.test(pfx)) return pfx + body + end;
  if (/[：:]$/.test(pfx)) return pfx + (body.includes('\n') ? '\n' : '') + body + end;
  const pfxTail = pfx.split(/[：:]/).pop() || '';
  const br = body.includes('\n') ? '\n' : '';
  return pfx + (/[：:]/.test(pfx) && pfxTail.length <= 12 ? '，' : '：') + br + body + end;
}

/* 多行、行数不等：先按整行相同 / 对象名 / 句首长前缀配对，多出来的整行标新增或删除；
   有配不上的行就退回两段式（不猜）。 */
function composeLoosePairs(pfx, before, after) {
  const norm = s => String(s).replace(/\s/g, '');
  const lcp = (x, y) => {
    const L = Math.min(x.length, y.length);
    let k = 0;
    while (k < L && x[k] === y[k]) k++;
    return k;
  };
  const label = s => {
    const m = /^([^，,。；：:]{1,12})[：:]/.exec(String(s).trim());
    return m ? m[1] : '';
  };
  const n = before.length, m = after.length;
  const usedB = new Array(n).fill(false);
  const pairOfA = new Array(m).fill(-1);
  for (let j = 0; j < m; j++) {
    for (let i = 0; i < n; i++) {
      if (!usedB[i] && norm(before[i]) === norm(after[j])) { usedB[i] = true; pairOfA[j] = i; break; }
    }
  }
  for (let j = 0; j < m; j++) {
    if (pairOfA[j] >= 0) continue;
    const l = label(after[j]);
    if (!l) continue;
    for (let i = 0; i < n; i++) {
      if (!usedB[i] && label(before[i]) === l) { usedB[i] = true; pairOfA[j] = i; break; }
    }
  }
  for (let j = 0; j < m; j++) {
    if (pairOfA[j] >= 0) continue;
    let best = -1, bestLen = 0;
    for (let i = 0; i < n; i++) {
      if (usedB[i]) continue;
      const L = lcp(before[i], after[j]);
      if (L > bestLen) { bestLen = L; best = i; }
    }
    if (best >= 0 && bestLen >= Math.max(6, Math.min(norm(before[best]).length, norm(after[j]).length) * 0.4)) {
      usedB[best] = true;
      pairOfA[j] = best;
    }
  }
  const lines = [];
  let bi = 0;
  for (let j = 0; j < m; j++) {
    const i = pairOfA[j];
    if (i < 0) { lines.push(cmpAdd(after[j])); continue; }
    if (i < bi) return '';
    while (bi < i) { lines.push(cmpDel(before[bi])); bi++; }
    const got = cmpTry(before[i], after[j]);
    if (!got) return '';
    lines.push(got);
    bi = i + 1;
  }
  while (bi < n) { lines.push(cmpDel(before[bi])); bi++; }
  if (!lines.length) return '';
  const body = lines.join('\n');
  const bTxt = before.join('\n'), aTxt = after.join('\n');
  const out = assemblePrefix(pfx, body, false);
  const cut = stripPfxDup(body, pfx).cut;
  const tgtB = (pfx ? pfx : '') + (cut ? stripPfxDup(bTxt, pfx).text : bTxt);
  const tgtA = (pfx ? pfx : '') + (cut ? stripPfxDup(aTxt, pfx).text : aTxt);
  return cmpVerify(out, tgtB, tgtA) ? out : '';
}

/* 前缀（「基础技能」「10级」）与变化正文拼接 */
function composeDesc(prefixLines, before, after, opts) {
  before = (before || []).map(s => String(s).trim()).filter(Boolean);
  after = (after || []).map(s => String(s).trim()).filter(Boolean);
  const pfxLines = (prefixLines || []).map(s => String(s).trim()).filter(Boolean);
  const pfx = composePrefix(pfxLines);
  if (!before.length && !after.length) return '';
  const pair = (b, a) => cmpTry(b, a) || (BIG_OPEN + dLayout(b, a) + BIG_CLOSE);
  /* 两侧行数不等、又都不是单行：说明有一整行被加上/删掉。跨行做 LCS 会让
     相邻两行的对象名互相错位，读起来是错的；整段退回两段式 */
  if (before.length !== after.length && (before.length > 1 || after.length > 1)) {
    const loose = composeLoosePairs(pfx, before, after);
    return loose || layoutWithPrefix(pfx, before.join('\n'), after.join('\n'));
  }
  let body = '', bTxt = '', aTxt = '';
  if (before.length && after.length && before.length === after.length) {
    /* 行数一一对应：逐行压，保留换行；行 i 只和行 i 配对，不做跨行搬移 */
    body = before.map((b, i) => pair(b, after[i])).join('\n');
    bTxt = before.join('\n');
    aTxt = after.join('\n');
  } else if (!before.length) {
    body = after.join('\n');
    aTxt = after.join('\n');
  } else if (!after.length) {
    body = before.join('\n');
    bTxt = before.join('\n');
  } else {
    body = pair(before.join('；'), after.join('；'));
    bTxt = before.join('；');
    aTxt = after.join('；');
  }
  /* 只要有一小段退回两段式，整条对照一起退回：旧文、新文各写全 */
  if (body.includes(COMPRESS_CFG.fallbackSep)) {
    return layoutWithPrefix(pfx, before.join('\n'), after.join('\n'));
  }
  const pfxEnd = /[。！？]\s*$/.test(pfxLines[pfxLines.length - 1] || '');
  const out = assemblePrefix(pfx, body, pfxEnd);
  /* 排版完成后整段展开校验：前缀两版共用，正文必须逐字还原 */
  const cut = stripPfxDup(body, pfx).cut;
  const tgtB = (pfx ? pfx : '') + (cut ? stripPfxDup(bTxt, pfx).text : bTxt);
  const tgtA = (pfx ? pfx : '') + (cut ? stripPfxDup(aTxt, pfx).text : aTxt);
  if (cmpVerify(out, tgtB, tgtA)) return out;
  return layoutWithPrefix(pfx, before.join('\n'), after.join('\n'));
}

/* 调整前/调整后各有多行、且每行都是「对象：内容」时，这是机制/规则改写，
   不是单个数值替换。按对象各占一行写「对象：调整前：…；调整后：…」，不压箭头 */
const LABEL_SKIP_RE = /^(?:觉醒[前后]|调整[前后]|新增|[0-9一二三四五六七八九十百]+级|基础技能|技能|被动|主动|奥义|绝技|战斗开始|回合开始|第[0-9一二三四五六七八九十]+回合)$/;
function composeLabeled(prefixLines, before, after) {
  if (before.length < 2 || before.length !== after.length) return '';
  const rows = [];
  for (let i = 0; i < before.length; i++) {
    const mb = /^([^，,。；：:]{1,12})[：:]\s*(.+)$/.exec(before[i]);
    const ma = /^([^，,。；：:]{1,12})[：:]\s*(.+)$/.exec(after[i]);
    if (!mb || !ma || mb[1] !== ma[1] || LABEL_SKIP_RE.test(mb[1])) return '';
    const b = stripAdjust(mb[2]), a = stripAdjust(ma[2]);
    if (!b || !a) return '';
    const plainClause = t => t.trim().length >= 8 && !/^[+\-−]?[0-9]/.test(t.trim());
    if (!plainClause(b) || !plainClause(a)) return '';
    rows.push(mb[1] + '：调整前：' + b + '；调整后：' + a + '。');
  }
  const pfx = composePrefix(prefixLines);
  return (pfx ? pfx + (/[：:]$/.test(pfx) ? '\n' : '：\n') : '') + rows.join('\n');
}

/* 调整前/调整后各是一串「对象：内容」的清单、两边对象能对上（规则/档位清单）：
   逐行按对象配对压缩，行数不等时多出来的一侧单独标删除/新增 */
function composeLinePairs(prefixLines, before, after) {
  if (!before.length || !after.length || before.length + after.length < 3) return '';
  const parse = s => {
    const m = /^([^，,。；：:]{1,12})[：:]\s*(.+)$/.exec(String(s).trim());
    return m ? { label: m[1].trim(), body: m[2].trim() } : null;
  };
  const bs = before.map(parse), as = after.map(parse);
  if (bs.some(x => !x) || as.some(x => !x)) return '';
  const bLab = bs.map(x => x.label), aLab = as.map(x => x.label);
  if (new Set(bLab).size !== bLab.length || new Set(aLab).size !== aLab.length) return '';
  if (bLab.concat(aLab).some(l => LABEL_SKIP_RE.test(l))) return '';
  const shared = bLab.filter(l => aLab.indexOf(l) >= 0).length;
  if (shared < 2 || shared < Math.min(bLab.length, aLab.length) * 0.6) return '';
  const bMap = new Map(bs.map(x => [x.label, x.body]));
  const aMap = new Map(as.map(x => [x.label, x.body]));
  const rows = [];
  aLab.forEach(l => {
    if (bMap.has(l)) {
      const c = compressPair(bMap.get(l), aMap.get(l));
      /* 某一行压不成可还原的箭头：整张卡改走统一的两段式，
         不能一行箭头、一行 ↓ 混在一起 */
      if (c.includes(COMPRESS_CFG.fallbackSep)) return rows.push(null);
      const end = (/[。！？]$/.test(c) ? '' : (/[。！？]$/.test(aMap.get(l)) ? aMap.get(l).slice(-1) : ''));
      rows.push(l + '：' + c + end);
    } else rows.push(l + '：【新增】' + aMap.get(l) + '（新增）【/新增】');
  });
  if (rows.some(x => x === null)) return '';
  bLab.forEach(l => {
    if (!aMap.has(l)) rows.push(l + '：【删】' + bMap.get(l) + '（删除）【/删】');
  });
  if (!rows.length) return '';
  const pfx = composePrefix(prefixLines);
  return (pfx ? pfx + (/[：:]$/.test(pfx) ? '\n' : '：\n') : '') + rows.join('\n');
}

/* 第一章长句是否就地标箭头（勾选＝精简；取消＝整句两端全写）。
   两种写法都在「调整前/调整后」原文基础上生成，随时可切 */
let inlineMode = true;

/* 长句只改了几处数值时，整句只写一遍，变化点就地写成「旧 → 新」。
   返回空串表示就地改写不合适，调用方退回两端全写 */
function inlineDiff(bb, aa) {
  if (Math.min(String(bb || '').length, String(aa || '').length) < 16) return '';
  const out = cmpTry(bb, aa);
  return out && out !== bb && out !== aa ? out : '';
}

/* 全原文模式（第一章）：两侧各自照抄，只用可还原的箭头连起来。
   只做三件事：去掉「调整前/后：」、把两侧共有的内容提到箭头前、把行尾
   「新增：…」单独标成（新增）。任何删减、改写、合并都不做，保证能逐字还原 */
function arrowVerbatim(prefixLines, before, after) {
  const tidy = s => String(s || '').trim()
    .replace(/^调整[前后][：:]?\s*/, '')
    .replace(/[；;。\s]+$/, '');
  const extras = [], afterMain = [];
  after.forEach(l => {
    const t = String(l).trim();
    if (/^新增[：:]/.test(t)) extras.push(t.replace(/^新增[：:]\s*/, ''));
    else afterMain.push(t);
  });
  const bs = before.map(tidy).filter(Boolean);
  const as = afterMain.map(tidy).filter(Boolean);
  const pfx = (prefixLines || []).map(s => String(s).trim()).filter(Boolean)
    /* 只去掉紧贴正文那行的冒号；前面的标题行（「第一次：」）冒号保留 */
    .map((s, i, arr) => i === arr.length - 1 ? s.replace(/[：:]\s*$/, '') : s).join('\n');
  const head = pfx
    ? (/[。！？；：，、]$/.test(pfx) ? pfx : pfx + (hasPred(pfx) ? '：\n' : '：'))
    : '';
  const newTail = extras.filter(Boolean)
    .map(s => '【新增】' + s.replace(/[。！？]$/, '') + '（新增）【/新增】。');
  const one = (b, a) => {
    if (b === a) return b;
    /* 长句就地压；压不动就退回两段式（旧文、新文各写全）。
       取消「长句精简」时按原口径整句两端全写，用方括号标明边界 */
    const body = inlineMode
      ? (cmpTry(b, a) || dLayout(b, a))
      : ('[' + b + ' → ' + a + ']');
    return body + (/[。！？]$/.test(cmpPlain(body)) ? '' : '。');
  };
  let main = '', bTxt = '', aTxt = '';
  if (bs.length && as.length && bs.length === as.length) {
    main = bs.map((b, k) => one(b, as[k])).join('\n');
    bTxt = bs.join('\n');
    aTxt = as.join('\n');
  } else if (bs.length && as.length) {
    /* 行数不等：不把两侧拼成一段（分号会把原文的分行粘掉、还多出「：；」），
       按原行直接出两段式，保留原文的分行结构 */
    const keepB = before.map(x => String(x).trim().replace(/^调整[前后][：:]?\s*/, '')).filter(Boolean);
    const keepA = afterMain.concat(extras).map(x => String(x).trim().replace(/^调整[前后][：:]?\s*/, '')).filter(Boolean);
    return layoutWithPrefix(pfx, keepB.join('\n'), keepA.join('\n'));
  } else {
    const oneSide = bs.join('；') || as.join('；');
    main = oneSide ? oneSide + (/[。！？]$/.test(oneSide) ? '' : '。') : '';
    bTxt = bs.join('；');
    aTxt = as.join('；');
  }
  const out = head + main + (newTail.length ? (main ? '\n' : '') + newTail.join('\n') : '');
  const tgtB = pfx + bTxt;
  const tgtA = pfx + aTxt + (extras.length ? '。' + extras.join('。') : '');
  if (cmpVerify(out, tgtB, tgtA)) return out;
  /* 校验不过：旧文、新文各写全（新增说明跟在调整后一侧） */
  const fullB = bs.join('\n');
  const fullA = as.concat(extras).join('\n');
  return layoutWithPrefix(pfx, fullB, fullA);
}

/* 原文自己写着「（新增）」的（第一章全原文照抄，不会再生成标记），
   从这一行起整段染成新增色（含随后的说明行），保证和压缩出来的新增标注一致。
   遇到编号小标题或新的「【…】」标签行就结束，不把后一段也染上 */
function markLiteralNew(s) {
  const lines = String(s).replace(/【\/?新增】/g, '').split('\n');
  const out = [];
  let start = -1;
  const close = () => {
    if (start < 0) return;
    for (let i = out.length - 1; i >= start; i--) {
      if (!out[i].trim()) continue;
      out[i] = /[。！？]\s*$/.test(out[i])
        ? out[i].replace(/([。！？])\s*$/, '【/新增】$1')
        : out[i] + '【/新增】';
      break;
    }
    start = -1;
  };
  lines.forEach(line => {
    const t = line.trim();
    if (start >= 0 && t && (/^[0-9]{1,2}[.、．]/.test(t) || /^【/.test(t))) close();
    if (start < 0 && /[（(]新增[）)]/.test(t)) {
      start = out.length;
      out.push('【新增】' + line);
      return;
    }
    out.push(line);
  });
  close();
  return out.join('\n');
}

/* 「处决标记（新增）」被提成标题后，名字行离开正文，正文会丢掉新增标记：
   这里把剩下的说明补成新增区间，保证出图还是金色（末尾按惯例带「（新增）」） */
function wrapNewBody(s) {
  if (!s) return s;
  if (/【新增】/.test(s)) return s;
  const m = /([。！？])$/.exec(s);
  const core = m ? s.slice(0, -1) : s;
  return '【新增】' + core + '（新增）【/新增】' + (m ? m[1] : '');
}
