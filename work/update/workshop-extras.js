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

function shopTalentDoc() {
  return shopCatalog && shopCatalog.talents ? shopCatalog.talents : null;
}
function shopTalentNodes() {
  const doc = shopTalentDoc();
  return doc && Array.isArray(doc.nodes) ? doc.nodes : [];
}
function shopTalentMaxRank(node) {
  const nodeMax = Number(node && node.maxLevel);
  if (Number.isFinite(nodeMax) && nodeMax > 0) return nodeMax;
  const catalogMax = Number(shopTalentConstants().ENDLESS_MAX);
  if (Number.isFinite(catalogMax) && catalogMax > 0) return catalogMax;
  return 40;
}
function shopTalentUnlockAllCost() {
  return shopTalentNodes().reduce((sum, node) => {
    if (!node || node.kind === 'origin') return sum;
    return sum + (node.kind === 'endless' ? shopTalentEndlessTotal(1, node) : Number(node.price || 0));
  }, 0);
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
function shopTalentPlanCount() {
  const count = Number(shopTalentConstants().PLANS);
  return Number.isInteger(count) && count > 0 ? count : 3;
}
function shopTalentKeysLimit() {
  const limit = Number(shopTalentConstants().KEYS_LIT);
  return Number.isInteger(limit) && limit >= 0 ? limit : 2;
}
function shopTalentPointsTotal() {
  const best = shopTalentBestFloor();
  const constants = shopTalentConstants();
  const cap = constants.POINT_CAP && typeof constants.POINT_CAP === 'object' ? constants.POINT_CAP : {};
  const base = Number.isFinite(Number(constants.BASE_POINTS)) ? Number(constants.BASE_POINTS) : 3;
  const first = Number(cap.first) > 0 ? Number(cap.first) : 100;
  const firstDiv = Number(cap.firstDiv) > 0 ? Number(cap.firstDiv) : 2;
  const laterDiv = Number(cap.laterDiv) > 0 ? Number(cap.laterDiv) : 10;
  return base + Math.floor(Math.min(best, first) / firstDiv) + Math.floor(Math.max(0, best - first) / laterDiv);
}
function shopTalentCloneState(raw) {
  const src = raw || {};
  const planCount = shopTalentPlanCount();
  const state = {
    owned: Object.assign({}, src.owned || {}),
    plan: Math.max(0, Math.min(planCount - 1, Number(src.plan) || 0)),
    plans: Array.from({length: planCount}, (_, index) => Array.isArray(src.plans && src.plans[index]) ? src.plans[index].slice() : []),
    repeat: Object.assign({}, src.repeat || {}),
  };
  // Newer saves (2026-12-21) carry a talent price-version marker.  Keep it
  // opaque and round-trip it on every talent edit.  Missing on 1.2.1 saves.
  if (src.price_v !== undefined) state.price_v = src.price_v;
  return state;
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
  if (node.kind === 'endless') return Number(node.price || shopTalentConstants().ENDLESS_PRICE || 2000);
  return Number(node.price || 0);
}
function shopTalentEndlessTotal(rank, node) {
  const totals = Array.isArray(node && node.endlessOwnedTotals) ? node.endlessOwnedTotals : [];
  if (rank >= 1 && rank <= totals.length) return Number(totals[rank - 1]);
  const constants = shopTalentConstants();
  const step = Number(constants.ENDLESS_STEP) > 0 ? Number(constants.ENDLESS_STEP) : 1.15;
  let total = 0;
  let price = Number((node && node.price) || constants.ENDLESS_PRICE || 2000);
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
  const constants = shopTalentConstants();
  const rules = constants.POINT_RULES && typeof constants.POINT_RULES === 'object' ? constants.POINT_RULES : {};
  if (node.kind === 'origin') return Number.isFinite(Number(rules.origin)) ? Number(rules.origin) : 0;
  if (node.kind === 'key') return Number.isFinite(Number(rules.key)) ? Number(rules.key) : 3;
  if (node.kind === 'endless') {
    const min = Number.isFinite(Number(rules.endlessMin)) ? Number(rules.endlessMin) : 1;
    const step = Number(rules.endlessStep) > 0 ? Number(rules.endlessStep) : (Number(constants.ENDLESS_POINTS_PER_RANK) > 0 ? Number(constants.ENDLESS_POINTS_PER_RANK) : 5);
    return Math.max(min, Math.ceil(Number(rank || 1) / step));
  }
  return Number.isFinite(Number(rules.other)) ? Number(rules.other) : 1;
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
function shopTalentNodeName(id, map) {
  const node = map && map[id] ? map[id] : shopTalentNodeMap()[id];
  if (!node) return String(id);
  const name = node.name || node.label || node.id || String(id);
  const sid = String(id);
  const dot = sid.indexOf('.');
  // Several small nodes share a display name (e.g. 弹幕 s1..s8).  Keep the
  // relationship chain unambiguous by appending the id suffix (s7, A, staff.A).
  return dot >= 0 && dot < sid.length - 1 ? name + ' ' + sid.slice(dot + 1) : name;
}
function shopTalentNameList(ids, map, limit, sep) {
  const names = (ids || []).map(id => shopTalentNodeName(id, map));
  const max = limit || names.length;
  if (names.length <= max) return names.join(sep || '、');
  return names.slice(0, Math.max(1, max)).join(sep || '、') + '…（共 ' + names.length + ' 个）';
}
function shopTalentDropSet(state, id) {
  const plan = state.plans[state.plan] || [];
  if (!plan.includes(id)) return [];
  const kept = shopTalentJoined(plan.filter(x => x !== id), shopTalentNodeMap());
  return plan.filter(x => !kept.has(x));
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
  draft.plan = Math.max(0, Math.min(shopTalentPlanCount() - 1, index));
  shopTalentRender();
}
function shopTalentSearchInput(node) {
  shopTalentSearch = node.value || '';
  const pos = node.selectionStart;
  shopTalentRender();
  const again = el('shopTalentSearch');
  if (again) { again.focus(); again.setSelectionRange(pos, pos); }
}
function shopTalentBranchChange(value) {
  shopTalentBranch = value || '';
  shopTalentRender();
}
function shopTalentDiscard() {
  shopTalentDraft = null;
  shopTalentBaseSha = '';
  shopSetNotice('已放弃未写入的刻纹盘改动。');
  shopTalentRender();
}
function shopTalentNoticeKeep(text) {
  shopSetNotice(text || '');
  shopTalentRender();
}
function shopTalentRender() {
  const body = el('shopBody');
  const list = el('shopTalentList');
  const bodyTop = body ? body.scrollTop : 0;
  const listTop = list ? list.scrollTop : 0;
  shopRender();
  const restore = () => {
    if (body) body.scrollTop = bodyTop;
    const again = el('shopTalentList');
    if (again) again.scrollTop = listTop;
  };
  restore();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(restore);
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
  if (stats.keys > shopTalentKeysLimit()) { shopTalentNoticeKeep('每个方案最多点亮 ' + shopTalentKeysLimit() + ' 个誓约（标注「誓约」的节点）。'); return; }
  if (stats.used > shopTalentPointsTotal()) {
    shopTalentNoticeKeep('点亮后需要 ' + stats.used + ' 点，超过当前上限 ' + shopTalentPointsTotal() + ' 点（最高层 ' + shopTalentBestFloor() + '）。');
    return;
  }
  shopTalentDraft = next;
  const autoNames = shopTalentNameList(path, map, 8, ' → ');
  shopSetNotice('已点亮「' + (node.name || id) + '」：共点亮 ' + path.length + ' 个节点' + (path.length > 1 ? '（自动补齐：' + autoNames + '）' : '') + '；本方案 ' + stats.used + '/' + shopTalentPointsTotal() + ' 点。');
  shopTalentRender();
}
function shopTalentLevel(id) {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  const map = shopTalentNodeMap();
  const node = map[id];
  if (!node || node.kind !== 'endless' || !(draft.plans[draft.plan] || []).includes(id)) return;
  const rank = shopTalentRank(draft, id, node);
  const maxRank = shopTalentMaxRank(node);
  if (rank >= maxRank) {
    shopTalentNoticeKeep('界面最多调整到 ' + maxRank + ' 级（游戏上限）。');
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
  shopTalentRender();
}
function shopTalentLower(id) {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  const map = shopTalentNodeMap();
  const node = map[id];
  if (!node || node.kind !== 'endless' || !(draft.plans[draft.plan] || []).includes(id)) return;
  const rank = shopTalentRank(draft, id, node);
  if (rank <= 1) {
    shopTalentNoticeKeep('无尽节点最低 1 级，不能再降。');
    return;
  }
  const nextRank = rank - 1;
  const next = shopTalentCloneState(draft);
  next.repeat[id] = nextRank;
  next.owned[id] = shopTalentEndlessTotal(nextRank, node);
  const stats = shopTalentPlanStats(next, next.plan);
  shopTalentDraft = next;
  const paidDelta = Number(next.owned[id] || 0) - Number(draft.owned[id] || 0);
  shopSetNotice('已把「' + (node.name || id) + '」降到 ' + nextRank + ' 级；已付碎片同步调整（' + (paidDelta < 0 ? '减少 ' + Math.abs(paidDelta) : '增加 ' + paidDelta) + '，勾选结算时按差额在角色碎片上退回/扣除）；本方案 ' + stats.used + '/' + shopTalentPointsTotal() + ' 点。');
  shopTalentRender();
}
function shopTalentDrop(id) {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  const map = shopTalentNodeMap();
  const plan = draft.plans[draft.plan] || [];
  if (!plan.includes(id)) return;
  const gone = shopTalentDropSet(draft, id);
  const kept = shopTalentJoined(plan.filter(x => x !== id), map);
  draft.plans[draft.plan] = plan.filter(x => kept.has(x));
  const goneNames = shopTalentNameList(gone, map, 8, '、');
  shopSetNotice('已熄灭 ' + gone.length + ' 个节点' + (gone.length > 1 ? '（连带断连：' + goneNames + '）' : '') + '；已付碎片不返还，其他方案不变。');
  shopTalentRender();
}
function shopTalentClearPlan() {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  draft.plans[draft.plan] = [];
  shopSetNotice('已清空当前方案；已解锁节点仍保留，可以重新点亮。');
  shopTalentRender();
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
  shopTalentRender();
}
function shopTalentPayChange(checked) {
  shopTalentPay = !!checked;
  shopTalentRender();
}
function shopTalentSave() {
  const draft = shopTalentEnsureDraft();
  if (!draft) return;
  if (shopBusy) return;
  const map = shopTalentNodeMap();
  const oldPaid = shopTalentPaid(shopSave.spire.talents || {});
  const newPaid = shopTalentPaid(draft);
  const extra = {};
  if (shopTalentPay) {
    const delta = newPaid - oldPaid;
    if (delta > 0 && Number(shopSave.spire.shards || 0) < delta) {
      shopSetNotice('按正常购买需要 ' + delta + ' 碎片，当前只有 ' + shopSave.spire.shards + '；请关闭“扣除碎片”或先改碎片。');
      shopTalentRender();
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
    const maxRank = node.kind === 'endless' ? shopTalentMaxRank(node) : 0;
    const atMax = node.kind === 'endless' && rank >= maxRank;
    const gateOk = Number(node.gate || 0) <= best;
    const status = lit ? '已点亮' : owned ? '已解锁' : gateOk ? '未解锁' : '需 ' + node.gate + ' 层';
    const autoPath = !lit && gateOk ? shopTalentPath(draft, node.id) : null;
    const dropSet = lit ? shopTalentDropSet(draft, node.id) : [];
    let relation = '';
    if (lit) {
      const extra = dropSet.filter(x => x !== node.id);
      relation = '<div class="talentRel"><span class="relTag warn">熄灭</span><span class="relChain">' +
        (extra.length
          ? '会连带熄灭 ' + extra.length + ' 个后续节点：' + esc(shopTalentNameList(extra, map, 8, '、'))
          : '只移除本节点，不影响其他已点亮节点') + '</span></div>';
    } else if (!gateOk) {
      relation = '<div class="talentRel"><span class="relTag">点亮</span><span class="relChain">需高塔最高层 ≥ ' + esc(node.gate) + ' 才解锁（当前 ' + best + ' 层）</span></div>';
    } else if (autoPath && autoPath.length > 1) {
      relation = '<div class="talentRel"><span class="relTag">点亮</span><span class="relChain">将自动点亮 ' + autoPath.length + ' 个节点：' + esc(shopTalentNameList(autoPath, map, 6, ' → ')) + '</span></div>';
    } else if (autoPath) {
      relation = '<div class="talentRel"><span class="relTag">点亮</span><span class="relChain">只新增本节点，无额外前置</span></div>';
    } else {
      relation = '<div class="talentRel"><span class="relTag">点亮</span><span class="relChain">当前没有可达路径：需先补前置，或被誓约 / 无尽节点阻断</span></div>';
    }
    let button;
    if (lit) {
      if (node.kind === 'endless') {
        button = '<span class="talentLevelBtns">' +
          '<button type="button" class="buildRuneChoiceBtn" ' + (rank <= 1 ? 'disabled' : '') + ' onclick="shopTalentLower(\'' + shopAttr(node.id) + '\')">降 1 级</button>' +
          '<button type="button" class="buildRuneChoiceBtn" ' + (atMax ? 'disabled' : '') + ' onclick="shopTalentLevel(\'' + shopAttr(node.id) + '\')">' + (atMax ? '已满级' : '升 1 级') + '</button>' +
          '<button type="button" class="buildRuneChoiceBtn talentDropBtn" onclick="shopTalentDrop(\'' + shopAttr(node.id) + '\')">熄灭</button>' +
          '</span>';
      } else {
        button = '<button type="button" class="buildRuneChoiceBtn talentDropBtn" onclick="shopTalentDrop(\'' + shopAttr(node.id) + '\')">熄灭</button>';
      }
    } else {
      button = '<button type="button" class="buildRuneChoiceBtn" ' + (gateOk ? '' : 'disabled ') + 'onclick="shopTalentLight(\'' + shopAttr(node.id) + '\')">' + (owned ? '重新点亮' : '点亮') + '</button>';
    }
    const tipLines = [
      node.name + '（' + node.id + '）',
      '分支：' + (branchNames[node.branch] || node.branch || '通用'),
      '类型：' + shopTalentKindLabel(node),
      node.gate ? '解锁条件：高塔最高层 ≥ ' + node.gate + '（不是等级上限）' : '',
      node.kind === 'endless' ? '等级上限：' + maxRank + ' 级（当前 ' + rank + ' 级）' : '',
      '价格：' + (node.kind === 'endless' ? shopTalentPrice(node) + '（首级）' : node.price) + ' 碎片 · 点数：' + shopTalentPoints(node, rank) + (node.kind === 'endless' ? '（每 5 级 1 点，至少 1）' : ''),
      '效果：' + (shopTalentEffectText(node, rank) || '无'),
      node.who ? '适用：' + node.who : '',
      '直接相邻：' + ((node.links || []).length ? shopTalentNameList(node.links, map, 99, '、') : '无'),
      lit
        ? (dropSet.length > 1 ? '熄灭会连带移除：' + shopTalentNameList(dropSet, map, 99, '、') : '熄灭只移除本节点')
        : (gateOk
            ? (autoPath && autoPath.length ? '点亮会自动补齐：' + shopTalentNameList(autoPath, map, 99, ' → ') : '点亮：当前没有可达路径')
            : '点亮：需先达到高塔最高层 ≥ ' + node.gate)
    ];
    const tip = tipLines.filter(Boolean).join('\n');
    rows.push('<div class="talentRow' + (lit ? ' lit' : '') + '" data-tip-title="' + shopAttr(node.name || node.id) + '" data-tip="' + shopAttr(tip) + '">' +
      '<div class="talentInfo"><div><b>' + esc(node.name || node.label || node.id) + '</b> <small>' + esc(node.id) + ' · ' + esc(branchNames[node.branch] || node.branch || '通用') + ' · ' + esc(shopTalentKindLabel(node)) + (node.gate ? ' · 解锁需最高层 ' + node.gate : '') + '</small></div>' +
      '<div class="talentEffect">' + esc(shopTalentEffectText(node, rank) || '无效果文本') + '</div>' + relation + '</div>' +
      '<div class="talentAction"><span class="pill' + (lit ? ' on' : '') + '">' + esc(status) + (node.kind === 'endless' && (lit || owned) ? ' Lv.' + rank : '') + '</span> ' + button + '</div></div>');
  }
  return rows.join('') || '<p class="empty">没有匹配的刻纹盘节点。</p>';
}
function shopRenderTalents() {
  const body = el('shopBody');
  if (!shopCatalog || !shopSave || !shopSave.ok) { body.innerHTML = '<p class="empty">正在读取工坊数据…</p>'; return; }
  if (!shopTalentDoc()) { body.innerHTML = '<div class="shopCard"><div class="hint">刻纹盘</div><p class="empty">当前工坊目录没有 ' + esc((shopCatalog && shopCatalog.version) || '1.3.0') + ' 刻纹盘节点数据。</p></div>'; return; }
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
  const planButtons = Array.from({length: shopTalentPlanCount()}, (_, i) => {
    const s = shopTalentPlanStats(draft, i);
    return '<button type="button" class="buildStrategy' + (draft.plan === i ? ' on' : '') + '" onclick="shopTalentChangePlan(' + i + ')">方案 ' + (i + 1) + ' · ' + s.used + '/' + total + ' 点</button>';
  }).join(' ');
  const writeDisabled = shopBusy || shopWriteBlocked();
  let html = '<div class="shopCard"><div class="hint">刻纹盘 · 蚀刻板（' + esc((shopCatalog && shopCatalog.version) || '1.3.0') + '）</div>' +
    '<div class="hint">这里只改 <code>[spire] talents</code> 的 owned / plan / plans / repeat 四键；点数、誓约和属性由游戏读取后重新计算。草稿需要点击「写入刻纹盘」才会保存。刻纹盘在游戏内战斗中途会锁定，请先结束当前爬塔再写入。</div>' +
    '<div class="shopKv"><span>当前方案</span><b>方案 ' + (draft.plan + 1) + '</b>' +
    '<span>刻纹点</span><b>' + used + ' / ' + total + '</b>' +
    '<span>誓约</span><b>' + keys + ' / ' + shopTalentKeysLimit() + '</b>' +
    '<span>已解锁节点</span><b>' + Object.keys(draft.owned).length + ' / ' + Math.max(0, shopTalentNodes().length - 1) + '</b>' +
    '<span>已付 / 累计获得碎片</span><b>' + paid + ' / ' + earned + '</b>' +
    '<span>高塔最高层</span><b>' + shopTalentBestFloor() + '</b></div>' +
    '<div class="buildStrategyRow">' + planButtons + '</div>' +
    '<div class="shopActions"><button type="button" ' + (writeDisabled ? 'disabled' : '') + ' data-tip-title="写入刻纹盘" data-tip="' + shopAttr('把当前草稿完整写入 [spire] talents；写入前自动备份，失败会回报错误并保留草稿。写入前请退出游戏。') + '" onclick="shopTalentSave()">写入刻纹盘</button> ' +
    '<button type="button" onclick="shopTalentDiscard()">放弃草稿 / 重新读取</button> ' +
    '<button type="button" data-tip-title="解锁全部节点" data-tip="' + shopAttr('把 ' + Math.max(0, shopTalentNodes().length - 1) + ' 个可购买节点加入 owned（无尽节点记为 1 级），不修改三个方案，也不自动扣碎片。按正常价格合计 ' + shopTalentUnlockAllCost().toLocaleString('en-US') + ' 已付碎片。') + '" onclick="shopTalentUnlockAll()">解锁全部节点（不动方案）</button> ' +
    '<button type="button" onclick="shopTalentClearPlan()">清空当前方案</button></div>' +
    '<label class="hint"><input type="checkbox" ' + (shopTalentPay ? 'checked' : '') + ' onchange="shopTalentPayChange(this.checked)"> 写入时按草稿与存档的 owned 差额结算角色碎片（新增扣费；降级按差额退回；不勾选则只改档，不扣不退）</label>' +
    (suspicious ? '<div class="buildCapWarn"><div class="hint">提示：当前草稿的已付碎片或点数超过上限，游戏会在下一次可计榜对局把它标记为异常（不影响普通爬塔，但可能影响排行榜）。</div></div>' : '') +
    '</div>';
  html += '<div class="shopCard"><div class="row"><strong>节点（' + Math.max(0, shopTalentNodes().length - 1) + '）</strong><span class="hint">每行标出了「点亮会自动补齐哪些节点 / 熄灭会连带移除哪些节点」；连通规则同游戏：从 origin 沿 links 连通，誓约 / 无尽节点不能被路径穿越。降级会同步把 owned 调回对应等级累计价；熄灭只改当前方案，不解锁、不退款。</span></div>' +
    '<div class="shopToolbar"><input id="shopTalentSearch" type="search" value="' + shopAttr(shopTalentSearch) + '" oninput="shopTalentSearchInput(this)" placeholder="搜索节点名 / ID / 效果 / 适用对象"><select id="shopTalentBranch" onchange="shopTalentBranchChange(this.value)">' + branchOptions + '</select></div>' +
    '<div class="talentList" id="shopTalentList">' + shopTalentNodeListHtml(draft, map, litSet) + '</div></div>';
  body.innerHTML = html;
}

/* ------------------------------------------------------------------ */
/* Banethralls (魔仆 / [spire] thralls + thrall_runes + counters)       */
/* 1.2.x: team/runes workspaces, boss thralls, rune-instance wizard.    */
/* Drafts stay local; shopThrallSave() submits the same [spire] spec.   */
/* ------------------------------------------------------------------ */

let shopThrallDraft = null;
let shopThrallBaseSha = '';
let shopThrallView = 'team';            // 'team' | 'runes'
let shopThrallSelected = 0;             // selected thrall uid (team view)
let shopThrallRuneQuery = '';
let shopThrallRuneGroup = '';           // '' = all groups
let shopThrallRuneQuality = '';         // '' = all grades; else '0' | '1' | '2'
let shopThrallRuneCollapsed = {};       // group -> true when collapsed
let shopThrallNewOpen = false;          // rune creation modal
let shopThrallNewSocket = null;         // {uid, index} when creating from a socket
let shopThrallFormRune = '';            // new-rune wizard: selected rune id
let shopThrallFormRuneGrade = 0;        // new-rune wizard: selected grade
let shopThrallFormKind = '';            // new-thrall form: selected kind id
let shopThrallFormGrade = 0;            // new-thrall form: selected grade index
let shopThrallFormTemper = '';          // new-thrall form: selected temper id

const SHOP_THRALL_GROUP_LABELS = {attack: '攻击', guard: '守护', help: '辅助', team: '团队', coop: '协作', legend: '传说'};
const SHOP_THRALL_GROUP_ORDER = ['attack', 'guard', 'help', 'team', 'coop', 'legend'];

function shopThrallDoc() {
  return shopCatalog && shopCatalog.thralls ? shopCatalog.thralls : null;
}
function shopThrallClone(value) {
  return JSON.parse(JSON.stringify(value));
}
function shopThrallUid(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}
function shopThrallFindThrall(draft, uid) {
  if (!draft || !Array.isArray(draft.thralls)) return null;
  const key = shopThrallUid(uid);
  return draft.thralls.find(t => shopThrallUid(t.uid) === key) || null;
}
function shopThrallFindRune(draft, uid) {
  if (!draft || !Array.isArray(draft.runes)) return null;
  const key = shopThrallUid(uid);
  return draft.runes.find(r => shopThrallUid(r.uid) === key) || null;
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
    shopThrallSelected = 0;
    shopThrallNewOpen = false;
    shopThrallNewSocket = null;
  }
  return shopThrallDraft;
}
function shopThrallBossInfo() {
  const doc = shopThrallDoc() || {};
  const rules = doc.rules || {};
  const rawGrade = Number(rules.bossGrade);
  const rawEvery = Number(rules.bossEverySeconds);
  const rawShare = Number(rules.bossShare);
  return {
    grade: Number.isFinite(rawGrade) ? Math.max(0, Math.min(4, Math.round(rawGrade))) : 3,
    every: Number.isFinite(rawEvery) && rawEvery > 0 ? rawEvery : 10,
    share: Number.isFinite(rawShare) && rawShare > 0 ? rawShare : 0.1,
  };
}
function shopThrallOwnEverySeconds() {
  const doc = shopThrallDoc() || {};
  const raw = Number((doc.rules || {}).ownEverySeconds);
  return Number.isFinite(raw) && raw > 0 ? raw : 9;
}
function shopThrallFormatSeconds(value) {
  const n = Number(value);
  return Number.isFinite(n) ? String(Number(n.toFixed(2))) : '10';
}
function shopThrallNum(value) {
  const n = Number(value);
  return Number.isFinite(n) ? String(Number(n.toFixed(2))) : '0';
}
function shopThrallPercent(value) {
  const n = Number(value);
  return Number.isFinite(n) ? String(Math.round(n * 1000) / 10) + '%' : '10%';
}
function shopThrallBossKinds() {
  const doc = shopThrallDoc() || {};
  const out = {};
  const byId = {};
  for (const kind of (Array.isArray(doc.bossKinds) ? doc.bossKinds : [])) if (kind && kind.id) byId[kind.id] = kind;
  for (const kind of (Array.isArray(doc.kinds) ? doc.kinds : [])) if (kind && kind.id && kind.boss && !byId[kind.id]) byId[kind.id] = kind;
  const order = Array.isArray(doc.bossOrder) && doc.bossOrder.length ? doc.bossOrder : Object.keys(byId);
  for (const id of order) if (byId[id]) out[id] = byId[id];
  for (const id of Object.keys(byId)) if (!out[id]) out[id] = byId[id];
  return out;
}
function shopThrallBossKindList() {
  return Object.values(shopThrallBossKinds());
}
function shopThrallNormalKindList() {
  const doc = shopThrallDoc() || {};
  const bosses = shopThrallBossKinds();
  return (Array.isArray(doc.kinds) ? doc.kinds : []).filter(kind => kind && kind.id && !kind.boss && !bosses[kind.id]);
}
function shopThrallKinds() {
  const doc = shopThrallDoc() || {};
  const out = {};
  for (const kind of (Array.isArray(doc.kinds) ? doc.kinds : [])) if (kind && kind.id) out[kind.id] = kind;
  for (const [id, kind] of Object.entries(shopThrallBossKinds())) if (!out[id]) out[id] = kind;
  return out;
}
function shopThrallIsBossKind(kindId) {
  const id = String(kindId === undefined || kindId === null ? '' : kindId);
  return !!id && Object.prototype.hasOwnProperty.call(shopThrallBossKinds(), id);
}
function shopThrallIsBoss(thrall) {
  return !!thrall && shopThrallIsBossKind(thrall.kind);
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
function shopThrallRuneList() {
  const doc = shopThrallDoc() || {};
  return Array.isArray(doc.runes) ? doc.runes : [];
}
function shopThrallRuneGradeName(grade) {
  const names = (shopThrallDoc() && shopThrallDoc().runeGradeNames) || ['普通', '稀有', '传说'];
  return names[grade] || String(grade);
}
function shopThrallRuneGroupOrder() {
  const doc = shopThrallDoc() || {};
  const list = Array.isArray(doc.runeGroups) && doc.runeGroups.length ? doc.runeGroups.slice() : SHOP_THRALL_GROUP_ORDER.slice();
  for (const rune of shopThrallRuneList()) if (rune && rune.group && !list.includes(rune.group)) list.push(rune.group);
  return list;
}
function shopThrallRuneGroupName(group) {
  return SHOP_THRALL_GROUP_LABELS[group] || group || '其他';
}
function shopThrallNickname(thrall) {
  if (!thrall) return '';
  const grade = shopThrallGrades()[thrall.grade] || {};
  const kind = shopThrallKinds()[thrall.kind] || {};
  const kindName = kind.name || (thrall.kind === undefined || thrall.kind === null || thrall.kind === '' ? '未知魔仆' : thrall.kind);
  return (grade.name || '未知阶位') + ' · ' + kindName;
}
function shopThrallClampStat(grade, key, value) {
  const range = (grade && grade[key]) || [0, 0];
  const lo = Number(range[0]) || 0;
  const hi = Number(range[1]) || 0;
  const snap = key === 'atk' ? 0.1 : 0.01;
  const raw = Number(value);
  const n = Number.isFinite(raw) ? raw : lo;
  const clamped = Math.max(lo, Math.min(hi, n));
  return Number((Math.round(clamped / snap) * snap).toFixed(key === 'atk' ? 1 : 2));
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
    if (socket && !draft.runes.some(r => shopThrallUid(r.uid) === shopThrallUid(socket))) {
      const index = thrall.sockets.indexOf(socket);
      thrall.sockets[index] = 0;
    }
  }
}
/* Boss thralls are a hard floor: raise a hand-edited low-grade boss to the
 * catalog bossGrade and bring its stats inside the new grade's legal range. */
function shopThrallApplyBossGrade(draft, thrall) {
  if (!shopThrallIsBoss(thrall)) return false;
  const boss = shopThrallBossInfo();
  const current = Number(thrall.grade);
  if (Number.isFinite(current) && current >= boss.grade) return false;
  thrall.grade = boss.grade;
  const grade = shopThrallGradeFor(draft, thrall);
  thrall.atk = shopThrallClampStat(grade, 'atk', thrall.atk);
  thrall.speed = shopThrallClampStat(grade, 'speed', thrall.speed);
  thrall.growth = shopThrallClampStat(grade, 'growth', thrall.growth);
  shopThrallCleanSockets(draft, thrall);
  return true;
}
function shopThrallNormalize(draft) {
  if (!draft) return;
  for (const rune of draft.runes) {
    if (rune.grade !== 2 && (shopThrallRuneIndex()[rune.id] || {}).legendOnly) rune.grade = 2;
    if (!shopThrallRuneIndex()[rune.id]) rune.grade = 0;
  }
  const seen = new Set();
  for (const thrall of draft.thralls) {
    shopThrallApplyBossGrade(draft, thrall);
    shopThrallCleanSockets(draft, thrall);
    for (let i = 0; i < thrall.sockets.length; i++) {
      const uid = thrall.sockets[i];
      const key = shopThrallUid(uid);
      if (uid && seen.has(key)) thrall.sockets[i] = 0;
      if (uid) seen.add(key);
    }
  }
  if (draft.thralls.length && !draft.thralls.some(t => shopThrallUid(t.uid) === shopThrallUid(draft.active))) draft.active = shopThrallUid(draft.thralls[0].uid);
  if (!draft.thralls.length) draft.active = 0;
  let maxUid = 0;
  for (const item of [...draft.thralls, ...draft.runes]) maxUid = Math.max(maxUid, Number(item.uid) || 0);
  draft.uid = Math.max(1, Number(draft.uid) || 1, maxUid + 1);
}
function shopThrallDirty() {
  if (!shopThrallDraft || !shopSave || !shopSave.ok) return false;
  const s = shopSave.spire || {};
  const draft = shopThrallDraft;
  const a = JSON.stringify([draft.thralls, draft.runes, Math.max(0, Number(draft.cores) || 0), !!draft.gift, Math.max(0, Number(draft.active) || 0)]);
  const b = JSON.stringify([s.thralls || [], s.thrall_runes || [], Math.max(0, Number(s.thrall_cores) || 0), !!s.thrall_gift, Math.max(0, Number(s.thrall_active) || 0)]);
  return a !== b;
}
function shopThrallDraftStateText() {
  const dirty = shopThrallDirty();
  const blocked = shopWriteBlocked();
  if (blocked) return '只读 · 草稿' + (dirty ? '有未写入修改' : '与存档一致');
  return dirty ? '草稿有未写入修改' : '草稿与存档一致';
}
function shopThrallVersion() {
  return (shopCatalog && shopCatalog.version) || (shopThrallDoc() && shopThrallDoc().gameVersion) || '';
}
function shopThrallRuneOwner(draft, runeUid) {
  if (!draft || !Array.isArray(draft.thralls)) return null;
  const key = shopThrallUid(runeUid);
  if (!key) return null;
  for (const thrall of draft.thralls) {
    const sockets = Array.isArray(thrall.sockets) ? thrall.sockets : [];
    for (let i = 0; i < sockets.length; i++) {
      if (shopThrallUid(sockets[i]) === key) return {thrall, index: i};
    }
  }
  return null;
}
/* Assign one socket while preserving the game's uniqueness rules:
 * a rune uid is hosted at most once globally, and one thrall never hosts two
 * copies of the same rune id.  Choosing an already-hosted rune moves it. */
function shopThrallAssignSocket(draft, thrall, index, next) {
  if (!draft || !thrall || !Array.isArray(thrall.sockets)) return false;
  if (!Number.isInteger(index) || index < 0 || index >= thrall.sockets.length) return false;
  const key = shopThrallUid(next);
  if (key) {
    for (const other of draft.thralls) {
      const sockets = Array.isArray(other.sockets) ? other.sockets : [];
      for (let i = 0; i < sockets.length; i++) {
        if (other === thrall && i === index) continue;
        if (shopThrallUid(sockets[i]) === key) sockets[i] = 0;
      }
    }
    const rune = shopThrallFindRune(draft, key);
    if (rune) {
      for (let i = 0; i < thrall.sockets.length; i++) {
        if (i === index || !thrall.sockets[i]) continue;
        const otherRune = shopThrallFindRune(draft, thrall.sockets[i]);
        if (otherRune && otherRune.id === rune.id) thrall.sockets[i] = 0;
      }
    }
  }
  thrall.sockets[index] = key;
  return true;
}
function shopThrallCombatPreview(draft, thrall) {
  const grade = shopThrallGradeFor(draft, thrall);
  const temper = shopThrallTempers()[thrall.temper] || {};
  const level = Math.max(0, Math.min(20, parseInt(thrall.level, 10) || 0));
  const atk = Number(thrall.atk) || 0;
  const speed = Number(thrall.speed) || 0;
  const growth = Number(thrall.growth) || 0;
  const speedMult = Number.isFinite(Number(temper.speedMult)) && temper.speedMult !== undefined && temper.speedMult !== null ? Number(temper.speedMult) : 1;
  const attackMult = Number.isFinite(Number(temper.attackMult)) && temper.attackMult !== undefined && temper.attackMult !== null ? Number(temper.attackMult) : 1;
  // Catalog formulas: gain = growth*(level + level*(level+1)/20); attackPct=(atk+gain)*attackMult; blows=speed*speedMult
  const gain = growth * (level + level * (level + 1) / 20);
  const attackPct = (atk + gain) * attackMult;
  const blows = speed * speedMult;
  return {
    grade, temper, temperName: temper.name || '未知秉性', level, atk, speed, growth, speedMult, attackMult, gain, attackPct, blows,
    attackPctShown: Math.round(attackPct * 10) / 10,
    blowsShown: Math.round(blows * 100) / 100,
  };
}

function shopThrallDiscard() {
  shopThrallDraft = null;
  shopThrallBaseSha = '';
  shopThrallSelected = 0;
  shopThrallNewOpen = false;
  shopThrallNewSocket = null;
  shopSetNotice('已放弃未写入的魔仆改动。');
  shopRender();
}
function shopThrallSelect(uid) {
  shopThrallSelected = shopThrallUid(uid);
  if (shopThrallView !== 'team') shopThrallView = 'team';
  shopRender();
}
function shopThrallSwitchView(view) {
  shopThrallView = view === 'runes' ? 'runes' : 'team';
  shopThrallNewOpen = false;
  shopThrallNewSocket = null;
  shopRender();
  const body = el('shopBody');
  if (body) body.scrollTop = 0;
}
function shopThrallAdd() {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const kinds = shopThrallKinds();
  const tempers = shopThrallTempers();
  const grades = shopThrallGrades();
  const kindNode = el('shopThrallNewKind');
  const gradeNode = el('shopThrallNewGrade');
  const temperNode = el('shopThrallNewTemper');
  const kindId = (kindNode && kindNode.value) || shopThrallFormKind || Object.keys(kinds)[0];
  const temperId = (temperNode && temperNode.value) || shopThrallFormTemper || Object.keys(tempers)[0];
  let gradeIndex = Math.max(0, Math.min(4, parseInt((gradeNode && gradeNode.value !== undefined && gradeNode.value !== '' ? gradeNode.value : shopThrallFormGrade), 10) || 0));
  if (!kinds[kindId] || !tempers[temperId]) return;
  const boss = shopThrallBossInfo();
  const isBoss = shopThrallIsBossKind(kindId);
  const raised = isBoss && gradeIndex < boss.grade;
  if (raised) gradeIndex = boss.grade;
  const grade = grades[gradeIndex];
  if (!grade) return;
  shopThrallFormKind = kindId;
  shopThrallFormTemper = temperId;
  shopThrallFormGrade = gradeIndex;
  const uid = shopThrallNextUid(draft);
  draft.thralls.push({
    uid, kind: kindId, grade: gradeIndex,
    atk: Number(grade.atk[0]), speed: Number(grade.speed[0]), growth: Number(grade.growth[0]),
    temper: temperId, level: 0, sockets: Array.from({length: Number(grade.sockets) || 0}, () => 0),
  });
  if (!shopThrallUid(draft.active)) draft.active = uid;
  shopThrallSelected = uid;
  shopThrallView = 'team';
  shopThrallNewOpen = false;
  shopThrallNewSocket = null;
  const label = (grade.name || '') + ' · ' + (kinds[kindId].name || kindId);
  let notice = '已新增' + (isBoss ? '首领' : '') + '魔仆「' + label + '」到草稿：默认属性取该阶下限，可继续在右侧编辑或随机属性。';
  if (raised) notice += ' 首领魔仆至少' + ((grades[boss.grade] || {}).name || '四阶') + '，初始阶位已自动提升。';
  shopSetNotice(notice);
  shopRender();
}
function shopThrallRemove(uid) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const thrall = shopThrallFindThrall(draft, uid);
  if (!thrall) return;
  const label = shopThrallNickname(thrall);
  const key = shopThrallUid(thrall.uid);
  draft.thralls = draft.thralls.filter(t => shopThrallUid(t.uid) !== key);
  if (shopThrallUid(draft.active) === key) draft.active = draft.thralls.length ? shopThrallUid(draft.thralls[0].uid) : 0;
  if (shopThrallSelected === key) {
    const next = shopThrallFindThrall(draft, draft.active) || draft.thralls[0] || null;
    shopThrallSelected = next ? shopThrallUid(next.uid) : 0;
  }
  if (shopThrallNewSocket && shopThrallNewSocket.uid === key) {
    shopThrallNewOpen = false;
    shopThrallNewSocket = null;
  }
  shopSetNotice('已从草稿移除魔仆「' + label + '」；它的魔仆符文仍在符文库中，可重新镶嵌。');
  shopRender();
}
function shopThrallSetActive(uid) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const thrall = shopThrallFindThrall(draft, uid);
  if (!thrall) return;
  draft.active = shopThrallUid(thrall.uid);
  shopSetNotice('已把「' + shopThrallNickname(thrall) + '」设为出战魔仆。');
  shopRender();
}
function shopThrallChange(uid, key, value) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const thrall = shopThrallFindThrall(draft, uid);
  if (!thrall) return;
  const grades = shopThrallGrades();
  if (key === 'kind') {
    const nextKind = String(value || '');
    if (!shopThrallKinds()[nextKind]) return;
    thrall.kind = nextKind;
    const boss = shopThrallBossInfo();
    if (shopThrallIsBossKind(nextKind) && Number(thrall.grade) < boss.grade) {
      thrall.grade = boss.grade;
      const grade = shopThrallGradeFor(draft, thrall);
      thrall.atk = shopThrallClampStat(grade, 'atk', thrall.atk);
      thrall.speed = shopThrallClampStat(grade, 'speed', thrall.speed);
      thrall.growth = shopThrallClampStat(grade, 'growth', thrall.growth);
      shopThrallCleanSockets(draft, thrall);
      shopSetNotice('首领魔仆至少为' + (grade.name || '四阶') + '：已自动提升阶位并裁剪属性到该阶合法范围。');
    } else {
      shopSetNotice('已把魔仆种类改为「' + (shopThrallKinds()[nextKind].name || nextKind) + '」。');
    }
  } else if (key === 'temper') {
    const nextTemper = String(value || '');
    if (!shopThrallTempers()[nextTemper]) return;
    thrall.temper = nextTemper;
  } else if (key === 'grade') {
    const boss = shopThrallIsBossKind(thrall.kind);
    const minGrade = boss ? shopThrallBossInfo().grade : 0;
    let next = Math.max(0, Math.min(4, parseInt(value, 10) || 0));
    let clamped = false;
    if (next < minGrade) { next = minGrade; clamped = true; }
    const nextGrade = grades[next];
    const nextCount = Number((nextGrade && nextGrade.sockets) || 0);
    const sockets = Array.isArray(thrall.sockets) ? thrall.sockets : [];
    if (sockets.length > nextCount && sockets.slice(nextCount).some(socketUid => !!shopThrallUid(socketUid))) {
      shopSetNotice('降阶会移除多出的符文孔；请先卸下这些孔里的魔仆符文，再降阶。');
      shopRender();
      return;
    }
    thrall.grade = next;
    if (nextGrade) {
      thrall.atk = shopThrallClampStat(nextGrade, 'atk', thrall.atk);
      thrall.speed = shopThrallClampStat(nextGrade, 'speed', thrall.speed);
      thrall.growth = shopThrallClampStat(nextGrade, 'growth', thrall.growth);
    }
    shopThrallCleanSockets(draft, thrall);
    if (clamped) shopSetNotice('首领魔仆最低为' + ((grades[minGrade] || {}).name || '四阶') + '，不能降到该阶位以下。');
    else shopSetNotice('已把「' + shopThrallNickname(thrall) + '」调整为' + ((nextGrade && nextGrade.name) || ('阶位 ' + next)) + '。');
  } else if (key === 'level') {
    thrall.level = Math.max(0, Math.min(20, parseInt(value, 10) || 0));
  } else if (key === 'atk' || key === 'speed' || key === 'growth') {
    const grade = shopThrallGradeFor(draft, thrall);
    thrall[key] = shopThrallClampStat(grade, key, value);
  } else {
    return;
  }
  shopRender();
}
function shopThrallSetClampNote(key, text) {
  const node = el('thrallClamp_' + key);
  if (node) node.textContent = text || '';
}
/* Live input: draft + preview are clamped immediately, while the typed text
 * stays untouched so multi-digit numbers remain editable; blur/change commits
 * and re-renders the canonical value. */
