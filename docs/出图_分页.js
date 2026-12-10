/* 本文件由 出图.html 拆出，按函数名定位（行号会漂移） */
/* =======================  渲染主流程  ======================= */
const cv = document.getElementById('cv');

function fitPreview() {
  const stage = document.getElementById('stage');
  const availW = stage.clientWidth - 80;
  const availH = stage.clientHeight - 96;
  const ar = cv.width / cv.height;
  let w = availW, h = w / ar;
  if (h > availH) { h = availH; w = h * ar; }
  cv.style.width = Math.max(40, Math.floor(w)) + 'px';
  cv.style.height = Math.max(40, Math.floor(h)) + 'px';
}

/* =======================  固定字号 + 自动分页  ======================= */
let fixedScale = 0.66;
let pageIdx = 0;
let pagesCache = [];
/* 预览 / 导出的范围：'' 跟随编辑里的局内 / 局外标签；'in' / 'out' / 'all' 由导出临时指定 */
let renderScope = '';

/* sections → 有序单元：章节头 / 分组头 / 条目（空条目忽略） */
function flattenUnits(sections, hideFirstBar) {
  const units = [];
  (sections || []).forEach((sec, si) => {
    const secName = sec.name || '';
    /* 章节名为空（体验服常见）时不画章节标题条：没有文字可写。
       有名字的章节（含第一章「核心玩法更新」）每页都画，2026-12-07 用户确认 */
    if (!(si === 0 && hideFirstBar)) units.push({ kind: 'sec', name: secName, secName });
    (sec.groups || []).forEach(grp => {
      const grpName = grp.name || '';
      units.push({ kind: 'grp', name: grpName, secName, grpName });
      (grp.items || []).forEach(it => {
        if (!String(it.t || '').trim() && !String(it.d || '').trim()
            && !(Array.isArray(it.kids) && it.kids.length)) return;
        units.push({ kind: 'item', it, secName, grpName });
      });
    });
  });
  return units;
}

/* 单元切片 → 单页 cfg；页首缺章节/分组头时直接补原名称，不加「（续）」 */
function buildPageCfg(base, slice, noTitle) {
  const sections = [];
  let curSec = null, curGrp = null;
  /* cont：这一页不是从章节开头开始；仍按章节名重画标题条，只用于标记分页来源 */
  const openSec = (name, cont) => {
    curSec = { name: (name || ''), cont: !!cont, groups: [] };
    sections.push(curSec);
    curGrp = null;
  };
  const openGrp = (name) => {
    curGrp = { name: (name || ''), items: [] };
    curSec.groups.push(curGrp);
  };
  slice.forEach(u => {
    if (u.kind === 'sec') { openSec(u.name, false); return; }
    if (u.kind === 'grp') {
      if (!curSec) openSec(u.secName, true);
      openGrp(u.name);
      return;
    }
    if (!curGrp) {
      if (!curSec) openSec(u.secName, true);
      openGrp(u.grpName);
    }
    curGrp.items.push(u.it);
  });
  /* 兜底：分组头后面没有条目时不要画出来（页尾孤立「王牌对决」这类问题） */
  sections.forEach(s => { s.groups = s.groups.filter(g => (g.items || []).length); });
  return Object.assign({}, base, { sections: sections.filter(s => s.groups.length), noTitle: !!noTitle });
}

/* 单条内容高于整页时，把描述切成多段跨页显示。
   先按空行分块（块边界段尾带「\n\n」），块内再按句读切；
   分页优先在带「\n\n」的段尾下刀，保证一个块不被拆到两页 */
function splitDescForPaging(text) {
  const s = String(text || '');
  const out = [];
  const blocks = s.split(/\n{2,}/);
  blocks.forEach((blk, bi) => {
    const pieces = [];
    let buf = '', depth = 0;
    for (const ch of blk) {
      if ('（(【「'.includes(ch)) depth++;
      else if ('）)】」'.includes(ch) && depth) depth--;
      buf += ch;
      if (depth === 0 && /[；;。！？!?，,]/.test(ch)) { pieces.push(buf); buf = ''; }
    }
    if (buf) pieces.push(buf);
    if (!pieces.length) pieces.push('');
    /* 块尾补回被 split 吃掉的空行，调用方据此判断是不是块边界 */
    if (bi < blocks.length - 1) pieces[pieces.length - 1] += '\n\n';
    out.push(...pieces);
  });
  return out.length ? out : [s];
}

/* 正文里「↓ 调整后 ↓」对照对的字符区间：旧文那一行 → 新文那一行（含箭头行）。
   分页时一对是不可分单位：一对放不下就整对留到下一页，切在对内部会把三边框切成半截 */
function pairRanges(text) {
  const lines = String(text || '').split('\n');
  const offs = [];
  let pos = 0;
  lines.forEach(t => { offs.push([pos, pos + t.length]); pos += t.length + 1; });
  const plain = t => String(t || '').replace(/【改】|【\/改】/g, '').trim();
  const out = [];
  for (let i = 1; i < lines.length - 1; i++) {
    if (!/^↓\s*调整后\s*↓$/.test(plain(lines[i]))) continue;
    if (!plain(lines[i - 1]) || !plain(lines[i + 1])) continue;
    out.push([offs[i - 1][0], offs[i + 1][1]]);
  }
  return out;
}

