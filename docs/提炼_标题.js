/* ==================== 标题分类（唯一真源，影子阶段） ====================
   【未加载】本文件没有被 `公告提炼.html` / `出图.html` 的任何 <script> 引用，
   现有解析 / 出图完全不经过它；改这里不会改变当前输出，也不要为它 bump 版本号。
   只有出现「标题被吞 / 内容挂错英雄」实错时，才按 `工作约定.md`「标题解析收口」接入。
   只回答一个问题：「这一行是什么」，不决定挂到哪、不决定层级归属。
   规则按顺序匹配，第一条命中即生效；每条规则带 id，出错时能直接定位是哪条规则判的。
   ctx：{ bold:整行加粗, next:下一行文本, inRoleGroup:当前是否角色组, guess:是否允许按短名猜 } */
const TT_KIND = { CHAPTER: 'chapter', GROUP: 'group', ITEM: 'item', LABEL: 'label', BODY: 'body' };

/* 统一归一化：只去行首装饰符号；编号是层级信息，保留 */
function ttNorm(s) { return titleNorm(s); }

/* 规则表：id 稳定不变；kind 五选一；conf 只用于标记「拿不准」，不参与是否出图 */
const TT_RULES = [
  /* 结构标签永远只是上一条的对照正文，加粗了也不算标题 */
  { id: 'struct-label', kind: TT_KIND.LABEL, conf: 'high',
    test: (t, n, c) => STRUCT_LABEL_RE.test(t) },
  /* 章节：一、xxx / 核心玩法更新 */
  { id: 'chapter-no', kind: TT_KIND.CHAPTER, conf: 'high',
    test: (t, n, c) => /^[一二三四五六七八九十百]+、/.test(t) },
  { id: 'chapter-core', kind: TT_KIND.CHAPTER, conf: 'high',
    test: (t, n, c) => /核心玩法(更新|调整)/.test(n) && n.length <= 24 },
  /* 档位 / 属性标签：10级：、40级：、攻击力： */
  { id: 'tier-label', kind: TT_KIND.LABEL, conf: 'high',
    test: (t, n, c) => TIER_LABEL_RE.test(n.replace(/[：:]\s*$/, '')) },
  /* 块首标签：主动：、被动：、专属： */
  { id: 'attr-label', kind: TT_KIND.LABEL, conf: 'high',
    test: (t, n, c) => /^(主动|被动|奥义|绝技|专属|秘技|技能)[：:]\s*$/.test(n) },
  /* 角色组内的「技能调整 / 卡牌效果调整」是子小节，不另开分组 */
  { id: 'sub-in-role', kind: TT_KIND.LABEL, conf: 'high',
    test: (t, n, c) => !!c.inRoleGroup && SUB_SECTION_RE.test(n) },
  /* 新增作用域：新增天赋 / 新增英雄 */
  { id: 'new-scope', kind: TT_KIND.GROUP, conf: 'high',
    test: (t, n, c) => NEW_SCOPE_RE.test(n) },
  /* 编号小节：2.英雄调整（原始行带编号才算） */
  { id: 'num-head', kind: TT_KIND.GROUP, conf: 'high',
    test: (t, n, c) => !!numHeadTitle(t) },
  /* 已知分组词 */
  { id: 'group-word', kind: TT_KIND.GROUP, conf: 'high',
    test: (t, n, c) => GROUP_WORDS.test(n) },
  /* 其余「…调整 / …修复」结尾的小标签（角色组外才按分组） */
  { id: 'sub-label', kind: TT_KIND.LABEL, conf: 'mid',
    test: (t, n, c) => SUB_SECTION_RE.test(n) },
  /* 加粗 + 以调整/更新/修复结尾的短标题 = 分组 */
  { id: 'group-end', kind: TT_KIND.GROUP, conf: 'mid',
    test: (t, n, c) => !!c.bold && n.length <= 14 && !/[。！？；：，、]$/.test(n) && END_SCOPE_RE.test(n) },
  /* 加粗 + 独占一段 + 以「系统/优化/内容/…」结尾 = 分组：
     这些词和条目名单行同形，必须由调用方给 ctx.groupLike（独占段 + 后面还有内容） */
  { id: 'group-suffix', kind: TT_KIND.GROUP, conf: 'mid',
    test: (t, n, c) => !!c.groupLike && !!c.bold && n.length <= 14 && !/[。！？；，、]/.test(n)
      && /(系统|优化|内容|相关|体验|玩法|支持|界面|模式|排行榜|功能|流程|奖励|活动|商城|任务|赛事|社交)$/.test(n) },
  /* S2 卡牌标题：【1阶】妲己 / 烽火令【1阶】【2能量】 / 旧名→新名 */
  { id: 'card-title', kind: TT_KIND.ITEM, conf: 'high',
    test: (t, n, c) => !!cardTitleText(n) },
  /* 新棋手 / 新英雄 */
  { id: 'new-char', kind: TT_KIND.ITEM, conf: 'high',
    test: (t, n, c) => !!newCharTitle(t) },
  /* 名单 / 特殊库命中 */
  { id: 'lex', kind: TT_KIND.ITEM, conf: 'high',
    test: (t, n, c) => !!(lexLookup(n) || specialLookup(n)) },
  /* 名字（备注） */
  { id: 'paren-note', kind: TT_KIND.ITEM, conf: 'high',
    test: (t, n, c) => !!parenNoteName(n) },
  /* 天赋名本身带冒号：技能突破：亚瑟 */
  { id: 'colon-name', kind: TT_KIND.ITEM, conf: 'mid',
    test: (t, n, c) => {
      const m = n.match(/^([^：:]{1,12})[：:]\s*(\S{1,12})$/);
      return !!(m && TALENT_HEAD_RE.test(m[1]) && !NOT_NAME_RE.test(n));
    } },
  /* 名册行：名字：说明 */
  { id: 'roster', kind: TT_KIND.ITEM, conf: 'mid',
    test: (t, n, c) => !!rosterChild(n) },
  /* 加粗短名（下一行已经是名单名字时，本行只是引导语） */
  { id: 'bold-short', kind: TT_KIND.ITEM, conf: 'mid',
    test: (t, n, c) => !!c.bold && n.length <= 14 && !/[。！？；，、]/.test(n)
      && !(c.next && (lexLookup(c.next) || specialLookup(c.next))) },
  /* 未加粗、按短名猜（低置信，只用于纯文本公告兜底） */
  { id: 'guess-short', kind: TT_KIND.ITEM, conf: 'low',
    test: (t, n, c) => !!c.guess && looksLikeItemName(n) },
  /* 兜底正文 */
  { id: 'body', kind: TT_KIND.BODY, conf: 'high', test: () => true }
];

/* 返回 { kind, text:归一化标题, rule:命中的规则 id, conf } */
function classifyLine(text, ctx) {
  const c = ctx || {};
  const t = clean(text);
  const n = ttNorm(t);
  if (!t) return { kind: TT_KIND.BODY, text: n, rule: 'empty', conf: 'high' };
  for (let i = 0; i < TT_RULES.length; i++) {
    const r = TT_RULES[i];
    let hit = false;
    try { hit = r.test(t, n, c); } catch (e) { hit = false; }
    if (hit) return { kind: r.kind, text: n, rule: r.id, conf: r.conf };
  }
  return { kind: TT_KIND.BODY, text: n, rule: 'fallback', conf: 'high' };
}