function shopThrallFieldInput(uid, key, node) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const thrall = shopThrallFindThrall(draft, uid);
  if (!thrall || !node) return;
  const raw = String(node.value === undefined || node.value === null ? '' : node.value);
  if (raw === '' || raw === '-' || raw === '.' || raw === '+') { shopThrallSetClampNote(key, ''); return; }
  const n = Number(raw);
  if (!Number.isFinite(n)) return;
  let note = '';
  if (key === 'level') {
    const next = Math.max(0, Math.min(20, Math.trunc(n)));
    thrall.level = next;
    if (n < 0 || n > 20) note = '已按 0–20 实时裁剪为 ' + next;
  } else if (key === 'atk' || key === 'speed' || key === 'growth') {
    const grade = shopThrallGradeFor(draft, thrall);
    const range = grade[key] || [0, 0];
    const lo = Number(range[0]) || 0;
    const hi = Number(range[1]) || 0;
    const snapped = shopThrallClampStat(grade, key, n);
    thrall[key] = snapped;
    if (n < lo || n > hi) note = '已按范围 ' + shopThrallNum(lo) + '–' + shopThrallNum(hi) + ' 实时裁剪为 ' + shopThrallNum(snapped);
    else if (snapped !== n) note = '已按步进取整为 ' + shopThrallNum(snapped);
  } else {
    return;
  }
  shopThrallSetClampNote(key, note);
  shopThrallRefreshPreview(uid);
  const stateNode = el('thrallDraftState');
  if (stateNode) {
    const dirty = shopThrallDirty();
    stateNode.textContent = shopThrallDraftStateText();
    stateNode.classList.toggle('thrallDraftDirty', dirty);
    stateNode.setAttribute('data-thrall-dirty', dirty ? '1' : '0');
  }
}
function shopThrallReroll(uid) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const thrall = shopThrallFindThrall(draft, uid);
  if (!thrall) return;
  const grade = shopThrallGradeFor(draft, thrall);
  const rnd = (lo, hi, snap) => Math.round((lo + Math.random() * (hi - lo)) / snap) * snap;
  thrall.atk = Number(rnd(grade.atk[0], grade.atk[1], 0.1).toFixed(1));
  thrall.speed = Number(rnd(grade.speed[0], grade.speed[1], 0.01).toFixed(2));
  thrall.growth = Number(rnd(grade.growth[0], grade.growth[1], 0.01).toFixed(2));
  shopSetNotice('已按该阶合法范围随机「' + shopThrallNickname(thrall) + '」的攻击、速度与成长。');
  shopRender();
}
function shopThrallSocket(uid, index, value) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const thrall = shopThrallFindThrall(draft, uid);
  if (!thrall) return;
  const slot = parseInt(index, 10);
  if (!Number.isInteger(slot) || slot < 0 || slot >= (thrall.sockets || []).length) return;
  const next = Math.max(0, shopThrallUid(value));
  if (next && !shopThrallFindRune(draft, next)) return;
  const beforeOwner = next ? shopThrallRuneOwner(draft, next) : null;
  const beforeSlot = shopThrallUid(thrall.sockets[slot]);
  shopThrallAssignSocket(draft, thrall, slot, next);
  shopThrallNewSocket = null;
  if (next) {
    const rune = shopThrallFindRune(draft, next);
    const base = rune ? (shopThrallRuneIndex()[rune.id] || {}) : {};
    let notice = '已把「' + (base.name || (rune ? rune.id : '')) + '（' + (rune ? shopThrallRuneGradeName(rune.grade) : '') + '）」镶入 ' + shopThrallNickname(thrall) + ' · 孔 ' + (slot + 1) + '。';
    if (beforeOwner && !(shopThrallUid(beforeOwner.thrall.uid) === shopThrallUid(thrall.uid) && beforeOwner.index === slot)) {
      notice += ' 已从 ' + shopThrallNickname(beforeOwner.thrall) + ' · 孔 ' + (beforeOwner.index + 1) + ' 移走。';
    }
    shopSetNotice(notice);
  } else if (beforeSlot) {
    shopSetNotice('已卸下 ' + shopThrallNickname(thrall) + ' · 孔 ' + (slot + 1) + ' 的符文；它回到符文库，可重新镶嵌。');
  }
  shopRender();
}

