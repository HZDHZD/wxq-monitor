/* 本文件由 出图.html 拆出，按函数名定位（行号会漂移） */
/* =======================  交互绑定  ======================= */
const elMonth = document.getElementById('fMonth');
const elDay = document.getElementById('fDay');
const elServer = document.getElementById('fServer');
const elFoot = document.getElementById('fFoot');
const elSections = document.getElementById('sections');

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* 名字里有没有「核心玩法」：只用于判断第一位的标题条要不要画、以及导入时识别
   整篇公告顺带粘进来的第一章。局内 / 局外归属只看位置，不看名字 */
function isCoreSec(sec) {
  return !!(sec && String(sec.name || '').replace(/\s/g, '').includes('核心玩法'));
}

/* 折叠状态：以章节 / 分组对象为键，重建编辑器后依然保持；不写入导出数据 */
const folded = new WeakSet();
/* 编辑器整体重建次数：单卡删除的撤销节点只在版本不变时可以直接插回；
   折叠、切换排序、导入等一旦重建，撤销就先走数据插回再整体重建 */
let editorVersion = 0;
/* 排序视图：只显示纯标题卡片，没有输入框，整张卡按住就能拖，换位最省事 */
let sortMode = false;

/* 出图套号：勾了「并入」的分组跟上一组同套；套不跨章节，本章第一组永远是套首 */
function groupSetNos(groups) {
  let n = 0;
  return (groups || []).map((g, gi) => {
    if (!(gi > 0 && g.join)) n++;
    return n;
  });
}

/* 说明类文本框随内容自动撑高，手动换行插在哪一行一眼能看到 */
function autoGrow(el) {
  if (!el || el.tagName !== 'TEXTAREA') return;
  el.style.height = 'auto';
  el.style.height = Math.min(320, el.scrollHeight + 2) + 'px';
}

function buildEditor() {
  editorVersion++;
  elSections.innerHTML = '';
  elSections.classList.toggle('sort', sortMode);
  state.sections.forEach((sec, si) => {
    const box = document.createElement('div');
    const lockSec = si === 0;
    const secFold = !sortMode && folded.has(sec);
    box.className = 'secBox' + (secFold ? ' folded' : '') + (sortMode ? ' sortSec' : '');
    box.innerHTML = sortMode
      ? `<div class="secHead">
           <span class="tag">章节${si === 0 ? 1 : si}</span>
           <span class="sortName">${esc(sec.name) || '（未命名章节）'}</span>
           <span class="sortCnt">${(sec.groups || []).length} 组</span>
           <span class="sortOps">
             <button class="mv" data-act="upSec" title="上移"${si <= 1 ? ' disabled' : ''}>▲</button>
             <button class="mv" data-act="downSec" title="下移"${(si === 0 || si === state.sections.length - 1) ? ' disabled' : ''}>▼</button>
           </span>
           ${lockSec ? '<span class="sortLock" title="第一章固定第一位">🔒</span>' : ''}
         </div>
         <div class="secBody"></div>`
      : `
      <div class="secHead">
        <button class="fold" data-act="foldSec" title="${secFold ? '展开本章' : '折叠本章，只留标题便于换位'}">${secFold ? '▸' : '▾'}</button>
        <span class="grip${lockSec ? ' lock' : ''}" title="${lockSec ? '第一章固定第一位，不可拖动' : '按住标题栏拖动换位'}">${lockSec ? '🔒' : '⠿'}</span>
        <span class="tag">章节${si === 0 ? 1 : si}</span>
        <input type="text" class="secName" placeholder="如：一、核心玩法更新" value="${esc(sec.name)}">
        <button class="mv" data-act="upSec" title="上移"${si <= 1 ? ' disabled' : ''}>▲</button>
        <button class="mv" data-act="downSec" title="下移"${si === 0 ? ' disabled' : ''}>▼</button>
        <button class="iconBtn" data-act="delSec" title="${si === 0 ? '第一章固定第一位，不能删除；清空内容即可' : '删除章节'}"${si === 0 ? ' disabled' : ''}>✕</button>
      </div>
      <div class="secBody"${secFold ? ' style="display:none"' : ''}></div>`;
    const body = box.querySelector('.secBody');
    elSections.appendChild(box);
    /* 折叠时整棵子树不构建，长文档也不会卡 */
    if (secFold) return;

    const setNos = groupSetNos(sec.groups);
    /* 分套关着的时候不显示套号和「并入」，分组头跟以前一样 */
    const splitOn = !!state.setSplit && !state.mergeParts;
    (sec.groups || []).forEach((grp, gi) => {
      const gbox = document.createElement('div');
      const grpFold = !sortMode && folded.has(grp);
      const canJoin = gi > 0;
      const setNo = setNos[gi];
      const tagHtml = splitOn
        ? `<span class="tag" title="出图套号：同号的分组共用一张封面">套${setNo}</span>`
        : `<span class="tag">分组</span>`;
      const joinBtn = splitOn
        ? `<button class="joinBtn${grp.join && canJoin ? ' on' : ''}" data-act="joinGrp" title="${canJoin ? '并入上一套：和上一组共用一张封面，封面写成「篇名 · 上一组+本组」' : '本章第一组，没有上一组可并入'}"${canJoin ? '' : ' disabled'}>并入</button>`
        : '';
      gbox.className = 'grpBox' + (grpFold ? ' folded' : '') + (sortMode ? ' sortGrp' : '');
      gbox.innerHTML = sortMode
        ? `<div class="grpHead">
             ${tagHtml}
             <span class="sortName">${esc(grp.name) || '（未命名分组）'}</span>
             <span class="sortCnt">${(grp.items || []).length} 条</span>
             ${joinBtn}
             <span class="sortOps">
               <button class="mv" data-act="upGrp" title="上移"${gi === 0 ? ' disabled' : ''}>▲</button>
               <button class="mv" data-act="downGrp" title="下移"${gi === (sec.groups || []).length - 1 ? ' disabled' : ''}>▼</button>
             </span>
           </div>
           <div class="grpBody"></div>`
        : `
        <div class="grpHead">
          <button class="fold" data-act="foldGrp" title="${grpFold ? '展开本组' : '折叠本组'}">${grpFold ? '▸' : '▾'}</button>
          <span class="grip" title="按住标题栏拖动换位">⠿</span>
          ${tagHtml}
          <input type="text" class="grpName" placeholder="如：棋手调整" value="${esc(grp.name)}">
          ${joinBtn}
          <button class="mv" data-act="upGrp" title="上移">▲</button>
          <button class="mv" data-act="downGrp" title="下移">▼</button>
          <button class="iconBtn" data-act="delGrp" title="删除分组">✕</button>
        </div>
        <div class="grpBody"${grpFold ? ' style="display:none"' : ''}></div>`;
      body.appendChild(gbox);
      if (grpFold) return;

      const gbody = gbox.querySelector('.grpBody');

      (grp.items || []).forEach((it, ii) => {
        const row = document.createElement('div');
        row.className = 'itemRow' + (sortMode ? ' sortItem' : '');
        const kids = Array.isArray(it.kids) ? it.kids : [];
        /* 排序视图：只留名字和序号，整张卡都能抓，不用找空白处 */
        if (sortMode) {
          /* 没标题的条目拿正文首行顶替，截前 24 字，够认出是哪条，悬停可看完整首行 */
          const title = String(it.t || '').trim();
          const firstLine = String(it.d || '').split(/\r?\n/).map(s => s.trim()).find(Boolean) || '';
          const shown = title || (firstLine
            ? firstLine.slice(0, 24) + (firstLine.length > 24 ? '…' : '')
            : '（空条目）');
          row.innerHTML = `
            <span class="sortNo">${ii + 1}</span>
            <span class="sortName"${!title && firstLine ? ` title="${esc(firstLine)}"` : ''}>${esc(shown)}</span>
            ${kids.length ? `<span class="sortCnt">${kids.length} 技能</span>` : ''}
            <span class="sortOps">
              <button class="mv" data-act="upItem" title="上移"${ii === 0 ? ' disabled' : ''}>▲</button>
              <button class="mv" data-act="downItem" title="下移"${ii === (grp.items || []).length - 1 ? ' disabled' : ''}>▼</button>
            </span>`;
          gbody.appendChild(row);
          return;
        }
        /* 棋手组里的条目都允许挂技能；技能本身没有拖拽手柄，只能跟着棋手整体移动 */
        const canKid = kids.length || isChessName(it.t) || /棋手/.test(grp.name || '');
        const kidHtml = kids.map(k => `
          <div class="kidRow">
            <span class="kidTag">技能</span>
            <div class="kidMain">
              <input type="text" class="kt" placeholder="技能名，如：梦幻引擎" value="${esc(k.t)}">
              <textarea class="kd" rows="2" placeholder="技能说明（Enter 换行）">${esc(k.d)}</textarea>
            </div>
            <div class="kidOps">
              <button class="mv" data-act="upKid" title="上移">▲</button>
              <button class="mv" data-act="downKid" title="下移">▼</button>
              <button class="iconBtn" data-act="delKid" title="删除技能">✕</button>
            </div>
          </div>`).join('');
        row.innerHTML = `
          <div class="no grip" title="按住卡片拖动换位">${ii + 1}</div>
          <div class="mvCol">
            <button class="mv" data-act="upItem" title="上移">▲</button>
            <button class="mv" data-act="downItem" title="下移">▼</button>
          </div>
          <button class="del" data-act="delItem" title="删除">✕</button>
          <div class="inner">
            <div class="field tRow"><input type="text" class="it" placeholder="小标题，如：庄小鱼" value="${esc(it.t)}"></div>
            ${it.table
              ? `<div class="field"><textarea class="itbl" rows="${Math.max(3, (it.table.rows || []).length + 1)}" placeholder="每行：名称 | 调整前 | 调整后">${esc((it.table.rows || []).map(r => r.join(' | ')).join('\n'))}</textarea></div>`
              : `<div class="field"><textarea class="id" rows="2" placeholder="一句话说明（Enter 换行）">${esc(it.d)}</textarea></div>`}
            ${canKid ? `<div class="kidBox">${kidHtml}<button class="miniAdd kidAdd" data-act="addKid">+ 添加技能</button></div>` : ''}
            <div class="imgBox">
              ${(Array.isArray(it.imgs) ? it.imgs : []).map((u, mi) => `<span class="imgThumb" title="第 ${mi + 1} 张配图"><img src="${esc(u)}" alt=""><button class="imgDel" data-act="delImg" data-mi="${mi}" title="删除这张图">✕</button></span>`).join('')}
              <button class="miniAdd imgAdd" data-act="addImg">+ 添加图片</button>
            </div>
            ${it._upgraded ? `<button class="miniAdd lexRemember" data-act="rememberLex"${it.manual ? ' disabled' : ''}>${it.manual ? '已记住，导出时写入小抄' : '记住这个词（写进小抄）'}</button>` : ''}
          </div>`;
        gbody.appendChild(row);
      });

      if (!sortMode) {
        const addIt = document.createElement('button');
        addIt.className = 'miniAdd';
        addIt.textContent = '+ 添加条目';
        addIt.dataset.act = 'addItem';
        gbody.appendChild(addIt);
      }
    });

    if (!sortMode) {
      const addGrp = document.createElement('button');
      addGrp.className = 'miniAdd';
      addGrp.textContent = '+ 添加分组';
      addGrp.dataset.act = 'addGrp';
      body.appendChild(addGrp);
    }
  });

  elSections.querySelectorAll('textarea').forEach(autoGrow);

  /* 顶部显示当前分了几套：只有打开分套才显示，勾「并入」后套数变化一眼能看到 */
  const sum = document.getElementById('setSum');
  const splitOn = !!state.setSplit && !state.mergeParts;
  if (sum) {
    const count = secs => secs.reduce((a, s) => {
      const nos = groupSetNos(s.groups);
      return a + (nos.length ? nos[nos.length - 1] : 0);
    }, 0);
    sum.textContent = splitOn
      ? `局内 ${count(state.sections.slice(0, 1))} 套 · 局外 ${count(state.sections.slice(1))} 套`
      : '';
  }
  const splitBtn = document.getElementById('btnSplit');
  if (splitBtn) splitBtn.classList.toggle('on', splitOn);
  const mergeBtn = document.getElementById('btnMerge');
  if (mergeBtn) mergeBtn.classList.toggle('on', !!state.mergeParts);
  /* 导出菜单的说明跟着合并开关走：合并后「全部」是一册连续内容 */
  const pmHead = document.querySelector('#exportMenu .pmHead');
  if (pmHead) pmHead.textContent = state.mergeParts
    ? '导出范围（「全部」合并成一册）'
    : '导出范围（每个分组独立成篇）';

  applyPartFilter();
}

