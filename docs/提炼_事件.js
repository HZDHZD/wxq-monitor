/* 本文件由 公告提炼.html 拆出，按函数名定位（行号会漂移） */
/* ====================  事件  ==================== */
async function fetchAndParse(id, listItem) {
  setStatus('正在抓取公告…');
  $('#btnFetch').disabled = true;
  try {
    const msg = await loadNews(id);
    const html = msg.sContent || '';
    const sections = parseNotice(html);
    lastRawText = noticeRawText(html);
    lastRawHtml = noticeRawHtml(html);
    const dm = String(msg.sTitle || msg.sDesc || '').match(/(\d{1,2})月(\d{1,2})日/);
    const meta = {
      date: dm ? (+dm[1]) + '.' + (+dm[2]) : '',
      server: judgeServer(msg, listItem),
      title: msg.sTitle || ''
    };
    prepareAndRender(sections, meta);
    lastNotice = { html: msg.sContent || '', meta };
    setStatus('抓取成功：' + meta.title + '（' + totalCount + ' 条）', 'ok');
    return true;
  } catch (e) {
    setStatus(e.message || '抓取失败', 'err');
    return false;
  } finally {
    $('#btnFetch').disabled = false;
  }
}

$('#btnFetch').onclick = () => {
  const id = newsIdFrom($('#url').value);
  if (!id) { setStatus('链接里没有找到 newsid，请检查输入', 'err'); return; }
  fetchAndParse(id);
};

$('#btnParsePaste').onclick = () => {
  const raw = $('#pasteBox').value.trim();
  if (!raw) { setStatus('先粘贴公告内容', 'err'); return; }
  const html = raw.includes('<') ? raw : textToHtml(raw);
  const sections = parseNotice(html);
  lastRawText = noticeRawText(html);
  lastRawHtml = noticeRawHtml(html);
  const dm = raw.match(/(\d{1,2})月(\d{1,2})日/);
  const meta = {
    date: dm ? (+dm[1]) + '.' + (+dm[2]) : '',
    server: /体验服/.test(raw) ? '体验服' : '正式服',
    title: ''
  };
  prepareAndRender(sections, meta);
  lastNotice = { html, meta };
  setStatus('已解析粘贴内容（' + totalCount + ' 条）', 'ok');
};

$('#mergeCore').onchange = () => {
  render(finalSections(rawSections, $('#mergeCore').checked), curMeta);
};

/* 第一章长句写法切换：精简（数值就地标箭头）↔ 全原文（整句两端全写） */
$('#inlineMode').onchange = () => {
  inlineMode = $('#inlineMode').checked;
  if (!lastNotice.html) return;
  prepareAndRender(parseNotice(lastNotice.html), lastNotice.meta);
  setStatus((inlineMode ? '第一章长句：精简写法（数值就地标箭头）' : '第一章长句：全原文写法（整句两端全写）')
    + '（' + totalCount + ' 条）', 'ok');
};

$('#btnAll').onclick = () => { document.querySelectorAll('.item .ck').forEach(c => c.checked = true); refreshCount(); syncHead(); };
$('#btnNone').onclick = () => { document.querySelectorAll('.item .ck').forEach(c => c.checked = false); refreshCount(); syncHead(); };

/* 只保留本章勾选，方便一章一份提示词分别生成，避免整篇输出被截断 */
document.addEventListener('click', e => {
  const b = e.target.closest('.onlySec');
  if (!b) return;
  const secEl = b.closest('.sec');
  document.querySelectorAll('.item .ck').forEach(c => { c.checked = false; });
  secEl.querySelectorAll('.item .ck').forEach(c => { c.checked = true; });
  refreshCount(); syncHead();
  setStatus('只勾选了「' + secEl.dataset.name + '」', 'ok');
});
$('#btnDownload').onclick = downloadJSON;
$('#btnCopy').onclick = copyJSON;

document.addEventListener('input', e => {
  if (e.target.classList.contains('d')) autoGrow(e.target);
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.classList.contains('ck')) { refreshCount(); syncHead(); return; }
  if (el.classList.contains('ckSec')) {
    el.closest('.sec').querySelectorAll('.item .ck').forEach(c => c.checked = el.checked);
    refreshCount(); syncHead();
  } else if (el.classList.contains('ckGrp')) {
    el.closest('.grp').querySelectorAll('.item .ck').forEach(c => c.checked = el.checked);
    refreshCount(); syncHead();
  }
});

/* 自动化入口：抓取 + 解析，返回整篇数据（第一章 + 局外原文） */
async function autoNotice(id, listItem) {
  if (!await fetchAndParse(id, listItem)) throw new Error('抓取失败，请检查公告编号或网络');
  return wholeData();
}

/* 自动化入口：不给编号时，自动取最新一篇更新公告 */
async function autoLatest() {
  const it = pickLatest(await loadNewsList(12));
  if (!it) throw new Error('没有取到公告列表');
  return { id: it.id, title: it.title, data: await autoNotice(it.id, it) };
}

/* 出图页在本地双击（file://）打开时读不到这边的 window（跨源），
   改用消息一问一答：它把公告编号发过来，这里抓取解析后把整篇数据发回去。
   也支持问「最近几篇公告」，用来填出图页那个下拉 */
window.addEventListener('message', async e => {
  const d = e.data;
  if (!d || !d.type) return;
  const back = payload => {
    if (!e.source) return;
    e.source.postMessage(Object.assign({ type: d.type + '-result', req: d.req }, payload), '*');
  };
  if (d.type === 'wxq-list') {
    try {
      const list = await loadNewsList(12);
      back({ ok: true, list: list.filter(it => /更新/.test(it.title)).slice(0, d.n || 10) });
    } catch (err) {
      back({ ok: false, error: (err && err.message) || String(err) });
    }
    return;
  }
  if (d.type !== 'wxq-auto') return;
  try {
    if (d.id) {
      back({ ok: true, data: await autoNotice(d.id) });
    } else {
      /* 不带编号：自动取最新一篇（本地双击出图页时走这条） */
      const r = await autoLatest();
      back({ ok: true, data: r.data, title: r.title, id: r.id });
    }
  } catch (err) {
    back({ ok: false, error: (err && err.message) || String(err) });
  }
});

/* 供自动化测试 / 后续合并调用 */
window.__wxq = { loadNews, loadNewsList, pickLatest, parseNotice, textToHtml, fetchAndParse, collect, autoNotice, autoLatest };