/* ---------- rune creation wizard (existing built-in skills only) ---------- */

function shopThrallFormState() {
  let id = shopThrallFormRune;
  let base = shopThrallRuneIndex()[id];
  if (!base) {
    const list = shopThrallRuneList();
    base = list[0] || null;
    id = base ? base.id : '';
    shopThrallFormRune = id;
  }
  let grade = Math.max(0, Math.min(2, parseInt(shopThrallFormRuneGrade, 10) || 0));
  if (base && base.legendOnly) grade = 2;
  shopThrallFormRuneGrade = grade;
  return {id, base, grade};
}
function shopThrallFocus(id) {
  const node = el(id);
  if (!node) return;
  try { node.focus({preventScroll: true}); } catch (err) { try { node.focus(); } catch (err2) {} }
}
function shopThrallOpenRuneForm(target) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  shopThrallNewOpen = true;
  shopThrallNewSocket = null;
  if (target && typeof target === 'object') {
    const key = shopThrallUid(target.uid);
    const thrall = shopThrallFindThrall(draft, key);
    const index = parseInt(target.index, 10);
    if (thrall && Number.isInteger(index) && index >= 0 && index < (thrall.sockets || []).length) {
      shopThrallNewSocket = {uid: key, index};
    }
  }
  shopThrallFormState();
  shopRender();
  shopThrallFocus('shopThrallNewRune');
}
function shopThrallCloseRuneForm() {
  if (!shopThrallNewOpen && !shopThrallNewSocket) return;
  shopThrallNewOpen = false;
  shopThrallNewSocket = null;
  shopRender();
}
function shopThrallRuneFormRuneChange(value) {
  shopThrallFormRune = String(value || '');
  shopThrallFormState();
  shopRender();
  shopThrallFocus('shopThrallNewRune');
}
function shopThrallRuneFormGradeChange(value) {
  const state = shopThrallFormState();
  let grade = Math.max(0, Math.min(2, parseInt(value, 10) || 0));
  if (state.base && state.base.legendOnly) grade = 2;
  shopThrallFormRuneGrade = grade;
  shopRender();
  shopThrallFocus('shopThrallNewRuneGrade');
}
function shopThrallRuneCopy(uid) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const rune = shopThrallFindRune(draft, uid);
  if (!rune) return;
  shopThrallFormRune = rune.id;
  shopThrallFormRuneGrade = Math.max(0, Math.min(2, Number(rune.grade) || 0));
  shopThrallFormState();
  shopThrallNewOpen = true;
  shopThrallNewSocket = null;
  shopRender();
  shopThrallFocus('shopThrallNewRune');
}
function shopThrallAddRune() {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const runeNode = el('shopThrallNewRune');
  const gradeNode = el('shopThrallNewRuneGrade');
  if (runeNode && runeNode.value) shopThrallFormRune = runeNode.value;
  if (gradeNode && gradeNode.value !== undefined && gradeNode.value !== '') shopThrallFormRuneGrade = parseInt(gradeNode.value, 10) || 0;
  const state = shopThrallFormState();
  const base = state.base;
  if (!base) {
    shopSetNotice('当前目录没有可用的魔仆符文技能，无法新建。');
    shopRender();
    return;
  }
  const uid = shopThrallNextUid(draft);
  draft.runes.push({uid, id: base.id, grade: state.grade});
  const label = '「' + (base.name || base.id) + '（' + shopThrallRuneGradeName(state.grade) + '）」';
  let socketNotice = '';
  const target = shopThrallNewSocket;
  shopThrallNewSocket = null;
  shopThrallNewOpen = false;
  if (target) {
    const thrall = shopThrallFindThrall(draft, target.uid);
    const index = parseInt(target.index, 10);
    if (thrall && Number.isInteger(index) && index >= 0 && index < (thrall.sockets || []).length) {
      shopThrallAssignSocket(draft, thrall, index, uid);
      socketNotice = '，并镶入 ' + shopThrallNickname(thrall) + ' · 孔 ' + (index + 1);
    }
  }
  shopSetNotice('已新建魔仆符文' + label + socketNotice + '。' + (target ? '' : '它已放进符文库，可到魔仆详情的符文孔中镶入。'));
  shopRender();
}
function shopThrallRemoveRune(uid) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const rune = shopThrallFindRune(draft, uid);
  if (!rune) return;
  const owner = shopThrallRuneOwner(draft, uid);
  const base = shopThrallRuneIndex()[rune.id] || {};
  if (owner) {
    shopSetNotice('符文「' + (base.name || rune.id) + '」正镶在 ' + shopThrallNickname(owner.thrall) + ' 的孔 ' + (owner.index + 1) + ' 上，请先卸下再删除。');
    shopRender();
    return;
  }
  const key = shopThrallUid(uid);
  draft.runes = draft.runes.filter(r => shopThrallUid(r.uid) !== key);
  shopSetNotice('已从符文库删除符文「' + (base.name || rune.id) + '（' + shopThrallRuneGradeName(rune.grade) + '）」。');
  shopRender();
}
function shopThrallRuneGradeChange(uid, value) {
  const draft = shopThrallEnsureDraft();
  if (!draft) return;
  const rune = shopThrallFindRune(draft, uid);
  if (!rune) return;
  const base = shopThrallRuneIndex()[rune.id] || {};
  let grade = Math.max(0, Math.min(2, parseInt(value, 10) || 0));
  if (base.legendOnly) grade = 2;
  rune.grade = grade;
  shopSetNotice('已把符文「' + (base.name || rune.id) + '」的品质改为「' + shopThrallRuneGradeName(grade) + '」' + (base.legendOnly ? '（传说限定固定为传说）' : '') + '。');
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

/* ---------- select / option helpers (kept global for compatibility) ---------- */

function shopThrallKindOptions(selected, opts) {
  const grouped = !opts || opts.grouped !== false;
  const option = kind => '<option value="' + shopAttr(kind.id) + '"' + (kind.id === selected ? ' selected' : '') + '>' + esc(kind.name || kind.id) + (kind.boss ? ' · 首领' : '') + '</option>';
  if (!grouped) return Object.values(shopThrallKinds()).map(option).join('');
  const normal = shopThrallNormalKindList();
  const bosses = shopThrallBossKindList();
  const boss = shopThrallBossInfo();
  const grades = shopThrallGrades();
  const bossGradeName = (grades[boss.grade] || {}).name || '四阶';
  let html = '';
  if (normal.length) html += '<optgroup label="普通魔仆（' + normal.length + ' 种）">' + normal.map(option).join('') + '</optgroup>';
  if (bosses.length) html += '<optgroup label="首领魔仆 · ' + shopAttr(bossGradeName) + '起（鉴定 ' + shopAttr(shopThrallPercent(boss.share)) + ' 落入首领池）">' + bosses.map(option).join('') + '</optgroup>';
  return html;
}
function shopThrallGradeOptions(selected, minGrade) {
  const min = Math.max(0, Math.min(4, parseInt(minGrade, 10) || 0));
  const grades = Object.values(shopThrallGrades());
  return grades.map(grade => {
    const disabled = Number(grade.id) < min;
    return '<option value="' + grade.id + '"' + (grade.id === selected ? ' selected' : '') + (disabled ? ' disabled' : '') + '>' + esc(grade.name) + (disabled ? '（首领不可用）' : '') + '</option>';
  }).join('');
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
function shopThrallSocketRuneOptions(draft, selectedUid, socketIndex) {
  const selectedKey = shopThrallUid(selectedUid);
  const runeIndex = shopThrallRuneIndex();
  let html = '<option value="0"' + (!selectedKey ? ' selected' : '') + '>' + (selectedKey ? '卸下这枚符文（留空）' : '选择已有符文镶入…') + '</option>';
  const free = [];
  const hosted = [];
  for (const rune of draft.runes) {
    const key = shopThrallUid(rune.uid);
    const base = runeIndex[rune.id] || {name: rune.id};
    const owner = shopThrallRuneOwner(draft, key);
    const suffix = key === selectedKey ? '（当前）' : owner ? '（已镶：' + shopThrallNickname(owner.thrall) + ' · 孔 ' + (owner.index + 1) + '）' : '（背包）';
    const option = '<option value="' + key + '"' + (key === selectedKey ? ' selected' : '') + '>' + esc((base.name || rune.id) + ' · ' + shopThrallRuneGradeName(rune.grade) + suffix) + '</option>';
    if (owner && key !== selectedKey) hosted.push(option);
    else free.push(option);
  }
  if (free.length) html += '<optgroup label="可选符文">' + free.join('') + '</optgroup>';
  if (hosted.length) html += '<optgroup label="已装备（选择可移到本孔）">' + hosted.join('') + '</optgroup>';
  return html;
}
function shopThrallRuneEffect(rune) {
  const base = shopThrallRuneIndex()[rune.id];
  if (!base) return '';
  const effects = base.effectByGrade || [];
  const hit = effects.find(item => item.grade === rune.grade) || effects[effects.length - 1];
  return hit ? hit.text : '';
}

/* ---------- rune-library filter helpers ---------- */

function shopThrallRuneSearchInput(node, event) {
  if (event && (event.isComposing || event.keyCode === 229)) return;
  shopThrallRuneQuery = node && node.value !== undefined ? String(node.value) : '';
  shopThrallRuneCollapsed = {};
  const pos = node && typeof node.selectionStart === 'number' ? node.selectionStart : null;
  shopRender();
  const again = el('shopThrallRuneSearch');
  if (again) {
    try { again.focus({preventScroll: true}); } catch (err) { try { again.focus(); } catch (err2) {} }
    if (pos !== null) { try { again.setSelectionRange(pos, pos); } catch (err) {} }
  }
}
function shopThrallRuneGroupChange(value) {
  shopThrallRuneGroup = String(value === undefined || value === null ? '' : value);
  shopThrallRuneCollapsed = {};
  shopRender();
}
function shopThrallRuneQualityChange(value) {
  shopThrallRuneQuality = String(value === undefined || value === null ? '' : value);
  shopThrallRuneCollapsed = {};
  shopRender();
}
function shopThrallRuneClearFilters() {
  shopThrallRuneQuery = '';
  shopThrallRuneGroup = '';
  shopThrallRuneQuality = '';
  shopThrallRuneCollapsed = {};
  shopRender();
}
function shopThrallToggleRuneGroup(group) {
  shopThrallRuneCollapsed[group] = !shopThrallRuneCollapsed[group];
  shopRender();
}
function shopThrallNewKindChange(value) {
  shopThrallFormKind = String(value || '');
  const boss = shopThrallBossInfo();
  if (shopThrallIsBossKind(shopThrallFormKind) && (parseInt(shopThrallFormGrade, 10) || 0) < boss.grade) shopThrallFormGrade = boss.grade;
  shopRender();
  shopThrallFocus('shopThrallNewKind');
}
function shopThrallNewGradeChange(value) {
  const boss = shopThrallBossInfo();
  let grade = Math.max(0, Math.min(4, parseInt(value, 10) || 0));
  if (shopThrallIsBossKind(shopThrallFormKind) && grade < boss.grade) grade = boss.grade;
  shopThrallFormGrade = grade;
  shopRender();
  shopThrallFocus('shopThrallNewGrade');
}
function shopThrallNewTemperChange(value) {
  shopThrallFormTemper = String(value || '');
}

/* ---------- HTML fragments ---------- */

function shopThrallHeroHtml(draft, kinds) {
  const active = shopThrallFindThrall(draft, draft.active);
  const activeKind = active ? (kinds[active.kind] || {}) : {};
  const activeBoss = !!active && shopThrallIsBoss(active);
  const filled = draft.thralls.reduce((n, t) => n + (Array.isArray(t.sockets) ? t.sockets.filter(s => !!shopThrallUid(s)).length : 0), 0);
  const boss = shopThrallBossInfo();
  const grades = shopThrallGrades();
  const bossGradeName = (grades[boss.grade] || {}).name || '四阶';
  const version = shopThrallVersion();
  const activeNick = active ? shopThrallNickname(active) : '未选择';
  const dirty = shopThrallDirty();
  const writeDisabled = shopBusy || shopWriteBlocked();
  let html = '<section class="thrallHero shopCard">';
  html += '<div class="thrallHeroTop"><div class="thrallHeroCopy"><div class="thrallEyebrow">灾厄魔仆 · 工坊' + (version ? '<span class="thrallVersion" data-thrall-version>v' + esc(version) + '</span>' : '') + '</div>';
  html += '<h2 class="thrallHeroTitle">魔仆队伍总览</h2>';
  html += '<p class="thrallHeroDesc">整理出战魔仆、强化属性与符文搭配。每只魔仆最多 4 个符文孔；' + esc(bossGradeName) + '起鉴定有 ' + esc(shopThrallPercent(boss.share)) + ' 概率落入首领池，首领自带天生绝招、不占符文孔。</p></div>';
  html += '<div class="thrallHeroActions"><button type="button" class="thrallBtn thrallBtnPrimary" data-thrall-action="save" onclick="shopThrallSave()"' + (writeDisabled ? ' disabled' : '') + '>写入魔仆</button> <button type="button" class="thrallBtn" data-thrall-action="discard" onclick="shopThrallDiscard()">放弃草稿 / 重新读取</button><span class="thrallDraftState' + (dirty ? ' thrallDraftDirty' : '') + '" id="thrallDraftState" data-thrall-dirty="' + (dirty ? '1' : '0') + '">' + esc(shopThrallDraftStateText()) + '</span></div></div>';
  html += '<div class="thrallStats">';
  html += '<div class="thrallStat" data-thrall-stat="thralls"><span class="thrallStatLabel">魔仆</span><b class="thrallStatValue" data-thrall-count="thralls">' + draft.thralls.length + '</b><small>当前队伍</small></div>';
  html += '<div class="thrallStat" data-thrall-stat="runes"><span class="thrallStatLabel">魔仆符文</span><b class="thrallStatValue" data-thrall-count="runes">' + draft.runes.length + '</b><small>已镶 ' + filled + ' 枚</small></div>';
  html += '<div class="thrallStat" data-thrall-stat="active"><span class="thrallStatLabel">出战中</span><b class="thrallStatValue thrallStatValueName" data-thrall-active-name>' + esc(activeNick) + '</b><small>' + (active ? (activeBoss ? '首领魔仆 · 天生绝招' : '普通魔仆 · 自带招式') : '尚未选择出战魔仆') + '</small></div>';
  html += '<div class="thrallStat" data-thrall-stat="cores"><span class="thrallStatLabel">灾厄魔核</span><b class="thrallStatValue"><input type="number" class="thrallCoresInput" id="shopThrallCores" min="0" max="999999" step="1" value="' + draft.cores + '" onchange="shopThrallCoresChange(this.value)" aria-label="灾厄魔核数量"></b><small>当前持有</small></div>';
  html += '</div>';
  html += '<div class="thrallHeroFoot"><label class="thrallGift"><input type="checkbox" id="shopThrallGift" ' + (draft.gift ? 'checked' : '') + ' onchange="shopThrallGiftChange(this.checked)"> <span>赠礼魔核已领取</span></label><span class="thrallHeroNote">取消勾选后，塔内 50 层以上守关宝箱可重新触发一次保底魔核。草稿只在本页生效；点击「写入魔仆」并通过校验后才会改存档，写入前自动备份。</span></div>';
  html += '</section>';
  return html;
}
function shopThrallSubtabsHtml(draft) {
  const runesOn = shopThrallView === 'runes';
  return '<div class="thrallSubtabs" role="tablist" aria-label="魔仆页子页签">' +
    '<button type="button" role="tab" id="thrallTabTeam" aria-selected="' + (!runesOn ? 'true' : 'false') + '" aria-controls="thrallPanelTeam" class="thrallSubtab' + (!runesOn ? ' on' : '') + '" data-thrall-tab="team" onclick="shopThrallSwitchView(\'team\')">魔仆（队伍）<span class="thrallTabCount">' + draft.thralls.length + '</span></button>' +
    '<button type="button" role="tab" id="thrallTabRunes" aria-selected="' + (runesOn ? 'true' : 'false') + '" aria-controls="thrallPanelRunes" class="thrallSubtab' + (runesOn ? ' on' : '') + '" data-thrall-tab="runes" onclick="shopThrallSwitchView(\'runes\')">符文库<span class="thrallTabCount">' + draft.runes.length + '</span></button>' +
    '</div>';
}
function shopThrallAddFormHtml() {
  const kinds = shopThrallKinds();
  const grades = shopThrallGrades();
  const tempers = shopThrallTempers();
  const normal = shopThrallNormalKindList();
  const bosses = shopThrallBossKindList();
  const boss = shopThrallBossInfo();
  const bossGradeName = (grades[boss.grade] || {}).name || '四阶';
  const sigGrade = grades[4] || Object.values(grades)[Object.keys(grades).length - 1] || {name: '五阶'};
  if (!shopThrallFormKind || !kinds[shopThrallFormKind]) shopThrallFormKind = normal.length ? normal[0].id : (bosses[0] ? bosses[0].id : '');
  if (!shopThrallFormTemper || !tempers[shopThrallFormTemper]) shopThrallFormTemper = Object.keys(tempers)[0] || '';
  const kindIsBoss = shopThrallIsBossKind(shopThrallFormKind);
  let gradeChoice = parseInt(shopThrallFormGrade, 10);
  if (!Number.isFinite(gradeChoice)) gradeChoice = 0;
  gradeChoice = Math.max(0, Math.min(4, gradeChoice));
  if (kindIsBoss && gradeChoice < boss.grade) gradeChoice = boss.grade;
  shopThrallFormGrade = gradeChoice;
  const kind = kinds[shopThrallFormKind] || {};
  let note;
  if (kindIsBoss) {
    note = '首领魔仆：天生绝招「' + esc(kind.moveName || '—') + '」。' + esc(bossGradeName) + '起可鉴定（' + esc(shopThrallPercent(boss.share)) + ' 概率落入首领池），' + esc(bossGradeName) + '起每 ' + esc(shopThrallFormatSeconds(boss.every)) + ' 秒自动施放。选择首领时初始阶位自动至少为' + esc(bossGradeName) + '。';
  } else {
    note = '属性默认取该阶下限；新增后可在右侧继续编辑或随机属性。普通魔仆到' + esc(sigGrade.name || '五阶') + '才每 ' + esc(shopThrallFormatSeconds(shopThrallOwnEverySeconds())) + ' 秒自动施放自带招式。';
  }
  let html = '<section class="thrallAddCard shopCard" aria-label="新增魔仆">';
  html += '<div class="thrallAddHead"><span class="thrallSectionTitle">新增魔仆</span><span class="thrallAddHint">游戏内鉴定需 60 碎片 + 1 魔核；这里直接写最终状态，不消耗资源。</span></div>';
  html += '<div class="thrallAddBar"><label class="thrallField thrallFieldKind"><span>种类</span><select id="shopThrallNewKind" class="thrallSelect" onchange="shopThrallNewKindChange(this.value)">' + shopThrallKindOptions(shopThrallFormKind) + '</select></label>';
  html += '<label class="thrallField thrallFieldGrade"><span>初始阶位</span><select id="shopThrallNewGrade" class="thrallSelect" onchange="shopThrallNewGradeChange(this.value)">' + shopThrallGradeOptions(shopThrallFormGrade, kindIsBoss ? boss.grade : 0) + '</select></label>';
  html += '<label class="thrallField thrallFieldTemper"><span>秉性</span><select id="shopThrallNewTemper" class="thrallSelect" onchange="shopThrallNewTemperChange(this.value)">' + shopThrallTemperOptions(shopThrallFormTemper) + '</select></label>';
  html += '<button type="button" class="thrallBtn thrallBtnGold" data-thrall-action="add-thrall" onclick="shopThrallAdd()">＋ 新增魔仆</button></div>';
  html += '<p class="thrallAddNote" id="thrallAddNote">' + note + '</p>';
  html += '</section>';
  return html;
}
function shopThrallRosterHtml(draft) {
  const kinds = shopThrallKinds();
  const grades = shopThrallGrades();
  const tempers = shopThrallTempers();
  const boss = shopThrallBossInfo();
  const bossGradeName = (grades[boss.grade] || {}).name || '四阶';
  let html = '<aside class="thrallRoster" aria-label="魔仆列表">';
  html += '<div class="thrallRosterHead"><span class="thrallSectionTitle">我的魔仆</span><span class="thrallRosterCount">' + draft.thralls.length + ' 只</span></div>';
  if (!draft.thralls.length) {
    html += '<div class="thrallRosterEmpty"><b>还没有魔仆</b><span>在上方选择种类、阶位和秉性，点击「＋ 新增魔仆」加入队伍。</span></div>';
    return html + '</aside>';
  }
  for (const thrall of draft.thralls) {
    const key = shopThrallUid(thrall.uid);
    const kind = kinds[thrall.kind] || {};
    const grade = grades[thrall.grade] || {};
    const temper = tempers[thrall.temper] || {};
    const isBoss = shopThrallIsBoss(thrall);
    const active = shopThrallUid(draft.active) === key;
    const selected = shopThrallUid(shopThrallSelected) === key;
    const g = Math.max(0, Math.min(4, Number(thrall.grade) || 0));
    const skillLine = isBoss
      ? '天生绝招 · ' + esc(kind.moveName || '—') + '（' + esc(bossGradeName) + '起每 ' + esc(shopThrallFormatSeconds(boss.every)) + ' 秒）'
      : '自带招式 · ' + esc(kind.moveName || '—');
    const p = shopThrallCombatPreview(draft, thrall);
    html += '<button type="button" class="thrallRosterCard thrallGrade' + g + (selected ? ' thrallSelected' : '') + (isBoss ? ' thrallRosterBoss' : '') + '" data-thrall-card="' + key + '" data-thrall-kind="' + shopAttr(thrall.kind) + '" data-thrall-boss="' + (isBoss ? '1' : '0') + '" aria-pressed="' + (selected ? 'true' : 'false') + '" onclick="shopThrallSelect(' + key + ')">';
    html += '<span class="thrallRosterTop"><span class="thrallRosterName">' + esc(shopThrallNickname(thrall)) + '</span>' + (isBoss ? '<span class="thrallBossChip">首领</span>' : '') + (active ? '<span class="thrallActiveChip">出战中</span>' : '') + '</span>';
    html += '<span class="thrallRosterChips"><span class="thrallGradeChip thrallGradeChip' + g + '">' + esc(grade.name || '阶位?') + '</span><span class="thrallTemperChip">' + esc(temper.name || (thrall.temper === undefined || thrall.temper === null ? '秉性?' : thrall.temper)) + '</span><span class="thrallRosterLv">Lv.' + esc(String(Math.max(0, Math.min(20, parseInt(thrall.level, 10) || 0)))) + '</span></span>';
    html += '<span class="thrallRosterSkill">' + skillLine + '</span>';
    html += '<span class="thrallRosterStats"><span>预期攻击 <b>' + p.attackPctShown.toFixed(1) + '%</b></span><span>每秒 <b>' + p.blowsShown.toFixed(2) + '</b> 次</span></span>';
    html += '</button>';
  }
  return html + '</aside>';
}
function shopThrallPreviewHtml(thrall) {
  const draft = shopThrallDraft || {thralls: []};
  const p = shopThrallCombatPreview(draft, thrall);
  const isBoss = shopThrallIsBoss(thrall);
  const info = shopThrallBossInfo();
  const grades = shopThrallGrades();
  const bossGradeName = (grades[info.grade] || {}).name || '四阶';
  const kind = shopThrallKinds()[thrall.kind] || {};
  let html = '<div class="thrallPreview" id="thrallPreview" aria-live="polite">';
  html += '<div class="thrallPreviewHead"><span class="thrallSectionTitle">战斗属性预览</span><span class="thrallPreviewTag">只读 · 不虚构 DPS</span></div>';
  html += '<div class="thrallPreviewMetrics">';
  html += '<div class="thrallMetric"><span>预期攻击</span><b data-thrall-preview="attack">' + p.attackPctShown.toFixed(1) + '%</b><small>（攻击 + 成长加成）× 秉性攻击倍率</small></div>';
  html += '<div class="thrallMetric"><span>每秒出手</span><b data-thrall-preview="blows">' + p.blowsShown.toFixed(2) + '</b><small>攻速 × 秉性速度倍率</small></div>';
  html += '<div class="thrallMetric"><span>普通一击</span><b data-thrall-preview="hit">' + p.attackPctShown.toFixed(1) + '%</b><small>武器伤害 × 预期攻击（只显示百分比）</small></div>';
  html += '</div>';
  html += '<div class="thrallPreviewFormula">成长加成 <b data-thrall-preview="gain">+' + p.gain.toFixed(2) + '</b> · 强化 Lv.' + p.level + ' · 秉性「' + esc(p.temperName) + '」速度 ×' + esc(shopThrallNum(p.speedMult)) + ' / 攻击 ×' + esc(shopThrallNum(p.attackMult)) + '</div>';
  html += '<p class="thrallPreviewNote">公式：成长加成 = 成长 × (等级 + 等级×(等级+1)/20)；预期攻击 = (攻击 + 成长加成) × 攻击倍率；每秒出手 = 攻速 × 速度倍率。普通一击只表示武器伤害的百分比——目录没有武器伤害、暴击、技能与符文数据，所以不计算 DPS。</p>';
  if (isBoss) html += '<p class="thrallPreviewBoss">首领提示：天生绝招「' + esc(kind.moveName || '—') + '」' + esc(bossGradeName) + '起每 ' + esc(shopThrallFormatSeconds(info.every)) + ' 秒自动施放；符文孔中的技能另行生效。</p>';
  html += '</div>';
  return html;
}
function shopThrallRefreshPreview(uid) {
  const draft = shopThrallDraft;
  if (!draft) return;
  const thrall = shopThrallFindThrall(draft, uid);
  const node = el('thrallPreview');
  if (thrall && node) node.outerHTML = shopThrallPreviewHtml(thrall);
}
function shopThrallSocketsHtml(draft, thrall) {
  const runes = shopThrallRuneIndex();
  const sockets = Array.isArray(thrall.sockets) ? thrall.sockets : [];
  const filled = sockets.filter(socketUid => !!shopThrallUid(socketUid)).length;
  const tUid = shopThrallUid(thrall.uid);
  let html = '<div class="thrallSection thrallSocketSection"><div class="thrallSectionHead"><span class="thrallSectionTitle">符文孔 <small>' + filled + ' / ' + sockets.length + ' 已镶</small></span><span class="thrallSectionHint">同一枚符文全局只能镶一次；同一只魔仆不能重复镶嵌同名符文。点「换新符文 / ＋ 新建符文」可从孔位直接新建并镶入。</span></div>';
  if (!sockets.length) {
    html += '<p class="thrallFieldNote">该阶位没有符文孔。</p></div>';
    return html;
  }
  html += '<div class="thrallSocketGrid">';
  for (let i = 0; i < sockets.length; i++) {
    const uid = shopThrallUid(sockets[i]);
    const rune = uid ? shopThrallFindRune(draft, uid) : null;
    const base = rune ? (runes[rune.id] || {name: rune.id}) : null;
    if (rune) {
      const g = Math.max(0, Math.min(2, Number(rune.grade) || 0));
      const effect = shopThrallRuneEffect(rune) || base.descriptionTemplate || '';
      html += '<div class="thrallSocket thrallSocketFilled thrallQ' + g + '" data-thrall-socket="' + tUid + ':' + i + '" data-thrall-socket-state="filled" data-rune-id="' + shopAttr(rune.id) + '">';
      html += '<div class="thrallSocketHead"><span class="thrallSocketNo">孔 ' + (i + 1) + '</span><span class="thrallQBadge thrallQ' + g + '">' + esc(shopThrallRuneGradeName(g)) + '</span><span class="thrallSocketFilledTag">已镶</span></div>';
      html += '<div class="thrallSocketRune"><b>' + esc(base.name || rune.id) + '</b><span class="thrallGroupChip">' + esc(shopThrallRuneGroupName(base.group)) + '</span></div>';
      html += '<p class="thrallSocketEffect" data-thrall-socket-effect>' + esc(effect) + '</p>';
    } else {
      html += '<div class="thrallSocket thrallSocketEmpty" data-thrall-socket="' + tUid + ':' + i + '" data-thrall-socket-state="empty">';
      html += '<div class="thrallSocketHead"><span class="thrallSocketNo">孔 ' + (i + 1) + '</span><span class="thrallEmptyTag">空孔</span></div>';
      html += '<div class="thrallSocketRune"><b>未镶符文</b><span class="thrallSocketPlaceholder">选择已有符文，或直接新建一枚镶入</span></div>';
    }
    html += '<div class="thrallSocketControls"><select class="thrallSelect thrallSocketSelect" data-thrall-socket-select="' + tUid + ':' + i + '" aria-label="' + shopAttr('孔 ' + (i + 1) + ' 的符文：' + (rune ? (base.name || rune.id) : '空')) + '" onchange="shopThrallSocket(' + tUid + ',' + i + ',this.value)">' + shopThrallSocketRuneOptions(draft, uid, i) + '</select>';
    html += '<div class="thrallSocketActions">';
    if (rune) html += '<button type="button" class="thrallBtn thrallBtnSm" data-thrall-socket-clear="' + tUid + ':' + i + '" onclick="shopThrallSocket(' + tUid + ',' + i + ',0)">卸下</button>';
    html += '<button type="button" class="thrallBtn thrallBtnSm thrallBtnGold" data-thrall-new-socket="' + tUid + ':' + i + '" onclick="shopThrallOpenRuneForm({uid:' + tUid + ',index:' + i + '})">' + (rune ? '换新符文' : '＋ 新建符文') + '</button>';
    html += '</div></div></div>';
  }
  html += '</div>';
  const activeNames = sockets.map(socketUid => {
    const rune = shopThrallFindRune(draft, socketUid);
    if (!rune) return '';
    const base = runes[rune.id] || {};
    return (base.name || rune.id) + '（' + shopThrallRuneGradeName(rune.grade) + '）';
  }).filter(Boolean);
  html += '<p class="thrallFieldNote">当前孔位：' + (activeNames.length ? esc(activeNames.join('、')) : '全部为空；空孔可点「＋ 新建符文」直接创建并镶入。') + '</p>';
  html += '</div>';
  return html;
}
function shopThrallDetailHtml(draft, thrall) {
  if (!thrall) {
    return '<section class="thrallDetail thrallDetailEmpty"><div class="thrallEmptyCard"><b>选择一只魔仆查看详情</b><span>左侧点选魔仆卡片，即可编辑身份、战斗属性、符文孔和自带招式。</span></div></section>';
  }
  const kinds = shopThrallKinds();
  const grades = shopThrallGrades();
  const tempers = shopThrallTempers();
  const kind = kinds[thrall.kind] || {};
  const grade = grades[thrall.grade] || {name: '?', atk: [0, 0], speed: [0, 0], growth: [0, 0], sockets: 0};
  const temper = tempers[thrall.temper] || {};
  const isBoss = shopThrallIsBoss(thrall);
  const info = shopThrallBossInfo();
  const bossGradeName = (grades[info.grade] || {}).name || '四阶';
  const sigGrades = Object.values(grades);
  const sigGrade = grades[4] || sigGrades[sigGrades.length - 1] || {name: '五阶'};
  const ownEvery = shopThrallOwnEverySeconds();
  const tempName = temper.name || (thrall.temper === undefined || thrall.temper === null ? '未知秉性' : thrall.temper);
  const tUid = shopThrallUid(thrall.uid);
  const g = Math.max(0, Math.min(4, Number(thrall.grade) || 0));
  const isActive = shopThrallUid(draft.active) === tUid;
  const moveName = kind.moveName || '';
  const moveDesc = kind.moveDesc || '';
  let html = '<section class="thrallDetail" aria-label="魔仆详情">';
  html += '<div class="thrallDetailHead"><div class="thrallDetailTitleWrap"><div class="thrallEyebrow">魔仆详情</div><h3 class="thrallDetailTitle" data-thrall-detail-title>' + esc(shopThrallNickname(thrall)) + '</h3><div class="thrallDetailChips"><span class="thrallGradeChip thrallGradeChip' + g + '">' + esc(grade.name || '阶位?') + '</span>' + (isBoss ? '<span class="thrallBossChip">首领魔仆</span>' : '') + (isActive ? '<span class="thrallActiveChip">出战中</span>' : '<span class="thrallIdleChip">待命中</span>') + '<span class="thrallTemperChip">' + esc(tempName) + '</span></div></div><div class="thrallDetailActions">' + (!isActive ? '<button type="button" class="thrallBtn thrallBtnGold" data-thrall-action="set-active" onclick="shopThrallSetActive(' + tUid + ')">设为出战</button>' : '') + '<button type="button" class="thrallBtn" data-thrall-action="reroll" onclick="shopThrallReroll(' + tUid + ')">随机属性</button><button type="button" class="thrallBtn thrallBtnDanger" data-thrall-action="remove-thrall" onclick="shopThrallRemove(' + tUid + ')">删除魔仆</button></div></div>';
  if (isBoss) {
    html += '<div class="thrallBossBanner"><div class="thrallBossBannerHead"><span class="thrallBossChip">首领</span><b>天生绝招 · ' + esc(moveName || '—') + '</b><span class="thrallBossCadence">' + esc(bossGradeName) + '起 · 每 ' + esc(shopThrallFormatSeconds(info.every)) + ' 秒自动施放</span></div><p>' + esc(moveDesc || '（目录没有绝招描述）') + '</p><small>鉴定：' + esc(bossGradeName) + '起有 ' + esc(shopThrallPercent(info.share)) + ' 概率落入首领池；天生绝招不占魔仆符文孔。</small></div>';
  } else {
    html += '<div class="thrallSkillBox"><div class="thrallSkillHead"><span class="thrallSectionTitle">自带招式</span><b>' + esc(moveName || '—') + '</b><span class="thrallSkillCadence">' + esc(sigGrade.name || '五阶') + '起 · 每 ' + esc(shopThrallFormatSeconds(ownEvery)) + ' 秒自动施放</span></div><p>' + esc(moveDesc || '（目录没有招式描述）') + '</p><small>低阶时主要靠普通攻击与符文技能；自带招式不占符文孔。</small></div>';
  }
  // Identity
  html += '<div class="thrallSection"><div class="thrallSectionHead"><span class="thrallSectionTitle">身份与秉性</span><span class="thrallSectionHint">直接改草稿，写入前不改存档</span></div>';
  html += '<div class="thrallFormGrid thrallIdentityGrid">';
  html += '<label class="thrallField thrallFieldKind"><span>种类</span><select class="thrallSelect" id="shopThrallEditKind" data-thrall-edit="kind" onchange="shopThrallChange(' + tUid + ',\'kind\',this.value)">' + shopThrallKindOptions(thrall.kind) + '</select></label>';
  html += '<label class="thrallField thrallFieldGrade"><span>阶位' + (isBoss ? '<small>首领至少' + esc(bossGradeName) + '</small>' : '') + '</span><select class="thrallSelect" id="shopThrallEditGrade" data-thrall-edit="grade" onchange="shopThrallChange(' + tUid + ',\'grade\',this.value)">' + shopThrallGradeOptions(thrall.grade, isBoss ? info.grade : 0) + '</select></label>';
  html += '<label class="thrallField thrallFieldTemper"><span>秉性</span><select class="thrallSelect" id="shopThrallEditTemper" data-thrall-edit="temper" onchange="shopThrallChange(' + tUid + ',\'temper\',this.value)">' + shopThrallTemperOptions(thrall.temper) + '</select></label>';
  html += '</div>';
  html += '<p class="thrallFieldNote">秉性说明：<b>' + esc(tempName) + '</b> — ' + esc(temper.desc || '（目录无说明）') + '</p>';
  if (isBoss) html += '<p class="thrallBossRuleNote">首领魔仆：选择首领种类时阶位自动提升到' + esc(bossGradeName) + '；不能把阶位降到' + esc(bossGradeName) + '以下。' + esc(bossGradeName) + '起每 ' + esc(shopThrallFormatSeconds(info.every)) + ' 秒自动施放天生绝招「' + esc(moveName || '—') + '」。</p>';
  html += '</div>';
  // Combat stats
  html += '<div class="thrallSection"><div class="thrallSectionHead"><span class="thrallSectionTitle">战斗属性</span><span class="thrallSectionHint">超出该阶范围会实时裁剪；强化只加等级，不改攻击 / 速度 / 成长</span></div>';
  html += '<div class="thrallFormGrid thrallStatGrid">';
  html += '<label class="thrallField"><span>强化等级 <small>0–20</small></span><input class="thrallInput" id="shopThrallEdit_level" data-thrall-edit="level" type="number" min="0" max="20" step="1" value="' + Math.max(0, Math.min(20, parseInt(thrall.level, 10) || 0)) + '" oninput="shopThrallFieldInput(' + tUid + ',\'level\',this)" onchange="shopThrallChange(' + tUid + ',\'level\',this.value)"><span class="thrallClampNote" id="thrallClamp_level" aria-live="polite"></span></label>';
  const statField = (key, label, step) => {
    const range = grade[key] || [0, 0];
    const rawValue = Number(thrall[key]);
    const value = Number.isFinite(rawValue) ? rawValue : (Number(range[0]) || 0);
    return '<label class="thrallField"><span>' + label + ' <small>范围 ' + esc(shopThrallNum(range[0])) + '–' + esc(shopThrallNum(range[1])) + '</small></span>' +
      '<input class="thrallInput" id="shopThrallEdit_' + key + '" data-thrall-edit="' + key + '" type="number" min="' + esc(String(range[0])) + '" max="' + esc(String(range[1])) + '" step="' + step + '" value="' + esc(shopThrallNum(value)) + '" oninput="shopThrallFieldInput(' + tUid + ',\'' + key + '\',this)" onchange="shopThrallChange(' + tUid + ',\'' + key + '\',this.value)"><span class="thrallClampNote" id="thrallClamp_' + key + '" aria-live="polite"></span></label>';
  };
  html += statField('atk', '攻击（%）', '0.1');
  html += statField('speed', '速度', '0.01');
  html += statField('growth', '成长', '0.01');
  html += '</div>';
  html += shopThrallPreviewHtml(thrall);
  html += '</div>';
  html += shopThrallSocketsHtml(draft, thrall);
  html += '</section>';
  return html;
}
function shopThrallNewRunePreviewHtml() {
  const state = shopThrallFormState();
  const base = state.base;
  if (!base) return '<div class="thrallNewRunePreview thrallNewRunePreviewEmpty">当前目录没有可用的魔仆符文技能。</div>';
  const effects = Array.isArray(base.effectByGrade) ? base.effectByGrade : [];
  const hit = effects.find(item => Number(item.grade) === state.grade) || effects[effects.length - 1] || {text: base.descriptionTemplate || ''};
  const gradeName = shopThrallRuneGradeName(state.grade);
  let html = '<div class="thrallNewRunePreview">';
  html += '<div class="thrallPreviewHead"><span class="thrallSectionTitle">当前品质效果预览</span><span class="thrallQBadge thrallQ' + state.grade + '" data-thrall-new-rune-quality>' + esc(gradeName) + '</span></div>';
  html += '<div class="thrallNewRunePreviewName">' + esc(base.name || state.id) + '<span class="thrallGroupChip">' + esc(shopThrallRuneGroupName(base.group)) + '</span>' + (base.legendOnly ? '<span class="thrallLegendChip">传说限定</span>' : '') + '</div>';
  html += '<p class="thrallRuneEffect" data-thrall-new-rune-preview>' + esc(hit.text || '') + '</p>';
  if (base.legendOnly) html += '<div class="thrallLegendLock">传说限定：新建时品质固定为传说，不能选普通 / 稀有。</div>';
  html += '</div>';
  return html;
}
function shopThrallNewRuneFormHtml() {
  const state = shopThrallFormState();
  const draft = shopThrallDraft || {thralls: []};
  const runeList = shopThrallRuneList();
  const order = shopThrallRuneGroupOrder();
  const groups = new Map();
  for (const group of order) groups.set(group, []);
  for (const rune of runeList) {
    if (!rune || !rune.id) continue;
    const key = rune.group || 'other';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(rune);
  }
  let options = '';
  for (const [group, items] of groups.entries()) {
    if (!items.length) continue;
    options += '<optgroup label="' + shopAttr(shopThrallRuneGroupName(group)) + '">';
    for (const rune of items) {
      options += '<option value="' + shopAttr(rune.id) + '"' + (rune.id === state.id ? ' selected' : '') + '>' + esc(rune.name || rune.id) + (rune.legendOnly ? '（仅传说）' : '') + '</option>';
    }
    options += '</optgroup>';
  }
  const legendOnly = !!(state.base && state.base.legendOnly);
  let gradeOptions = '';
  for (let grade = 0; grade <= 2; grade++) {
    const locked = legendOnly && grade !== 2;
    gradeOptions += '<option value="' + grade + '"' + (grade === state.grade ? ' selected' : '') + (locked ? ' disabled' : '') + '>' + esc(shopThrallRuneGradeName(grade)) + (locked ? '（限定）' : '') + '</option>';
  }
  let targetHtml = '';
  if (shopThrallNewSocket) {
    const thrall = shopThrallFindThrall(draft, shopThrallNewSocket.uid);
    if (thrall) {
      const occupied = !!shopThrallUid((thrall.sockets || [])[shopThrallNewSocket.index]);
      targetHtml = '<div class="thrallNewRuneTarget">新建后直接镶入：<b>' + esc(shopThrallNickname(thrall)) + ' · 孔 ' + (shopThrallNewSocket.index + 1) + '</b>' + (occupied ? '（替换原有符文，原符文回到符文库）' : '（当前为空孔）') + '</div>';
    }
  }
  const runeTotal = runeList.length;
  const actionLabel = targetHtml ? '新建并镶入' : '新建并放入符文库';
  let html = '<div class="thrallModalOverlay" data-thrall-modal="new-rune" onclick="if(event.target===this)shopThrallCloseRuneForm()"><section class="thrallNewRunePanel" id="shopThrallNewRunePanel" role="dialog" aria-modal="true" aria-labelledby="shopThrallNewRuneTitle">';
  html += '<div class="thrallNewRuneHead"><div><div class="thrallEyebrow">新建已有技能的符文实例</div><h3 id="shopThrallNewRuneTitle">＋ 新建魔仆符文</h3></div><button type="button" class="thrallBtn thrallBtnGhost thrallBtnSm" data-thrall-action="close-new-rune" onclick="shopThrallCloseRuneForm()">收起</button></div>';
  html += '<p class="thrallNewRuneLead">只能从游戏内置的 <b>' + runeTotal + '</b> 个魔仆符文技能中新建一枚实例：选择技能 + 品质即可。同一技能可以拥有多枚，分别镶给不同魔仆。</p>';
  html += '<p class="thrallNewRuneLimit">存档只能引用内置技能：这里不能新增 / 改写技能名称、冷却或数值；真正“全新自定义技能”无法通过本工坊写入存档，需要走模组内容定义。</p>';
  if (targetHtml) html += targetHtml;
  html += '<div class="thrallNewRuneGrid">';
  html += '<label class="thrallField thrallFieldWide"><span>技能 <small>内置 ' + runeTotal + ' 选 1</small></span><select id="shopThrallNewRune" class="thrallSelect" onchange="shopThrallRuneFormRuneChange(this.value)" aria-label="选择要新建的魔仆符文技能">' + options + '</select></label>';
  html += '<label class="thrallField"><span>品质</span><select id="shopThrallNewRuneGrade" class="thrallSelect" onchange="shopThrallRuneFormGradeChange(this.value)" aria-label="选择新符文的品质">' + gradeOptions + '</select></label>';
  html += '<div class="thrallNewRunePreviewWrap" id="shopThrallNewRunePreview">' + shopThrallNewRunePreviewHtml() + '</div>';
  html += '</div>';
  html += '<div class="thrallFormActions"><button type="button" class="thrallBtn thrallBtnPrimary" data-thrall-action="add-rune" onclick="shopThrallAddRune()">' + esc(actionLabel) + '</button> <button type="button" class="thrallBtn" data-thrall-action="cancel-new-rune" onclick="shopThrallCloseRuneForm()">取消</button></div>';
  html += '</section></div>';
  return html;
}
function shopThrallRuneCardHtml(draft, rune, runeIndex, idCounts) {
  const base = runeIndex[rune.id] || {name: rune.id, group: '', effectByGrade: [], descriptionTemplate: ''};
  const rUid = shopThrallUid(rune.uid);
  const g = Math.max(0, Math.min(2, Number(rune.grade) || 0));
  const gradeName = shopThrallRuneGradeName(g);
  const effect = shopThrallRuneEffect(rune) || base.descriptionTemplate || '';
  const owner = shopThrallRuneOwner(draft, rUid);
  const count = (idCounts && idCounts[rune.id]) || 1;
  const legendOnly = !!base.legendOnly;
  let gradeChoices = '';
  for (let v = 0; v <= 2; v++) {
    gradeChoices += '<option value="' + v + '"' + (v === g ? ' selected' : '') + (legendOnly && v !== 2 ? ' disabled' : '') + '>' + esc(shopThrallRuneGradeName(v)) + (legendOnly && v === 2 ? '（限定）' : '') + '</option>';
  }
  let html = '<article class="thrallRuneCard thrallQuality' + g + (owner ? ' thrallRuneEquipped' : '') + '" data-thrall-rune="' + rUid + '" data-rune-id="' + shopAttr(rune.id) + '" data-rune-grade="' + g + '">';
  html += '<div class="thrallRuneTop"><span class="thrallRuneSigil thrallQ' + g + '" aria-hidden="true">' + esc(String(base.name || rune.id || '符').slice(0, 1)) + '</span><div class="thrallRuneTitleWrap"><h4 class="thrallRuneName">' + esc(base.name || rune.id) + '</h4><div class="thrallRuneMeta"><span class="thrallQBadge thrallQ' + g + '" data-thrall-rune-quality-label>' + esc(gradeName) + '</span><span class="thrallGroupChip">' + esc(shopThrallRuneGroupName(base.group)) + '</span>' + (count > 1 ? '<span class="thrallDupChip" title="同名符文共 ' + count + ' 枚实例">同名 ×' + count + '</span>' : '') + (legendOnly ? '<span class="thrallLegendChip">传说限定</span>' : '') + '</div></div></div>';
  html += '<p class="thrallRuneEffect" data-thrall-rune-effect>' + esc(effect) + '</p>';
  if (owner) {
    html += '<div class="thrallRuneOwner thrallRuneOwnerOn"><span class="thrallOwnerDot" aria-hidden="true"></span>已镶嵌于 <b>' + esc(shopThrallNickname(owner.thrall)) + '</b> · 孔 ' + (owner.index + 1) + '</div>';
  } else {
    html += '<div class="thrallRuneOwner"><span class="thrallOwnerDot" aria-hidden="true"></span>在背包中 · 未装备</div>';
  }
  html += '<div class="thrallRuneControls"><label class="thrallRuneGradePick"><span>品质</span><select class="thrallSelect thrallSelectSm" data-thrall-rune-grade-select="' + rUid + '" aria-label="' + shopAttr((base.name || rune.id) + ' 的品质') + '"' + (legendOnly ? ' disabled' : '') + ' onchange="shopThrallRuneGradeChange(' + rUid + ',this.value)">' + gradeChoices + '</select></label>';
  html += '<span class="thrallRuneActions">';
  html += '<button type="button" class="thrallBtn thrallBtnSm" data-thrall-rune-copy="' + rUid + '" onclick="shopThrallRuneCopy(' + rUid + ')">＋ 再建一枚</button>';
  if (owner) {
    html += '<button type="button" class="thrallBtn thrallBtnSm" data-thrall-rune-unequip="' + rUid + '" onclick="shopThrallSocket(' + shopThrallUid(owner.thrall.uid) + ',' + owner.index + ',0)">卸下</button>';
    html += '<button type="button" class="thrallBtn thrallBtnSm thrallBtnDanger" data-thrall-rune-remove="' + rUid + '" disabled title="已装备的符文需先卸下再删除">删除</button>';
  } else {
    html += '<button type="button" class="thrallBtn thrallBtnSm thrallBtnDanger" data-thrall-rune-remove="' + rUid + '" onclick="shopThrallRemoveRune(' + rUid + ')">删除</button>';
  }
  html += '</span></div></article>';
  return html;
}
function shopThrallRuneLibraryHtml(draft) {
  const runeIndex = shopThrallRuneIndex();
  const runeList = shopThrallRuneList();
  const groupOrder = shopThrallRuneGroupOrder();
  const query = shopThrallRuneQuery.trim().toLowerCase();
  const quality = shopThrallRuneQuality;
  const groupFilter = shopThrallRuneGroup;
  const hasFilter = !!(query || quality !== '' || groupFilter);
  const filled = draft.thralls.reduce((n, thrall) => n + (Array.isArray(thrall.sockets) ? thrall.sockets.filter(socketUid => !!shopThrallUid(socketUid)).length : 0), 0);
  const idCounts = {};
  for (const rune of draft.runes) idCounts[rune.id] = (idCounts[rune.id] || 0) + 1;
  const matches = rune => {
    const base = runeIndex[rune.id] || {};
    if (groupFilter && (base.group || '') !== groupFilter) return false;
    if (quality !== '' && Number(rune.grade) !== Number(quality)) return false;
    if (!query) return true;
    const hay = [base.name || rune.id, rune.id, base.group || '', shopThrallRuneGroupName(base.group), base.descriptionTemplate || '']
      .concat((base.effectByGrade || []).map(item => item && item.text ? item.text : '')).join('\n').toLowerCase();
    return hay.includes(query);
  };
  const groups = new Map();
  for (const group of groupOrder) groups.set(group, []);
  for (const rune of draft.runes) {
    if (!matches(rune)) continue;
    const base = runeIndex[rune.id] || {};
    const group = base.group || 'other';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(rune);
  }
  let totalMatched = 0;
  for (const list of groups.values()) totalMatched += list.length;
  let html = '<section class="thrallRuneHero shopCard">';
  html += '<div class="thrallRuneHeroTop"><div><div class="thrallEyebrow">魔仆符文 · 符文库</div><h3 class="thrallRuneHeroTitle">符文库 <span class="thrallRuneHeroCount">' + draft.runes.length + ' 枚</span></h3><p class="thrallRuneHeroDesc">按分组浏览、搜索或筛选品质。已镶 ' + filled + ' 枚；同一技能可拥有多枚实例，当前品质决定效果。</p></div><button type="button" class="thrallBtn thrallBtnGold thrallBtnCta" data-thrall-action="new-rune" onclick="shopThrallOpenRuneForm()">＋ 新建魔仆符文</button></div>';
  html += '<div class="thrallRuneToolbar"><label class="thrallSearchWrap"><span class="thrallSearchIcon" aria-hidden="true">⌕</span><input type="search" id="shopThrallRuneSearch" class="thrallSearchInput" value="' + shopAttr(shopThrallRuneQuery) + '" placeholder="搜索符文名称或效果，例如：暴击、处刑…" aria-label="搜索魔仆符文名称或效果" oninput="shopThrallRuneSearchInput(this, event)" oncompositionend="shopThrallRuneSearchInput(this, event)"></label>';
  html += '<label class="thrallFilter"><span>分组</span><select id="shopThrallRuneGroup" class="thrallSelect" aria-label="按分组筛选符文" onchange="shopThrallRuneGroupChange(this.value)"><option value="">全部分组</option>' + groupOrder.map(group => '<option value="' + shopAttr(group) + '"' + (groupFilter === group ? ' selected' : '') + '>' + esc(shopThrallRuneGroupName(group)) + '</option>').join('') + '</select></label>';
  html += '<label class="thrallFilter"><span>品质</span><select id="shopThrallRuneQuality" class="thrallSelect" aria-label="按品质筛选符文" onchange="shopThrallRuneQualityChange(this.value)"><option value="">全部品质</option>' + [0, 1, 2].map(v => '<option value="' + v + '"' + (String(quality) === String(v) ? ' selected' : '') + '>' + esc(shopThrallRuneGradeName(v)) + '</option>').join('') + '</select></label>';
  if (hasFilter) html += '<button type="button" class="thrallBtn thrallBtnSm" data-thrall-action="clear-rune-filters" onclick="shopThrallRuneClearFilters()">清除筛选</button>';
  html += '<span class="thrallRuneResult" id="thrallRuneResult" aria-live="polite">' + (hasFilter ? '符合条件 ' + totalMatched + ' / ' + draft.runes.length + ' 枚' : '共 ' + draft.runes.length + ' 枚') + '</span>';
  html += '</div></section>';
  if (!draft.runes.length) {
    html += '<div class="thrallRuneEmpty shopCard"><b>符文库还是空的</b><span>点击上方「＋ 新建魔仆符文」，从游戏内置的 ' + runeList.length + ' 个技能里新建一枚；再到队伍详情把符文镶进魔仆孔位。</span><button type="button" class="thrallBtn thrallBtnGold" data-thrall-action="new-rune-empty" onclick="shopThrallOpenRuneForm()">＋ 新建魔仆符文</button></div>';
    return html;
  }
  if (!totalMatched) {
    html += '<div class="thrallRuneEmpty shopCard"><b>没有符合条件的符文</b><span>换个关键词，或清除筛选后再看。当前共 ' + draft.runes.length + ' 枚符文。</span><button type="button" class="thrallBtn" data-thrall-action="clear-rune-filters-empty" onclick="shopThrallRuneClearFilters()">清除筛选</button></div>';
    return html;
  }
  html += '<div class="thrallRuneGroups">';
  for (const group of groups.keys()) {
    const list = groups.get(group) || [];
    if (!list.length) continue;
    const open = !shopThrallRuneCollapsed[group];
    html += '<section class="thrallRuneGroup' + (open ? '' : ' thrallGroupCollapsed') + '" data-thrall-rune-group="' + shopAttr(group) + '">';
    html += '<button type="button" class="thrallRuneGroupHead" data-thrall-rune-group-toggle="' + shopAttr(group) + '" aria-expanded="' + (open ? 'true' : 'false') + '" onclick="shopThrallToggleRuneGroup(this.getAttribute(\'data-thrall-rune-group-toggle\'))"><span class="thrallGroupArrow" aria-hidden="true">' + (open ? '▾' : '▸') + '</span><span class="thrallGroupName">' + esc(shopThrallRuneGroupName(group)) + '</span><span class="thrallGroupCount">' + list.length + ' 枚</span></button>';
    if (open) {
      html += '<div class="thrallRuneGrid">';
      for (const rune of list) html += shopThrallRuneCardHtml(draft, rune, runeIndex, idCounts);
      html += '</div>';
    }
    html += '</section>';
  }
  html += '</div>';
  return html;
}
function shopRenderThralls() {
  const body = el('shopBody');
  if (!body) return;
  if (!shopSave || !shopSave.ok) { body.innerHTML = '<p class="empty">正在读取工坊数据…</p>'; return; }
  if (!shopThrallDoc()) { body.innerHTML = '<div class="shopCard"><div class="hint">魔仆</div><p class="empty">当前工坊目录没有魔仆数据。</p></div>'; return; }
  const draft = shopThrallEnsureDraft();
  if (!draft) { body.innerHTML = '<p class="empty">正在读取魔仆…</p>'; return; }
  if (shopThrallView !== 'runes') shopThrallView = 'team';
  shopThrallNormalize(draft);
  let selected = shopThrallFindThrall(draft, shopThrallSelected);
  if (!selected) {
    selected = shopThrallFindThrall(draft, draft.active) || draft.thralls[0] || null;
    shopThrallSelected = selected ? shopThrallUid(selected.uid) : 0;
  }
  if (shopThrallNewSocket) {
    const target = shopThrallFindThrall(draft, shopThrallNewSocket.uid);
    const index = parseInt(shopThrallNewSocket.index, 10);
    if (!target || !Number.isInteger(index) || index < 0 || index >= (target.sockets || []).length) shopThrallNewSocket = null;
  }
  shopThrallFormState();
  const kinds = shopThrallKinds();
  const tempers = shopThrallTempers();
  const normalKinds = shopThrallNormalKindList();
  const bossKinds = shopThrallBossKindList();
  if (!shopThrallFormKind || !kinds[shopThrallFormKind]) shopThrallFormKind = normalKinds.length ? normalKinds[0].id : (bossKinds[0] ? bossKinds[0].id : '');
  if (!shopThrallFormTemper || !tempers[shopThrallFormTemper]) shopThrallFormTemper = Object.keys(tempers)[0] || '';
  let html = '<div class="thrallPage" data-thrall-view="' + shopThrallView + '">';
  html += shopThrallHeroHtml(draft, kinds);
  html += shopThrallSubtabsHtml(draft);
  if (shopThrallView === 'runes') {
    html += '<div class="thrallPanel" role="tabpanel" id="thrallPanelRunes" aria-labelledby="thrallTabRunes">' + shopThrallRuneLibraryHtml(draft) + '</div>';
  } else {
    html += '<div class="thrallPanel" role="tabpanel" id="thrallPanelTeam" aria-labelledby="thrallTabTeam">' + shopThrallAddFormHtml() + '<div class="thrallTeamGrid">' + shopThrallRosterHtml(draft) + shopThrallDetailHtml(draft, selected) + '</div></div>';
  }
  if (shopThrallNewOpen) html += shopThrallNewRuneFormHtml();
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
  bag: '随身背包 / 场外背包（每级 +2 格）', vigor: '体魄', purse: '行囊', craft: '锻造', insight: '灵感',
  satchel: '老主顾', gallery: '展示墙', start_gold: '开局钱袋', start_rune: '开局符文',
  start_socket: '开局免费强化', ws_guard: '回火铁砧', ws_transfer: '转移省料', ws_salvage: '分解多退',
  ws_reroll: '重抽签筒', ws_shelf: '多一格货架', ws_bell: '换货铃', ws_relic: '神器进货',
  ws_spire_bag: '塔内背包（每级 +4 格）',
  ws_spire_gear: '塔的仓库：装备（容量 +20）', ws_spire_runes: '塔的仓库：符文（容量 +40）',
};
const SHOP_META_RANK_ORDER = [
  'bag', 'vigor', 'purse', 'craft', 'insight', 'satchel', 'gallery',
  'start_gold', 'start_rune', 'start_socket', 'ws_guard', 'ws_transfer', 'ws_salvage',
  'ws_reroll', 'ws_shelf', 'ws_bell', 'ws_relic', 'ws_spire_bag', 'ws_spire_gear', 'ws_spire_runes',
];
function shopMetaRankLimit(key) {
  const fixed = {
    vigor: 10, purse: 3, craft: 5, insight: 3, satchel: 4, gallery: 2,
    ws_guard: 2, ws_transfer: 2, ws_salvage: 2, ws_reroll: 4, ws_shelf: 1, ws_bell: 2, ws_relic: 2,
    ws_spire_bag: 999, ws_spire_gear: 999, ws_spire_runes: 999, start_gold: 1, start_rune: 1, start_socket: 1,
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
  const metaVersion = (shopCatalog && shopCatalog.version) || gameVersion || '';
  let html = '<div class="shopCard"><div class="hint">养成与材料' + (metaVersion ? '（' + esc(metaVersion) + '）' : '') + '</div>' +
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
  shopRequestApply(shopExtraSpec({'feats.looks': draft}));
}
function shopRenderLooks() {
  const body = el('shopBody');
  if (!shopSave || !shopSave.ok) { body.innerHTML = '<p class="empty">正在读取工坊数据…</p>'; return; }
  const doc = shopLookDoc();
  if (!doc) { body.innerHTML = '<div class="shopCard"><div class="hint">角色与外观</div><p class="empty">当前工坊目录没有 ' + esc((shopCatalog && shopCatalog.version) || '1.3.0') + ' 外观/角色数据。</p></div>'; return; }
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
    '<div class="hint">' + esc((shopCatalog && shopCatalog.version) || '1.3.0') + ' 正常流程：<code>throne_top = max(open, 1 if hell_cleared else 0)</code>，最多 5 阶；开启出战（<code>on=true</code>）时游戏会要求当前难度为地狱，并把当前阶限制在已开放范围内。这里保存 <code>on=true</code> 时会像游戏内一样同时把当前难度设为地狱（需要已开放地狱）。</div>' +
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
  html += '<div class="shopCard"><div class="row"><strong>护符发现（[charms] open）</strong><span class="hint">仅用于记录/同步已发现护符；' + esc((shopCatalog && shopCatalog.version) || '1.3.0') + ' 所有护符 unlock=0，这个列表目前不改变战斗效果。</span></div><div class="lookGrid">';
  for (const [id, name] of SHOP_CHARMS) {
    html += '<div class="lookItem"><div><b>' + esc(name) + '</b> <small>' + esc(id) + '</small></div><label class="metaInline"><input type="checkbox" ' + (draft.charms.includes(id) ? 'checked ' : '') + 'onchange="shopThroneToggleCharm(\'' + shopAttr(id) + '\')"> 已发现</label></div>';
  }
  html += '</div><div class="shopActions"><button type="button" ' + (disabled ? 'disabled' : '') + ' onclick="shopThroneSave()">写入灰烬王座 / 护符</button> <button type="button" onclick="shopThroneDiscard()">放弃草稿 / 重新读取</button></div></div>';
  body.innerHTML = html;
}