/* 只切显示，不重建 DOM：切标签时不必重排整棵编辑器（文档长时重建会明显卡） */
function applyPartFilter() {
  [...elSections.children].forEach((box, i) => {
    box.style.display = (i === 0) === (state.part === 'in') ? '' : 'none';
  });
  syncPartUI();
}

/* 编辑侧标签：局内 = 第一章，局外 = 其余章节 */
function syncPartUI() {
  document.querySelectorAll('#fPart button').forEach(b => {
    b.classList.toggle('on', b.dataset.v === state.part);
  });
}

document.getElementById('fPart').addEventListener('click', e => {
  const b = e.target.closest('button[data-v]');
  if (!b || b.dataset.v === state.part) return;
  state.part = b.dataset.v;
  pageIdx = 0;      /* 换篇后预览从封面重新看 */
  applyPartFilter();
  render();
});

/* 第一章固定第一位：锁定状态与名称无关，改名也保持🔒 */
function refreshSecLock() {
  [...elSections.children].forEach((box, i) => {
    const g = box.querySelector(':scope > .secHead > .grip'); if (!g) return;
    const lock = i === 0;
    g.textContent = lock ? '🔒' : '⠿';
    g.classList.toggle('lock', lock);
    g.title = lock ? '第一章固定第一位，不可拖动' : '按住标题栏拖动换位';
  });
}

/* 输入：事件委托，避免重绘丢焦点 */
elSections.addEventListener('input', e => {
  const t = e.target;
  if (t.matches('textarea.id, textarea.kd, textarea.itbl')) autoGrow(t);
  const sec = t.closest('.secBox'); if (!sec) return;
  const si = [...elSections.children].indexOf(sec);
  if (si < 0) return;
  if (t.classList.contains('secName')) { state.sections[si].name = t.value; refreshSecLock(); scheduleRender(); return; }
  const grp = t.closest('.grpBox'); if (!grp) return;
  const gi = [...sec.querySelectorAll(':scope > .secBody > .grpBox')].indexOf(grp);
  if (gi < 0) return;
  if (t.classList.contains('grpName')) { state.sections[si].groups[gi].name = t.value; scheduleRender(); return; }
  const row = t.closest('.itemRow'); if (!row) return;
  const ii = [...grp.querySelectorAll(':scope > .grpBody > .itemRow')].indexOf(row);
  if (ii < 0) return;
  /* 技能子条目：技能名 / 说明各自独立编辑 */
  if (t.classList.contains('kt') || t.classList.contains('kd')) {
    const item = state.sections[si].groups[gi].items[ii];
    const kids = Array.isArray(item.kids) ? item.kids : [];
    const krow = t.closest('.kidRow');
    const ki = [...row.querySelectorAll('.kidBox > .kidRow')].indexOf(krow);
    if (ki < 0) return;
    if (t.classList.contains('kt')) kids[ki].t = t.value;
    else kids[ki].d = t.value;
    scheduleRender();
    return;
  }
  if (t.classList.contains('it')) state.sections[si].groups[gi].items[ii].t = t.value;
  if (t.classList.contains('id')) state.sections[si].groups[gi].items[ii].d = t.value;
  if (t.classList.contains('itbl')) {
    const cell = state.sections[si].groups[gi].items[ii];
    const rows = t.value.split('\n')
      .map(l => l.split(/\s*[|｜]\s*/).map(v => v.trim()))
      .filter(a => a.length >= 3 && a[0]);
    cell.table = Object.assign({}, cell.table, { rows: rows.map(a => a.slice(0, 3)) });
  }
  scheduleRender();
});