/* 切点（切在 pieces[k] 之前）是否落在某一对内部 */
function cutInPair(pieces, k) {
  const prs = pairRanges(pieces.join(''));
  if (!prs.length) return false;
  let p = 0;
  for (let i = 0; i < k; i++) p += pieces[i].length;
  return prs.some(([a, b]) => p > a && p < b);
}

/* 二分查找每页能放下的最多单元数；页尾不留孤立的章节/分组标题 */
function paginate(base, units, scale, painter, ctx, startNo = 0) {
  const pages = [];
  /* 下面会就地 splice 插入续段，复制一份避免改到调用方传进来的数组 */
  units = units.slice();
  let i = 0;
  let pageNo = startNo;
  while (i < units.length) {
    const fitSlice = slice => {
      const cfg = buildPageCfg(base, slice, pageNo > 0);
      const r = painter(ctx, cfg, scale, 0);
      return (r.bottom - r.top) <= (r.safe - r.top);
    };
    const fits = n => fitSlice(units.slice(i, i + n));
    /* 把表格按行切成两段；前段沿用原「续」标记，后段标为续表 */
    const cutTable = (u, k) => {
      const tb = u.it.table, rows = tb.rows || [];
      if (k < 1 || k >= rows.length) return null;
      const mk = (from, to, cont) => Object.assign({}, u, {
        it: Object.assign({}, u.it, {
          tblCont: cont || !!u.it.tblCont,
          table: { head: tb.head, rows: rows.slice(from, to) },
          orig: u.it.orig || u.it   /* 只在页面内部用：拆分出来的续表回指原条目，供「定位本页」回查 */
        })
      });
      return [mk(0, k, false), mk(k, rows.length, true)];
    };
    /* 在已有内容后面尽量多塞几行表格，剩下的留给下一页 */
    const splitAfter = (baseSlice, u) => {
      const rows = (u && u.it && u.it.table && u.it.table.rows) || [];
      for (let k = rows.length - 1; k >= 1; k--) {
        const parts = cutTable(u, k);
        if (parts && fitSlice(baseSlice.concat([parts[0]]))) return parts;
      }
      return null;
    };
    /* 整页都放不下的大条目（棋手卡 / 长文）：切成「本页头段 + 下一页续段」。
       带 kids 的棋手卡优先在技能边界切；单个技能也放不下时再把它的正文按句读切开。
       续段标题保留棋手名 +「（续）」，portraitKey 能查到立绘，续页继续画图 */
    const contName = s => {
      const str = String(s || '').trim();
      return /[（(]\s*续\s*[)）]\s*$/.test(str) ? str : str + '（续）';
    };
    /* 选切点：先试空行（块边界），整块搬到下一页；没有可用的块边界时再按句读切。
       「↓ 调整后 ↓」这一对（旧文那一行 → 新文那一行）不可拆：对内部默认不切，
       整对留到下一页；只有整对本身超过一整页（allowInside）才在对内部下刀。
       minMid 是句读切点的下限，避免把尾巴切得太碎 */
    const chooseCut = (pieces, fits, minMid, allowInside) => {
      const outside = k => !cutInPair(pieces, k);
      /* ① 不拆对的块边界 */
      for (let k = pieces.length - 1; k >= 1; k--) {
        if (pieces[k - 1].endsWith('\n\n') && outside(k) && fits(k)) return { k, mid: false };
      }
      /* ② 不拆对的句读 */
      const lo = Math.max(1, minMid || 1);
      for (let k = pieces.length - 1; k >= lo; k--) {
        if (pieces[k - 1].endsWith('\n\n')) continue;
        if (!outside(k)) continue;
        if (fits(k)) return { k, mid: true };
      }
      /* ③ 一整对就超过整页、不切会溢出：只能在对内部下刀 */
      if (!allowInside) return null;
      for (let k = pieces.length - 1; k >= 1; k--) {
        if (pieces[k - 1].endsWith('\n\n') && fits(k)) return { k, mid: false };
      }
      for (let k = pieces.length - 1; k >= 1; k--) {
        if (pieces[k - 1].endsWith('\n\n')) continue;
        if (fits(k)) return { k, mid: true };
      }
      return null;
    };
    const splitOversize = (baseSlice, u, allowInside) => {
      const it = u && u.it;
      if (!it || it.table) return null;
      const kids = Array.isArray(it.kids) ? it.kids : [];
      if (kids.length) {
        for (let k = kids.length - 1; k >= 1; k--) {
          const headIt = Object.assign({}, it, { kids: kids.slice(0, k), splitHead: true, orig: it.orig || it });
          if (!fitSlice(baseSlice.concat([Object.assign({}, u, { it: headIt })]))) continue;
          const tailIt = Object.assign({}, it, {
            t: contName(it.t), d: '', kids: kids.slice(k), splitTail: true, orig: it.orig || it
          });
          return [Object.assign({}, u, { it: headIt }), Object.assign({}, u, { it: tailIt })];
        }
        /* 第一个技能自身就超页：在它的正文里找「对」之外的切点，填满这一页又不拆对 */
        const first = kids[0];
        const pieces = splitDescForPaging(first.d);
        /* 把第一个技能切到 d 处，卡片仍标 splitHead */
        const cutKid = (d, cut) => Object.assign({}, u, {
          it: Object.assign({}, it, {
            kids: [Object.assign({}, first, { d, blkCutEnd: !!cut })],
            splitHead: true,
            orig: it.orig || it
          })
        });
        const pick = chooseCut(pieces, k => fitSlice(baseSlice.concat([cutKid(pieces.slice(0, k).join(''))])), 1, allowInside);
        /* 这一页放不下一整个技能、里面又是不能拆的对：整张卡搬到下一页
           （返回 null，分页会把整条挪走），不在页脚把三边框切成半截 */
        if (!pick) return null;
        const headD = pieces.slice(0, pick.k).join('');
        const cut = cutInPair(pieces, pick.k);
        return [cutKid(pick.mid ? headD : headD.replace(/\n+$/, ''), cut), Object.assign({}, u, {
          it: Object.assign({}, it, {
            t: contName(it.t), d: '',
            kids: [Object.assign({}, first, {
              t: contName(first.t), d: pieces.slice(pick.k).join(''), blkCutStart: cut
            })].concat(kids.slice(1)),
            splitTail: true,
            orig: it.orig || it
          })
        })];
      }
      if (it.sub || !String(it.t || '').trim()) return null;
      const pieces = splitDescForPaging(it.d);
      const pick = chooseCut(pieces, k => fitSlice(baseSlice.concat([Object.assign({}, u, {
        it: Object.assign({}, it, { d: pieces.slice(0, k).join(''), splitHead: true })
      })])), 1, allowInside);
      if (!pick) return null;
      const headD = pieces.slice(0, pick.k).join('');
      const cut = cutInPair(pieces, pick.k);
      const headIt = Object.assign({}, it, {
        d: pick.mid ? headD : headD.replace(/\n+$/, ''),
        splitHead: true, blkCutEnd: cut, orig: it.orig || it
      });
      const tailIt = Object.assign({}, it, {
        t: contName(it.t), d: pieces.slice(pick.k).join(''), splitTail: true, blkCutStart: cut,
        orig: it.orig || it
      });
      return [Object.assign({}, u, { it: headIt }), Object.assign({}, u, { it: tailIt })];
    };
    /* 长文条目（香香这种整页大的棋手卡）当前页放不下时，按句读把正文切开：
       前段填满这一页，后段标「（续）」接到下一页，避免上一页留一大片空白。
       带技能子条目的棋手卡同样在技能边界切，先填满当前页；
       只有连「标题 + 第一段」都放不下时才整张挪到下一页 */
    /* 只有棋手卡能带「（续）」：其余条目宁可整条挪到下一页，也不拆成半句 */
    const canContinue = u => {
      const it = u && u.it;
      if (!it) return false;
      return (Array.isArray(it.kids) && it.kids.length > 0)
        || isChessName(it.t) || /棋手/.test(u.grpName || '');
    };
    const splitTextAfter = (baseSlice, u) => {
      const it = u && u.it;
      if (!it || it.table) return null;
      /* 这一条单独放到一页上放得下吗：放得下就整条搬到下一页，不在这里切
         （切了就会把「调整后」那一对拆到两页）；放不下才在本页切开填满 */
      const allowInside = !fitSlice([u]);
      if (Array.isArray(it.kids) && it.kids.length) {
        return splitOversize(baseSlice, u, allowInside);
      }
      if (it.sub || !String(it.t || '').trim()) return null;
      if (!canContinue(u)) return null;
      const pieces = splitDescForPaging(it.d);
      /* 块边界切点优先；句读切点前后各留两段，避免把一句话拆成孤零零的尾巴 */
      const pick = chooseCut(pieces, k => (k <= pieces.length - 2 || pieces[k - 1].endsWith('\n\n'))
        && fitSlice(baseSlice.concat([Object.assign({}, u, {
          it: Object.assign({}, it, { d: pieces.slice(0, k).join(''), splitHead: true })
        })])), 2, allowInside);
      if (!pick) return null;
      const headD = pieces.slice(0, pick.k).join('');
      const cut = cutInPair(pieces, pick.k);
      const head = Object.assign({}, u, {
        it: Object.assign({}, it, {
          d: pick.mid ? headD : headD.replace(/\n+$/, ''),
          splitHead: true, blkCutEnd: cut, orig: it.orig || it
        })
      });
      const tail = Object.assign({}, u, {
        it: Object.assign({}, it, {
          t: contName(it.t),
          d: pieces.slice(pick.k).join(''),
          splitTail: true, blkCutStart: cut, orig: it.orig || it
        })
      });
      return [head, tail];
    };
    let lo = 1, hi = units.length - i, best = 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (fits(mid)) { best = mid; lo = mid + 1; } else { hi = mid - 1; }
    }
    /* 当前页起首的表格整张放不下：按行切，先把这一页填满，剩下的标续表 */
    if (best === 1 && !fits(1) && units[i].kind === 'item' && units[i].it && units[i].it.table) {
      const parts = splitAfter([], units[i]);
      if (parts) {
        units.splice(i, 1, parts[0], parts[1]);
        continue;
      }
    }
    /* 一条就撑破整页：切开，让内容自然续到下一页，而不是溢出画布。
       棋手卡在技能边界拆，续页保留棋手名 +「（续）」，立绘继续画 */
    if (best === 1 && !fits(1) && units[i].kind === 'item') {
      /* 这一条从页首起就放不下：必须在本页切，对内部的下刀允许（放下一页也一样溢出） */
      const parts = splitOversize([], units[i], true);
      if (parts) {
        units.splice(i, 1, parts[0], parts[1]);
        continue;
      }
    }
    let take = Math.max(1, best);
    /* 下一页开头是表格、这一页还剩空间：先拆几行上来填满，剩下的标「（续）」 */
    if (i + take < units.length) {
      const nxt = units[i + take];
      if (nxt && nxt.kind === 'item' && nxt.it && nxt.it.table) {
        const parts = splitAfter(units.slice(i, i + take), nxt);
        if (parts) {
          units.splice(i + take, 1, parts[0], parts[1]);
          take += 1;
        }
      } else if (nxt && nxt.kind === 'item') {
        const parts = splitTextAfter(units.slice(i, i + take), nxt);
        if (parts) {
          units.splice(i + take, 1, parts[0], parts[1]);
          take += 1;
        }
      }
    }
    if (i + take < units.length) {
      /* 回退到稳定：页尾不能是章节头/分组头，也不能是子标题（○ 说明）或只有标题的条目。
         标题常常连着出现（章节头 + 分组头），必须一直退到条目为止：只退一步会把
         自己留成章节头，它没有条目、在 buildPageCfg 里被整块过滤掉，下一页又以
         「续页」身份出现，章节条就再也不画了（标题丢失）。
         整页只剩标题时保持原样：继续退只会把每页拆成一条，页数暴涨 */
      const badEnd = u => {
        if (!u || u.kind !== 'item') return true;
        const it = u.it || {};
        if (it.sub) return true;
        if (it.table || (Array.isArray(it.kids) && it.kids.length)) return false;
        return !!(String(it.t || '').trim() && !String(it.d || '').trim());
      };
      let k = take;
      while (k > 1 && badEnd(units[i + k - 1])) k--;
      if (k > 1) take = k;
    }
    pages.push(units.slice(i, i + take));
    i += take;
    pageNo++;
  }
  return pages;
}

