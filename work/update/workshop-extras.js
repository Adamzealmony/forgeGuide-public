/* 锻炉手册 · 1.2.0 进阶编辑（刻纹盘 / 魔仆 / 养成素材）
 * These editors are additive to workshop.js.  They only change a local draft
 * and submit a complete value for the strict validator in save_engine.py.
 */

function shopExtraSpec(edits, extra) {
  const spec = {
    baseSha256: shopSave.sha256,
    baseMtimeNs: shopSave.mtimeNs,
    savePath: shopSave.savePath,
    edits: edits || {},
  };
  if (extra && extra.set) spec.set = extra.set;
  return spec;
}

/* ------------------------------------------------------------------ */
/* Etching Board (刻纹盘 / [spire] talents)                             */
/* ------------------------------------------------------------------ */

let shopTalentDraft = null;
let shopTalentBaseSha = '';
let shopTalentBranch = '';
let shopTalentSearch = '';
let shopTalentPay = false;
const SHOP_TALENT_MAX_UI_RANK = 100;

function shopTalentDoc() {
  return shopCatalog && shopCatalog.talents ? shopCatalog.talents : null;
}
function shopTalentNodes() {
  const doc = shopTalentDoc();
  return doc && Array.isArray(doc.nodes) ? doc.nodes : [];
}
function shopTalentConstants() {
  const doc = shopTalentDoc();
  return doc && doc.constants ? doc.constants : {};
}
function shopTalentNodeMap() {
  const map = {};
  for (const node of shopTalentNodes()) map[node.id] = node;
  return map;
}
function shopTalentBestFloor() {
  return Math.max(0, Number(shopSave && shopSave.spire && shopSave.spire.best_floor) || 0);
}
function shopTalentPointsTotal() {
  const best = shopTalentBestFloor();
  return 3 + Math.floor(Math.min(best, 100) / 2) + Math.floor(Math.max(0, best - 100) / 10);
}
function shopTalentCloneState(raw) {
  const src = raw || {};
  return {
    owned: Object.assign({}, src.owned || {}),
    plan: Math.max(0, Math.min(2, Number(src.plan) || 0)),
    plans: [0, 1, 2].map(index => Array.isArray(src.plans && src.plans[index]) ? src.plans[index].slice() : []),
    repeat: Object.assign({}, src.repeat || {}),
  };
}
function shopTalentEnsureDraft() {
  const doc = shopTalentDoc();
  if (!doc || !shopSave || !shopSave.ok) return null;
  if (!shopTalentDraft || shopTalentBaseSha !== shopSave.sha256) {
    shopTalentDraft = shopTalentCloneState(shopSave.spire.talents || {});
    shopTalentBaseSha = shopSave.sha256;
    shopTalentBranch = '';
    shopTalentSearch = '';
  }
  return shopTalentDraft;
}
function shopTalentPrice(node) {
  if (!node) return 0;
  if (node.kind === 'origin') return 0;
  if (node.kind === 'endless') return Number(node.price || 2000);
  return Number(node.price || 0);
}
function shopTalentEndlessTotal(rank, node) {
  const totals = Array.isArray(node && node.endlessOwnedTotals) ? node.endlessOwnedTotals : [];
  if (rank >= 1 && rank <= totals.length) return Number(totals[rank - 1]);
  const step = Number(shopTalentConstants().ENDLESS_STEP || 1.15);
  let total = 0;
  let price = Number((node && node.price) || 2000);
  for (let level = 1; level <= rank; level++) {
    total += Math.round(price);
    price *= step;
  }
  return total;
}
function shopTalentRank(state, id, node) {
  return Number(state.repeat[id] || 1);
}
function shopTalentPoints(node, rank) {
  if (!node) return 0;
  if (node.kind === 'origin') return 0;
  if (node.kind === 'key') return 3;
  if (node.kind === 'endless') return Math.max(1, Math.ceil(Number(rank || 1) / 5));
  return 1;
}
function shopTalentPlanStats(state, planIndex) {
  const map = shopTalentNodeMap();
  let used = 0, keys = 0;
  for (const id of (state.plans[planIndex] || [])) {
    const node = map[id];
    if (!node) continue;
    const rank = node.kind === 'endless' ? shopTalentRank(state, id, node) : 1;
    used += shopTalentPoints(node, rank);
    if (node.kind === 'key') keys += 1;
  }
  return { used, keys };
}
function shopTalentPaid(state) {
  let total = 0;
  for (const value of Object.values((state && state.owned) || {})) total += Number(value) || 0;
  return total;
}
function shopTalentJoined(plan, map) {
  const allowed = new Set(plan || []);
  const seen = new Set(['origin']);
  const queue = ['origin'];
  while (queue.length) {
    const at = queue.shift();
    for (const next of ((map[at] && map[at].links) || [])) {
      if (allowed.has(next) && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen;
}
function shopTalentPath(state, targetId) {
  const map = shopTalentNodeMap();
  const target = map[targetId];
  if (!target || target.kind === 'origin') return null;
  const lit = new Set(state.plans[state.plan] || []);
  if (lit.has(targetId)) return [];
  const best = shopTalentBestFloor();
  const parent = {};
  const seen = new Set();
  const queue = [];
  for (const start of ['origin', ...lit]) {
    if (!seen.has(start)) { seen.add(start); queue.push(start); }
  }
  while (queue.length) {
    const at = queue.shift();
    for (const next of ((map[at] && map[at].links) || [])) {
      const node = map[next];
      if (!node || seen.has(next)) continue;
      if (next !== targetId && (node.kind === 'key' || node.kind === 'endless')) continue;
      if (Number(node.gate || 0) > best) continue;
      parent[next] = at;
      if (next === targetId) {
        const path = [];
        let cur = targetId;
        while (cur && cur !== 'origin' && !lit.has(cur)) {
          path.unshift(cur);
          cur = parent[cur];
        }
        return path;
      }
      seen.add(next);
      queue.push(next);
    }
  }
  return null;
}
function shopTalentChangePlan(index) {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  draft.plan = Math.max(0, Math.min(2, index));
  shopRender();
}
function shopTalentSearchInput(node) {
  shopTalentSearch = node.value || '';
  const pos = node.selectionStart;
  shopRender();
  const again = el('shopTalentSearch');
  if (again) { again.focus(); again.setSelectionRange(pos, pos); }
}
function shopTalentBranchChange(value) {
  shopTalentBranch = value || '';
  shopRender();
}
function shopTalentDiscard() {
  shopTalentDraft = null;
  shopTalentBaseSha = '';
  shopSetNotice('已放弃未写入的刻纹盘改动。');
  shopRender();
}
function shopTalentNoticeKeep(text) {
  shopSetNotice(text || '');
  shopRender();
}
function shopTalentLight(id) {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  const map = shopTalentNodeMap();
  const node = map[id];
  if (!node || node.kind === 'origin') return;
  if ((draft.plans[draft.plan] || []).includes(id)) {
    if (node.kind === 'endless') shopTalentLevel(id);
    return;
  }
  if (Number(node.gate || 0) > shopTalentBestFloor()) {
    shopTalentNoticeKeep('节点「' + (node.name || id) + '」需要高塔最高层 ' + node.gate + '，当前只有 ' + shopTalentBestFloor() + ' 层。');
    return;
  }
  const path = shopTalentPath(draft, id);
  if (!path) {
    shopTalentNoticeKeep('当前方案无法到达「' + (node.name || id) + '」：需要先补上可连通的前置节点，或当前誓约/无尽节点阻断了路径。');
    return;
  }
  const next = shopTalentCloneState(draft);
  const plan = next.plans[next.plan];
  for (const step of path) {
    const stepNode = map[step];
    if (!stepNode || stepNode.kind === 'origin') continue;
    if (!Object.prototype.hasOwnProperty.call(next.owned, step)) {
      if (stepNode.kind === 'endless') {
        next.owned[step] = shopTalentEndlessTotal(1, stepNode);
        next.repeat[step] = 1;
      } else {
        next.owned[step] = Number(stepNode.price || 0);
      }
    }
    if (!plan.includes(step)) plan.push(step);
  }
  const stats = shopTalentPlanStats(next, next.plan);
  if (stats.keys > 2) { shopTalentNoticeKeep('每个方案最多点亮 2 个誓约（标注「誓约」的节点）。'); return; }
  if (stats.used > shopTalentPointsTotal()) {
    shopTalentNoticeKeep('点亮后需要 ' + stats.used + ' 点，超过当前上限 ' + shopTalentPointsTotal() + ' 点（最高层 ' + shopTalentBestFloor() + '）。');
    return;
  }
  shopTalentDraft = next;
  shopSetNotice('已点亮「' + (node.name || id) + '」：新增 ' + path.length + ' 个节点，本方案 ' + stats.used + '/' + shopTalentPointsTotal() + ' 点。');
  shopRender();
}
function shopTalentLevel(id) {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  const map = shopTalentNodeMap();
  const node = map[id];
  if (!node || node.kind !== 'endless' || !(draft.plans[draft.plan] || []).includes(id)) return;
  const rank = shopTalentRank(draft, id, node);
  if (rank >= SHOP_TALENT_MAX_UI_RANK) {
    shopTalentNoticeKeep('界面最多调整到 ' + SHOP_TALENT_MAX_UI_RANK + ' 级；存档本身允许更高，可用脚本修改。');
    return;
  }
  const next = shopTalentCloneState(draft);
  next.repeat[id] = rank + 1;
  next.owned[id] = shopTalentEndlessTotal(rank + 1, node);
  const stats = shopTalentPlanStats(next, next.plan);
  if (stats.used > shopTalentPointsTotal()) {
    shopTalentNoticeKeep('升级后需要 ' + stats.used + ' 点，超过当前上限 ' + shopTalentPointsTotal() + ' 点。');
    return;
  }
  shopTalentDraft = next;
  shopSetNotice('已把「' + (node.name || id) + '」升到 ' + (rank + 1) + ' 级；本方案 ' + stats.used + '/' + shopTalentPointsTotal() + ' 点。');
  shopRender();
}
function shopTalentDrop(id) {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  const map = shopTalentNodeMap();
  const plan = draft.plans[draft.plan] || [];
  if (!plan.includes(id)) return;
  const rest = plan.filter(x => x !== id);
  const kept = shopTalentJoined(rest, map);
  const gone = plan.filter(x => !kept.has(x));
  draft.plans[draft.plan] = plan.filter(x => kept.has(x));
  shopSetNotice('已熄灭 ' + gone.length + ' 个节点（含断连节点）；已付碎片不返还，其他方案不变。');
  shopRender();
}
function shopTalentClearPlan() {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  draft.plans[draft.plan] = [];
  shopSetNotice('已清空当前方案；已解锁节点仍保留，可以重新点亮。');
  shopRender();
}
function shopTalentUnlockAll() {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  const map = shopTalentNodeMap();
  for (const node of shopTalentNodes()) {
    if (node.kind === 'origin') continue;
    if (!Object.prototype.hasOwnProperty.call(draft.owned, node.id)) {
      if (node.kind === 'endless') {
        draft.owned[node.id] = shopTalentEndlessTotal(1, node);
        draft.repeat[node.id] = 1;
      } else {
        draft.owned[node.id] = Number(node.price || 0);
      }
    }
  }
  const paid = shopTalentPaid(draft);
  shopSetNotice('已在草稿中解锁全部 ' + (shopTalentNodes().length - 1) + ' 个节点；共记已付 ' + paid + ' 碎片，方案未改。写入前仍可放弃。');
  shopRender();
}
function shopTalentPayChange(checked) {
  shopTalentPay = !!checked;
  shopRender();
}
function shopTalentSave() {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  if (shopBusy) return;
  if (shopSave.gameRunning || shopWriteBlocked()) { shopRequestApply(shopExtraSpec({})); return; }
  const map = shopTalentNodeMap();
  const oldPaid = shopTalentPaid(shopSave.spire.talents || {});
  const newPaid = shopTalentPaid(draft);
  const extra = {};
  if (shopTalentPay) {
    const delta = newPaid - oldPaid;
    if (delta > 0 && Number(shopSave.spire.shards || 0) < delta) {
      shopSetNotice('按正常购买需要 ' + delta + ' 碎片，当前只有 ' + shopSave.spire.shards + '；请关闭“扣除碎片”或先改碎片。');
      shopRender();
      return;
    }
    if (delta !== 0) extra.set = { 'spire.shards': Number(shopSave.spire.shards || 0) - delta };
  }
  shopRequestApply(shopExtraSpec({ 'spire.talents': draft }, extra));
}
function shopTalentEffectText(node, rank) {
  if (!node) return '';
  const effects = Array.isArray(node.effects) ? node.effects : [];
  let text = effects.join('；');
  if (node.kind === 'endless' && text) text = '每级：' + text + '；当前 ' + rank + ' 级';
  return text;
}
function shopTalentKindLabel(node) {
  const map = { origin: '起点', small: '小节点', notable: '要点', strong: '强力', key: '誓约', endless: '无尽', bridge: '桥接' };
  return map[node.kind] || node.kind || '';
}
function shopTalentNodeListHtml(draft, map, litSet) {
  const best = shopTalentBestFloor();
  const needle = String(shopTalentSearch || '').trim().toLowerCase();
  const branch = shopTalentBranch || '';
  const branchNames = {};
  for (const b of ((shopTalentDoc() && shopTalentDoc().branches) || [])) branchNames[b.id] = b.name;
  const rows = [];
  for (const node of shopTalentNodes()) {
    if (!node || node.kind === 'origin') continue;
    if (branch && (node.branch || '') !== branch) continue;
    if (needle) {
      const hay = [node.name, node.label, node.id, node.who, ...(node.effects || [])].join(' ').toLowerCase();
      if (!hay.includes(needle)) continue;
    }
    const lit = litSet.has(node.id);
    const owned = Object.prototype.hasOwnProperty.call(draft.owned, node.id);
    const rank = node.kind === 'endless' ? shopTalentRank(draft, node.id, node) : 1;
    const gateOk = Number(node.gate || 0) <= best;
    const status = lit ? '已点亮' : owned ? '已解锁' : gateOk ? '未解锁' : '需 ' + node.gate + ' 层';
    let button;
    if (lit) {
      button = node.kind === 'endless'
        ? '<button type="button" class="buildRuneChoiceBtn" ' + (rank >= SHOP_TALENT_MAX_UI_RANK ? 'disabled' : '') + ' onclick="shopTalentLevel(\'' + shopAttr(node.id) + '\')">升 1 级</button>'
        : '<button type="button" class="buildRuneChoiceBtn" onclick="shopTalentDrop(\'' + shopAttr(node.id) + '\')">熄灭</button>';
    } else {
      button = '<button type="button" class="buildRuneChoiceBtn" ' + (gateOk ? '' : 'disabled ') + 'onclick="shopTalentLight(\'' + shopAttr(node.id) + '\')">' + (owned ? '重新点亮' : '点亮') + '</button>';
    }
    const tip = node.name + '（' + node.id + '）\n分支：' + (branchNames[node.branch] || node.branch || '通用') + '\n类型：' + shopTalentKindLabel(node) + (node.gate ? ' · 最高层门槛 ' + node.gate : '') + '\n价格：' + (node.kind === 'endless' ? shopTalentPrice(node) + '（首级）' : node.price) + ' 碎片 · 点数：' + shopTalentPoints(node, rank) + (node.kind === 'endless' ? '（每 5 级 1 点，至少 1）' : '') + '\n效果：' + (shopTalentEffectText(node, rank) || '无') + (node.who ? '\n适用：' + node.who : '');
    rows.push('<div class="talentRow' + (lit ? ' lit' : '') + '" data-tip-title="' + shopAttr(node.name || node.id) + '" data-tip="' + shopAttr(tip) + '">' +
      '<div class="talentInfo"><div><b>' + esc(node.name || node.label || node.id) + '</b> <small>' + esc(node.id) + ' · ' + esc(branchNames[node.branch] || node.branch || '通用') + ' · ' + esc(shopTalentKindLabel(node)) + (node.gate ? ' · 门槛 ' + node.gate : '') + '</small></div>' +
      '<div class="talentEffect">' + esc(shopTalentEffectText(node, rank) || '无效果文本') + '</div></div>' +
      '<div class="talentAction"><span class="pill' + (lit ? ' on' : '') + '">' + esc(status) + (node.kind === 'endless' && (lit || owned) ? ' Lv.' + rank : '') + '</span> ' + button + '</div></div>');
  }
  return rows.join('') || '<p class="empty">没有匹配的刻纹盘节点。</p>';
}
function shopRenderTalents() {
  const body = el('shopBody');
  if (!shopCatalog || !shopSave || !shopSave.ok) { body.innerHTML = '<p class="empty">正在读取工坊数据…</p>'; return; }
  if (!shopTalentDoc()) { body.innerHTML = '<div class="shopCard"><div class="hint">刻纹盘</div><p class="empty">当前工坊目录没有 1.2.0 刻纹盘节点数据。</p></div>'; return; }
  const draft = shopTalentEnsureDraft();
  if (!draft) { body.innerHTML = '<p class="empty">正在读取刻纹盘…</p>'; return; }
  const map = shopTalentNodeMap();
  const litSet = new Set(draft.plans[draft.plan] || []);
  const total = shopTalentPointsTotal();
  const used = shopTalentPlanStats(draft, draft.plan).used;
  const keys = shopTalentPlanStats(draft, draft.plan).keys;
  const paid = shopTalentPaid(draft);
  const earned = Number(shopSave.spire && shopSave.spire.earned !== undefined ? shopSave.spire.earned : 0) || 0;
  const suspicious = used > total || paid > earned;
  const branches = [];
  const seenBranches = new Set();
  for (const b of ((shopTalentDoc().branches) || [])) { if (b.id && !seenBranches.has(b.id)) { seenBranches.add(b.id); branches.push({ id: b.id, name: b.name || b.id }); } }
  for (const node of shopTalentNodes()) { if (node.branch && !seenBranches.has(node.branch)) { seenBranches.add(node.branch); branches.push({ id: node.branch, name: node.branch }); } }
  if (shopTalentBranch && !seenBranches.has(shopTalentBranch)) shopTalentBranch = '';
  const branchOptions = '<option value="">全部流派</option>' + branches.map(b => '<option value="' + shopAttr(b.id) + '"' + (shopTalentBranch === b.id ? ' selected' : '') + '>' + esc(b.name) + '</option>').join('');
  const planButtons = [0, 1, 2].map(i => {
    const s = shopTalentPlanStats(draft, i);
    return '<button type="button" class="buildStrategy' + (draft.plan === i ? ' on' : '') + '" onclick="shopTalentChangePlan(' + i + ')">方案 ' + (i + 1) + ' · ' + s.used + '/' + total + ' 点</button>';
  }).join(' ');
  const writeDisabled = shopBusy || shopWriteBlocked();
  let html = '<div class="shopCard"><div class="hint">刻纹盘 · 蚀刻板（1.2.0）</div>' +
    '<div class="hint">这里只改 <code>[spire] talents</code> 的 owned / plan / plans / repeat 四键；点数、誓约和属性由游戏读取后重新计算。草稿需要点击「写入刻纹盘」才会保存。刻纹盘在游戏内战斗中途会锁定，请先结束当前爬塔再写入。</div>' +
    '<div class="shopKv"><span>当前方案</span><b>方案 ' + (draft.plan + 1) + '</b>' +
    '<span>刻纹点</span><b>' + used + ' / ' + total + '</b>' +
    '<span>誓约</span><b>' + keys + ' / 2</b>' +
    '<span>已解锁节点</span><b>' + Object.keys(draft.owned).length + ' / ' + Math.max(0, shopTalentNodes().length - 1) + '</b>' +
    '<span>已付 / 累计获得碎片</span><b>' + paid + ' / ' + earned + '</b>' +
    '<span>高塔最高层</span><b>' + shopTalentBestFloor() + '</b></div>' +
    '<div class="buildStrategyRow">' + planButtons + '</div>' +
    '<div class="shopActions"><button type="button" ' + (writeDisabled ? 'disabled' : '') + ' data-tip-title="写入刻纹盘" data-tip="' + shopAttr('把当前草稿完整写入 [spire] talents；写入前自动备份，失败会回报错误并保留草稿。写入前请退出游戏。') + '" onclick="shopTalentSave()">写入刻纹盘</button> ' +
    '<button type="button" onclick="shopTalentDiscard()">放弃草稿 / 重新读取</button> ' +
    '<button type="button" data-tip-title="解锁全部节点" data-tip="' + shopAttr('把 394 个可购买节点加入 owned（无尽节点记为 1 级），不修改三个方案，也不自动扣碎片。按正常价格合计 384,800 已付碎片。') + '" onclick="shopTalentUnlockAll()">解锁全部节点（不动方案）</button> ' +
    '<button type="button" onclick="shopTalentClearPlan()">清空当前方案</button></div>' +
    '<label class="hint"><input type="checkbox" ' + (shopTalentPay ? 'checked' : '') + ' onchange="shopTalentPayChange(this.checked)"> 写入时按正常购买扣除新增已解锁节点的碎片（不返还；不勾选则直接改档、不扣碎片）</label>' +
    (suspicious ? '<div class="buildCapWarn"><div class="hint">提示：当前草稿的已付碎片或点数超过上限，游戏会在下一次可计榜对局把它标记为异常（不影响普通爬塔，但可能影响排行榜）。</div></div>' : '') +
    '</div>';
  html += '<div class="shopCard"><div class="row"><strong>节点（' + Math.max(0, shopTalentNodes().length - 1) + '）</strong><span class="hint">点击「点亮」会像游戏内一样自动补齐连通路径；「熄灭」只改当前方案，不解锁、不退款。</span></div>' +
    '<div class="shopToolbar"><input id="shopTalentSearch" type="search" value="' + shopAttr(shopTalentSearch) + '" oninput="shopTalentSearchInput(this)" placeholder="搜索节点名 / ID / 效果 / 适用对象"><select id="shopTalentBranch" onchange="shopTalentBranchChange(this.value)">' + branchOptions + '</select></div>' +
    '<div class="talentList" id="shopTalentList">' + shopTalentNodeListHtml(draft, map, litSet) + '</div></div>';
  body.innerHTML = html;
}

/* ------------------------------------------------------------------ */
/* Banethralls (魔仆 / [spire] thralls + thrall_runes + counters)       */
/* ------------------------------------------------------------------ */

let shopThrallDraft = null;
let shopThrallBaseSha = '';

function shopThrallDoc() {
  return shopCatalog && shopCatalog.thralls ? shopCatalog.thralls : null;
}
function shopThrallClone(value) {
  return JSON.parse(JSON.stringify(value));
}
function shopThrallEnsureDraft() {
  if (!shopThrallDoc() || !shopSave || !shopSave.ok) return null;
  if (!shopThrallDraft || shopThrallBaseSha !== shopSave.sha256) {
    const s = shopSave.spire || {};
    shopThrallDraft = {
      thralls: shopThrallClone(s.thralls || []),
      runes: shopThrallClone(s.thrall_runes || []),
      cores: Math.max(0, Number(s.thrall_cores) || 0),
      gift: !!s.thrall_gift,
      active: Math.max(0, Number(s.thrall_active) || 0),
      uid: Math.max(1, Number(s.thrall_uid) || 1),
    };
    shopThrallBaseSha = shopSave.sha256;
  }
  return shopThrallDraft;
}
function shopThrallKinds() {
  const doc = shopThrallDoc();
  const out = {};
  for (const kind of (doc && doc.kinds) || []) out[kind.id] = kind;
  return out;
}
function shopThrallTempers() {
  const doc = shopThrallDoc();
  const out = {};
  for (const temper of (doc && doc.tempers) || []) out[temper.id] = temper;
  return out;
}
function shopThrallGrades() {
  const doc = shopThrallDoc();
  const out = {};
  for (const grade of (doc && doc.grades) || []) out[grade.id] = grade;
  return out;
}
function shopThrallRuneIndex() {
  const doc = shopThrallDoc();
  const out = {};
  for (const rune of (doc && doc.runes) || []) out[rune.id] = rune;
  return out;
}
function shopThrallRuneGradeName(grade) {
  const names = (shopThrallDoc() && shopThrallDoc().runeGradeNames) || ['普通', '稀有', '传说'];
  return names[grade] || String(grade);
}
function shopThrallNextUid(draft) {
  let max = 0;
  for (const item of draft.thralls) max = Math.max(max, Number(item.uid) || 0);
  for (const item of draft.runes) max = Math.max(max, Number(item.uid) || 0);
  const uid = Math.max(1, Number(draft.uid) || 1, max + 1);
  draft.uid = uid + 1;
  return uid;
}
function shopThrallGradeFor(draft, thrall) {
  return shopThrallGrades()[thrall.grade] || {name: '一阶', atk: [0, 0], speed: [0, 0], growth: [0, 0], sockets: 1};
}
function shopThrallCleanSockets(draft, thrall) {
  const grade = shopThrallGradeFor(draft, thrall);
  const count = Math.max(0, Number(grade.sockets) || 0);
  const sockets = Array.isArray(thrall.sockets) ? thrall.sockets.slice(0, count) : [];
  while (sockets.length < count) sockets.push(0);
  thrall.sockets = sockets;
  for (const socket of thrall.sockets) {
    if (socket && !draft.runes.some(r => r.uid === socket)) {
      const index = thrall.sockets.indexOf(socket);
      thrall.sockets[index] = 0;
    }
  }
}
function shopThrallNormalize(draft) {
  if (!draft) return;
  for (const rune of draft.runes) {
    if (rune.grade !== 2 && (shopThrallRuneIndex()[rune.id] || {}).legendOnly) rune.grade = 2;
    if (!shopThrallRuneIndex()[rune.id]) rune.grade = 0;
  }
  const seen = new Set();
  for (const thrall of draft.thralls) {
    shopThrallCleanSockets(draft, thrall);
    for (let i = 0; i < thrall.sockets.length; i++) {
      const uid = thrall.sockets[i];
      if (uid && seen.has(uid)) thrall.sockets[i] = 0;
      if (uid) seen.add(uid);
    }
  }
  if (draft.thralls.length && !draft.thralls.some(t => t.uid === draft.active)) draft.active = draft.thralls[0].uid;
  if (!draft.thralls.length) draft.active = 0;
  let maxUid = 0;
  for (const item of [...draft.thralls, ...draft.runes]) maxUid = Math.max(maxUid, Number(item.uid) || 0);
  draft.uid = Math.max(1, Number(draft.uid) || 1, maxUid + 1);
}
function shopThrallDiscard() {
  shopThrallDraft = null;
  shopThrallBaseSha = '';
  shopSetNotice('已放弃未写入的魔仆改动。');
  shopRender();
}
function shopThrallAdd() {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const kindId = (el('shopThrallNewKind') && el('shopThrallNewKind').value) || Object.keys(shopThrallKinds())[0];
  const gradeIndex = Math.max(0, Math.min(4, parseInt((el('shopThrallNewGrade') && el('shopThrallNewGrade').value) || '0', 10) || 0));
  const temperId = (el('shopThrallNewTemper') && el('shopThrallNewTemper').value) || Object.keys(shopThrallTempers())[0];
  const grade = shopThrallGrades()[gradeIndex];
  if (!grade || !shopThrallKinds()[kindId] || !shopThrallTempers()[temperId]) return;
  const uid = shopThrallNextUid(draft);
  draft.thralls.push({
    uid, kind: kindId, grade: gradeIndex,
    atk: Number(grade.atk[0]), speed: Number(grade.speed[0]), growth: Number(grade.growth[0]),
    temper: temperId, level: 0, sockets: Array.from({length: Number(grade.sockets) || 0}, () => 0),
  });
  if (!draft.active) draft.active = uid;
  shopSetNotice('已新增魔仆草稿 #' + uid + '（阶级属性取该阶下限，可继续编辑）。');
  shopRender();
}
function shopThrallRemove(uid) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  draft.thralls = draft.thralls.filter(t => t.uid !== uid);
  if (draft.active === uid) draft.active = draft.thralls.length ? draft.thralls[0].uid : 0;
  shopSetNotice('已从草稿移除魔仆 #' + uid + '；它的魔仆符文仍在符文背包中。');
  shopRender();
}
function shopThrallSetActive(uid) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  draft.active = uid;
  shopRender();
}
function shopThrallChange(uid, key, value) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const thrall = draft.thralls.find(t => t.uid === uid);
  if (!thrall) return;
  const grades = shopThrallGrades();
  if (key === 'kind' || key === 'temper') {
    thrall[key] = String(value || '');
  } else if (key === 'grade') {
    const next = Math.max(0, Math.min(4, parseInt(value, 10) || 0));
    const nextGrade = grades[next];
    const nextCount = Number((nextGrade && nextGrade.sockets) || 0);
    if (thrall.sockets.length > nextCount && thrall.sockets.slice(nextCount).some(uid => !!uid)) {
      shopSetNotice('降阶会移除多出的符文孔；请先卸下这些孔里的魔仆符文，再降阶。');
      shopRender();
      return;
    }
    thrall.grade = next;
    const grade = nextGrade;
    if (grade) {
      thrall.atk = Math.max(grade.atk[0], Math.min(grade.atk[1], Number(thrall.atk) || grade.atk[0]));
      thrall.speed = Math.max(grade.speed[0], Math.min(grade.speed[1], Number(thrall.speed) || grade.speed[0]));
      thrall.growth = Math.max(grade.growth[0], Math.min(grade.growth[1], Number(thrall.growth) || grade.growth[0]));
    }
    shopThrallCleanSockets(draft, thrall);
  } else if (key === 'level') {
    thrall.level = Math.max(0, Math.min(20, parseInt(value, 10) || 0));
  } else if (key === 'atk' || key === 'speed' || key === 'growth') {
    const grade = shopThrallGradeFor(draft, thrall);
    const range = grade[key] || [0, 0];
    const snap = key === 'atk' ? 0.1 : 0.01;
    const raw = Number(value);
    const n = Number.isFinite(raw) ? raw : Number(thrall[key]);
    thrall[key] = Math.round(Math.max(range[0], Math.min(range[1], n)) / snap) * snap;
  }
  shopRender();
}
function shopThrallReroll(uid) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const thrall = draft.thralls.find(t => t.uid === uid);
  if (!thrall) return;
  const grade = shopThrallGradeFor(draft, thrall);
  const rnd = (lo, hi, snap) => Math.round((lo + Math.random() * (hi - lo)) / snap) * snap;
  thrall.atk = Number(rnd(grade.atk[0], grade.atk[1], 0.1).toFixed(1));
  thrall.speed = Number(rnd(grade.speed[0], grade.speed[1], 0.01).toFixed(2));
  thrall.growth = Number(rnd(grade.growth[0], grade.growth[1], 0.01).toFixed(2));
  shopRender();
}
function shopThrallSocket(uid, index, value) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const thrall = draft.thralls.find(t => t.uid === uid);
  if (!thrall) return;
  const next = Math.max(0, parseInt(value, 10) || 0);
  if (next) {
    for (const other of draft.thralls) {
      for (let i = 0; i < other.sockets.length; i++) {
        if (other.sockets[i] === next) other.sockets[i] = 0;
      }
    }
    const rune = draft.runes.find(r => r.uid === next);
    if (rune) {
      for (let i = 0; i < thrall.sockets.length; i++) {
        if (i !== index && thrall.sockets[i] && (draft.runes.find(r => r.uid === thrall.sockets[i]) || {}).id === rune.id) thrall.sockets[i] = 0;
      }
    }
  }
  if (index >= 0 && index < thrall.sockets.length) thrall.sockets[index] = next;
  shopRender();
}
function shopThrallAddRune() {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const id = el('shopThrallNewRune') && el('shopThrallNewRune').value;
  let grade = parseInt((el('shopThrallNewRuneGrade') && el('shopThrallNewRuneGrade').value) || '0', 10) || 0;
  const base = shopThrallRuneIndex()[id];
  if (!base) return;
  if (base.legendOnly) grade = 2;
  const uid = shopThrallNextUid(draft);
  draft.runes.push({uid, id, grade: Math.max(0, Math.min(2, grade))});
  shopSetNotice('已新增魔仆符文 #' + uid + '：' + base.name + '（' + shopThrallRuneGradeName(grade) + '）。');
  shopRender();
}
function shopThrallRemoveRune(uid) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const equipped = draft.thralls.find(t => t.sockets.includes(uid));
  if (equipped) {
    shopSetNotice('魔仆符文 #' + uid + ' 正在被魔仆 #' + equipped.uid + ' 使用，请先在装备槽中卸下。');
    shopRender();
    return;
  }
  draft.runes = draft.runes.filter(r => r.uid !== uid);
  shopRender();
}
function shopThrallRuneGradeChange(uid, value) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const rune = draft.runes.find(r => r.uid === uid);
  if (!rune) return;
  const base = shopThrallRuneIndex()[rune.id] || {};
  let grade = Math.max(0, Math.min(2, parseInt(value, 10) || 0));
  if (base.legendOnly) grade = 2;
  rune.grade = grade;
  shopRender();
}
function shopThrallCoresChange(value) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  draft.cores = Math.max(0, Math.min(999999, parseInt(value, 10) || 0));
  shopRender();
}
function shopThrallGiftChange(checked) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  draft.gift = !!checked;
  shopRender();
}
function shopThrallSave() {
  const draft = shopThrallEnsureDraft();
  if (!draft || shopBusy) return;
  if (shopSave.gameRunning || shopWriteBlocked()) { shopRequestApply(shopExtraSpec({})); return; }
  shopThrallNormalize(draft);
  let maxUid = 0;
  for (const item of [...draft.thralls, ...draft.runes]) maxUid = Math.max(maxUid, Number(item.uid) || 0);
  draft.uid = Math.max(1, Number(draft.uid) || 1, maxUid + 1);
  shopRequestApply(shopExtraSpec({
    'spire.thralls': draft.thralls,
    'spire.thrall_runes': draft.runes,
    'spire.thrall_cores': draft.cores,
    'spire.thrall_gift': draft.gift,
    'spire.thrall_active': draft.active,
    'spire.thrall_uid': draft.uid,
  }));
}
function shopThrallKindOptions(selected) {
  return Object.values(shopThrallKinds()).map(kind => '<option value="' + shopAttr(kind.id) + '"' + (kind.id === selected ? ' selected' : '') + '>' + esc(kind.name) + '</option>').join('');
}
function shopThrallGradeOptions(selected) {
  return (shopThrallDoc().grades || []).map(grade => '<option value="' + grade.id + '"' + (grade.id === selected ? ' selected' : '') + '>' + esc(grade.name) + '</option>').join('');
}
function shopThrallTemperOptions(selected) {
  return Object.values(shopThrallTempers()).map(temper => '<option value="' + shopAttr(temper.id) + '"' + (temper.id === selected ? ' selected' : '') + '>' + esc(temper.name) + '</option>').join('');
}
function shopThrallRuneOptions(selected) {
  return '<option value="">不镶</option>' + draftRunesHtmlOptions(selected);
}
function draftRunesHtmlOptions(selected) {
  const draft = shopThrallDraft || {runes: []};
  return draft.runes.map(rune => {
    const base = shopThrallRuneIndex()[rune.id] || {};
    return '<option value="' + rune.uid + '"' + (rune.uid === selected ? ' selected' : '') + '>' + esc(base.name || rune.id) + ' · ' + esc(shopThrallRuneGradeName(rune.grade)) + ' #' + rune.uid + '</option>';
  }).join('');
}
function shopThrallRuneEffect(rune) {
  const base = shopThrallRuneIndex()[rune.id];
  if (!base) return '';
  const effects = base.effectByGrade || [];
  const hit = effects.find(item => item.grade === rune.grade) || effects[effects.length - 1];
  return hit ? hit.text : '';
}
function shopRenderThralls() {
  const body = el('shopBody');
  if (!shopSave || !shopSave.ok) { body.innerHTML = '<p class="empty">正在读取工坊数据…</p>'; return; }
  if (!shopThrallDoc()) { body.innerHTML = '<div class="shopCard"><div class="hint">魔仆</div><p class="empty">当前工坊目录没有 1.2.0 魔仆数据。</p></div>'; return; }
  const draft = shopThrallEnsureDraft();
  if (!draft) { body.innerHTML = '<p class="empty">正在读取魔仆…</p>'; return; }
  shopThrallNormalize(draft);
  const kinds = shopThrallKinds();
  const tempers = shopThrallTempers();
  const grades = shopThrallGrades();
  const runes = shopThrallRuneIndex();
  const activeThrall = draft.thralls.find(t => t.uid === draft.active);
  const writeDisabled = shopBusy || shopWriteBlocked();
  const kindOptions = shopThrallKindOptions('');
  const gradeOptions = shopThrallGradeOptions(0);
  const temperOptions = shopThrallTemperOptions('');
  const runeOptions = (shopThrallDoc().runes || []).map(r => '<option value="' + shopAttr(r.id) + '">' + esc(r.name) + (r.legendOnly ? ' · 仅传说' : '') + '</option>').join('');
  let html = '<div class="shopCard"><div class="hint">灾厄魔仆 · Banethralls（1.2.0）</div>' +
    '<div class="hint">直接编辑存档里的魔仆、魔仆符文、出战设置与魔核。写入会绕过鉴定/强化/镶嵌概率，校验通过后再写并自动备份。草稿需要点击「写入魔仆」。</div>' +
    '<div class="shopKv"><span>魔仆</span><b>' + draft.thralls.length + '</b><span>魔仆符文</span><b>' + draft.runes.length + '</b>' +
    '<span>当前出战</span><b>' + (activeThrall ? esc((kinds[activeThrall.kind] || {}).name || activeThrall.kind) + ' #' + activeThrall.uid : '未选择') + '</b>' +
    '<span>下个 uid</span><b>' + draft.uid + '</b></div>' +
    '<div class="metaGrid"><label class="metaField">灾厄魔核<input type="number" min="0" max="999999" value="' + draft.cores + '" onchange="shopThrallCoresChange(this.value)"></label>' +
    '<label class="metaField">赠礼核已领取<input type="checkbox" ' + (draft.gift ? 'checked' : '') + ' onchange="shopThrallGiftChange(this.checked)"></label></div>' +
    '<div class="shopActions"><button type="button" ' + (writeDisabled ? 'disabled' : '') + ' onclick="shopThrallSave()">写入魔仆</button> ' +
    '<button type="button" onclick="shopThrallDiscard()">放弃草稿 / 重新读取</button></div></div>';
  html += '<div class="shopCard"><div class="hint">新增魔仆</div><div class="shopToolbar">' +
    '<select id="shopThrallNewKind">' + kindOptions + '</select><select id="shopThrallNewGrade">' + gradeOptions + '</select><select id="shopThrallNewTemper">' + temperOptions + '</select>' +
    '<button type="button" onclick="shopThrallAdd()">新增魔仆</button></div><div class="hint">属性默认取该阶下限；可添加后在下方修改或随机属性。游戏内鉴定需 60 碎片 + 1 魔核，这里直接写最终状态。</div></div>';
  html += '<div class="shopCard"><div class="row"><strong>魔仆列表（' + draft.thralls.length + '）</strong><span class="hint">修改字段会立即更新草稿，写入前不会改动存档。</span></div>';
  if (!draft.thralls.length) html += '<p class="empty">当前没有魔仆。可在上方新增，原有的魔仆符文仍会保留在背包里。</p>';
  for (const thrall of draft.thralls) {
    const kind = kinds[thrall.kind] || {name: thrall.kind};
    const grade = grades[thrall.grade] || {name: '?', atk: [0, 0], speed: [0, 0], growth: [0, 0], sockets: 0};
    const temper = tempers[thrall.temper] || {name: thrall.temper};
    const socketSelects = (thrall.sockets || []).map((uid, index) => '<label class="metaField">符文孔 ' + (index + 1) + '<select onchange="shopThrallSocket(' + thrall.uid + ',' + index + ',this.value)">' + shopThrallRuneOptions(uid) + '</select></label>').join('');
    html += '<div class="metaItem"><div class="row"><strong>#' + thrall.uid + ' ' + esc(kind.name) + ' · ' + esc(temper.name) + '</strong>' +
      (draft.active === thrall.uid ? '<span class="pill on">出战中</span>' : '<button type="button" class="buildRuneChoiceBtn" onclick="shopThrallSetActive(' + thrall.uid + ')">出战</button>') +
      ' <button type="button" class="buildRuneChoiceBtn" onclick="shopThrallReroll(' + thrall.uid + ')">随机属性</button>' +
      ' <button type="button" class="buildRuneChoiceBtn" onclick="shopThrallRemove(' + thrall.uid + ')">删除</button></div>' +
      '<div class="hint">' + esc((shopThrallKinds()[thrall.kind] || {}).moveName || '') + '：' + esc((shopThrallKinds()[thrall.kind] || {}).moveDesc || '') + ' · 秉性：' + esc((shopThrallTempers()[thrall.temper] || {}).desc || '') + '</div>' +
      '<div class="metaGrid">' +
      '<label class="metaField">动物<select onchange="shopThrallChange(' + thrall.uid + ',\'kind\',this.value)">' + shopThrallKindOptions(thrall.kind) + '</select></label>' +
      '<label class="metaField">阶位<select onchange="shopThrallChange(' + thrall.uid + ',\'grade\',this.value)">' + shopThrallGradeOptions(thrall.grade) + '</select></label>' +
      '<label class="metaField">秉性<select onchange="shopThrallChange(' + thrall.uid + ',\'temper\',this.value)">' + shopThrallTemperOptions(thrall.temper) + '</select></label>' +
      '<label class="metaField">强化等级（0-20）<input type="number" min="0" max="20" step="1" value="' + thrall.level + '" onchange="shopThrallChange(' + thrall.uid + ',\'level\',this.value)"></label>' +
      '<label class="metaField">攻击（' + grade.atk[0] + '-' + grade.atk[1] + '）<input type="number" min="' + grade.atk[0] + '" max="' + grade.atk[1] + '" step="0.1" value="' + thrall.atk + '" onchange="shopThrallChange(' + thrall.uid + ',\'atk\',this.value)"></label>' +
      '<label class="metaField">速度（' + grade.speed[0] + '-' + grade.speed[1] + '）<input type="number" min="' + grade.speed[0] + '" max="' + grade.speed[1] + '" step="0.01" value="' + thrall.speed + '" onchange="shopThrallChange(' + thrall.uid + ',\'speed\',this.value)"></label>' +
      '<label class="metaField">成长（' + grade.growth[0] + '-' + grade.growth[1] + '）<input type="number" min="' + grade.growth[0] + '" max="' + grade.growth[1] + '" step="0.01" value="' + thrall.growth + '" onchange="shopThrallChange(' + thrall.uid + ',\'growth\',this.value)"></label>' +
      '</div><div class="metaGrid">' + (socketSelects || '<span class="hint">该阶没有符文孔。</span>') + '</div></div>';
  }
  html += '</div>';
  html += '<div class="shopCard"><div class="row"><strong>魔仆符文背包（' + draft.runes.length + '）</strong><span class="hint">传说限定符文固定为传说等级；已装备的符文不能删除。</span></div>' +
    '<div class="shopToolbar"><select id="shopThrallNewRune">' + runeOptions + '</select>' +
    '<select id="shopThrallNewRuneGrade"><option value="0">普通</option><option value="1">稀有</option><option value="2">传说</option></select>' +
    '<button type="button" onclick="shopThrallAddRune()">新增魔仆符文</button></div>';
  if (!draft.runes.length) html += '<p class="empty">当前没有魔仆符文。</p>';
  for (const rune of draft.runes) {
    const base = runes[rune.id] || {name: rune.id};
    const equipped = draft.thralls.some(t => t.sockets.includes(rune.uid));
    html += '<div class="metaItem"><div class="row"><strong>#' + rune.uid + ' ' + esc(base.name) + '</strong> ' +
      '<select onchange="shopThrallRuneGradeChange(' + rune.uid + ',this.value)">' + [0,1,2].map(g => '<option value="' + g + '"' + (rune.grade === g ? ' selected' : '') + '>' + esc(shopThrallRuneGradeName(g)) + '</option>').join('') + '</select>' +
      (base.legendOnly ? ' <span class="pill">仅传说</span>' : '') +
      (equipped ? ' <span class="pill on">已装备</span>' : '') +
      ' <button type="button" class="buildRuneChoiceBtn" onclick="shopThrallRemoveRune(' + rune.uid + ')">删除</button></div>' +
      '<div class="hint">' + esc(shopThrallRuneEffect(rune) || '') + '</div></div>';
  }
  html += '</div>';
  body.innerHTML = html;
}