/* ---------- 人工标金：在说明框里选中一段文字 → 点顶部「标金」 ----------
   自动标金只标数字，整句话有歧义时人工补标；用的还是【改】标记，颜色与数字一致。
   再点一次（选中同一段）就是取消。表格说明、标题不参与：标题绘制时会剥掉标记 */
let markTarget = null;
elSections.addEventListener('focusin', e => {
  const t = e.target;
  markTarget = (t.matches && t.matches('textarea.id, textarea.kd')) ? t : null;
});
let markTipTimer = 0;
function markTip(msg) {
  const btn = document.getElementById('btnGold');
  if (!btn) return;
  if (!btn.dataset.label) btn.dataset.label = btn.textContent;
  clearTimeout(markTipTimer);
  btn.textContent = msg;
  markTipTimer = setTimeout(() => { btn.textContent = btn.dataset.label; }, 1400);
}
const elBtnGold = document.getElementById('btnGold');
if (elBtnGold) {
  /* 按下时不让输入框失焦，选区和焦点都保住 */
  elBtnGold.addEventListener('mousedown', e => e.preventDefault());
  elBtnGold.addEventListener('click', () => {
    const act = document.activeElement;
    const t = (act && act.matches && act.matches('textarea.id, textarea.kd'))
      ? act : markTarget;
    if (!t || !t.isConnected) { markTip('先选中文字'); return; }
    const ss = t.selectionStart, se = t.selectionEnd;
    if (se <= ss) { markTip('先选中文字'); return; }
    const r = toggleValMarks(t.value, ss, se);
    if (r.text === t.value) return;
    t.value = r.text;
    t.dispatchEvent(new Event('input', { bubbles: true }));
    /* 标记字符让下标变长，选区落回那段文字上，方便接着改 */
    t.focus();
    t.setSelectionRange(r.start, r.end);
  });
}

/* ---------- 人工标删：和标金同一套操作，只是包成【删】…【/删】 ----------
   出图端画灰色 + 删除线；选中已标删的整段再点一次即取消。
   表格说明、标题同样不参与（标题绘制时会剥掉标记） */
let markTipTimerDel = 0;
function markTipDel(msg) {
  const btn = document.getElementById('btnDel');
  if (!btn) return;
  if (!btn.dataset.label) btn.dataset.label = btn.textContent;
  clearTimeout(markTipTimerDel);
  btn.textContent = msg;
  markTipTimerDel = setTimeout(() => { btn.textContent = btn.dataset.label; }, 1400);
}
const elBtnDel = document.getElementById('btnDel');
if (elBtnDel) {
  /* 按下时不让输入框失焦，选区和焦点都保住 */
  elBtnDel.addEventListener('mousedown', e => e.preventDefault());
  elBtnDel.addEventListener('click', () => {
    const act = document.activeElement;
    const t = (act && act.matches && act.matches('textarea.id, textarea.kd'))
      ? act : markTarget;
    if (!t || !t.isConnected) { markTipDel('先选中文字'); return; }
    const ss = t.selectionStart, se = t.selectionEnd;
    if (se <= ss) { markTipDel('先选中文字'); return; }
    const r = toggleDelMarks(t.value, ss, se);
    if (r.text === t.value) return;
    t.value = r.text;
    t.dispatchEvent(new Event('input', { bubbles: true }));
    t.focus();
    t.setSelectionRange(r.start, r.end);
  });
}

/* ---------- 人工标新增：包成【新增】…（新增）【/新增】，再点一次取消 ---------- */
let markTipTimerNew = 0;
function markTipNew(msg) {
  const btn = document.getElementById('btnNew');
  if (!btn) return;
  if (!btn.dataset.label) btn.dataset.label = btn.textContent;
  clearTimeout(markTipTimerNew);
  btn.textContent = msg;
  markTipTimerNew = setTimeout(() => { btn.textContent = btn.dataset.label; }, 1400);
}
const elBtnNew = document.getElementById('btnNew');
if (elBtnNew) {
  elBtnNew.addEventListener('mousedown', e => e.preventDefault());
  elBtnNew.addEventListener('click', () => {
    const act = document.activeElement;
    const t = (act && act.matches && act.matches('textarea.id, textarea.kd'))
      ? act : markTarget;
    if (!t || !t.isConnected) { markTipNew('先选中文字'); return; }
    const ss = t.selectionStart, se = t.selectionEnd;
    if (se <= ss) { markTipNew('先选中文字'); return; }
    const r = toggleNewMarks(t.value, ss, se);
    if (r.text === t.value) return;
    t.value = r.text;
    t.dispatchEvent(new Event('input', { bubbles: true }));
    t.focus();
    t.setSelectionRange(r.start, r.end);
  });
}

/* ---------- 人工标括号：选中一段文字 → 包成英文方括号 [ … ]，再点一次取消 ---------- */
let markTipTimerBr = 0;
function markTipBr(msg) {
  const btn = document.getElementById('btnBracket');
  if (!btn) return;
  if (!btn.dataset.label) btn.dataset.label = btn.textContent;
  clearTimeout(markTipTimerBr);
  btn.textContent = msg;
  markTipTimerBr = setTimeout(() => { btn.textContent = btn.dataset.label; }, 1400);
}
const elBtnBracket = document.getElementById('btnBracket');
if (elBtnBracket) {
  elBtnBracket.addEventListener('mousedown', e => e.preventDefault());
  elBtnBracket.addEventListener('click', () => {
    const act = document.activeElement;
    const t = (act && act.matches && act.matches('textarea.id, textarea.kd'))
      ? act : markTarget;
    if (!t || !t.isConnected) { markTipBr('先选中文字'); return; }
    const ss = t.selectionStart, se = t.selectionEnd;
    if (se <= ss) { markTipBr('先选中文字'); return; }
    const r = toggleBracket(t.value, ss, se);
    if (r.text === t.value) return;
    t.value = r.text;
    t.dispatchEvent(new Event('input', { bubbles: true }));
    t.focus();
    t.setSelectionRange(r.start, r.end);
  });
}

/* 单卡删除 / 撤销插回后只刷新序号；其余卡片的输入值、焦点、高度和滚动位置都不动 */
function refreshItemNumbers(gbody) {
  [...gbody.querySelectorAll(':scope > .itemRow')].forEach((r, i) => {
    const no = r.querySelector(':scope > .no, :scope > .sortNo');
    if (no) no.textContent = String(i + 1);
  });
}