/* 尾页过空时，只从上一页尾部搬少量条目过去，前面的页保持排满。
   不做「最后两页等高」：那会把本来排满的倒数第二页一起摊薄，出现整页下半截空白 */
function paginateBalanced(base, units, scale, painter, ctx, startNo = 0) {
  const greedy = paginate(base, units, scale, painter, ctx, startNo);
  const n = greedy.length;
  if (n < 2) return greedy;

  const probe = (slice, noTitle) => {
    const r = painter(ctx, buildPageCfg(base, slice, noTitle), scale, 0);
    return { h: r.bottom - r.top, cap: r.safe - r.top };
  };
  const capB = probe([], true).cap;
  /* 页尾不能落在章节头/分组头/子标题/只有标题的条目上 */
  const canEnd = (u) => {
    if (!u || u.kind !== 'item') return false;
    const it = u.it || {};
    if (it.sub) return false;
    if (it.table) return true;
    if (Array.isArray(it.kids) && it.kids.length) return true;
    return !(String(it.t || '').trim() && !String(it.d || '').trim());
  };
  const prev = greedy[n - 2];
  const last = greedy[n - 1];
  const noTitlePrev = startNo + n - 2 > 0;
  const capA = probe([], noTitlePrev).cap;
  /* 尾页超过 20% 就算正常，原样保留，不为了「更好看」再挪内容 */
  if (probe(last, true).h >= capB * 0.2) return greedy;
  /* 尾页不足 20%、又恰好只剩同一分组的半截（分组头和前几条在上一页，
     最后一条单独成页，如「效果牌调整」的「归元复始」）：整组一起搬到尾页，
     既不拆分组，尾页也不再是一张孤卡 */
  const tailItem = last.find(u => u.kind === 'item');
  if (tailItem) {
    let k = prev.length - 1;
    while (k >= 0 && !(prev[k].kind === 'grp' && prev[k].grpName === tailItem.grpName)) k--;
    if (k > 0 && k < prev.length - 1) {
      const a = prev.slice(0, k);
      const b = prev.slice(k).concat(last);
      const hb = probe(b, true).h;
      if (canEnd(a[a.length - 1]) && hb <= capB) {
        const ha = probe(a, noTitlePrev).h;
        if (ha >= capA * 0.35) {
          return greedy.slice(0, n - 2).concat([a, b]);
        }
      }
    }
  }
  /* 尾页不足 20%：从上一页尾部搬最少的条目，让尾页刚过 20% 就停，
     上一页保持排满（≥40%），不做最后两页等高（用户 2026-12-01 确认的规则）。
     上一页低于 40% 或尾页溢出时停止（m 再大只会更糟） */
  for (let m = 1; m < prev.length; m++) {
    const a = prev.slice(0, prev.length - m);
    if (!canEnd(a[a.length - 1])) continue;
    const ha = probe(a, noTitlePrev).h;
    if (ha < capA * 0.4) break;
    const b = prev.slice(prev.length - m).concat(last);
    const hb = probe(b, true).h;
    if (hb > capB) break;
    if (hb >= capB * 0.2) return greedy.slice(0, n - 2).concat([a, b]);
  }
  return greedy;
}

