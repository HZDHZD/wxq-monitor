/* ==== 特殊库：官方名单外的专有名词（模块 / 玩法 / 系统名） ====
   出图页「新增条目 / 新增分组 / 新增技能」时填的标题会自动追加到这里；
   公告提炼解析时，整行命中这里就按标题处理。
   「棋手:名字」是公告里自动收录的新棋手，素材长期没有也能正常识别。
   想删掉某个词，直接删数组里的那一行即可。

   下面两个小工具是「认词 / 记词」共用的，导出写回时会原样保留：
   - specialKey：把词洗干净再比，空格、间隔号、括号、引号都不算内容；
   - specialUsable：判断一个标题值不值得记，太长、像句子、像标签的不记。 */
window.specialKey = function (s) {
  return String(s == null ? '' : s)
    .replace(/[\s\u3000]/g, '')
    .replace(/[·・．.：:""''「」『』（）()【】\[\]]/g, '');
};
window.specialUsable = function (s) {
  const t = String(s == null ? '' : s).trim();
  if (!t) return '';
  if (t.length < 2 || t.length > 20) return '';
  if (/[\r\n]/.test(t)) return '';
  if (/[，。；！？,;!?]/.test(t)) return '';
  if (!/[\u4e00-\u9fa5A-Za-z]/.test(t)) return '';
  /* 「英雄调整 / 问题修复」这类是分组标签，不是专有名词 */
  if (/(调整|更新|优化|修复|说明)$/.test(t)) return '';
  return t;
};

window.LEX_SPECIAL = [
  "攻速加持模块"
];