/* 按钮：增删 */
elSections.addEventListener('click', e => {
  const btn = e.target.closest('[data-act]'); if (!btn) return;
  const act = btn.dataset.act;
  const sec = btn.closest('.secBox');
  const si = sec ? [...elSections.children].indexOf(sec) : -1;
  const grp = btn.closest('.grpBox');
  const gi = grp ? [...sec.querySelectorAll(':scope > .secBody > .grpBox')].indexOf(grp) : -1;
  const row = btn.closest('.itemRow');
  const ii = row ? [...grp.querySelectorAll(':scope > .grpBody > .itemRow')].indexOf(row) : -1;
  const krow = btn.closest('.kidRow');
  const ki = row && krow ? [...row.querySelectorAll('.kidBox > .kidRow')].indexOf(krow) : -1;

  if (act === 'foldSec' && si >= 0) {
    const s = state.sections[si];
    if (folded.has(s)) folded.delete(s); else folded.add(s);
  } else if (act === 'foldGrp' && si >= 0 && gi >= 0) {
    const g = state.sections[si].groups[gi];
    if (folded.has(g)) folded.delete(g); else folded.add(g);
  } else if (act === 'delSec' && si > 0) {
    /* 整章一起删，误点代价大：先弹窗说清会带走多少内容 */
    const s = state.sections[si];
    const gN = (s.groups || []).length;
    const iN = (s.groups || []).reduce((a, g) => a + (g.items || []).length, 0);
    const name = String(s.name || '').trim() || '未命名章节';
    openConfirmDlg('删除章节', [
      '· 章节「' + esc(name) + '」',
      '· 章内 ' + gN + ' 个分组 / ' + iN + ' 个条目会一起删除',
      '· 删除后不可恢复'
    ], '确认删除', () => {
      state.sections.splice(si, 1);
      buildEditor(); render();
    });
    return;
  } else if (act === 'addGrp' && si >= 0) {
    /* 新分组要能看见，把章节展开 */
    folded.delete(state.sections[si]);
    state.sections[si].groups.push({ name: '', manual: true, items: [{ t: '', d: '', manual: true }] });
  } else if (act === 'delGrp' && si >= 0 && gi >= 0) {
    const g = state.sections[si].groups[gi];
    const n = (g.items || []).length;
    const name = String(g.name || '').trim() || '未命名分组';
    openConfirmDlg('删除分组', [
      '· 分组「' + esc(name) + '」',
      '· 组内 ' + n + ' 个条目会一起删除',
      '· 删除后不可恢复'
    ], '确认删除', () => {
      state.sections[si].groups.splice(gi, 1);
      buildEditor(); render();
    });
    return;
  } else if (act === 'joinGrp' && si >= 0 && gi > 0) {
    /* 并入 / 拆出上一套：只改标记，套号与封面名由分页端统一算 */
    const g = state.sections[si].groups[gi];
    g.join = !g.join;
  } else if (act === 'addItem' && si >= 0 && gi >= 0) {
    /* 新条目要能看见，把分组展开 */
    folded.delete(state.sections[si].groups[gi]);
    state.sections[si].groups[gi].items.push({ t: '', d: '', manual: true });
  } else if (act === 'delItem' && si >= 0 && gi >= 0 && ii >= 0) {
    /* 单张卡删错了最肉疼：先删掉，底部留 5 秒「撤销」，按原位置插回 */
    const group = state.sections[si].groups[gi];
    const arr = group.items;
    const removed = arr.splice(ii, 1)[0];
    const label = String((removed && removed.t) || '').trim() || '这张卡';
    /* 排序视图的行结构不同，仍整体重建；普通视图只移除这一行，避免几百个输入框全部重算 */
    const localRow = !sortMode && row && row.parentNode ? row : null;
    const localBody = localRow ? row.parentNode : null;
    const version = editorVersion;
    if (localBody) {
      localBody.removeChild(localRow);
      refreshItemNumbers(localBody);
      render();
    } else {
      buildEditor(); render();
    }
    showUndoToast('已删除「' + label + '」', () => {
      /* 5 秒内换公告 / 删分组：原数组已不在当前树上，按原逻辑忽略 */
      if (!state.sections[si] || state.sections[si].groups[gi] !== group) return;
      const at = Math.min(ii, arr.length);
      arr.splice(at, 0, removed);
      /* 只有编辑器没被折叠、排序、导入等操作重建，且当前行数与删除后一致，才插回原节点 */
      const secNow = elSections.children[si];
      const grpNow = secNow && secNow.querySelectorAll(':scope > .secBody > .grpBox')[gi];
      const rowsNow = grpNow && grpNow.querySelector(':scope > .grpBody');
      const canRestoreNode = localRow && version === editorVersion && rowsNow &&
        rowsNow === localBody && rowsNow.querySelectorAll(':scope > .itemRow').length === arr.length - 1;
      if (canRestoreNode) {
        const next = rowsNow.querySelectorAll(':scope > .itemRow')[at] || null;
        rowsNow.insertBefore(localRow, next);
        refreshItemNumbers(rowsNow);
        render();
      } else {
        buildEditor(); render();
      }
    });
    return;
  } else if (act === 'upSec' || act === 'downSec') {
    if (si < 0) return;
    const to = si + (act === 'upSec' ? -1 : 1);
    if (to < 0 || to >= state.sections.length) return;
    /* 第一章固定第一位：它自己不动，别的章节也不能越到它前面（否则局内/局外会整体错位） */
    if (si === 0 || to === 0) return;
    [state.sections[si], state.sections[to]] = [state.sections[to], state.sections[si]];
  } else if (act === 'upGrp' || act === 'downGrp') {
    if (si < 0 || gi < 0) return;
    const arr = state.sections[si].groups;
    const to = gi + (act === 'upGrp' ? -1 : 1);
    if (to < 0 || to >= arr.length) return;
    [arr[gi], arr[to]] = [arr[to], arr[gi]];
  } else if (act === 'upItem' || act === 'downItem') {
    if (si < 0 || gi < 0 || ii < 0) return;
    const arr = state.sections[si].groups[gi].items;
    const to = ii + (act === 'upItem' ? -1 : 1);
    if (to < 0 || to >= arr.length) return;
    [arr[ii], arr[to]] = [arr[to], arr[ii]];
  } else if (act === 'addImg' && si >= 0 && gi >= 0 && ii >= 0) {
    /* 选图是异步的：先把条目对象记下来，选完再往它身上挂图 */
    openImgPicker(state.sections[si].groups[gi].items[ii]);
    return;
  } else if (act === 'delImg' && si >= 0 && gi >= 0 && ii >= 0) {
    const item = state.sections[si].groups[gi].items[ii];
    const mi = parseInt(btn.dataset.mi, 10);
    if (!(mi >= 0) || !Array.isArray(item.imgs) || mi >= item.imgs.length) return;
    item.imgs.splice(mi, 1);
    if (!item.imgs.length) delete item.imgs;
  } else if (act === 'addKid' || act === 'delKid' || act === 'upKid' || act === 'downKid') {
    if (si < 0 || gi < 0 || ii < 0) return;
    const item = state.sections[si].groups[gi].items[ii];
    if (!Array.isArray(item.kids)) item.kids = [];
    if (act === 'addKid') item.kids.push({ t: '', d: '', manual: true });
    else if (ki < 0) return;
    else if (act === 'delKid') item.kids.splice(ki, 1);
    else {
      const to = ki + (act === 'upKid' ? -1 : 1);
      if (to < 0 || to >= item.kids.length) return;
      [item.kids[ki], item.kids[to]] = [item.kids[to], item.kids[ki]];
    }
  } else if (act === 'rememberLex' && si >= 0 && gi >= 0 && ii >= 0) {
    /* 升级出来的标题默认不进小抄；点这里才记（导出写回 特殊库.js 时带走） */
    state.sections[si].groups[gi].items[ii].manual = true;
  } else return;

  buildEditor(); render();

  /* 排序视图里点 ▲▼ 后，把挪动后的卡片滚进视野（长列表里不会跟丢） */
  if (sortMode && /^(up|down)(Sec|Grp|Item)$/.test(act)) {
    const d = act.indexOf('up') === 0 ? -1 : 1;
    let node = elSections.children[si];
    if (act.endsWith('Sec')) node = elSections.children[si + d];
    else if (node) {
      const gs = node.querySelectorAll(':scope > .secBody > .grpBox');
      let g = gs[gi];
      if (act.endsWith('Grp')) g = gs[gi + d];
      if (g) node = act.endsWith('Item')
        ? g.querySelectorAll(':scope > .grpBody > .itemRow')[ii + d]
        : g;
      else node = null;
    }
    if (node) node.scrollIntoView({ block: 'nearest' });
  }

  if (act === 'addGrp') {
    const gs = elSections.children[si].querySelectorAll('.secBody > .grpBox');
    const gb = gs[gs.length - 1];
    gb.scrollIntoView({ behavior: 'smooth', block: 'center' });
    gb.querySelector('.grpName').focus();
  } else if (act === 'addItem') {
    const gb = elSections.children[si].querySelectorAll('.secBody > .grpBox')[gi];
    const rows = gb.querySelectorAll('.grpBody > .itemRow');
    const r = rows[rows.length - 1];
    r.scrollIntoView({ behavior: 'smooth', block: 'center' });
    r.querySelector('.it').focus();
  }
});

/* =======================  手动添加配图  ======================= */
/* 选进来的图统一转成 dataURL 存进条目的 imgs：导出画布不会因为跨域变脏，图也能跟着 JSON 走。
   超过 600KB 的图先缩到 1400 宽，避免条目里塞进太大的 base64 */
let imgPickInput = null;
let imgPickTarget = null;

function imageFileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(fr.error || new Error('读图失败'));
    fr.onload = () => {
      const raw = String(fr.result || '');
      if (file.size <= 600 * 1024) { resolve(raw); return; }
      const im = new Image();
      im.onload = () => {
        const maxW = 1400;
        const nw = im.naturalWidth || maxW, nh = im.naturalHeight || maxW;
        const k = Math.min(1, maxW / nw);
        const w = Math.max(1, Math.round(nw * k)), h = Math.max(1, Math.round(nh * k));
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(im, 0, 0, w, h);
        resolve(cv.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.92));
      };
      im.onerror = () => reject(new Error('读图失败'));
      im.src = raw;
    };
    fr.readAsDataURL(file);
  });
}