function pageTopY(size) {
  return Math.round(Math.min(size.w, size.h) * 0.075) + Math.round(size.h * (size.reserveT || 0));
}

/* 拆页，并给每页算出可用区内的垂直居中补白 */
function buildPages(ctx, base, scale, painter) {
  const units = flattenUnits(base.sections, base.hideFirstBar);
  /* 整篇连续分页：章节不强制另起一页，上一章放得下就接着排，少留空白 */
  const slices0 = units.length ? paginateBalanced(base, units, scale, painter, ctx, 0) : [[]];
  /* 只剩章节头 / 分组头、没有条目的页不能出：首页顶栏占位时第一条会被挤到下一页，
     标题就此单独成页（导出就是一张空白内容页）。把标题带到下一页，
     让它跟着第一条一起出现 */
  const slices = [];
  let carry = [];
  slices0.forEach(sl => {
    const s = carry.concat(sl);
    if (!s.some(u => u.kind === 'item')) { carry = s; return; }
    slices.push(s);
    carry = [];
  });
  if (!slices.length) slices.push([]);
  const pages = slices.map((slice, idx) => {
    const cfg = buildPageCfg(base, slice, idx > 0);
    const probe = painter(ctx, cfg, scale, 0);
    /* 填充率：正文实际高度 / 内容可用高度，用于「每套至少三页、末页不空」的判定 */
    const fill = probe.safe > probe.top ? (probe.bottom - probe.top) / (probe.safe - probe.top) : 1;
    return { cfg, offset: 0, scale, fill, h: probe.cardH || 0, top: probe.top || 0 };
  });
  /* 不管底部遮挡：卡片直接撑到页面下边距，多页底边统一对齐 */
  const bottomEdge = base.H - Math.round(Math.min(base.W, base.H) * 0.037);
  pages.forEach(p => { p.cfg.cardH = Math.max(0, bottomEdge - p.top); delete p.h; delete p.top; });
  return pages;
}