/* ------------------------------------------------------------------ */
/* 养成 / 材料 / 学派 / 起始选择 / Legacy 升级                          */
/* ------------------------------------------------------------------ */

const SHOP_META_STONES = [
  ['blaze_0', '弱效炽焰石'], ['blaze_1', '强效炽焰石'], ['blaze_2', '完美炽焰石'],
  ['fang_0', '弱效龙牙石'], ['fang_1', '强效龙牙石'], ['fang_2', '完美龙牙石'],
  ['scale_0', '弱效龙鳞石'], ['scale_1', '强效龙鳞石'], ['scale_2', '完美龙鳞石'],
];
let shopMetaPending = null;
const SHOP_META_TREASURES = [
  ['grade_up', '升阶宝钻'], ['free_enhance', '强化火种'], ['free_reroll', '重刻刻刀'],
  ['rune_legend', '传说墨'], ['full_salvage', '熔回坩埚'], ['crest_pick', '纹章印模'],
];
const SHOP_META_GRADE_NAMES = { fine: '精良模具', rare: '稀有模具', epic: '史诗模具', dark: '传说模具' };
const SHOP_META_RANK_LABELS = {
  bag: '大背包（每级 +2 格）', vigor: '体魄', purse: '行囊', craft: '锻造', insight: '灵感',
  satchel: '老主顾', gallery: '展示墙', start_gold: '开局钱袋', start_rune: '开局符文',
  start_socket: '开局免费强化', ws_guard: '回火铁砧', ws_transfer: '转移省料', ws_salvage: '分解多退',
  ws_reroll: '重抽签筒', ws_shelf: '多一格货架', ws_bell: '换货铃', ws_relic: '神器进货',
  ws_spire_gear: '塔的仓库：装备（容量 +20）', ws_spire_runes: '塔的仓库：符文（容量 +40）',
};
const SHOP_META_RANK_ORDER = [
  'bag', 'vigor', 'purse', 'craft', 'insight', 'satchel', 'gallery',
  'start_gold', 'start_rune', 'start_socket', 'ws_guard', 'ws_transfer', 'ws_salvage',
  'ws_reroll', 'ws_shelf', 'ws_bell', 'ws_relic', 'ws_spire_gear', 'ws_spire_runes',
];
function shopMetaRankLimit(key) {
  const fixed = {
    vigor: 10, purse: 3, craft: 5, insight: 3, satchel: 4, gallery: 2,
    ws_guard: 2, ws_transfer: 2, ws_salvage: 2, ws_reroll: 4, ws_shelf: 1, ws_bell: 2, ws_relic: 2,
    ws_spire_gear: 999, ws_spire_runes: 999, start_gold: 1, start_rune: 1, start_socket: 1,
  };
  if (Object.prototype.hasOwnProperty.call(fixed, key)) return fixed[key];
  if (key === 'bag') return 999;
  if (key.endsWith('.level')) return 3;
  if (key.endsWith('.advanced') || key.endsWith('.legend') || key.endsWith('.unlock')) return 1;
  return 999;
}
function shopMetaRankLabel(key) {
  const hit = SHOP_META_RANK_LABELS[key];
  if (hit) return hit;
  if (key.endsWith('.level')) return key.replace('.level', '') + ' · 武器线等级';
  if (key.endsWith('.advanced')) return key.replace('.advanced', '') + ' · 进阶';
  if (key.endsWith('.legend')) return key.replace('.legend', '') + ' · 传说开局';
  if (key.endsWith('.unlock')) return key.replace('.unlock', '') + ' · 解锁';
  return key;
}
function shopMetaMetaInput(category, key, label, value) {
  return '<label class="metaField">' + esc(label) + '<input type="number" min="0" step="1" data-meta-dict="' + shopAttr(category) + '" data-meta-key="' + shopAttr(key) + '" value="' + (Number(value) || 0) + '"></label>';
}
function shopMetaSchoolToggle(node, kind) {
  const id = kind === 'pin' ? node.getAttribute('data-school-pin') : node.getAttribute('data-school-ban');
  if (!id) return;
  const opposite = document.querySelector('[data-school-' + (kind === 'pin' ? 'ban' : 'pin') + '="' + CSS.escape(id) + '"]');
  if (opposite) opposite.checked = false;
  if (!node.checked) return;
  if (kind === 'pin') {
    const limit = parseInt((el('shopMetaPinSlots') && el('shopMetaPinSlots').value) || '2', 10) || 0;
    if (document.querySelectorAll('[data-school-pin]:checked').length > limit) {
      node.checked = false;
      shopSetNotice('置顶学派数量不能超过槽位 ' + limit + '。');
    }
  } else {
    const limit = parseInt((el('shopMetaBanSlots') && el('shopMetaBanSlots').value) || '3', 10) || 0;
    if (document.querySelectorAll('[data-school-ban]:checked').length > limit) {
      node.checked = false;
      shopSetNotice('禁用学派数量不能超过槽位 ' + limit + '。');
    }
  }
}
function shopMetaCaptureForm() {
  const snap = {sha: shopSave.sha256, values: {}, data: {}, pins: [], bans: []};
  for (const id of ['shopMetaStartPick', 'shopMetaFolders', 'shopMetaFolderOn', 'shopMetaPinSlots', 'shopMetaBanSlots', 'shopMetaAutoMeltRunes', 'shopMetaCarrySlots', 'shopMetaCarry']) {
    const node = el(id);
    if (node) snap.values[id] = node.value;
  }
  const autoMelt = el('shopMetaAutoMelt');
  if (autoMelt) snap.values.shopMetaAutoMelt = !!autoMelt.checked;
  for (const node of document.querySelectorAll('[data-meta-dict]')) {
    snap.data['d|' + node.getAttribute('data-meta-dict') + '|' + node.getAttribute('data-meta-key')] = node.value;
  }
  for (const node of document.querySelectorAll('[data-rank-key]')) {
    snap.data['r|' + node.getAttribute('data-rank-key')] = node.value;
  }
  snap.pins = [...document.querySelectorAll('[data-school-pin]:checked')].map(node => node.getAttribute('data-school-pin'));
  snap.bans = [...document.querySelectorAll('[data-school-ban]:checked')].map(node => node.getAttribute('data-school-ban'));
  return snap;
}
function shopMetaRestoreForm(snap) {
  if (!snap || snap.sha !== shopSave.sha256) return;
  for (const [id, value] of Object.entries(snap.values || {})) {
    const node = el(id);
    if (!node) continue;
    if (node.type === 'checkbox') node.checked = !!value;
    else node.value = value;
  }
  for (const node of document.querySelectorAll('[data-meta-dict]')) {
    const key = 'd|' + node.getAttribute('data-meta-dict') + '|' + node.getAttribute('data-meta-key');
    if (Object.prototype.hasOwnProperty.call(snap.data || {}, key)) node.value = snap.data[key];
  }
  for (const node of document.querySelectorAll('[data-rank-key]')) {
    const key = 'r|' + node.getAttribute('data-rank-key');
    if (Object.prototype.hasOwnProperty.call(snap.data || {}, key)) node.value = snap.data[key];
  }
  for (const node of document.querySelectorAll('[data-school-pin]')) node.checked = (snap.pins || []).includes(node.getAttribute('data-school-pin'));
  for (const node of document.querySelectorAll('[data-school-ban]')) node.checked = (snap.bans || []).includes(node.getAttribute('data-school-ban'));
}
function shopMetaDiscard() {
  shopMetaPending = null;
  shopSetNotice('已放弃未写入的养成修改（重新读取当前存档值）。');
  shopRender();
}
function shopMetaSave() {
  if (shopBusy) return;
  if (shopSave.gameRunning || shopWriteBlocked()) { shopRequestApply(shopExtraSpec({})); return; }
  const s = shopSave;
  const numberInput = node => {
    const raw = String(node.value || '').trim();
    if (!/^-?\d+$/.test(raw)) throw new Error('存在不是整数的数值输入。');
    return Number(raw);
  };
  try {
    const startPick = (el('shopMetaStartPick') && el('shopMetaStartPick').value) || '';
    let folders;
    try { folders = JSON.parse((el('shopMetaFolders') && el('shopMetaFolders').value) || '[]'); }
    catch (e) { throw new Error('符文文件夹 JSON 无法解析：' + e.message); }
    if (!Array.isArray(folders)) throw new Error('符文文件夹必须是数组。');
    const folderOn = numberInput(el('shopMetaFolderOn'));
    const pinSlots = numberInput(el('shopMetaPinSlots'));
    const banSlots = numberInput(el('shopMetaBanSlots'));
    const pinned = [...document.querySelectorAll('[data-school-pin]:checked')].map(node => node.getAttribute('data-school-pin'));
    const banned = [...document.querySelectorAll('[data-school-ban]:checked')].map(node => node.getAttribute('data-school-ban'));
    const dicts = { stones: {}, molds: {}, mats: {}, treasures: {}, casts: {} };
    for (const node of document.querySelectorAll('[data-meta-dict]')) {
      const category = node.getAttribute('data-meta-dict');
      const key = node.getAttribute('data-meta-key');
      if (!dicts[category]) dicts[category] = {};
      const value = numberInput(node);
      if (value < 0) throw new Error('材料数量不能为负数。');
      if (value > 0) dicts[category][key] = value;
    }
    const ranks = {};
    for (const node of document.querySelectorAll('[data-rank-key]')) {
      const key = node.getAttribute('data-rank-key');
      const value = numberInput(node);
      if (value < 0) throw new Error('Legacy 升级等级不能为负数。');
      ranks[key] = value;
    }
    const autoMelt = !!(el('shopMetaAutoMelt') && el('shopMetaAutoMelt').checked);
    const autoMeltRunes = numberInput(el('shopMetaAutoMeltRunes'));
    const carrySlots = numberInput(el('shopMetaCarrySlots'));
    const carryText = (el('shopMetaCarry') && el('shopMetaCarry').value) || '';
    const carry = carryText.trim() ? carryText.split(/[,\s，、]+/).filter(Boolean).map(item => {
      const n = parseInt(item, 10);
      if (!Number.isInteger(n) || n < 1) throw new Error('已携带装备 uid 必须是正整数。');
      return n;
    }) : [];
    if (new Set(carry).size !== carry.length) throw new Error('已携带装备 uid 有重复。');
    const edits = {
      'workshop.start_pick': startPick,
      'workshop.folders': folders,
      'workshop.folder_on': folderOn,
      'schools.pin_slots': pinSlots,
      'schools.ban_slots': banSlots,
      'schools.pinned': pinned,
      'schools.banned': banned,
      'spire.stones': dicts.stones,
      'spire.molds': dicts.molds,
      'spire.mats': dicts.mats,
      'spire.treasures': dicts.treasures,
      'spire.casts': dicts.casts,
      'spire.auto_melt': autoMelt,
      'spire.auto_melt_runes': autoMeltRunes,
      'spire.carry': carry,
      'spire.carry_slots': carrySlots,
      'legacy.ranks': ranks,
    };
    shopMetaPending = shopMetaCaptureForm();
    shopRequestApply(shopExtraSpec(edits));
  } catch (e) {
    shopSetNotice(e.message || String(e));
  }
}
function shopRenderMeta() {
  const body = el('shopBody');
  if (!shopSave || !shopSave.ok) { body.innerHTML = '<p class="empty">正在读取工坊数据…</p>'; return; }
  const s = shopSave;
  if (shopMetaPending && shopMetaPending.sha !== shopSave.sha256) shopMetaPending = null;
  const ranks = Object.assign({}, (s.legacy && s.legacy.ranks) || {});
  const runeData = shopCatalog && shopCatalog.runes ? shopCatalog.runes : {};
  const startRuneEntries = (shopCatalog && Array.isArray(shopCatalog.startRunes) && shopCatalog.startRunes.length)
    ? shopCatalog.startRunes.slice().sort((a, b) => String(a.n || a.k).localeCompare(String(b.n || b.k), 'zh'))
    : Object.keys(runeData).filter(key => runeData[key].type !== 'class' && runeData[key].type !== 'rule').map(key => ({k: key, n: runeData[key].n || key, g: runeData[key].g || ''}));
  const startRanks = ranks;
  const canStartGold = Number(startRanks.start_gold || 0) >= 1;
  const canStartSocket = Number(startRanks.start_socket || 0) >= 1;
  const canStartRune = Number(startRanks.start_rune || 0) >= 1;
  const startCurrent = String((s.workshop && s.workshop.start_pick) || '');
  let startOptions = '<option value="">无</option>';
  if (canStartGold) startOptions += '<option value="gold"' + (startCurrent === 'gold' ? ' selected' : '') + '>起始金币</option>';
  if (canStartSocket) startOptions += '<option value="socket"' + (startCurrent === 'socket' ? ' selected' : '') + '>起始开孔</option>';
  if (canStartRune) {
    startOptions += startRuneEntries.map(rune => '<option value="rune:' + shopAttr(rune.k) + '"' + (startCurrent === 'rune:' + rune.k ? ' selected' : '') + '>' + esc((rune.n || rune.k) + '（' + (rune.g || '') + '）') + '</option>').join('');
  }
  if (startCurrent && ![...startOptions.matchAll(/<option value="([^"]*)"/g)].some(m => m[1] === startCurrent)) {
    startOptions += '<option value="' + shopAttr(startCurrent) + '" selected>' + esc(startCurrent) + '（当前值）</option>';
  }
  const foldersText = JSON.stringify((s.workshop && s.workshop.folders) || [], null, 1);
  const folderOnValue = s.workshop && s.workshop.folder_on !== undefined && s.workshop.folder_on !== null ? Number(s.workshop.folder_on) : -1;
  const pinSlots = Number((s.schools && s.schools.pin_slots) || 2);
  const banSlots = Number((s.schools && s.schools.ban_slots) || 3);
  const pinned = new Set((s.schools && s.schools.pinned) || []);
  const banned = new Set((s.schools && s.schools.banned) || []);
  const crestIds = (shopCatalog && shopCatalog.crestOrder) || [];
  const crestNames = shopCatalog && shopCatalog.crests ? shopCatalog.crests : {};
  const schoolRows = crestIds.map(id => '<div class="metaSchoolRow"><span>' + esc(shopCrestName(id)) + ' <small>' + esc(id) + '</small></span><label><input type="checkbox" data-school-pin="' + shopAttr(id) + '" ' + (pinned.has(id) ? 'checked' : '') + ' onchange="shopMetaSchoolToggle(this,\'pin\')"> 置顶</label><label><input type="checkbox" data-school-ban="' + shopAttr(id) + '" ' + (banned.has(id) ? 'checked' : '') + ' onchange="shopMetaSchoolToggle(this,\'ban\')"> 禁用</label></div>').join('');
  const stones = s.spire.stones || {};
  const molds = s.spire.molds || {};
  const mats = s.spire.mats || {};
  const treasures = s.spire.treasures || {};
  const casts = s.spire.casts || {};
  const moldEntries = [];
  const extra = (shopCatalog && shopCatalog.gearExtras) || {};
  const moldTiers = (extra.molds && extra.molds.tiers) || {};
  for (const slot of ['weapon', 'head', 'body', 'boots']) {
    for (const tier of Object.keys(moldTiers).map(Number).sort((a, b) => a - b)) {
      moldEntries.push([slot + ':' + tier, shopSlotName(slot) + ' · ' + moldTiers[tier].n]);
    }
  }
  for (const key of Object.keys(molds)) {
    if (!moldEntries.some(entry => entry[0] === key)) moldEntries.push([key, key + ' · 已有高 tier 模具']);
  }
  const matEntries = Object.values((shopCatalog && shopCatalog.sets) || {}).map(set => [set.id, set.mat + '（' + set.n + '）']);
  const castGradeEntries = Object.keys((extra.casts && extra.casts.grades) || {}).map(id => [id, SHOP_META_GRADE_NAMES[id] || id]);
  const castRelicEntries = Object.values((extra.casts && extra.casts.relics) || {}).map(item => [item.id, item.n]);
  const castBitEntries = Object.values((extra.casts && extra.casts.bits) || {}).map(item => [item.id, item.n]);
  const rankKeys = [...SHOP_META_RANK_ORDER.filter(key => key === 'bag' || Object.prototype.hasOwnProperty.call(ranks, key)), ...Object.keys(ranks).filter(key => !SHOP_META_RANK_ORDER.includes(key)).sort()];
  const rankPlaceholder = shopMetaRankLimit('bag');
  if (!Object.prototype.hasOwnProperty.call(ranks, 'bag')) ranks.bag = 0;
  const rankRows = [...new Set(rankKeys)].map(key => {
    const limit = shopMetaRankLimit(key);
    return '<label class="metaField">' + esc(shopMetaRankLabel(key)) + ' <small>' + esc(key) + ' · 0-' + limit + '</small><input type="number" min="0" max="' + limit + '" step="1" data-rank-key="' + shopAttr(key) + '" value="' + (Number(ranks[key]) || 0) + '"></label>';
  }).join('');
  const carryValues = (s.spire.carry || []).join(', ');
  const autoMelt = !!s.spire.auto_melt;
  const autoMeltRunes = Number(s.spire.auto_melt_runes) || 0;
  const carrySlots = Number(s.spire.carry_slots) || 4;
  const carryOptions = [4,6,8,10,12,14,16,18,20].map(n => '<option value="' + n + '"' + (carrySlots === n ? ' selected' : '') + '>' + n + '</option>').join('');
  const actions = '<div class="shopActions"><button type="button" ' + (shopBusy || shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopMetaSave()">写入养成设置</button> <button type="button" onclick="shopMetaDiscard()">放弃草稿 / 重新读取</button></div>';
  let html = '<div class="shopCard"><div class="hint">养成与材料（1.2.0）</div>' +
    '<div class="hint">一次写入下面全部修改的字段；不改动天赋、魔仆、装备和存档探索记录。写入前请退出游戏。</div>' + actions + '</div>';
  html += '<div class="shopCard"><div class="hint">起始选择与符文文件夹</div>' +
    '<div class="formRow"><label>起始选择</label><select id="shopMetaStartPick">' + startOptions + '</select></div>' +
    '<div class="formRow"><label>当前文件夹下标（-1 无）</label><input id="shopMetaFolderOn" type="number" min="-1" max="11" step="1" value="' + folderOnValue + '"></div>' +
    '<label class="hint">符文文件夹（JSON 数组，每夹 {name, runes:[符文key]}；最多 12 夹、每夹 120 枚且不重复；名称最长 16 字）<br><textarea id="shopMetaFolders" rows="5" spellcheck="false">' + esc(foldersText) + '</textarea></label></div>';
  html += '<div class="shopCard"><div class="hint">学派池：置顶 / 禁用（47 个学派）</div>' +
    '<div class="metaGrid"><label class="metaField">置顶槽位（0-2）<select id="shopMetaPinSlots">' + [0,1,2].map(n => '<option value="' + n + '"' + (pinSlots === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>' +
    '<label class="metaField">禁用槽位（0-3）<select id="shopMetaBanSlots">' + [0,1,2,3].map(n => '<option value="' + n + '"' + (banSlots === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label></div>' +
    '<div class="metaSchoolGrid">' + schoolRows + '</div><div class="hint">置顶和禁用不能是同一学派；数量不能超过槽位。底部「写入养成设置」会校验。</div></div>';
  html += '<div class="shopCard"><div class="hint">高塔材料与宝物</div>' +
    '<h2>石头</h2><div class="metaGrid">' + SHOP_META_STONES.map(([key, label]) => shopMetaMetaInput('stones', key, label, stones[key])).join('') + '</div>' +
    '<h2>模具</h2><div class="metaGrid">' + moldEntries.map(([key, label]) => shopMetaMetaInput('molds', key, label, molds[key])).join('') + '</div>' +
    '<h2>套装材料</h2><div class="metaGrid">' + matEntries.map(([key, label]) => shopMetaMetaInput('mats', key, label, mats[key])).join('') + '</div>' +
    '<h2>高塔宝物</h2><div class="metaGrid">' + SHOP_META_TREASURES.map(([key, label]) => shopMetaMetaInput('treasures', key, label, treasures[key])).join('') + '</div>' +
    '<details><summary>铸模 / 神器模具 / 神器残片</summary><div class="metaGrid">' + [...castGradeEntries, ...castRelicEntries, ...castBitEntries].map(([key, label]) => shopMetaMetaInput('casts', key, label, casts[key])).join('') + '</div></details></div>';
  html += '<div class="shopCard"><div class="hint">Legacy 升级（余烬购买；0-上限。部分上限受 Ashen Throne 状态影响，游戏读档时可能截断）</div>' +
    '<div class="metaGrid">' + rankRows + '</div>' +
    '<div class="formRow"><label>自动分解装备</label><label><input id="shopMetaAutoMelt" type="checkbox" ' + (autoMelt ? 'checked' : '') + '> 开启装备自动分解</label></div>' +
    '<div class="formRow"><label>自动分解符文（0关/1普通/2稀有及以下）</label><select id="shopMetaAutoMeltRunes">' + [0,1,2].map(n => '<option value="' + n + '"' + (autoMeltRunes === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></div>' +
    '<div class="formRow"><label>携带栏位</label><select id="shopMetaCarrySlots">' + carryOptions + '</select></div>' +
    '<label class="hint">已携带装备 uid（逗号分隔；不能是当前配装中的装备）<br><input id="shopMetaCarry" type="text" value="' + shopAttr(carryValues) + '"></label></div>';
  html += '<div class="shopCard">' + actions + '</div>';
  body.innerHTML = html;
  if (shopMetaPending) shopMetaRestoreForm(shopMetaPending);
}

/* ------------------------------------------------------------------ */
/* 角色与外观 ([feats] looks)                                          */
/* ------------------------------------------------------------------ */

let shopLookDraft = null;
let shopLookBaseSha = '';

function shopLookDoc() {
  return shopCatalog && shopCatalog.looksCatalog ? shopCatalog.looksCatalog : null;
}
function shopLookClone(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    character: String(src.character || 'wanderer'),
    characters: Array.isArray(src.characters) ? src.characters.slice() : [],
    decor: Array.isArray(src.decor) ? src.decor.slice() : [],
    outfit: String(src.outfit || 'wanderer'),
    owned: Array.isArray(src.owned) ? src.owned.slice() : [],
    show_gear: src.show_gear !== false,
    skins: Object.assign({}, src.skins || {}),
  };
}
function shopLookEnsureDraft() {
  const doc = shopLookDoc();
  if (!doc || !shopSave || !shopSave.ok) return null;
  if (!shopLookDraft || shopLookBaseSha !== shopSave.sha256) {
    let raw = shopSave.feats && shopSave.feats.looks;
    if (!raw) {
      raw = {
        character: shopSave.legacy && shopSave.legacy.character,
        characters: (shopSave.legacy && shopSave.legacy.characters) || [],
      };
    }
    shopLookDraft = shopLookClone(raw);
    shopLookBaseSha = shopSave.sha256;
  }
  return shopLookDraft;
}
function shopLookDocRows() {
  const doc = shopLookDoc() || {};
  return {
    characters: doc.characters || [],
    outfits: doc.outfits || [],
    skins: doc.skins || [],
    decor: doc.decor || [],
    skinGroups: doc.skinGroups || [],
    officialOpen: new Set(doc.officialOpen || []),
    freeLooks: new Set(doc.freeLooks || []),
  };
}
function shopLookReqLabel(item) {
  if (!item) return '';
  if (item.featName) return '成就：' + item.featName;
  if (item.feat) return '成就：' + item.feat;
  if (item.cost !== undefined) return '余烬购买：' + item.cost;
  if (item.free) return '默认';
  return '';
}
function shopLookNoticeKeep(text) {
  shopSetNotice(text || '');
  shopRender();
}
function shopLookDiscard() {
  shopLookDraft = null;
  shopLookBaseSha = '';
  shopSetNotice('已放弃未写入的角色/外观改动。');
  shopRender();
}
function shopLookUseCharacter(id) {
  const draft = shopLookEnsureDraft();
  if (!draft) return;
  const rows = shopLookDocRows();
  const row = rows.characters.find(item => item.id === id);
  if (!row) return;
  if (row.kind === 'supporter') {
    shopLookNoticeKeep('「' + row.name + '」是支持者 DLC 角色，是否可用由 Steam DLC 权益决定；写存档不能伪造这项权益。');
    return;
  }
  if (!row.open && !draft.characters.includes(id)) draft.characters.push(id);
  draft.character = id;
  shopSetNotice('当前角色已设为「' + row.name + '」。');
  shopRender();
}
function shopLookToggleCharacter(id) {
  const draft = shopLookEnsureDraft();
  if (!draft) return;
  const rows = shopLookDocRows();
  const row = rows.characters.find(item => item.id === id);
  if (!row || row.open || row.kind === 'supporter') return;
  if (draft.characters.includes(id)) {
    draft.characters = draft.characters.filter(x => x !== id);
    if (draft.character === id) draft.character = 'wanderer';
  } else {
    draft.characters.push(id);
  }
  shopRender();
}
function shopLookToggleOwned(id) {
  const draft = shopLookEnsureDraft();
  if (!draft) return;
  const rows = shopLookDocRows();
  const free = rows.freeLooks.has(id);
  if (draft.owned.includes(id)) {
    if (free) {
      shopLookNoticeKeep('默认服装不能取消拥有；如不想穿，请改穿其他服装。');
      return;
    }
    draft.owned = draft.owned.filter(x => x !== id);
    if (draft.outfit === id) draft.outfit = 'wanderer';
    draft.decor = draft.decor.filter(x => x !== id);
    for (const group of Object.keys(draft.skins)) {
      if (draft.skins[group] === id) delete draft.skins[group];
    }
  } else {
    draft.owned.push(id);
  }
  shopRender();
}
function shopLookWearOutfit(id) {
  const draft = shopLookEnsureDraft();
  if (!draft) return;
  const rows = shopLookDocRows();
  if (!rows.outfits.some(x => x.id === id)) return;
  if (!draft.owned.includes(id) && id !== 'wanderer') draft.owned.push(id);
  draft.outfit = id;
  shopRender();
}
function shopLookSetSkin(group, id) {
  const draft = shopLookEnsureDraft();
  if (!draft) return;
  const rows = shopLookDocRows();
  if (!id) { delete draft.skins[group]; shopRender(); return; }
  const info = rows.skins.find(x => x.id === id);
  if (!info || info.group !== group) return;
  if (!draft.owned.includes(id)) draft.owned.push(id);
  draft.skins[group] = id;
  shopRender();
}
function shopLookToggleDecor(id) {
  const draft = shopLookEnsureDraft();
  if (!draft) return;
  if (draft.decor.includes(id)) {
    draft.decor = draft.decor.filter(x => x !== id);
  } else {
    if (!draft.owned.includes(id)) draft.owned.push(id);
    draft.decor.push(id);
  }
  shopRender();
}
function shopLookToggleShowGear(checked) {
  const draft = shopLookEnsureDraft();
  if (!draft) return;
  draft.show_gear = !!checked;
  shopRender();
}
function shopLookSave() {
  const draft = shopLookEnsureDraft();
  if (!draft || shopBusy) return;
  if (shopSave.gameRunning || shopWriteBlocked()) { shopRequestApply(shopExtraSpec({})); return; }
  shopRequestApply(shopExtraSpec({'feats.looks': draft}));
}
function shopRenderLooks() {
  const body = el('shopBody');
  if (!shopSave || !shopSave.ok) { body.innerHTML = '<p class="empty">正在读取工坊数据…</p>'; return; }
  const doc = shopLookDoc();
  if (!doc) { body.innerHTML = '<div class="shopCard"><div class="hint">角色与外观</div><p class="empty">当前工坊目录没有 1.2.0 外观/角色数据。</p></div>'; return; }
  const draft = shopLookEnsureDraft();
  if (!draft) { body.innerHTML = '<p class="empty">正在读取角色与外观…</p>'; return; }
  const rows = shopLookDocRows();
  const disabled = shopBusy || shopWriteBlocked();
  const current = rows.characters.find(x => x.id === draft.character);
  let html = '<div class="shopCard"><div class="hint">角色与外观 · [feats] looks</div>' +
    '<div class="hint">角色解锁/切换、服装、武器皮肤、装饰和「展示当前装备」。这是直接写入外观数据：不扣余烬、不自动完成成就。默认角色默认可选；<b>幽火亡魂</b>原版由高塔排行榜前 5 奖励解锁；<b>支持者角色</b>由 Steam DLC 权益决定，存档编辑不能伪造。</div>' +
    '<div class="shopKv"><span>当前角色</span><b>' + esc(current ? current.name : draft.character) + '</b>' +
    '<span>当前服装</span><b>' + esc((rows.outfits.find(x => x.id === draft.outfit) || {}).name || draft.outfit) + '</b>' +
    '<span>已拥有外观</span><b>' + draft.owned.length + '</b>' +
    '<span>已解锁角色条目</span><b>' + draft.characters.length + '</b></div>' +
    '<div class="shopActions"><button type="button" ' + (disabled ? 'disabled' : '') + ' onclick="shopLookSave()">写入角色与外观</button> <button type="button" onclick="shopLookDiscard()">放弃草稿 / 重新读取</button></div></div>';
  html += '<div class="shopCard"><div class="row"><strong>角色</strong><span class="hint">「使用」会切到该角色；非默认开放角色需要先解锁（会加入 characters 列表）。</span></div><div class="lookGrid">';
  for (const row of rows.characters) {
    const open = !!row.open;
    const unlocked = open || draft.characters.includes(row.id);
    const supporting = row.kind === 'supporter';
    let badge = open ? '默认开放' : (row.label || row.kind || '需解锁');
    if (!open && unlocked) badge = '已解锁';
    if (supporting) badge = '支持者 DLC（不可伪造）';
    html += '<div class="lookItem"><div><b>' + esc(row.name) + '</b> <small>' + esc(row.id) + '</small><div class="lookReq">' + esc(badge) + '</div></div><div class="lookActions">' +
      (draft.character === row.id ? '<span class="pill on">当前</span>' : '<button type="button" class="buildRuneChoiceBtn" ' + (supporting && !unlocked ? 'disabled ' : '') + 'onclick="shopLookUseCharacter(\'' + shopAttr(row.id) + '\')">使用</button>') +
      (!open ? '<label class="metaInline"><input type="checkbox" ' + (unlocked ? 'checked ' : '') + (supporting ? 'disabled ' : '') + 'onchange="shopLookToggleCharacter(\'' + shopAttr(row.id) + '\')"> 已解锁</label>' : '') +
      '</div></div>';
  }
  html += '</div></div>';
  // Outfits
  html += '<div class="shopCard"><div class="row"><strong>服装</strong><span class="hint">先拥有再穿着；选中未拥有的服装时会自动加入已拥有（不扣余烬）。</span></div><div class="lookGrid">';
  for (const item of rows.outfits) {
    const owned = item.free || draft.owned.includes(item.id);
    html += '<div class="lookItem"><div><b>' + esc(item.name) + '</b> <small>' + esc(item.id) + '</small><div class="lookReq">' + esc(shopLookReqLabel(item)) + '</div></div><div class="lookActions">' +
      '<label class="metaInline"><input type="checkbox" ' + (owned ? 'checked ' : '') + (item.free ? 'disabled ' : '') + 'onchange="shopLookToggleOwned(\'' + shopAttr(item.id) + '\')"> 拥有</label>' +
      (draft.outfit === item.id ? '<span class="pill on">穿着中</span>' : '<button type="button" class="buildRuneChoiceBtn" onclick="shopLookWearOutfit(\'' + shopAttr(item.id) + '\')">穿着</button>') +
      '</div></div>';
  }
  html += '</div></div>';
  // Skins
  html += '<div class="shopCard"><div class="row"><strong>武器皮肤</strong><span class="hint">选择后自动拥有；「无」表示使用原版外观。</span></div>';
  for (const group of rows.skinGroups) {
    const groupSkins = rows.skins.filter(item => item.group === group);
    const opts = '<option value="">无（原版）</option>' + groupSkins.map(item => '<option value="' + shopAttr(item.id) + '"' + (draft.skins[group] === item.id ? ' selected' : '') + '>' + esc(item.name) + (draft.owned.includes(item.id) ? '' : '（未拥有，选择后获得）') + '</option>').join('');
    html += '<div class="formRow"><label>' + esc(group) + '</label><select onchange="shopLookSetSkin(\'' + shopAttr(group) + '\',this.value)">' + opts + '</select></div>';
  }
  html += '<div class="lookGrid">';
  for (const item of rows.skins) {
    const owned = draft.owned.includes(item.id);
    html += '<div class="lookItem"><div><b>' + esc(item.name) + '</b> <small>' + esc(item.id) + ' · ' + esc(item.group) + '</small><div class="lookReq">' + esc(shopLookReqLabel(item)) + '</div></div><div class="lookActions"><label class="metaInline"><input type="checkbox" ' + (owned ? 'checked ' : '') + 'onchange="shopLookToggleOwned(\'' + shopAttr(item.id) + '\')"> 拥有</label></div></div>';
  }
  html += '</div></div>';
  // Decor
  html += '<div class="shopCard"><div class="row"><strong>据点装饰</strong><span class="hint">勾选「摆放」会在据点显示；同时自动拥有。可同时摆放多个。</span></div><div class="lookGrid">';
  for (const item of rows.decor) {
    const owned = draft.owned.includes(item.id);
    const active = draft.decor.includes(item.id);
    html += '<div class="lookItem"><div><b>' + esc(item.name) + '</b> <small>' + esc(item.id) + '</small><div class="lookReq">' + esc(shopLookReqLabel(item)) + '</div></div><div class="lookActions">' +
      '<label class="metaInline"><input type="checkbox" ' + (owned ? 'checked ' : '') + ' onchange="shopLookToggleOwned(\'' + shopAttr(item.id) + '\')"> 拥有</label>' +
      '<label class="metaInline"><input type="checkbox" ' + (active ? 'checked ' : '') + ' onchange="shopLookToggleDecor(\'' + shopAttr(item.id) + '\')"> 摆放</label>' +
      '</div></div>';
  }
  html += '</div></div>';
  html += '<div class="shopCard"><label class="metaInline"><input type="checkbox" ' + (draft.show_gear ? 'checked ' : '') + ' onchange="shopLookToggleShowGear(this.checked)"> 展示当前装备（show_gear）</label>' +
    '<div class="shopActions"><button type="button" ' + (disabled ? 'disabled' : '') + ' onclick="shopLookSave()">写入角色与外观</button> <button type="button" onclick="shopLookDiscard()">放弃草稿 / 重新读取</button></div></div>';
  body.innerHTML = html;
}

/* ------------------------------------------------------------------ */
/* 灰烬王座与护符（[throne]、[legacy] hell_cleared、[charms] open）       */
/* ------------------------------------------------------------------ */

const SHOP_CHARMS = [
  ['candle', '倒悬烛台'], ['bounty', '黑榜悬赏'], ['ledger', '绯红账簿'], ['watchdrum', '长夜更鼓'],
  ['sheath', '行刑剑鞘'], ['writ', '暗印借据'], ['aegis', '银鳞护符'], ['pocketwatch', '齿轮怀表'],
  ['anvil', '学徒锤坠'], ['gale', '逐风羽饰'], ['coin', '双面金币'], ['luckycurse', '幸运儿诅咒'],
];

let shopThroneDraft = null;
let shopThroneBaseSha = '';

function shopThroneClone(src) {
  const s = src || {};
  const leg = shopSave && shopSave.legacy ? shopSave.legacy : {};
  return {
    open: Math.max(0, Math.min(5, Number(s.open) || 0)),
    on: !!s.on,
    step: Math.max(1, Math.min(5, Number(s.step) || 1)),
    best_stars: Math.max(-1, Math.min(99, Number.isFinite(Number(s.best_stars)) ? Number(s.best_stars) : -1)),
    best_step: Math.max(0, Math.min(5, Number(s.best_step) || 0)),
    hell_cleared: !!leg.hell_cleared,
    charms: Array.isArray((shopSave && shopSave.charms && shopSave.charms.open) || []) ? shopSave.charms.open.slice() : [],
  };
}
function shopThroneEnsureDraft() {
  if (!shopSave || !shopSave.ok) return null;
  if (!shopThroneDraft || shopThroneBaseSha !== shopSave.sha256) {
    shopThroneDraft = shopThroneClone(shopSave.throne || {});
    shopThroneBaseSha = shopSave.sha256;
  }
  return shopThroneDraft;
}
function shopThroneTop(draft) {
  return Math.max(Number(draft.open) || 0, draft.hell_cleared ? 1 : 0);
}
function shopThroneDiscard() {
  shopThroneDraft = null;
  shopThroneBaseSha = '';
  shopSetNotice('已放弃未写入的灰烬王座/护符改动。');
  shopRender();
}
function shopThroneSet(field, value) {
  const draft = shopThroneEnsureDraft();
  if (!draft) return;
  const limits = {open: [0, 5], step: [1, 5], best_stars: [-1, 99], best_step: [0, 5]};
  if (!limits[field]) return;
  const raw = Number(value);
  if (!Number.isFinite(raw)) return;
  draft[field] = Math.max(limits[field][0], Math.min(limits[field][1], Math.round(raw)));
  if (field === 'open' && draft.on && draft.step > shopThroneTop(draft)) {
    draft.on = false;
    shopSetNotice('已开放阶数低于当前出战阶数，已同时关闭王座出战开关。');
  }
  shopRender();
}
function shopThroneSetHell(checked) {
  const draft = shopThroneEnsureDraft();
  if (!draft) return;
  draft.hell_cleared = !!checked;
  if (!checked && draft.open === 0 && draft.on) {
    draft.on = false;
    shopSetNotice('关闭地狱通关后，王座尚未开放，已同时关闭出战开关。');
  }
  shopRender();
}
function shopThroneSetOn(checked) {
  const draft = shopThroneEnsureDraft();
  if (!draft) return;
  if (checked) {
    draft.open = Math.max(draft.open, draft.step, draft.hell_cleared ? 1 : 0);
    draft.on = true;
  } else {
    draft.on = false;
  }
  shopRender();
}
function shopThroneToggleCharm(id) {
  const draft = shopThroneEnsureDraft();
  if (!draft) return;
  if (draft.charms.includes(id)) draft.charms = draft.charms.filter(x => x !== id);
  else draft.charms.push(id);
  shopRender();
}
function shopThroneSave() {
  const draft = shopThroneEnsureDraft();
  if (!draft || shopBusy) return;
  if (shopSave.gameRunning || shopWriteBlocked()) { shopRequestApply(shopExtraSpec({})); return; }
  const extra = {};
  const tier = Number(shopSave.legacy && shopSave.legacy.tier_pick);
  if (draft.on && tier !== 3) extra.set = {'legacy.tier_pick': 3};
  shopRequestApply(shopExtraSpec({
    'throne.open': draft.open,
    'throne.on': draft.on,
    'throne.step': draft.step,
    'throne.best_stars': draft.best_stars,
    'throne.best_step': draft.best_step,
    'legacy.hell_cleared': draft.hell_cleared,
    'charms.open': draft.charms,
  }, extra));
}
function shopRenderThrone() {
  const body = el('shopBody');
  if (!shopSave || !shopSave.ok) { body.innerHTML = '<p class="empty">正在读取工坊数据…</p>'; return; }
  const draft = shopThroneEnsureDraft();
  if (!draft) { body.innerHTML = '<p class="empty">正在读取灰烬王座…</p>'; return; }
  const top = shopThroneTop(draft);
  const tier = Number(shopSave.legacy && shopSave.legacy.tier_pick);
  const disabled = shopBusy || shopWriteBlocked();
  const trophy = shopSave.throne && shopSave.throne.trophy;
  const trophyText = trophy && typeof trophy === 'object' && Object.keys(trophy).length ? JSON.stringify(trophy) : '（空）';
  let html = '<div class="shopCard"><div class="hint">灰烬王座 · Ashen Throne</div>' +
    '<div class="hint">1.2.0 正常流程：<code>throne_top = max(open, 1 if hell_cleared else 0)</code>，最多 5 阶；开启出战（<code>on=true</code>）时游戏会要求当前难度为地狱，并把当前阶限制在已开放范围内。这里保存 <code>on=true</code> 时会像游戏内一样同时把当前难度设为地狱（需要已开放地狱）。</div>' +
    '<div class="shopKv"><span>当前王座开放</span><b>' + top + ' / 5 阶</b><span>当前难度</span><b>' + (tier === 3 ? '地狱' : '非地狱（tier_pick=' + esc(tier) + '）') + '</b>' +
    '<span>出战</span><b>' + (draft.on ? '开启（第 ' + draft.step + ' 阶）' : '关闭') + '</b><span>最高通关</span><b>第 ' + draft.best_step + ' 阶 · ' + draft.best_stars + ' 星</b></div>' +
    '<div class="metaGrid">' +
    '<label class="metaField">已开放阶数（0-5）<select onchange="shopThroneSet(\'open\',this.value)">' + [0,1,2,3,4,5].map(n => '<option value="' + n + '"' + (draft.open === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>' +
    '<label class="metaField">当前出战阶（1-5）<select onchange="shopThroneSet(\'step\',this.value)">' + [1,2,3,4,5].map(n => '<option value="' + n + '"' + (draft.step === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>' +
    '<label class="metaField">最高通关阶（0-5）<select onchange="shopThroneSet(\'best_step\',this.value)">' + [0,1,2,3,4,5].map(n => '<option value="' + n + '"' + (draft.best_step === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>' +
    '<label class="metaField">最高星数（-1 未通关）<input type="number" min="-1" max="99" step="1" value="' + draft.best_stars + '" onchange="shopThroneSet(\'best_stars\',this.value)"></label>' +
    '</div>' +
    '<div class="shopActions">' +
    '<label class="metaInline"><input type="checkbox" ' + (draft.hell_cleared ? 'checked ' : '') + 'onchange="shopThroneSetHell(this.checked)"> 已通关地狱（hell_cleared；关闭可能使王座未开放）</label>' +
    '<label class="metaInline"><input type="checkbox" ' + (draft.on ? 'checked ' : '') + 'onchange="shopThroneSetOn(this.checked)"> 王座出战（on；自动补齐已开放阶数并把难度设为地狱）</label>' +
    '</div>' +
    '<div class="hint">trophy（只读保留）：<code>' + esc(trophyText) + '</code></div>' +
    '<div class="shopActions"><button type="button" ' + (disabled ? 'disabled' : '') + ' onclick="shopThroneSave()">写入灰烬王座</button> <button type="button" onclick="shopThroneDiscard()">放弃草稿 / 重新读取</button></div></div>';
  html += '<div class="shopCard"><div class="row"><strong>护符发现（[charms] open）</strong><span class="hint">仅用于记录/同步已发现护符；1.2.0 所有护符 unlock=0，这个列表目前不改变战斗效果。</span></div><div class="lookGrid">';
  for (const [id, name] of SHOP_CHARMS) {
    html += '<div class="lookItem"><div><b>' + esc(name) + '</b> <small>' + esc(id) + '</small></div><label class="metaInline"><input type="checkbox" ' + (draft.charms.includes(id) ? 'checked ' : '') + 'onchange="shopThroneToggleCharm(\'' + shopAttr(id) + '\')"> 已发现</label></div>';
  }
  html += '</div><div class="shopActions"><button type="button" ' + (disabled ? 'disabled' : '') + ' onclick="shopThroneSave()">写入灰烬王座 / 护符</button> <button type="button" onclick="shopThroneDiscard()">放弃草稿 / 重新读取</button></div></div>';
  body.innerHTML = html;
}