/* 点「+ 添加图片」：弹一次文件选择，可以多选；选完挂到条目上并重排 */
function openImgPicker(item) {
  if (!imgPickInput) {
    imgPickInput = document.createElement('input');
    imgPickInput.type = 'file';
    imgPickInput.accept = 'image/*';
    imgPickInput.multiple = true;
    imgPickInput.style.display = 'none';
    document.body.appendChild(imgPickInput);
    imgPickInput.addEventListener('change', async () => {
      const files = [...(imgPickInput.files || [])];
      const target = imgPickTarget;
      imgPickInput.value = '';
      if (!target || !files.length) return;
      const urls = [];
      for (const f of files) {
        try { urls.push(await imageFileToDataURL(f)); } catch (_) { /* 读不了的图跳过 */ }
      }
      if (!urls.length) return;
      target.imgs = (Array.isArray(target.imgs) ? target.imgs : []).concat(urls);
      /* 先把尺寸解码出来，卡片高度才能算对，再重排 */
      await Promise.all(urls.map(loadNoticeImg));
      buildEditor(); render();
    });
  }
  imgPickTarget = item;
  imgPickInput.click();
}

/* 拖动换位：按住卡片空白处（或标题栏）就能拖，不用精确对准小把手；
   输入框、按钮等交互控件上按下不触发拖动 */
let dragCtx = null;
let suppressClick = false;

function domIndex(parent, el, sel) {
  return [...parent.children].filter(n => n.matches(sel)).indexOf(el);
}

function dragTarget(node) {
  if (node.closest('input, textarea, select, button, a, label, .imgBox')) return null;
  const row = node.closest('.itemRow');
  if (row) return { el: row, sel: '.itemRow' };
  const grp = node.closest('.grpBox');
  if (grp && node.closest('.grpHead')) return { el: grp, sel: '.grpBox' };
  const sec = node.closest('.secBox');
  if (sec && node.closest('.secHead')) return { el: sec, sel: '.secBox' };
  return null;
}

function onDragMove(e) {
  const ctx = dragCtx; if (!ctx) return;
  if (!ctx.active) {
    if (Math.abs(e.clientX - ctx.x) < 4 && Math.abs(e.clientY - ctx.y) < 4) return;
    ctx.active = true;
    ctx.el.classList.add('dragSrc');
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';
  }
  const under = e.target && e.target.closest ? e.target : document.elementFromPoint(e.clientX, e.clientY);
  const target = under && under.closest(ctx.sel);
  if (target && target !== ctx.el && target.parentElement === ctx.el.parentElement) {
    const r = target.getBoundingClientRect();
    const after = e.clientY > r.top + r.height / 2;
    /* 第一章固定第一位：别的章节不能插到它前面 */
    if (ctx.sel === '.secBox' && !after && target === elSections.children[0]) return;
    const ref = after ? target.nextSibling : target;
    if (ref !== ctx.el) target.parentElement.insertBefore(ctx.el, ref);
  }
  /* 拖到编辑区上下边缘时自动滚动，长列表也能拖到底 */
  const sc = document.getElementById('panelBody');
  if (sc) {
    const r = sc.getBoundingClientRect();
    const edge = 50;
    if (e.clientY < r.top + edge) sc.scrollBy(0, -14);
    else if (e.clientY > r.bottom - edge) sc.scrollBy(0, 14);
  }
}

function onDragUp() {
  const ctx = dragCtx;
  dragCtx = null;
  document.removeEventListener('mousemove', onDragMove);
  document.removeEventListener('mouseup', onDragUp);
  document.body.style.userSelect = '';
  document.body.style.cursor = '';
  if (!ctx || !ctx.active) return;
  /* 拖动结束时不要顺带触发卡片上的点击/聚焦 */
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 0);
  const now = domIndex(ctx.el.parentElement, ctx.el, ctx.sel);
  if (now >= 0 && now !== ctx.from) {
    const moved = ctx.arr.splice(ctx.from, 1)[0];
    ctx.arr.splice(now, 0, moved);
  }
  buildEditor(); render();
}

elSections.addEventListener('click', e => {
  if (!suppressClick) return;
  suppressClick = false;
  e.stopPropagation();
  e.preventDefault();
}, true);

elSections.addEventListener('mousedown', e => {
  if (e.button !== 0) return;
  suppressClick = false;
  const hit = dragTarget(e.target); if (!hit) return;
  const sec = hit.el.closest('.secBox'); if (!sec) return;
  const si = domIndex(elSections, sec, '.secBox'); if (si < 0) return;

  let arr, from;
  if (hit.sel === '.itemRow') {
    const grp = hit.el.closest('.grpBox');
    const gi = domIndex(grp.parentElement, grp, '.grpBox');
    from = domIndex(hit.el.parentElement, hit.el, '.itemRow');
    if (gi < 0 || from < 0) return;
    arr = state.sections[si].groups[gi].items;
  } else if (hit.sel === '.grpBox') {
    from = domIndex(hit.el.parentElement, hit.el, '.grpBox');
    if (from < 0) return;
    arr = state.sections[si].groups;
  } else {
    /* 第一章固定第一位，不提供拖动 */
    if (si === 0) return;
    from = si;
    arr = state.sections;
  }

  dragCtx = { el: hit.el, sel: hit.sel, arr, from, x: e.clientX, y: e.clientY, active: false };
  document.addEventListener('mousemove', onDragMove);
  document.addEventListener('mouseup', onDragUp);
});

/* 排序视图：纯标题卡片，整张卡按住就能拖；再点一次回编辑视图 */
const btnSort = document.getElementById('btnSort');
btnSort.addEventListener('click', () => {
  sortMode = !sortMode;
  btnSort.textContent = sortMode ? '退出排序' : '排序视图';
  btnSort.classList.toggle('on', sortMode);
  buildEditor();
});

/* 分套开关：默认关着，局内 / 局外各出一篇；打开后每个分组单独出图 */
const btnSplit = document.getElementById('btnSplit');
btnSplit.addEventListener('click', () => {
  state.setSplit = !state.setSplit;
  /* 和合并互斥：打开分套就关掉合并 */
  if (state.setSplit) state.mergeParts = false;
  buildEditor();
  pageIdx = 0;
  render();
});

/* 合并开关：局内章节之后直接接局外章节，一张封面、页码连续；和分套互斥 */
const btnMerge = document.getElementById('btnMerge');
btnMerge.addEventListener('click', () => {
  state.mergeParts = !state.mergeParts;
  /* 合并成一册就不再按分组分套 */
  if (state.mergeParts) state.setSplit = false;
  buildEditor();
  pageIdx = 0;
  render();
});

function setServerUI() {
  elServer.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === state.server));
  updateStatus();
}

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function fillMonths() {
  elMonth.innerHTML = '';
  for (let m = 1; m <= 12; m++) {
    const o = document.createElement('option');
    o.value = m; o.textContent = m;
    elMonth.appendChild(o);
  }
}

function fillDays() {
  const max = DAYS_IN_MONTH[(+elMonth.value || 1) - 1];
  const cur = +elDay.value || 1;
  elDay.innerHTML = '';
  for (let d = 1; d <= max; d++) {
    const o = document.createElement('option');
    o.value = d; o.textContent = d;
    elDay.appendChild(o);
  }
  elDay.value = Math.min(cur, max);
}

function setDateUI() {
  const [m, d] = String(state.date || '').split('.').map(Number);
  elMonth.value = m >= 1 && m <= 12 ? m : 1;
  fillDays();
  elDay.value = d >= 1 && d <= elDay.options.length ? d : 1;
  updateStatus();
}

/* 状态条只显示「日期 · 服务器」，点开才露出封面与样式 */
function updateStatus() {
  const t = document.getElementById('statusText');
  if (t) t.textContent = (state.date || '未定日期') + ' · ' + (state.server || '未选服务器');
}