/* 每套（不含封面）固定三页：字号从用户设定值往上试，找到「前两页排满、末页至少 20%」
   的第一档就用它——不为了把最后一页也塞满而继续放大。
   判据：仍为三页、内容不溢出、除末页外每页 ≥ 70%、末页 ≥ 20%。
   没有一档同时满足时，取「前两页填充率里较低的那页最高」的档位（末页仍需 ≥20%）；
   这样至少不会为了末页把前面的页撑空。到 300% 仍凑不满三页则保持用户字号。
   放大到某档时允许棋手卡拆成「（续）」跨页，但优先选不拆卡的档位 */
/* 上次选中的字号：改几个字时先用它排一遍，合格就直接用。
   不缓存的话每次都要从用户字号到 300% 二分十几轮，每轮都是整篇重排，
   长文档打一个字要卡一秒。base 记下用户字号，换档位自动失效 */
const fitMemo = Object.create(null);

function fitSetPages(ctx, base, painter, scale, memoKey) {
  const MAX = 3, LIMIT = 3;
  const build = sc => buildPages(ctx, base, sc, painter);
  /* 内容溢出内容区：这档字号撑破版式 */
  const overflow = arr => arr.some(p => p.fill > 1.02);
  const hasSplit = arr => arr.some(p => (p.cfg.sections || []).some(sec =>
    (sec.groups || []).some(g => (g.items || []).some(it =>
      it.splitHead || it.splitTail || it.tblCont))));
  const lastOk = arr => arr.length === MAX && !overflow(arr) && arr[MAX - 1].fill >= 0.20;
  const fullOk = arr => arr.slice(0, -1).every(p => p.fill >= 0.70);
  const memo = memoKey ? fitMemo[memoKey] : null;
  if (memo && memo.base === scale) {
    if (memo.mode === 'fit') {
      const pgs = build(memo.scale);
      /* 仍排成三页、不溢出、末页不空：就沿用上次的字号，不重找
         （不要求前两页 ≥70%：上次就是从「最均衡」那档选出来的，改几个字不该让字号跳档） */
      if (pgs.length === MAX && !overflow(pgs) && lastOk(pgs) && !hasSplit(pgs)) return pgs;
      /* 内容改到这套字号不再合格：落到下面重新找档位 */
    } else {
      const pgs = build(scale);
      /* 页数仍超上限、或本来就凑不满三页：直接用用户字号。
         页数掉回三页以内说明内容删减了，下面重新走一遍完整搜索，字号还能自动放上去 */
      if (pgs.length > MAX || memo.mode === 'nofit') return pgs;
    }
  }
  const pages0 = build(scale);
  if (!flattenUnits(base.sections, base.hideFirstBar).length) return pages0;
  if (pages0.length > MAX) {
    if (memoKey) fitMemo[memoKey] = { base: scale, mode: 'over' };
    return pages0;
  }
  /* 前两页里填充率较低的那页，用来在都不达标时挑最均衡的档位 */
  const balance = arr => Math.min.apply(null, arr.slice(0, -1).map(p => p.fill));

  /* ① 字号越大页数越多：二分定位「不超三页」的字号上界，
     避免从用户字号一档档试到 300%（内容刚好两三页时要试两百多轮，每次都要全量排版） */
  const p0 = Math.round(scale * 100), pEnd = Math.round(LIMIT * 100);
  const cache = new Map();
  const at = p => {
    if (p === p0) return pages0;
    if (!cache.has(p)) cache.set(p, build(p / 100));
    return cache.get(p);
  };
  let lo = p0, hi = pEnd, top = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (at(mid).length <= MAX) { top = mid; lo = mid + 1; } else hi = mid - 1;
  }
  /* 最高档都凑不满三页：不会有任何一档满足 lastOk，保持用户字号 */
  if (top < 0 || at(top).length < MAX) { if (memoKey) fitMemo[memoKey] = { base: scale, mode: 'nofit' }; return pages0; }

  let hit = null, hitSc = 0;
  let best = null, bestSc = 0, bestBal = -1;
  /* ② 在上界内二分找第一个「前两页排满、末页至少 20%」的档（等价于原来的逐档找首个命中） */
  let a = p0, b = top, found = -1;
  while (a <= b) {
    const mid = (a + b) >> 1;
    const pgs = at(mid);
    if (lastOk(pgs) && fullOk(pgs)) { found = mid; b = mid - 1; } else a = mid + 1;
  }
  if (found >= 0) {
    hit = at(found); hitSc = found / 100;
  } else {
    /* ③ 没有整档命中：从上界往下取「前两页较低那页最满」的档 */
    for (let p = top; p >= Math.max(p0, top - 20); p--) {
      const pgs = at(p);
      if (!lastOk(pgs)) continue;
      const bal = balance(pgs);
      if (bal > bestBal + 1e-9) { best = pgs; bestSc = p / 100; bestBal = bal; }
    }
  }
  if (!hit && !best) { if (memoKey) fitMemo[memoKey] = { base: scale, mode: 'nofit' }; return pages0; }

  const pick = hit || best;
  const pickSc = hit ? hitSc : bestSc;

  /* ② 选中的档位要拆棋手卡时，往下最多退 8% 找不拆卡的档位 */
  if (hasSplit(pick)) {
    for (let d = 1; d <= 8; d++) {
      const sc = Math.round((pickSc - d * 0.01) * 100) / 100;
      if (sc < scale) break;
      const pgs = build(sc);
      if (pgs.length === MAX && !overflow(pgs) && !hasSplit(pgs) && pgs[MAX - 1].fill >= 0.20) {
        if (memoKey) fitMemo[memoKey] = { base: scale, mode: 'fit', scale: sc };
        return pgs;
      }
    }
  }
  if (memoKey) fitMemo[memoKey] = { base: scale, mode: 'fit', scale: pickSc };
  return pick;
}

