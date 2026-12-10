/* 本文件由 出图.html 拆出，按函数名定位（行号会漂移） */
/* =======================  状态  ======================= */
/* 统一输出抖音 / 视频号 9:16 尺寸。
   reserveT / reserveR / reserveB 用于躲避平台 UI（顶部导航 / 右侧互动按钮列 / 底部文案）。
   这里保持 0：卡片框满版不缩，右侧避让只作用于条目文字（itPadR）。*/
const SIZE = { w: 1080, h: 1920, name: '抖音 · 视频号 9:16', reserveT: 0, reserveR: 0, reserveB: 0 };

/* 棋手头像（08_皮肤 的原皮封面 198x198，base64 内嵌，保证 file:// 下画布不被污染） */
const PORTRAIT_IMGS = {};
/* 内置原皮封面固定 198×198 方图：未解码时直接按 1:1 排版，不用先按 16:9 猜一遍 */
const BUILTIN_AVATARS = new Set(Object.keys(PORTRAITS));
/* 立绘全部解码完只重排一次：逐张触发会把整套排版重复算很多遍 */
let portraitLeft = Object.keys(PORTRAITS).length;
const portraitDone = () => {
  if (--portraitLeft > 0) return;
  if (typeof render === 'function') render();
};
Object.keys(PORTRAITS).forEach(k => {
  const im = new Image();
  im.onload = portraitDone;
  im.onerror = portraitDone;
  im.src = PORTRAITS[k];
  PORTRAIT_IMGS[k] = im;
});

const SAMPLE = {
  date: '10.15',
  server: '正式服',
  foot: '万象棋小菜鸟',
  sections: [
    {
      name: '一、核心玩法更新',
      groups: [
        {
          name: '棋手调整',
          items: [
            { t: '庄小鱼·梦幻引擎', d: '刷新出效果牌时，其购买所需能量-1；\n提高无阵营刷新出逍遥自在的概率；\n提高刷新出英雄牌的概率。' },
            { t: '昭君·寒潮共振', d: '回合开始时，场上友方英雄获得已觉醒英雄数量×1.5 → ×2的等级。',
              src: '寒潮共振：回合开始时，场上友方英雄获得已觉醒英雄数量×1.5的等级。\n调整后：回合开始时，场上友方英雄获得已觉醒英雄数量×2的等级。' },
            { t: '闹闹·朋友多多', d: '随机抽取技能所选阵营英雄牌 4张 → 5张。' },
            { t: '弈星·驭势', d: '能量消耗 8 → 6。', src: '驭势：能量消耗由8点调整为6点。' }
          ]
        },
        {
          name: '天赋调整',
          items: [
            { t: '新增：技能突破·亚瑟', d: '获得1张亚瑟；战斗开始时，亚瑟周围1格的友方英雄变身为圣殿骑士；亚瑟普攻变为给血量最低的圣殿骑士回复生命值；技能改为指挥全体圣殿骑士朝敌人冲锋。' },
            { t: '新增：丢盔弃甲', d: '获得1张天赋牌【空手道】；指定1名英雄，取消装备槽位；战斗开始时，该英雄获得等同于其真实等级的临时等级。' },
            { t: '新增：干将·强化', d: '战斗开始时，干将莫邪获得1件【法源之杯】。' },
            { t: '强力小弟', d: '你的召唤单位等级+5 → +6；每回合开始时再+5 → 再+6。' }
          ]
        },
        {
          name: '英雄调整',
          items: [
            { t: '英雄技能调整', d: '', sub: true },
            { t: '蒙恬', d: '初始法力值 30 → 0。' },
            { t: '亚连·被动技能', d: '双剑合击时造成真实伤害 25%物理攻击力+25%法术攻击力 → 35%物理攻击力+35%法术攻击力。' },
            { t: '镜', d: '分身从召唤物改为特效形式，避免分身占据战场格子、被攻击或与本体攻击目标不一致等问题。' },
            { t: '蒙犽', d: '基础：导弹 8枚 → 12枚；每枚 30+100%物理攻击力 → 30+60%物理攻击力；\n10级：导弹伤害 30+150%物理攻击力 → 30+80%物理攻击力；\n100级：导弹数量 11枚 → 20枚；至多20枚 → 30枚。' },
            { t: '卡牌效果调整', d: '', sub: true },
            { t: '苍', d: '觉醒前：你的召唤单位阵亡时，对周围敌人造成25点 → 30点物理伤害；\n觉醒后：你的召唤单位阵亡时，对周围敌人造成50点 → 60点物理伤害。' },
            { t: '鬼谷子·先知图腾', d: '觉醒前：开团：距离最近的2名【大河流域】英雄 → 2名己方英雄，获得装备玄微之种；\n觉醒后：开团：距离最近的4名【大河流域】英雄 → 4名己方英雄，获得装备玄微之种。' }
          ]
        },
        {
          name: '问题修复',
          items: [
            { t: '', d: '修复了棋手【乔汐】【弈星】六级天赋描述不准确的问题。' },
            { t: '', d: '修复了英雄【李信】在穿戴装备【自然法杖】时，变身为暗信后法力值消耗计算错误的问题。' },
            { t: '', d: '修复了英雄【明世隐】的普攻无法被棋手班叔2级屏障抵挡的问题。' },
            { t: '', d: '修复了英雄【东皇太一】在部分情境下，被动技能特效显示丢失的问题。' },
            { t: '', d: '修复了天赋【全域共鸣】中错误地将“星源装备”描述为“火鹰装备”的问题。' },
            { t: '', d: '修复了天赋【多彩古币】在部分情境下，生成的部分英雄卡牌效果触发异常的问题。' },
            { t: '', d: '修复了部分图腾的技能图标显示错误的问题。' },
            { t: '', d: '修复了钻石狂潮玩法中，被使用【白歌-墨世龙尘】皮肤的对手击败后无法使用钻石返场的问题。' }
          ]
        }
      ]
    }
  ]
};