const elStatusBar = document.getElementById('statusBar');
const elCoverBox = document.getElementById('coverBox');
elStatusBar.addEventListener('click', () => {
  elCoverBox.hidden = !elCoverBox.hidden;
  elStatusBar.classList.toggle('on', !elCoverBox.hidden);
});

/* 手动粘贴：默认收成一行，点开才占版面 */
const elImportFold = document.getElementById('importFold');
const elImportWrap = document.getElementById('grpImport1');
elImportFold.addEventListener('click', () => {
  elImportWrap.hidden = !elImportWrap.hidden;
  elImportFold.classList.toggle('on', !elImportWrap.hidden);
});
function setImportState(text) {
  const el = document.getElementById('importState');
  if (!el) return;
  el.textContent = text;
}
function closeImportFold() {
  elImportWrap.hidden = true;
  elImportFold.classList.remove('on');
}
function openImportFold() {
  elImportWrap.hidden = false;
  elImportFold.classList.add('on');
}

/* =======================  预览右侧的原文栏  ======================= */
/* 整篇公告原文：右侧就是一扇小窗，直接把公告正文的网页渲染出来（加粗/分段/图片都在），
   平时不按章节/分组/条目标题切，也不跟翻页联动：自己上下滚，想核哪句就滚到哪句；
   点「定位本页」时会跟着滚到这一页第一条的原句（见 locateSrcForItem）。
   数据来自提炼端抓取时整篇存下的 rawHtml；旧 JSON 没有这块时退回纯文本 rawText，
   再退回把各条原句按顺序接起来（不加标题） */
const elSrcBody = document.getElementById('srcPanelBody');
const elSrcInfo = document.getElementById('srcPanelInfo');

/* 小窗里的页面：就是官网正文那一块——套上官网自己的样式表（字体/字色/段距/图片居中都跟原网页一致），
   只把整站定宽（.artdetailcontent 1420px / .art_l_conent 1000px）改成随栏宽自适应 */
function srcFrameDoc(html) {
  return '<!doctype html><html><head><meta charset="utf-8">'
    + '<link rel="stylesheet" href="https://game.gtimg.cn/images/yxzj/web201706/css/comm-v1.css">'
    + '<link rel="stylesheet" href="https://game.gtimg.cn/images/yxzj/web201706/css/artlist.css">'
    + '<style>'
    /* 官网基础排版：14px/1.5 微软雅黑、正文色 #323235 */
    + 'html,body{margin:0;padding:0;background:#fff;color:#323235;'
    + 'font:14px/1.5 "Microsoft YaHei",Tahoma,"simsun",sans-serif;}'
    + 'body{padding:0;}'
    /* 只截正文：去掉官网整站的定宽、浮动和页边留白，窄栏里自适应 */
    + '.artdetailcontent{width:auto!important;padding:0!important;margin:0!important;}'
    + '.art_l_conent{width:auto!important;float:none!important;overflow:visible!important;'
    + 'padding:16px 16px 34px!important;box-sizing:border-box;}'
    + '.art_dmain{width:auto!important;padding:0!important;margin:0!important;}'
    + '.art_dmain p{margin:0 0 8px;}'
    + '.art_dmain img{max-width:100%!important;height:auto!important;margin:0 auto;}'
    + 'img{max-width:100%!important;height:auto!important;}'
    + 'table{max-width:100%!important;}td,th{word-break:break-word;}'
    + '::-webkit-scrollbar{width:8px}::-webkit-scrollbar-thumb{background:#ccd0d8;border-radius:4px}'
    + '</style></head><body>'
    + '<div class="artdetailcontent"><div class="art_l_conent">'
    + '<div class="art_dmain" id="pageDetail">' + html + '</div>'
    + '</div></div></body></html>';
}

/* 上次渲染的原文签名：编辑左边时 render() 会反复调用这里，
   内容没变就不再重建 iframe，否则右侧原文每次都会被拉回最上面 */
let srcPanelSig = null;

function updateSrcPanel() {
  if (!elSrcBody) return;
  const html = String(state.rawHtml || '').trim();
  /* 没抓整篇 HTML 时用纯文本 / 各条原句兜底 */
  let text = String(state.rawText || '').trim();
  if (!html && !text) {
    const out = [];
    (state.sections || []).forEach(sec => (sec.groups || []).forEach(g => (g.items || []).forEach(it => {
      const s = String(it.src || '').trim();
      if (s) out.push(s);
    })));
    text = out.join('\n');
  }
  const sig = html ? 'h:' + html : 't:' + text;
  if (sig === srcPanelSig) return;
  srcPanelSig = sig;
  if (html) {
    elSrcBody.classList.add('hasFrame');
    elSrcBody.innerHTML = '';
    const f = document.createElement('iframe');
    f.id = 'srcFrame';
    /* 不给脚本权限：公告 HTML 里的脚本、事件都跑不起来，只当静态页面看。
       allow-same-origin 只放开「父页面可读 iframe 内容」，用于「定位本页」时跟着滚原文 */
    f.setAttribute('sandbox', 'allow-same-origin');
    f.srcdoc = srcFrameDoc(html);
    elSrcBody.appendChild(f);
    if (elSrcInfo) elSrcInfo.textContent = '原网页';
    return;
  }
  elSrcBody.classList.remove('hasFrame');
  if (!text) {
    elSrcBody.innerHTML = '<div class="srcEmpty">还没有原文。导入整篇 JSON、或按公告编号自动填充后，这里会显示整篇公告原文。</div>';
    if (elSrcInfo) elSrcInfo.textContent = '';
    return;
  }
  elSrcBody.innerHTML = `<pre class="srcAll">${esc(text)}</pre>`;
  if (elSrcInfo) elSrcInfo.textContent = '整篇 · ' + text.split('\n').length + ' 行';
}

/* ---------- 「定位本页」时，右侧原文跟着对位 ----------
   右侧有两种形态：iframe（公告原网页）或纯文本 <pre>。都按文本节点找第一处命中，
   包一层临时高亮再滚到可视区中间。src 是多行时逐行试，太短的行（纯名字）放后面，
   避免撞上更早的同名标题；都找不到再退回条目标题 */
function locateSrcLines(it) {
  const lines = [];
  String(it.src || '').split('\n').forEach(s => { const v = s.trim(); if (v) lines.push(v); });
  const t = String(it.t || '').trim();
  if (t && lines.indexOf(t) < 0) lines.push(t);
  const strong = lines.filter(s => s.length >= 5);
  return (strong.length ? strong : lines).slice(0, 4);
}

function locateInSrcPanel(text) {
  if (!text) return false;
  const f = document.getElementById('srcFrame');
  let doc, root;
  if (f) {
    try { doc = f.contentDocument || (f.contentWindow && f.contentWindow.document); } catch (e) { return false; }
    if (!doc || !doc.body) return false;
    root = doc.body;
  } else {
    doc = document;
    root = elSrcBody;
    if (!root || !root.querySelector('.srcAll')) return false;
  }
  const NF = doc.defaultView ? doc.defaultView.NodeFilter : NodeFilter;
  const walker = doc.createTreeWalker(root, NF.SHOW_TEXT, null);
  let node;
  while ((node = walker.nextNode())) {
    const i = node.nodeValue.indexOf(text);
    if (i < 0) continue;
    const range = doc.createRange();
    range.setStart(node, i);
    range.setEnd(node, i + text.length);
    const span = doc.createElement('span');
    span.style.cssText = 'background:#f8e7bb;border-radius:2px;box-shadow:0 0 0 2px #f8e7bb';
    try { range.surroundContents(span); } catch (e) { continue; }
    span.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      if (span.parentNode) span.parentNode.replaceChild(doc.createTextNode(span.textContent), span);
    }, 1800);
    return true;
  }
  return false;
}

function locateSrcForItem(it) {
  const f = document.getElementById('srcFrame');
  if (f) {
    let doc = null;
    try { doc = f.contentDocument || (f.contentWindow && f.contentWindow.document); } catch (e) { doc = null; }
    /* srcdoc 还没解析完：等加载完再定位一次 */
    if (!doc || !doc.body || doc.readyState === 'loading') {
      f.addEventListener('load', () => locateSrcForItem(it), { once: true });
      return true;
    }
  }
  for (const line of locateSrcLines(it)) if (locateInSrcPanel(line)) return true;
  return false;
}