function paintPage(ctx, i) {
  const pg = pagesCache[i];
  if (pg && pg.cover) { paintCover(ctx, pg.cfg); return; }
  paintSunset(ctx, pg.cfg, pg.scale || fixedScale, pg.offset);
}

/* 分页探测只需要高度和填充率，不需要真的把像素画出来。
   这里临时把绘制类方法换成空操作，measureText / font / 变换等测量能力保持不变；
   排完立即恢复，可见页和导出仍用真实绘制。 */
const MEASURE_NOOP_OPS = ['fill', 'stroke', 'fillRect', 'strokeRect', 'clearRect',
  'fillText', 'strokeText', 'drawImage', 'drawFocusIfNeeded', 'putImageData', 'clip'];
function withMeasureCtx(ctx, fn) {
  const saved = MEASURE_NOOP_OPS.map(k => ({ k, own: Object.prototype.hasOwnProperty.call(ctx, k), v: ctx[k] }));
  MEASURE_NOOP_OPS.forEach(k => { ctx[k] = function () {}; });
  try { return fn(); }
  finally {
    saved.forEach(s => { if (s.own) ctx[s.k] = s.v; else delete ctx[s.k]; });
  }
}

/* 套内章节序号：每套各自从「一、」开始，第二套不会顶着「二、」开场 */
const CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十'];
function renumberSec(name, n) {
  const s = String(name || '');
  const m = s.match(/^(\s*)([一二三四五六七八九十百]+|\d+)(\s*[、.．:：]\s*)/);
  if (!m) return s;
  const cn = !/\d/.test(m[2]) && n <= 20;
  return m[1] + (cn ? CN_NUM[n] : String(n)) + m[3] + s.slice(m[0].length);
}

/* 篇主题 → 内容页顶栏副标题：正式服更新 · 局内平衡篇 */
function setSub(base, name) {
  const server = String(base.server || '').trim();
  return server ? `${server}更新 · ${name}` : name;
}

/* =======================  分组 → 出图套  ======================= */
/* 每个分组默认单独一套（一张封面 + 自己的内容页，页码各从 1 起）；
   勾了「并入」的分组跟上一组同套，封面名拼成「篇名 · 组A+组B」。套不跨章节 */