/* 标题 = 时间 + 游戏名；副标题 = 服类型 + 更新重点，只改时间和服类型 */
const TITLE_SUFFIX = '王者万象棋';
const SUB_SUFFIX = '更新重点';

const state = {
  date: SAMPLE.date,
  server: SAMPLE.server,
  title: '',
  sub: '',
  foot: SAMPLE.foot,
  /* 内容页底部一行：标语 + 互动引导（署名画在卡片下方的橙色区） */
  cta: '点赞收藏不迷路，关注转发不错过',
  slogan: '做最快的万象棋更新总结',
  /* 编辑侧当前标签：in = 局内（第一章），out = 局外（其余章节），只影响编辑器显示 */
  part: 'in',
  /* 分套开关：关掉时局内 / 局外各出一篇（以前的出图方式）；打开才按分组分别出图 */
  setSplit: false,
  /* 合并开关：局内章节之后直接接局外章节，共用一张封面、页码连续（内容少时合成一册）。
     和分套互斥，打开它就不按分组分套 */
  mergeParts: false,
  /* 整篇公告原文：右侧原文栏显示（导入时由 JSON 的 rawText / rawHtml 带进来） */
  rawText: '',
  /* 原文的网页版 HTML：右侧栏拿它渲染成小窗，排版和原网页一致 */
  rawHtml: '',
  /* 打开页面时不再预置示例：等自动抓取最新一篇后再填内容 */
  sections: []
};

function syncTitles() {
  state.title = (state.date || '').trim() + TITLE_SUFFIX;
  state.sub = state.server + SUB_SUFFIX;
}
syncTitles();

/* =======================  编辑草稿（自动保存 / 恢复）  ======================= */
/* 编辑中的章节数据存 IndexedDB 单条记录：图片是 dataURL，localStorage 配额装不下。
   刷新、误关、浏览器崩溃后重新打开页面，用提示条问要不要恢复，不自动套用。
   导入成功后把当前内容当作「已保存」（markDraftClean），只有之后真改了才落草稿；
   否则每次打开都会看到上次自动抓取的公告，白弹一次提示条。 */