/* 底栏的选篇弹窗 */
const elExportMenu = document.getElementById('exportMenu');
function closeMenus() {
  elExportMenu.hidden = true;
}
document.addEventListener('click', e => {
  if (!e.target.closest('#panelFoot')) closeMenus();
});

function syncDate() {
  state.date = `${+elMonth.value}.${+elDay.value}`;
  syncTitles(); render();
}

elMonth.addEventListener('change', () => { fillDays(); syncDate(); });
elDay.addEventListener('change', syncDate);
elServer.addEventListener('click', e => {
  const b = e.target.closest('button[data-v]');
  if (!b) return;
  state.server = b.dataset.v;
  setServerUI(); syncTitles(); render();
});
elFoot.addEventListener('input', e => { state.foot = e.target.value; scheduleRender(); });

const elScale = document.getElementById('fScale');
elScale.value = String(Math.round(fixedScale * 100));
elScale.addEventListener('change', () => {
  const v = parseInt(elScale.value, 10);
  fixedScale = (v >= 20 && v <= 300 ? v : 66) / 100;
  elScale.value = String(Math.round(fixedScale * 100));
  pageIdx = 0;
  render();
});
document.getElementById('pgPrev').addEventListener('click', () => {
  if (pageIdx <= 0) return;
  showPage(pageIdx - 1);
});
document.getElementById('pgNext').addEventListener('click', () => {
  if (pageIdx >= pagesCache.length - 1) return;
  showPage(pageIdx + 1);
});

/* ---------- 定位本页：从预览跳回左侧对应条目 ----------
   预览按套连成一列，编辑区按章节/分组/条目排，还受局内 / 局外标签和折叠影响，
   翻到某一页时左边常常对不上。这里按这一页第一条内容回查它在编辑数据里的位置：
   切标签 → 展开折叠 → 滚过去并闪一下。分页切开的手续页靠 orig 指回原条目 */
let jumpHintTimer = 0;

function jumpHint(msg) {
  const el = document.getElementById('stageInfo');
  if (!el) return;
  el.textContent = msg;
  clearTimeout(jumpHintTimer);
  jumpHintTimer = setTimeout(() => { updateStageInfo(); }, 2000);
}

function findItemPos(target) {
  for (let si = 0; si < state.sections.length; si++) {
    const sec = state.sections[si];
    for (let gi = 0; gi < (sec.groups || []).length; gi++) {
      const items = sec.groups[gi].items || [];
      for (let ii = 0; ii < items.length; ii++) {
        if (items[ii] === target) return { si, gi, ii };
      }
    }
  }
  return null;
}

function jumpToPageContent() {
  const pg = pagesCache[pageIdx];
  if (!pg) return;
  /* 封面没有正文条目，能改的是顶部封面设置 */
  if (pg.cover) {
    elCoverBox.hidden = false;
    elStatusBar.classList.add('on');
    const wrap = document.getElementById('statusWrap');
    if (wrap) {
      wrap.classList.add('jumpHit');
      setTimeout(() => wrap.classList.remove('jumpHit'), 1800);
    }
    jumpHint('封面页：日期 / 服务器 / 字号 / 署名在顶部改');
    return;
  }
  let first = null;
  (pg.cfg.sections || []).some(sec => (sec.groups || []).some(g => (g.items || []).some(it => {
    if (String(it.t || '').trim() || String(it.d || '').trim()
        || (Array.isArray(it.kids) && it.kids.length)) { first = it; return true; }
    return false;
  })));
  if (!first) { jumpHint('这一页没有可编辑的条目'); return; }
  const pos = findItemPos(first.orig || first);
  if (!pos) { jumpHint('没找到这一页对应的条目'); return; }
  const { si, gi, ii } = pos;
  /* 预览页在第一章＝局内，其余＝局外；标签不对就先切过去 */
  state.part = si === 0 ? 'in' : 'out';
  /* 折叠着的话 DOM 里没有这一条，先展开（buildEditor 内部会按新标签筛显示） */
  folded.delete(state.sections[si]);
  folded.delete(state.sections[si].groups[gi]);
  buildEditor();
  const secBox = elSections.children[si];
  const gb = secBox && secBox.querySelectorAll(':scope > .secBody > .grpBox')[gi];
  const row = gb && gb.querySelectorAll(':scope > .grpBody > .itemRow')[ii];
  if (!row) { jumpHint('没找到这一页对应的条目'); return; }
  row.scrollIntoView({ behavior: 'smooth', block: 'center' });
  row.classList.add('jumpHit');
  setTimeout(() => row.classList.remove('jumpHit'), 1800);
  /* 右侧原文跟着滚到这一条的原句；找不到只提示，不影响左侧定位 */
  if (!locateSrcForItem(first)) jumpHint('左侧已定位；右侧原文没找到这一页的对应句');
}

const elPgJump = document.getElementById('pgJump');
if (elPgJump) elPgJump.addEventListener('click', jumpToPageContent);

/* ---------- 升级成条目：正文框里选中几行，第一行当标题 ----------
   解析没认出来的新格式（新英雄 + 技能全挤在正文里）不用再复制粘贴：
   选中那几行 → 点「升级」→ 第一行变卡片标题，其余行变成这张卡的正文。
   「调整前 / 调整后」这一对不许拆，拆了出图的三边框会坏。
   升级默认不进小抄；新卡上的「记住这个词」点了，导出时才会写进 特殊库.js */
let upgradeUndo = null;

function syncUndoBtn() {
  const b = document.getElementById('btnUndoUpgrade');
  if (!b) return;
  b.hidden = !upgradeUndo;
  b.disabled = !upgradeUndo;
}

/* 选区扩到整行：选区起点所在行的行首 → 选区终点所在行的行尾 */
function fullLineRange(text, ss, se) {
  const ls = text.lastIndexOf('\n', Math.max(0, ss - 1)) + 1;
  let le = text.indexOf('\n', se);
  if (le < 0) le = text.length;
  return { ls, le };
}

function upgradeSelection() {
  const act = document.activeElement;
  let t = act && act.matches && act.matches('textarea.id') ? act : null;
  if (!t || !t.isConnected) t = markTarget && markTarget.isConnected && markTarget.matches('textarea.id') ? markTarget : null;
  if (!t) { jumpHint('先在正文框里选中要升级的几行'); return; }
  const ss = t.selectionStart, se = t.selectionEnd;
  if (se <= ss) { jumpHint('先在正文框里选中要升级的几行'); return; }

  const sec = t.closest('.secBox');
  const si = sec ? [...elSections.children].indexOf(sec) : -1;
  const grp = t.closest('.grpBox');
  const gi = grp ? [...sec.querySelectorAll(':scope > .secBody > .grpBox')].indexOf(grp) : -1;
  const row = t.closest('.itemRow');
  const ii = row && grp ? [...grp.querySelectorAll(':scope > .grpBody > .itemRow')].indexOf(row) : -1;
  if (si < 0 || gi < 0 || ii < 0) return;

  const g = state.sections[si].groups[gi];
  const item = g.items[ii];
  const before = String(item.d || '');
  /* 数据没同步上时不硬改，免得按错的偏移切文字 */
  if (before !== t.value) return;
  const { ls, le } = fullLineRange(before, ss, se);

  /* 选区碰到「↓ 调整后 ↓」那一对的任何一行都不许升 */
  if (pairRanges(before).some(([a, b]) => ls < b && le > a)) {
    jumpHint('这段里有「调整前 / 调整后」对照，拆开会坏框，先别升这里');
    return;
  }
  const lines = before.slice(ls, le).split(/\r?\n/);
  const first = lines.findIndex(s => String(s).trim());
  if (first < 0) { jumpHint('选中的几行都是空的'); return; }
  const title = lines[first].trim().replace(/^[：:，,。；;\s]+|[：:，,。；;\s]+$/g, '');
  if (!title) { jumpHint('第一行没有可用的标题'); return; }
  if (title.length > 40) { jumpHint('第一行太长，像整句；只选中标题那一行再升'); return; }
  if (/^↓\s*调整后\s*↓$/.test(title) || /^(调整前|调整后|觉醒前|觉醒后|改动前|改动后)([：:]|$)/.test(title)) {
    jumpHint('「调整前 / 调整后」这类行不能当标题');
    return;
  }
  const body = lines.slice(first + 1).join('\n').replace(/^\n+|\n+$/g, '');

  const rest = (before.slice(0, ls) + before.slice(le))
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');
  const newItem = { t: title, d: body, _upgraded: true };
  item.d = rest;
  g.items.splice(ii + 1, 0, newItem);
  upgradeUndo = { g, item, before, newItem };
  syncUndoBtn();
  buildEditor(); render();

  const secBox = elSections.children[si];
  const gb = secBox && secBox.querySelectorAll(':scope > .secBody > .grpBox')[gi];
  const nrow = gb && gb.querySelectorAll(':scope > .grpBody > .itemRow')[ii + 1];
  if (nrow) {
    nrow.scrollIntoView({ behavior: 'smooth', block: 'center' });
    nrow.classList.add('jumpHit');
    setTimeout(() => nrow.classList.remove('jumpHit'), 1800);
    const ti = nrow.querySelector('.it');
    if (ti) ti.focus();
    jumpHint('已升级成卡片：「' + title + '」');
  } else jumpHint('已升级，往下翻一下就能看到新卡片');
}