function buildPartSets(secs, partName) {
  const sets = [];
  (secs || []).forEach((sec, secIndex) => {
    let cur = null;
    (sec.groups || []).forEach(grp => {
      if (!(grp.join && cur)) { cur = { sec, secIndex, groups: [] }; sets.push(cur); }
      cur.groups.push(grp);
    });
  });
  const labelOf = st => st.groups.map(g => String(g.name || '').trim()).filter(Boolean).join('+');
  const arr = sets.map(st => {
    const label = labelOf(st);
    return { st, label, name: partName + (label ? ' · ' + label : '') };
  });
  /* 局外有多个章节时，不同章节的组可能重名：跨章节重名的补上章节名，导出时才不会互相覆盖。
     同一章节内重名不补章节名（补了也一样），交给下面的序号兜底 */
  const owners = Object.create(null);
  arr.forEach(x => { (owners[x.name] = owners[x.name] || new Set()).add(x.st.secIndex); });
  arr.forEach(x => {
    if (owners[x.name].size < 2) return;
    const secName = String(x.st.sec.name || '').replace(/^\s*[一二三四五六七八九十百\d]+\s*[、.．:：]\s*/, '').trim();
    x.name = partName + (secName ? ' · ' + secName : '') + (x.label ? ' · ' + x.label : '');
  });
  /* 兜底：仍有同名（同章节里两个同名组）就加序号，保证文件/文件夹不互相覆盖 */
  const seen = Object.create(null);
  return arr.map(x => {
    let name = x.name, n = 1;
    while (seen[name]) name = `${x.name} (${++n})`;
    seen[name] = 1;
    return {
      name,
      label: x.label,
      partName,
      secIndex: x.st.secIndex,
      sections: [{ name: x.st.sec.name, groups: x.st.groups }],
      key: partName + '#' + name
    };
  });
}

/* 输入时防抖：先只重绘当前页（几毫秒），整篇重排等停手再做。
   长公告一次全量分页要三四百毫秒，每停顿一下就整篇重排会明显卡；
   当前页重绘用的是上次的分页结果，改动没超出这一页时看起来就是实时的 */
let renderTimer = 0;
const RENDER_DELAY = 600;
function scheduleRender() {
  clearTimeout(renderTimer);
  repaintCurrent();
  renderTimer = setTimeout(() => { render(); }, RENDER_DELAY);
}

/* 只重画正在看的那一页，不动分页 */
function repaintCurrent() {
  if (!pagesCache.length) return;
  paintPage(cv.getContext('2d'), Math.min(Math.max(pageIdx, 0), pagesCache.length - 1));
}