const DRAFT_DB = 'wxq-edit-draft';
const DRAFT_STORE = 'draft';
const DRAFT_KEY = 'current';
let draftDbPromise = null;
let draftSaveTimer = 0;
let draftSavedSig = '';
let draftRestoring = false;
let pendingDraft = null;
let draftDiscardHandler = null;
/* 每次发起保存 / 清空都编号：旧的保存结果不能把新内容标成已保存，
   还没来得及写入的旧任务在清空后直接作废，避免把上一篇公告又写回草稿。 */
let draftWriteSeq = 0;

function openDraftDb() {
  if (draftDbPromise) return draftDbPromise;
  const opening = new Promise(resolve => {
    try {
      if (!window.indexedDB) { resolve(null); return; }
      const req = indexedDB.open(DRAFT_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DRAFT_STORE)) db.createObjectStore(DRAFT_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch (_) { resolve(null); }
  });
  draftDbPromise = opening;
  /* 打开失败后允许下一次重试重新打开，不能一直拿着失败结果 */
  return opening.then(db => {
    if (!db) draftDbPromise = null;
    return db;
  });
}

/* 只存编辑器里会改的东西：章节数据 + 日期 / 服务器 / 署名 / 开关 + 原文（右侧原文栏要重建） */
function draftPayload() {
  return {
    savedAt: Date.now(),
    date: state.date,
    server: state.server,
    foot: state.foot,
    part: state.part,
    setSplit: !!state.setSplit,
    mergeParts: !!state.mergeParts,
    rawText: state.rawText || '',
    rawHtml: state.rawHtml || '',
    sections: state.sections
  };
}
/* 内容签名：没改就不重复写库（翻页、重绘也会走到保存入口） */
function draftSig() {
  try {
    return JSON.stringify([state.date, state.server, state.foot, state.setSplit,
      state.mergeParts, (state.rawText || '').length, (state.rawHtml || '').length, state.sections]);
  } catch (_) { return ''; }
}
let draftSaveChain = Promise.resolve(true);
let draftSaveFailed = false;

function draftSaveErrorText(err) {
  const name = err && err.name;
  const reason = !window.indexedDB ? '这个浏览器不允许保存草稿'
    : name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' ? '浏览器存储空间已满'
    : name === 'NotAllowedError' || name === 'SecurityError' ? '浏览器禁止了本地保存'
    : '草稿保存失败';
  return `${reason}，当前修改还没有存上。请先导出需要的图片，不要直接关闭页面；`
    + `处理好浏览器空间或权限后，点「重试保存」。`;
}
function showDraftSaveError(err) {
  const bar = document.getElementById('draftBar');
  const text = document.getElementById('draftBarText');
  const retry = document.getElementById('draftRetry');
  const restore = document.getElementById('draftRestore');
  const discard = document.getElementById('draftDiscard');
  if (!bar || !text) return;
  bar.dataset.mode = 'error';
  bar.hidden = false;
  text.textContent = (pendingDraft ? '另有一份可恢复的旧草稿；' : '') + draftSaveErrorText(err);
  if (retry) retry.hidden = false;
  if (restore) restore.hidden = !pendingDraft;
  if (discard) discard.hidden = !pendingDraft;
}
function flushDraftSave(seq, force) {
  if (seq !== draftWriteSeq || draftRestoring) return Promise.resolve(false);
  if (!state.sections || !state.sections.length) return Promise.resolve(false);
  const sig = draftSig();
  if (!sig) return Promise.resolve(false);
  if (!force && sig === draftSavedSig && !draftSaveFailed) return Promise.resolve(true);
  const payload = draftPayload();
  return openDraftDb().then(db => new Promise(resolve => {
    if (seq !== draftWriteSeq || draftSig() !== sig) { resolve(false); return; }
    if (!db) { resolve({ ok: false, err: null }); return; }
    let done = false;
    const finish = result => {
      if (done) return;
      done = true;
      resolve(result);
    };
    try {
      const tx = db.transaction(DRAFT_STORE, 'readwrite');
      tx.objectStore(DRAFT_STORE).put(payload, DRAFT_KEY);
      /* 必须等事务真正完成；put 请求成功不等于磁盘已经提交 */
      tx.oncomplete = () => finish({ ok: true });
      tx.onabort = () => finish({ ok: false, err: tx.error });
      tx.onerror = () => finish({ ok: false, err: tx.error });
    } catch (err) {
      finish({ ok: false, err });
    }
  })).then(result => {
    if (seq !== draftWriteSeq || draftSig() !== sig) return false;
    const ok = !!(result && result.ok);
    if (ok) {
      draftSavedSig = sig;
      draftSaveFailed = false;
      if (pendingDraft) showDraftBar(pendingDraft, draftDiscardHandler);
      else hideDraftBar();
    } else {
      draftSaveFailed = true;
      showDraftSaveError(result && result.err);
    }
    return ok;
  }).catch(err => {
    if (seq === draftWriteSeq && draftSig() === sig) {
      draftSaveFailed = true;
      showDraftSaveError(err);
    }
    return false;
  });
}
/* 返回是否已保存；同一时刻的保存排队执行，避免旧写入覆盖新内容 */
function saveDraftNow(force) {
  if (draftRestoring) return Promise.resolve(false);
  if (!state.sections || !state.sections.length) return Promise.resolve(false);
  const sig = draftSig();
  if (!sig) return Promise.resolve(false);
  if (!force && sig === draftSavedSig && !draftSaveFailed) return Promise.resolve(true);
  /* 一旦要保存另一个内容，就不能再把更早的同签名当成「库里已经是最新」：
     旧写入可能已经把数据库改成中间版本，即使后来又改回了旧内容也必须重写。 */
  draftSavedSig = '';
  const seq = draftWriteSeq;
  draftSaveChain = draftSaveChain.then(() => flushDraftSave(seq, !!force));
  return draftSaveChain;
}
function scheduleDraftSave() {
  if (draftRestoring) return;
  if (!state.sections || !state.sections.length) return;
  const sig = draftSig();
  if (sig && sig !== draftSavedSig) draftSavedSig = '';
  clearTimeout(draftSaveTimer);
  draftSaveTimer = setTimeout(() => { saveDraftNow(); }, 1200);
}
/* 导入成功：当前内容算「干净」，之后用户真改了才存草稿 */
function markDraftClean() {
  clearTimeout(draftSaveTimer);
  draftSaveTimer = 0;
  draftSaveFailed = false;
  draftSavedSig = draftSig();
  hideDraftBar();
}
function getDraft() {
  return openDraftDb().then(db => new Promise(resolve => {
    if (!db) { resolve(null); return; }
    try {
      const req = db.transaction(DRAFT_STORE, 'readonly').objectStore(DRAFT_STORE).get(DRAFT_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch (_) { resolve(null); }
  }));
}
function hideDraftBar() {
  const bar = document.getElementById('draftBar');
  if (bar) {
    bar.hidden = true;
    delete bar.dataset.mode;
  }
}
function deleteStoredDraft(seq) {
  return openDraftDb().then(db => new Promise(resolve => {
    if (!db || seq !== draftWriteSeq) { resolve(false); return; }
    let done = false;
    const finish = ok => {
      if (done) return;
      done = true;
      resolve(ok);
    };
    try {
      const tx = db.transaction(DRAFT_STORE, 'readwrite');
      tx.objectStore(DRAFT_STORE).delete(DRAFT_KEY);
      tx.oncomplete = () => finish(true);
      tx.onabort = () => finish(false);
      tx.onerror = () => finish(false);
    } catch (_) { finish(false); }
  })).catch(() => false);
}
function clearDraft() {
  clearTimeout(draftSaveTimer);
  draftSaveTimer = 0;
  const seq = ++draftWriteSeq;
  draftSaveFailed = false;
  draftSavedSig = '';
  pendingDraft = null;
  draftDiscardHandler = null;
  hideDraftBar();
  /* 与保存走同一条队列：旧写入 → 删除旧草稿 → 之后的新内容保存，
     不依赖 IndexedDB 对不同事务的隐式调度顺序 */
  draftSaveChain = draftSaveChain.then(() => deleteStoredDraft(seq));
}
/* 草稿是多久以前的：刚刚 / N 分钟前 / N 小时前 / 具体时间 */
function draftAgeText(ts) {
  const t = +ts || 0;
  if (!t) return '';
  const diff = Date.now() - t;
  if (diff < 60 * 1000) return '刚刚';
  if (diff < 60 * 60 * 1000) return Math.floor(diff / 60000) + ' 分钟前';
  if (diff < 24 * 60 * 60 * 1000) return Math.floor(diff / 3600000) + ' 小时前';
  const d = new Date(t);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function showDraftBar(rec, onDiscard) {
  const bar = document.getElementById('draftBar');
  const text = document.getElementById('draftBarText');
  if (!bar || !rec || !Array.isArray(rec.sections) || !rec.sections.length) return;
  pendingDraft = rec;
  draftDiscardHandler = onDiscard || null;
  const n = rec.sections.reduce((a, s) => a + (s.groups || []).reduce((b, g) => b + (g.items || []).length, 0), 0);
  const when = draftAgeText(rec.savedAt);
  if (text) {
    text.textContent = `发现${when ? when + '的' : '上次'}编辑草稿：`
      + `${rec.date || '日期未定'} · ${rec.server || '服务器未选'} · ${rec.sections.length} 章 / ${n} 条`;
  }
  bar.dataset.mode = 'restore';
  bar.hidden = false;
  const retry = document.getElementById('draftRetry');
  if (retry) retry.hidden = true;
  const restore = document.getElementById('draftRestore');
  const discard = document.getElementById('draftDiscard');
  if (restore) restore.hidden = false;
  if (discard) discard.hidden = false;
}
function restoreDraft(rec) {
  if (!rec || !Array.isArray(rec.sections) || !rec.sections.length) return;
  clearTimeout(draftSaveTimer);
  draftSaveTimer = 0;
  /* 作废恢复前的保存结果，并在旧写入之后把恢复版本重新写一次，
     防止慢一步完成的旧内容覆盖刚恢复的草稿 */
  draftWriteSeq++;
  draftSaveFailed = false;
  draftRestoring = true;
  try {
    state.date = rec.date || state.date;
    state.server = rec.server || state.server;
    state.foot = rec.foot == null ? state.foot : rec.foot;
    state.part = rec.part === 'out' ? 'out' : 'in';
    state.setSplit = !!rec.setSplit;
    state.mergeParts = !!rec.mergeParts;
    state.rawText = rec.rawText || '';
    state.rawHtml = rec.rawHtml || '';
    state.sections = rec.sections;
    syncTitles();
    setDateUI();
    setServerUI();
    elFoot.value = state.foot;
    pageIdx = 0;
    buildEditor();
    render();
    setImportState('已恢复上次编辑的草稿');
  } finally {
    draftRestoring = false;
  }
  draftSavedSig = draftSig();
  draftSaveFailed = false;
  hideDraftBar();
  pendingDraft = null;
  draftDiscardHandler = null;
  saveDraftNow(true);
}
/* 提示条：恢复 / 丢弃；保存失败时可重试，丢弃后继续自动抓公告 */
(function initDraftBar() {
  const bar = document.getElementById('draftBar');
  if (!bar) return;
  bar.querySelector('#draftRestore').addEventListener('click', () => {
    const rec = pendingDraft;
    if (rec) restoreDraft(rec);
    else hideDraftBar();
  });
  bar.querySelector('#draftDiscard').addEventListener('click', () => {
    const fn = draftDiscardHandler;
    clearDraft();
    if (fn) fn();
  });
  const retry = bar.querySelector('#draftRetry');
  if (retry) retry.addEventListener('click', () => {
    retry.disabled = true;
    retry.textContent = '保存中…';
    saveDraftNow(true).then(ok => {
      retry.disabled = false;
      retry.textContent = '重试保存';
      if (ok) setImportState('草稿已保存');
    });
  });
  /* 切走 / 关页时尽量补存一次：防抖还没到点的改动不丢；
     若上次失败，即使内容签名相同也再试一次 */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveDraftNow();
  });
})();