/* 通用确认窗：沿用「撤销升级」那个小窗，删章节 / 删分组前先问一句 */
function openConfirmDlg(title, lines, okText, onOk) {
  const dlg = document.getElementById('upgradeDlg');
  const titleEl = document.getElementById('upgradeDlgTitle');
  const body = document.getElementById('upgradeDlgBody');
  const ok = document.getElementById('upgradeDlgOk');
  const cancel = document.getElementById('upgradeDlgCancel');
  if (!dlg || !titleEl || !body || !ok || !cancel) { if (onOk) onOk(); return; }
  titleEl.textContent = title;
  body.innerHTML = (lines || []).map(s => '<div>' + s + '</div>').join('');
  ok.hidden = false;
  ok.textContent = okText || '确认';
  cancel.textContent = '取消';
  dlg.hidden = false;
  ok.onclick = () => { dlg.hidden = true; if (onOk) onOk(); };
  cancel.onclick = () => { dlg.hidden = true; };
}

/* 删单张卡后的 5 秒撤销条：底部弹一条，点「撤销」按原位置插回 */
let undoToastEl = null;
let undoToastTimer = 0;
function hideUndoToast() {
  clearTimeout(undoToastTimer);
  undoToastTimer = 0;
  if (undoToastEl && undoToastEl.parentNode) undoToastEl.parentNode.removeChild(undoToastEl);
  undoToastEl = null;
}
function showUndoToast(msg, onUndo, ms) {
  hideUndoToast();
  const box = document.createElement('div');
  box.className = 'undoToast';
  box.innerHTML = `<span class="undoMsg">${esc(msg)}</span><button class="undoBtn" type="button">撤销</button>`;
  document.body.appendChild(box);
  undoToastEl = box;
  box.querySelector('.undoBtn').addEventListener('click', () => {
    hideUndoToast();
    if (onUndo) onUndo();
  });
  undoToastTimer = setTimeout(hideUndoToast, ms || 5000);
}

/* 撤销：先弹小窗说清楚要还原什么，确认后才动数据 */
function openUndoUpgrade() {
  if (!upgradeUndo) return;
  const u = upgradeUndo;
  const dlg = document.getElementById('upgradeDlg');
  const titleEl = document.getElementById('upgradeDlgTitle');
  const body = document.getElementById('upgradeDlgBody');
  const ok = document.getElementById('upgradeDlgOk');
  const cancel = document.getElementById('upgradeDlgCancel');
  const n = String(u.newItem.d || '').split('\n').filter(s => s.trim()).length;
  const backTo = String(u.item.t || '').trim() || '原卡片';
  titleEl.textContent = '撤销上一次升级';
  body.innerHTML = '<div>· 删除卡片「' + esc(u.newItem.t) + '」' + (n ? '（正文 ' + n + ' 行）' : '') + '</div>'
    + '<div>· 这段文字放回「' + esc(backTo) + '」的正文</div>'
    + '<div>· 位置回到升级前</div>';
  ok.hidden = false;
  ok.textContent = '确认撤销';
  cancel.textContent = '取消';
  dlg.hidden = false;

  ok.onclick = () => {
    const idx = u.g.items.indexOf(u.newItem);
    if (idx >= 0) u.g.items.splice(idx, 1);
    u.item.d = u.before;
    upgradeUndo = null;
    syncUndoBtn();
    buildEditor(); render();
    ok.hidden = true;
    titleEl.textContent = '已撤销';
    body.innerHTML = '<div>· 已删除卡片「' + esc(u.newItem.t) + '」</div>'
      + '<div>· 正文已恢复到「' + esc(backTo) + '」</div>'
      + '<div>· 位置已回到升级前</div>';
    cancel.textContent = '关闭';
    const pos = findItemPos(u.item);
    if (pos) {
      const sc = elSections.children[pos.si];
      const gb = sc && sc.querySelectorAll(':scope > .secBody > .grpBox')[pos.gi];
      const rw = gb && gb.querySelectorAll(':scope > .grpBody > .itemRow')[pos.ii];
      if (rw) {
        rw.scrollIntoView({ behavior: 'smooth', block: 'center' });
        rw.classList.add('jumpHit');
        setTimeout(() => rw.classList.remove('jumpHit'), 1800);
      }
    }
  };
  cancel.onclick = () => { dlg.hidden = true; };
}

document.getElementById('btnUpgrade').addEventListener('click', upgradeSelection);
document.getElementById('btnUndoUpgrade').addEventListener('click', openUndoUpgrade);
syncUndoBtn();

/* 批量导入：优先识别 JSON（来自公告提炼），否则按固定格式解析文本 */
function parseJSONSections(text) {
  const raw = String(text || '').trim();
  if (!/^[\[{]/.test(raw)) return null;
  let obj;
  try { obj = JSON.parse(raw); } catch (e) { return null; }
  const arr = Array.isArray(obj) ? obj : (obj && Array.isArray(obj.sections) ? obj.sections : null);
  if (!arr) return null;
  const out = [];
  arr.forEach(sec => {
    const groups = [];
    (sec.groups || []).forEach(g => {
      const items = [];
      (g.items || []).forEach(it => {
        const t = String(it.t == null ? '' : it.t).trim();
        const d = String(it.d == null ? '' : it.d).trim();
        /* 原句（提炼页带出来的）整条保留，出图页的「原文」按钮要用 */
        const src = String(it.src == null ? '' : it.src).trim();
        /* 条目对应的原文图片：画在卡片里，导入 / 自动填充都原样带过去 */
        const imgs = Array.isArray(it.imgs) ? it.imgs.map(u => String(u || '').trim()).filter(Boolean) : [];
        /* 已是「棋手 + 技能子条目」结构时原样保留，一个棋手可挂多个技能 */
        const kids = Array.isArray(it.kids) ? it.kids
          .map(k => {
            const kt = String(k.t == null ? '' : k.t).trim();
            const kd = String(k.d == null ? '' : k.d).trim();
            const ks = String(k.src == null ? '' : k.src).trim();
            const ki = Array.isArray(k.imgs) ? k.imgs.map(u => String(u || '').trim()).filter(Boolean) : [];
            const kid = ks ? { t: kt, d: kd, src: ks } : { t: kt, d: kd };
            if (ki.length) kid.imgs = ki;
            return kid;
          })
          .filter(k => k.t || k.d) : [];
        if (!t && !d && !kids.length) return;
        const base = src ? { t, d, src } : { t, d };
        if (imgs.length) base.imgs = imgs;
        if (kids.length) items.push(Object.assign(base, { kids }));
        /* 三级标签只画胶囊，说明另起一条，避免导入时把描述丢掉 */
        else if (it.sub && t) {
          items.push({ t, d: '', sub: true });
          if (d) items.push({ t: '', d });
          /* 图片跟着说明走；没有说明时跟着标签本身 */
          if (imgs.length) items[items.length - 1].imgs = imgs;
        } else items.push(base);
      });
      if (items.length) groups.push({ name: String(g.name || '').trim(), items });
    });
    if (groups.length) out.push({ name: String(sec.name || '').trim(), groups });
  });
  return out.length ? out : null;
}