function render() {
  clearTimeout(renderTimer);
  renderTimer = 0;
  const size = SIZE;
  const W = size.w, H = size.h;
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  /* 缓存只服务本次整篇排版；翻页时会复用当前页已有结果，不重新清空 */
  if (typeof clearWrapTextCache === 'function') clearWrapTextCache();

  const base = {
    W, H,
    reserveT: size.reserveT || 0,
    reserveR: size.reserveR || 0,
    reserveB: size.reserveB || 0,
    date: state.date,
    server: state.server,
    title: state.title.trim() || '（未填写标题）',
    sub: state.sub.trim(),
    foot: state.foot.trim(),
    cta: state.cta,
    slogan: state.slogan,
    sections: state.sections
  };

  // 固定字号，放不下就自动拆成多张；封面固定作为第 1 张
  /* 出图按分组分套：每个分组独立一张封面 + 自己的内容页，页码各从 1 起。
     renderScope 为空时跟着编辑里的局内 / 局外标签走；导出「全部」时两篇一起排 */
  const scope = renderScope === 'all' ? 'all'
    : (renderScope === 'in' || renderScope === 'out' ? renderScope : state.part);
  /* 只有章节名为空时才不画标题条；第一章「核心玩法更新」有名字也照画（2026-12-07 用户确认） */
  const firstSec = state.sections[0];
  const firstBarless = !!firstSec && !String(firstSec.name || '').trim();
  /* 合并开关：第一章之后直接接局外章节，共用一张封面、页码连续、章节序号一路往下排。
     导出菜单显式选「局内 / 局外」时仍单独出篇，只有预览和「全部」走合并册 */
  const merged = !!state.mergeParts && renderScope !== 'in' && renderScope !== 'out';
  const sets = [];
  if (merged) {
    sets.push({ st: { name: '', label: '', partName: '', sections: state.sections, key: 'merged' }, si: 0, merge: true });
  } else if (state.setSplit) {
    /* 打开分套：局内 / 局外各自一次成组，同篇内跨章节的重名组能一起去重 */
    const pushSets = (secs, partName, baseIdx) => {
      buildPartSets(secs, partName).forEach(st => sets.push({ st, si: baseIdx + st.secIndex }));
    };
    if (scope === 'all' || scope === 'in') pushSets(state.sections.slice(0, 1), '局内平衡篇', 0);
    if (scope === 'all' || scope === 'out') pushSets(state.sections.slice(1), '局外更新篇', 1);
  } else {
    /* 没开分套：局内 / 局外各整篇一套，和以前的出图方式一致 */
    const pushWhole = (secs, partName, baseIdx) => {
      sets.push({ st: { name: partName, label: '', partName, sections: secs }, si: baseIdx });
    };
    if (scope === 'all' || scope === 'in') pushWhole(state.sections.slice(0, 1), '局内平衡篇', 0);
    if (scope === 'all' || scope === 'out') pushWhole(state.sections.slice(1), '局外更新篇', 1);
  }

  pagesCache = [];
  sets.forEach(({ st, si, merge }) => {
    /* 合并册后面还接着局外章节，第一章标题条必须画出来，「一、二、…」才连贯；
       只有第一章本来一个字名字都没有（体验服常见）才不画，序号从后面的章节开始算 */
    const hideFirst = merge ? !(st.sections[0] && String(st.sections[0].name || '').trim())
      : (si === 0 && firstBarless);
    const noOffset = (merge && hideFirst) ? 1 : 0;
    /* 章节序号从「一、」重排；整篇 / 合并时后面的章节依次往下排 */
    const b = Object.assign({}, base, {
      sections: st.sections.map((sec, i) => Object.assign({}, sec, {
        name: renumberSec(sec.name, i + 1 - noOffset)
      })),
      /* 合并册不分篇：副标题只留「正式服更新」，封面胶囊也不带篇名 */
      sub: merge
        ? (String(base.server || '').trim() ? `${base.server}更新` : '')
        : setSub(base, st.partName),
      theme: merge ? '' : st.partName,
      setNames: st.label,
      hideFirstBar: hideFirst
    });
    /* 空分组不出封面，也不占页码 */
    if (!flattenUnits(b.sections, b.hideFirstBar).length) return;
    const pgs = [{ cover: true, cfg: b }].concat(
      withMeasureCtx(ctx, () => fitSetPages(ctx, b, paintSunset, fixedScale, st.key)));
    /* 合并册只有一册：套名留空，导出文件名按 _1、_2 连续编号 */
    pgs.forEach((pg, j) => { pg.setName = st.name; pg.setIndex = j; });
    pagesCache.push(...pgs);
  });
  /* 所有分组都还空着：留一张封面，预览不空白；导出时会提示这一篇还没有内容 */
  if (!pagesCache.length) {
    const partName = scope === 'out' ? '局外更新篇' : '局内平衡篇';
    const b = Object.assign({}, base, {
      sections: [],
      sub: merged ? (String(base.server || '').trim() ? `${base.server}更新` : '') : setSub(base, partName),
      theme: merged ? '' : partName, setNames: '',
      hideFirstBar: true
    });
    pagesCache = [{ cover: true, cfg: b, setName: merged ? '' : partName, setIndex: 0 }];
  }
  if (pageIdx > pagesCache.length - 1) pageIdx = pagesCache.length - 1;
  if (pageIdx < 0) pageIdx = 0;

  paintPage(ctx, pageIdx);

  // 预览层标出平台 UI 遮挡区（顶 / 右 / 底，不参与导出）
  const guides = [
    ['sgT', ((size.reserveT || 0) * 100).toFixed(2) + '%'],
    ['sgR', ((size.reserveR || 0) * 100).toFixed(2) + '%'],
    ['sgB', ((size.reserveB || 0) * 100).toFixed(2) + '%']
  ];
  guides.forEach(([id, v]) => {
    const el = document.getElementById(id);
    if (id === 'sgR') el.style.width = v; else el.style.height = v;
    el.style.display = parseFloat(v) > 0 ? 'flex' : 'none';
  });

  updateStageInfo();

  syncPager();
  fitPreview();
  /* 右侧原文栏：整篇原文，只在内容变化时刷新，不跟翻页。
     定义在稍后加载的 出图_交互.js，早期重排时可能还没就绪，做一次防御 */
  if (typeof updateSrcPanel === 'function') updateSrcPanel();
  /* 编辑内容变化后自动存草稿：防抖 + 内容签名，翻页等未改内容的渲染不会重复写 */
  if (typeof scheduleDraftSave === 'function') scheduleDraftSave();
}

function syncPager() {
  const pager = document.getElementById('pager');
  pager.classList.toggle('on', pagesCache.length > 1);
  document.getElementById('pgInfo').textContent = `${pageIdx + 1} / ${pagesCache.length}`;
  document.getElementById('pgPrev').disabled = pageIdx <= 0;
  document.getElementById('pgNext').disabled = pageIdx >= pagesCache.length - 1;
}

/* 预览顶部信息：带当前页所属的套名，翻页时也要跟着刷新 */
function updateStageInfo() {
  const size = SIZE;
  const pctOf = p => Math.round((p.scale || fixedScale) * 100);
  const curSet = pagesCache[pageIdx] && pagesCache[pageIdx].setName;
  /* 字号按当前这一套算：每套各自找过字号，跨套时不能拿第一套的来显示 */
  const curPg = pagesCache.find(p => !p.cover && p.scale && (!curSet || p.setName === curSet));
  const scaleText = curPg ? `${pctOf(curPg)}%` : `${Math.round(fixedScale * 100)}%`;
  document.getElementById('stageInfo').textContent =
    `${size.name} · ${size.w}×${size.h} · ${curSet ? curSet + ' · ' : ''}实际字号 ${scaleText} · 共 ${pagesCache.length} 张（含封面）`;
}

/* 翻页只重画当前页：不重新分页、不重新找字号 */
function showPage(i) {
  if (!pagesCache.length) return;
  pageIdx = Math.max(0, Math.min(i, pagesCache.length - 1));
  paintPage(cv.getContext('2d'), pageIdx);
  syncPager();
  updateStageInfo();
}

window.addEventListener('resize', fitPreview);

