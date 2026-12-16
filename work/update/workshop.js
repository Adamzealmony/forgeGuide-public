/* 锻炉手册 · 高塔工坊 / 存档工作台
 * Loaded after the main manual script. Native side injects the catalog and
 * save summaries, and handles the actual file writes.
 */
let shopCatalog = null, shopSave = null;
let shopOverlayOpen = false, shopTabName = 'save';
let shopBusy = false, shopNoticeText = '';
let shopSelectedGear = null, shopGearFilter = '', shopGearSlotFilter = '';
let shopPendingRestore = null;
let shopCreate = null, shopCreatePreview = null, shopCreatePendingClone = null;
let shopRune = null, shopRunePreview = null;
let shopBuildMode = 'combo', shopBuildPreview = null;
let shopBuildCombos = [], shopBuildCrestTargets = {}, shopBuildComboFilter = '';
let shopBuildCrestStrategy = 'spread';
let shopBuildRecommendBases = false, shopBuildInitialized = false;
let shopBuildComboWatchTimer = 0;
let shopBuildComboWatchInput = null;
let shopBuildRuneReq = {}, shopBuildRunePickerSlot = '', shopBuildRunePickerFilter = '', shopBuildRunePickerGroup = '';
let shopBuildRunePickerWatchTimer = 0;
let shopBuildRunePickerWatchInput = null;
let shopBuildBaseOverrides = {};
let shopBuildBasePicker = null;
let shopBuildBasePickerFilter = '', shopBuildBasePickerGroup = '';
let shopBuildBasePickerWatchTimer = 0;
let shopBuildBasePickerWatchInput = null;
let shopScalarPreview = null;
let shopRuneIndexCache = null, shopCrestNameCache = null;
let fgTipTarget = null, fgTipShowTimer = 0, fgTipHideTimer = 0;

let SHOP_ELEMENTS = ['火焰', '寒冰', '剧毒', '雷霆', '流血'];
let SHOP_SLOTS = ['weapon', 'head', 'body', 'boots'];
const SHOP_WORKSHOP_MIN_FLOOR = 200;

function shopAttr(value) {
  return esc(value).replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function fgTipHideNow() {
  if (fgTipShowTimer) { clearTimeout(fgTipShowTimer); fgTipShowTimer = 0; }
  if (fgTipHideTimer) { clearTimeout(fgTipHideTimer); fgTipHideTimer = 0; }
  if (fgTipTarget) {
    fgTipTarget.removeAttribute('aria-describedby');
    fgTipTarget = null;
  }
  const tip = document.getElementById('fgTip');
  if (tip) {
    tip.hidden = true;
    tip.textContent = '';
    tip.style.left = '0px';
    tip.style.top = '0px';
    tip.style.visibility = '';
  }
}
function fgTipPosition(target) {
  const tip = document.getElementById('fgTip');
  if (!tip || tip.hidden) return false;
  const rect = target.getBoundingClientRect();
  if (!rect.width && !rect.height) return false;
  if (rect.bottom < 0 || rect.top > window.innerHeight || rect.right < 0 || rect.left > window.innerWidth) return false;
  const gap = 10, margin = 10;
  const width = tip.offsetWidth, height = tip.offsetHeight;
  let left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
  let top = rect.bottom + gap;
  if (top + height > window.innerHeight - margin) {
    const above = rect.top - height - gap;
    top = above >= margin ? above : Math.max(margin, window.innerHeight - height - margin);
  }
  tip.style.left = Math.round(left) + 'px';
  tip.style.top = Math.round(top) + 'px';
  tip.style.visibility = 'visible';
  return true;
}
function fgTipShow(target) {
  if (!target || !target.isConnected) return;
  const title = target.dataset.tipTitle || '';
  const body = target.dataset.tip || '';
  if (!title && !body) return;
  const tip = document.getElementById('fgTip');
  if (!tip) return;
  if (fgTipShowTimer) { clearTimeout(fgTipShowTimer); fgTipShowTimer = 0; }
  if (fgTipHideTimer) { clearTimeout(fgTipHideTimer); fgTipHideTimer = 0; }
  if (fgTipTarget && fgTipTarget !== target) fgTipTarget.removeAttribute('aria-describedby');
  fgTipTarget = target;
  tip.textContent = '';
  tip.hidden = false;
  tip.style.left = '0px';
  tip.style.top = '0px';
  tip.style.visibility = 'hidden';
  if (title) {
    const head = document.createElement('div');
    head.className = 'fgTipTitle';
    head.textContent = title;
    tip.appendChild(head);
  }
  if (body) {
    const content = document.createElement('div');
    content.className = 'fgTipBody';
    content.textContent = body;
    tip.appendChild(content);
  }
  target.setAttribute('aria-describedby', 'fgTip');
  if (!fgTipPosition(target)) fgTipHideNow();
}
function fgTipScheduleShow(target) {
  if (!target || fgTipTarget === target) return;
  if (fgTipShowTimer) clearTimeout(fgTipShowTimer);
  if (fgTipHideTimer) { clearTimeout(fgTipHideTimer); fgTipHideTimer = 0; }
  fgTipShowTimer = setTimeout(function() {
    fgTipShowTimer = 0;
    fgTipShow(target);
  }, 180);
}
function fgTipScheduleHide() {
  if (fgTipShowTimer) { clearTimeout(fgTipShowTimer); fgTipShowTimer = 0; }
  if (fgTipHideTimer) clearTimeout(fgTipHideTimer);
  fgTipHideTimer = setTimeout(function() {
    fgTipHideTimer = 0;
    fgTipHideNow();
  }, 160);
}
function fgTipTrigger(node) {
  return node && node.closest ? node.closest('[data-tip]') : null;
}
function fgTipBind() {
  if (document.documentElement.dataset.fgTipBound === '1') return;
  document.documentElement.dataset.fgTipBound = '1';
  document.addEventListener('mouseover', function(event) {
    const trigger = fgTipTrigger(event.target);
    if (!trigger) return;
    if (fgTipTarget === trigger) {
      if (fgTipHideTimer) { clearTimeout(fgTipHideTimer); fgTipHideTimer = 0; }
      return;
    }
    fgTipScheduleShow(trigger);
  });
  document.addEventListener('mouseout', function(event) {
    const trigger = fgTipTrigger(event.target);
    if (!trigger) return;
    const to = event.relatedTarget;
    const tip = document.getElementById('fgTip');
    if (to && (trigger.contains(to) || (tip && tip.contains(to)))) return;
    if (trigger === fgTipTarget && trigger.classList.contains('tipInfo') && document.activeElement === trigger) return;
    fgTipScheduleHide();
  });
  document.addEventListener('focusin', function(event) {
    const trigger = fgTipTrigger(event.target);
    if (trigger && trigger.classList.contains('tipInfo')) fgTipShow(trigger);
  });
  document.addEventListener('focusout', function(event) {
    const trigger = fgTipTrigger(event.target);
    if (!trigger || !trigger.classList.contains('tipInfo') || fgTipTarget !== trigger) return;
    if (fgTipHideTimer) clearTimeout(fgTipHideTimer);
    const current = trigger;
    fgTipHideTimer = setTimeout(function() {
      fgTipHideTimer = 0;
      if (fgTipTarget !== current) return;
      if (document.activeElement === current) return;
      const tip = document.getElementById('fgTip');
      if (tip && !tip.hidden && tip.matches && tip.matches(':hover')) return;
      fgTipHideNow();
    }, 140);
  });
  const tip = document.getElementById('fgTip');
  if (tip) {
    tip.addEventListener('mouseenter', function() {
      if (fgTipHideTimer) { clearTimeout(fgTipHideTimer); fgTipHideTimer = 0; }
    });
    tip.addEventListener('mouseleave', function() {
      if (fgTipTarget && document.activeElement === fgTipTarget && fgTipTarget.classList.contains('tipInfo')) return;
      fgTipScheduleHide();
    });
  }
  const reposition = function() {
    if (!fgTipTarget) return;
    const activeTip = document.getElementById('fgTip');
    if (!activeTip || activeTip.hidden) return;
    if (!fgTipTarget.isConnected || !fgTipPosition(fgTipTarget)) fgTipHideNow();
  };
  document.addEventListener('scroll', reposition, true);
  window.addEventListener('resize', reposition);
  window.addEventListener('blur', fgTipHideNow);
}
function shopNum(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
function shopRule(name, fallback) {
  const spire = shopCatalog && shopCatalog.spire;
  return spire && spire[name] !== undefined && spire[name] !== null ? spire[name] : fallback;
}
function shopRuleNumber(name, fallback) {
  const n = Number(shopRule(name, fallback));
  return Number.isFinite(n) ? n : fallback;
}
function shopRollMin() {
  const roll = shopRule('roll', [0.5, 1.2]);
  const n = Number(roll && roll[0]);
  return Number.isFinite(n) ? n : 0.5;
}
function shopRollMax() {
  const roll = shopRule('roll', [0.5, 1.2]);
  const n = Number(roll && roll[1]);
  return Number.isFinite(n) ? n : 1.2;
}
function shopMaxLines() { return shopRuleNumber('maxLines', 6); }
function shopMaxEnhance() { return shopRuleNumber('maxEnhance', 10); }
function shopMaxGrade() {
  const grades = shopRule('grades', []);
  return Array.isArray(grades) && grades.length ? grades.length - 1 : 4;
}
function shopMaxRuneGrade() {
  const grades = shopRule('runeGrades', []);
  return Array.isArray(grades) && grades.length ? grades.length - 1 : 2;
}
function shopLegendRuneGrade() { return shopRuleNumber('legendRuneGrade', shopMaxRuneGrade()); }
function shopRuneCrestMinGrade() { return shopRuleNumber('runeCrestMinGrade', 1); }
function shopApexMinEnhance() { return shopRuleNumber('apexMinEnhance', 4); }
function shopCrest10MinEnhance() { return shopRuleNumber('crest10MinEnhance', shopMaxEnhance()); }
function shopNameMax() { return shopRuleNumber('nameMax', 24); }
function shopDefaultRuneEffect() {
  const configured = shopRule('defaultRuneEffect', '');
  if (configured) return configured;
  const effects = shopRule('runeEffects', {});
  const keys = Object.keys(effects || {});
  return keys[0] || 'level_up';
}
function shopAnyCrestEffect() { return String(shopRule('anyCrestEffect', 'any_crest')); }
function shopEchoCrestEffect() { return String(shopRule('echoCrestEffect', 'echo_crest')); }
function shopOwnCrestEffect() { return String(shopRule('ownCrestEffect', 'own_crest')); }
function shopSocketCountMax() {
  const levels = shopRule('socketLevels', [3, 6, 9]);
  return Array.isArray(levels) && levels.length ? levels.length : 3;
}
function shopElementNames() {
  const elements = shopRule('elements', null);
  return Array.isArray(elements) && elements.length ? elements : SHOP_ELEMENTS;
}
function shopSlotIds() {
  const slots = shopRule('slots', null);
  return Array.isArray(slots) && slots.length ? slots : SHOP_SLOTS;
}
function shopWriteBlockReason() {
  if (!shopSave || !shopSave.ok) return '存档尚未读取';
  if (shopSave.gameRunning) return '游戏正在运行，请先完全退出游戏';
  if (shopExternalWriteBlock) return shopExternalWriteBlock;
  if (shopSave.writeSupported === false) return shopSave.writeBlockedReason || '当前游戏或存档版本尚未验证';
  if (shopCatalog && gameVersion && shopCatalog.version !== gameVersion) return '工坊数据版本 ' + shopCatalog.version + ' 与游戏 ' + gameVersion + ' 不一致';
  return '';
}
function shopWriteBlocked() { return !!shopWriteBlockReason(); }
function shopWriteNotice() {
  if (!shopSave || !shopSave.ok || !shopSave.writeSupported) return '';
  return shopSave.writeMode === 'compatible' ? (shopSave.writeNotice || '当前版本按兼容模式写入') : '';
}
function shopStamp(ns) {
  if (!ns) return '';
  const d = new Date(Number(ns) / 1e6);
  const p = x => String(x).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function shopHours(seconds) {
  const n = Number(seconds) || 0;
  return (n / 3600).toFixed(1) + ' 小时';
}

/* ---------- data helpers ---------- */

function shopRuneIndex() {
  if (!shopRuneIndexCache || shopRuneIndexCache.version !== gameVersion) {
    const map = {};
    for (const o of data[0]) map[o.k] = o;
    shopRuneIndexCache = {version: gameVersion, map};
  }
  return shopRuneIndexCache.map;
}
function shopCrestToId() {
  if (!shopCrestNameCache || shopCrestNameCache.catalog !== shopCatalog) {
    const map = {};
    if (shopCatalog) for (const [id, name] of Object.entries(shopCatalog.crests)) {
      map[name] = id;
      map[name.replace('纹章', '')] = id;
    }
    shopCrestNameCache = {catalog: shopCatalog, map};
  }
  return shopCrestNameCache.map;
}
function shopCrestName(id) {
  return shopCatalog && shopCatalog.crests[id] ? shopCatalog.crests[id] : (id || '');
}
function shopItem(key) { return shopCatalog && shopCatalog.items[key] || null; }
function shopLook(key) { return shopCatalog && shopCatalog.looks[key] || null; }
function shopAffix(id) {
  if (!shopCatalog) return null;
  return shopCatalog.affixes.find(a => a.id === id) || null;
}
function shopApex(id) { return shopCatalog && shopCatalog.apex[id] || null; }
function shopGradeName(g) {
  const x = shopCatalog && shopCatalog.spire.grades[g];
  return x ? x.n : ('品质 ' + g);
}
function shopRuneGradeName(g) {
  const x = shopCatalog && shopCatalog.spire.runeGrades[g];
  return x || ('等级 ' + g);
}
function shopBaseName(key) {
  const item = shopItem(key);
  return item ? item.n : key;
}
function shopGearTitle(gear) {
  if (!gear) return '';
  return gear.custom || shopBaseName(gear.base);
}
function shopGearSlot(gear) {
  const item = gear && shopItem(gear.base);
  return item ? item.slot : '';
}
function shopSlotName(slot) {
  return (shopCatalog && shopCatalog.spire.slotNames[slot]) || slot;
}
function shopRuneByUid(uid) {
  if (!shopSave || !shopSave.ok) return null;
  return shopSave.spire.runes.find(r => r.uid === uid) || null;
}
function shopRuneBase(rune) {
  return shopRuneIndex()[rune.key] || null;
}
function shopRuneLabel(rune) {
  const base = shopRuneBase(rune);
  const name = base ? base.n : rune.key;
  const extra = [];
  if (rune.crest) extra.push(shopCrestName(rune.crest));
  if (rune.effect === shopAnyCrestEffect()) extra.push('附加纹章 ' + shopCrestName(rune.effect_crest));
  else if (rune.effect) extra.push((shopCatalog && shopCatalog.spire.runeEffects[rune.effect]) || rune.effect);
  return name + ' · ' + shopRuneGradeName(rune.grade) + (extra.length ? ' · ' + extra.join(' / ') : '') + ' #' + rune.uid;
}
function shopRuneEffects(rune) {
  const parts = [];
  if (rune.crest) parts.push('附加纹章：' + shopCrestName(rune.crest));
  if (rune.effect === shopAnyCrestEffect()) parts.push('附加纹章：' + shopCrestName(rune.effect_crest));
  else if (rune.effect) parts.push((shopCatalog && shopCatalog.spire.runeEffects[rune.effect]) || rune.effect);
  const base = shopRuneBase(rune);
  if (base && base.a && base.a.length) parts.push('本体纹章：' + base.a.join('、'));
  return parts.join('；');
}
function shopRuneCrests(rune) {
  const out = [];
  const base = shopRuneBase(rune);
  const toId = shopCrestToId();
  const addBaseCrest = name => {
    if (!name) return;
    const id = toId[name] || toId[name.replace('纹章', '')];
    if (id && shopCatalog && shopCatalog.crests[id]) out.push(id);
  };
  if (base && base.a) for (const name of base.a) addBaseCrest(name);
  if (rune.crest) out.push(rune.crest);
  if (rune.effect === shopEchoCrestEffect()) {
    if (rune.crest) out.push(rune.crest);
  } else if (rune.effect === shopOwnCrestEffect()) {
    if (base && base.a) for (const name of base.a) addBaseCrest(name);
  } else if (rune.effect === shopAnyCrestEffect()) {
    if (rune.effect_crest) out.push(rune.effect_crest);
  }
  return out;
}
function shopGearSockets(gear) {
  return (gear.sockets || []).map(uid => uid ? shopRuneByUid(uid) : null);
}
function shopGearCrestCounts(gearList) {
  const counts = {};
  const add = id => { if (id) counts[id] = (counts[id] || 0) + 1; };
  for (const gear of gearList) {
    if (!gear) continue;
    if (gear.crest10) add(gear.crest10);
    for (const uid of gear.sockets || []) {
      const rune = shopRuneByUid(uid);
      if (rune) for (const id of shopRuneCrests(rune)) add(id);
    }
  }
  return counts;
}
function shopComboReq(combo) {
  const req = {};
  const toId = shopCrestToId();
  for (const m of (combo.c || '').matchAll(/([^\s+]+)\s*×(\d+)/g)) {
    const id = toId[m[1]] || toId[m[1].replace('纹章', '')];
    if (id) req[id] = (req[id] || 0) + Number(m[2]);
  }
  return req;
}
function shopComboActive(combo, counts) {
  const req = shopComboReq(combo);
  return Object.entries(req).every(([id, n]) => (counts[id] || 0) >= n);
}
function shopActiveCombos(counts) {
  return data[3].filter(o => shopComboActive(o, counts));
}
function shopLoadoutGearList() {
  if (!shopSave || !shopSave.ok) return [];
  const byUid = {};
  for (const g of shopSave.spire.gear) byUid[g.uid] = g;
  const out = [];
  for (const slot of shopSlotIds()) {
    const uid = shopSave.spire.loadout && shopSave.spire.loadout[slot];
    const gear = uid ? byUid[uid] : null;
    if (gear) out.push(gear);
  }
  return out;
}
function shopCurrentGear(slot) {
  if (!shopSave || !shopSave.ok) return null;
  const uid = shopSave.spire.loadout && shopSave.spire.loadout[slot];
  if (!uid) return null;
  return shopSave.spire.gear.find(g => g.uid === uid) || null;
}
function shopCurrentCounts() {
  return shopGearCrestCounts(shopLoadoutGearList());
}
function shopCountsText(counts) {
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([id, n]) => shopCrestName(id).replace('纹章', '') + ' ×' + n).join(' · ');
}
function shopScrollSnapshot() {
  const body = el('shopBody');
  const list = document.querySelector('.shopList');
  const combo = document.querySelector('.buildComboList');
  const runeList = document.querySelector('.buildRuneList');
  return {
    body: body ? body.scrollTop : 0,
    list: list ? list.scrollTop : 0,
    combo: combo ? combo.scrollTop : 0,
    runeList: runeList ? runeList.scrollTop : 0
  };
}
function shopRestoreScroll(snapshot) {
  if (!snapshot) return;
  const body = el('shopBody');
  if (body) body.scrollTop = snapshot.body || 0;
  const list = document.querySelector('.shopList');
  if (list) list.scrollTop = snapshot.list || 0;
  const combo = document.querySelector('.buildComboList');
  if (combo) combo.scrollTop = snapshot.combo || 0;
  const runeList = document.querySelector('.buildRuneList');
  if (runeList) runeList.scrollTop = snapshot.runeList || 0;
}
function shopActiveCombosBox(counts) {
  const active = shopActiveCombos(counts);
  return '<div class="shopCard"><div class="hint">当前纹章</div><div>' + (shopCountsText(counts) || '无') + '</div>' +
    '<div class="hint" style="margin-top:8px">已激活共鸣 ' + active.length + ' / ' + data[3].length + '</div>' +
    (active.length ? active.map(o => '<div class="lineText"><span class="pill">' + esc(o.n) + '</span> ' + esc(o.d) + '</div>').join('') : '<div class="hint">无</div>') + '</div>';
}

/* ---------- affix display ---------- */

function shopFormatAffix(def, value) {
  if (!def || !def.text) return String(value);
  if (def.element) return def.text.replaceAll('{0}', String(value));
  const template = def.text;
  const fmt = x => {
    const n = Number(x);
    if (Math.abs(n - Math.round(n)) < 0.00001) return String(Math.round(n));
    return String(n);
  };
  if (value < 0) {
    const size = Math.abs(value);
    if (template.includes('+{0}')) return template.replaceAll('+{0}', '-{0}').replaceAll('{0}', fmt(size));
    if (template.includes('-{0}')) return template.replaceAll('-{0}', '+{0}').replaceAll('{0}', fmt(size));
    return template.replaceAll('{0}', fmt(value));
  }
  if (def.signed && !template.includes('+{0}')) return template.replaceAll('{0}', '+' + fmt(value));
  return template.replaceAll('{0}', fmt(value));
}
function shopLineText(line, gear) {
  if (!shopCatalog) return '';
  if (line.id === 'sp_element') {
    return '赋予武器元素：' + (SHOP_ELEMENTS[(line.element || 1) - 1] || line.element || 1);
  }
  const affix = shopAffix(line.id);
  if (!affix) return line.id;
  const grade = Number(gear.grade) || 0;
  const scale = (shopCatalog.spire.gradeScale[grade] || 1) * (Number(line.roll) || shopRollMax());
  const parts = [];
  for (const grant of affix.grants) {
    const base = grant[1];
    const fixed = grant.length > 2 && grant[2] === 'fixed';
    let value = base;
    if (!fixed) {
      value = Math.sign(base) * Math.ceil(Math.abs(base) * scale * 10000) / 10000;
    }
    const def = shopCatalog.affixDefs[grant[0]];
    parts.push(shopFormatAffix(def, value));
  }
  return parts.join('，') || line.id;
}
function shopLineName(line) {
  const affix = shopAffix(line.id);
  return affix ? affix.name : line.id;
}
function shopApexText(id) {
  const apex = shopApex(id);
  if (!apex) return id || '';
  return apex.text.replaceAll('{0}', String(apex.min));
}

/* ---------- request plumbing ---------- */

function shopSetNotice(text) {
  shopNoticeText = text || '';
  const node = el('shopNotice');
  if (node) node.textContent = shopNoticeText;
}
function shopPost(action, extra) {
  const handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.save;
  if (!handler) {
    shopSetNotice('当前环境无法连接存档服务。');
    return false;
  }
  handler.postMessage(Object.assign({action}, extra || {}));
  return true;
}
function shopRequestCatalog() {
  shopPost('catalog');
}
function shopRequestRead() {
  shopPost('read');
}
function shopRequestApply(spec) {
  if (!shopSave || !shopSave.ok) return;
  if (shopSave.gameRunning) { shopSetNotice('游戏正在运行，请先完全退出游戏再写入。'); return; }
  const block = shopWriteBlockReason();
  if (block) { shopSetNotice(block + '。'); return; }
  if (shopBusy) return;
  shopBusy = true;
  shopSetNotice('正在写入并校验…');
  shopRender();
  shopPost('apply', {spec: Object.assign({}, spec, {gameVersion})});
}
function shopRequestRestore(name) {
  if (!shopSave || !shopSave.ok) return;
  if (shopSave.gameRunning) { shopSetNotice('游戏正在运行，请先完全退出游戏再恢复备份。'); return; }
  const block = shopWriteBlockReason();
  if (block) { shopSetNotice(block + '。'); return; }
  if (shopBusy) return;
  shopBusy = true;
  shopSetNotice('正在恢复备份并校验…');
  shopRender();
  shopPost('restore', {name});
}
function shopRequestBackup() {
  if (shopBusy) return;
  shopBusy = true;
  shopSetNotice('正在备份当前存档…');
  shopRender();
  if (!shopPost('backup')) {
    shopBusy = false;
    shopRender();
  }
}

/* ---------- native callbacks ---------- */

function installWorkshopCatalog(payload) {
  shopCatalog = payload || null;
  shopCrestNameCache = null;
  if (shopCatalog && shopCatalog.spire) {
    if (Array.isArray(shopCatalog.spire.elements) && shopCatalog.spire.elements.length) SHOP_ELEMENTS = shopCatalog.spire.elements;
    if (Array.isArray(shopCatalog.spire.slots) && shopCatalog.spire.slots.length) SHOP_SLOTS = shopCatalog.spire.slots;
  }
  if (shopOverlayOpen) shopRender();
}
function refreshSave(payload) {
  shopSave = payload || {ok: false, error: '读取存档失败'};
  shopBusy = false;
  shopUpdateEntry();
  if (payload && payload.ok) {
    if (payload.restoredFrom) {
      shopSetNotice('已恢复备份 ' + payload.restoredFrom + '。恢复前已新建备份：' + payload.backup);
    } else if (payload.backup) {
      const gear = (payload.addedGear || []).length;
      const runes = (payload.addedRunes || []).length;
      shopSetNotice('已写入。备份：' + payload.backup + (gear || runes ? '；新增装备 ' + gear + ' 件、符文 ' + runes + ' 枚。' : '。'));
    }
    if (shopSelectedGear && !shopSave.spire.gear.some(g => g.uid === shopSelectedGear)) shopSelectedGear = null;
    if (!payload.restoredFrom && !payload.backup) shopSetNotice('');
  } else {
    shopSetNotice((payload && payload.error) || '读取存档失败');
  }
  shopCreatePreview = null;
  shopBuildPreview = null;
  shopRunePreview = null;
  shopScalarPreview = null;
  if (shopOverlayOpen) shopRender();
}
function refreshBackup(payload) {
  shopBusy = false;
  if (payload && payload.ok && payload.manualBackup) {
    if (shopSave && shopSave.ok) {
      shopSave.backups = payload.backups || shopSave.backups;
      if (typeof payload.gameRunning === 'boolean') shopSave.gameRunning = payload.gameRunning;
    }
    shopSetNotice(
      '已备份当前存档：' + payload.backup
      + (payload.gameRunning ? '（游戏运行中，退出游戏后可再备份一次）' : '')
      + '。'
    );
  } else {
    shopSetNotice((payload && payload.error) || '备份失败');
  }
  if (shopOverlayOpen) shopRender();
}

/* ---------- top level overlay ---------- */

function shopWorkshopLockReason() {
  if (!shopSave) return '正在读取高塔存档';
  if (!shopSave.ok) return '未读取到高塔存档';
  const floor = Number(shopSave.spire && shopSave.spire.best_floor);
  if (!Number.isFinite(floor) || floor < SHOP_WORKSHOP_MIN_FLOOR) {
    return '需要高塔最高层达到 ' + SHOP_WORKSHOP_MIN_FLOOR + ' 层（当前 ' + (Number.isFinite(floor) ? floor : 0) + ' 层）';
  }
  return '';
}
function shopUpdateEntry() {
  const button = el('shopBtn');
  const hint = el('shopLockHint');
  const reason = shopWorkshopLockReason();
  if (button) {
    button.disabled = !!reason;
    button.classList.toggle('locked', !!reason);
    button.textContent = reason ? '高塔工坊 🔒' : '高塔工坊';
    if (reason) {
      button.setAttribute('aria-label', '高塔工坊未解锁：' + reason);
      button.setAttribute('title', '高塔工坊未解锁：' + reason);
    } else {
      button.removeAttribute('aria-label');
      button.removeAttribute('title');
    }
  }
  if (hint) {
    hint.hidden = !reason;
    hint.textContent = reason ? '高塔工坊尚未解锁：' + reason + '。' : '';
  }
}
function shopOpenShop() {
  if (!shopOverlayOpen) {
    const lockReason = shopWorkshopLockReason();
    if (lockReason) {
      shopUpdateEntry();
      return;
    }
  }
  shopOverlayOpen = true;
  const node = el('shop');
  if (node) node.hidden = false;
  document.body.classList.add('shopOpen');
  if (!shopCatalog) shopRequestCatalog();
  shopRequestRead();
  shopRender();
}
function shopCloseShop() {
  fgTipHideNow();
  if (typeof shopPerfectRunePicker !== "undefined") shopPerfectRunePicker = null;
  shopOverlayOpen = false;
  const node = el('shop');
  if (node) node.hidden = true;
  document.body.classList.remove('shopOpen');
}
function shopSwitch(name) {
  shopTabName = name;
  shopPendingRestore = null;
  shopScalarPreview = null;
  shopSetNotice('');
  shopRender();
}
function shopRefresh() {
  if (!shopCatalog) shopRequestCatalog();
  shopRequestRead();
  shopSetNotice('正在读取存档…');
  shopRender();
}
function shopStateText() {
  if (!shopSave) return '读取存档…';
  if (!shopSave.ok) return '存档读取失败';
  const block = shopWriteBlockReason();
  if (block) return '只读 · ' + block;
  if (shopWriteNotice()) return '游戏已退出 · 兼容模式';
  return '游戏已退出 · 可写入';
}
function shopRender() {
  fgTipHideNow();
  if (!shopOverlayOpen) return;
  const state = el('shopState');
  if (state) state.textContent = shopStateText();
  const backupButton = el('shopBackup');
  if (backupButton) backupButton.disabled = !!shopBusy;
  const tabs = el('shopTabs');
  if (tabs) for (const btn of tabs.querySelectorAll('button')) btn.classList.toggle('on', btn.dataset.shop === shopTabName);
  const body = el('shopBody');
  if (!body) return;
  if (shopTabName !== "perfect" && typeof shopPerfectRunePicker !== "undefined") shopPerfectRunePicker = null;
  body.classList.toggle('shopFill', shopTabName === 'warehouse');
  if (shopTabName === 'save') shopRenderSave();
  else if (shopTabName === 'warehouse') shopRenderWarehouse();
  else if (shopTabName === 'create') shopRenderCreate();
  else if (shopTabName === 'runes') shopRenderRuneWorkshop();
  else if (shopTabName === 'build') shopRenderBuild();
  else shopRenderPerfect();
}

/* ---------- save panel ---------- */

function shopFieldMeta() {
  return [
    ['legacy.embers', '余烬'],
    ['legacy.runs', '累计出征'],
    ['legacy.hard_runs', '熟手及以上出征'],
    ['legacy.difficulty', '当前难度'],
    ['legacy.difficulty_open', '已开放难度'],
    ['legacy.play_seconds', '游戏时长（秒）'],
    ['spire.shards', '高塔碎片'],
    ['spire.earned', '高塔累计获得'],
    ['spire.best_floor', '高塔最高层'],
    ['spire.best_floor_coop', '高塔合作最高层'],
    ['codex.best_tier', '图鉴最高难度'],
  ];
}
function shopGetField(field) {
  const [section, key] = field.split('.');
  if (!shopSave) return '';
  if (section === 'legacy') return shopSave.legacy[key];
  if (section === 'spire') return shopSave.spire[key];
  if (section === 'codex') return shopSave.codex[key];
  return '';
}
function shopRenderSave() {
  const body = el('shopBody');
  if (!shopSave) { body.innerHTML = '<p class="empty">正在读取存档…</p>'; return; }
  if (!shopSave.ok) { body.innerHTML = '<p class="empty">' + esc(shopSave.error || '读取存档失败') + '</p>'; return; }
  const l = shopSave.legacy, s = shopSave.spire;
  const counts = shopCurrentCounts();
  const active = shopActiveCombos(counts);
  const writeBlock = shopWriteBlockReason();
  const writeNotice = shopWriteNotice();
  let html = '<div class="shopCard"><div class="hint">存档</div><code>' + esc(shopSave.savePath) + '</code>' +
    '<div class="hint">' + (writeBlock ? '写入已禁用：' + esc(writeBlock) : writeNotice ? '兼容模式：' + esc(writeNotice) + '。写入前会自动备份。' : '游戏已退出，可以写入。写入前会自动备份。') + '</div>' +
    '<div class="shopActions"><button onclick="shopRefresh()">刷新</button><button onclick="shopOpenShop()">重新读取</button></div></div>';

  html += '<div class="shopCard"><div class="hint">概览</div><div class="shopKv">' +
    '<span>余烬</span><b>' + esc(l.embers) + '</b>' +
    '<span>高塔碎片</span><b>' + esc(s.shards) + '</b>' +
    '<span>高塔最高层</span><b>' + esc(s.best_floor) + '</b>' +
    '<span>累计出征</span><b>' + esc(l.runs) + '</b>' +
    '<span>难度</span><b>' + esc(l.difficulty) + ' / ' + esc(l.difficulty_open) + '</b>' +
    '<span>游戏时长</span><b>' + esc(shopHours(l.play_seconds)) + '</b>' +
    '<span>收藏墙</span><b>' + esc(l.showcase_count) + '</b>' +
    '<span>高塔装备 / 符文</span><b>' + esc(s.gear_count) + ' / ' + esc(s.rune_count) + '</b>' +
    '<span>已激活共鸣</span><b>' + active.length + '</b>' +
    '</div></div>' + shopActiveCombosBox(counts);

  html += '<div class="shopCard"><div class="hint">修改数值（高塔最高层、难度等会影响记录/成就/云同步，写入前会备份）</div>';
  for (const [field, label] of shopFieldMeta()) {
    const value = shopGetField(field);
    html += '<div class="formRow"><label>' + esc(label) + '</label><input type="number" step="1" id="shopSet-' + field + '" value="' + shopAttr(value) + '"></div>';
  }
  html += '<div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopScalarPreviewBuild()">预览修改</button></div>';
  if (shopScalarPreview) html += shopScalarPreviewBox();
  html += '</div>';

  html += '<div class="shopCard"><div class="hint">备份（恢复前会先备份当前存档）</div>';
  html += (shopSave.backups || []).map(b => {
    const label = b.forgeguide ? '手册备份' : '游戏备份';
    return '<div class="backupRow"><span><code>' + esc(b.name) + '</code><br><span class="hint">' + shopStamp(b.mtimeNs) + ' · ' + b.size + ' 字节 · ' + label + '</span></span>' +
      (shopPendingRestore === b.name
        ? '<span><button class="danger" ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopConfirmRestore()">确认恢复</button> <button onclick="shopPendingRestore=null;shopRender()">取消</button></span>'
        : '<button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopAskRestore(\'' + shopAttr(b.name) + '\')">恢复</button>') + '</div>';
  }).join('') || '<p class="hint">暂无备份</p>';
  html += '</div>';
  body.innerHTML = html;
}
function shopScalarPreviewBuild() {
  const current = {};
  const changed = {};
  for (const [field] of shopFieldMeta()) {
    const input = el('shopSet-' + field);
    if (!input) continue;
    const raw = input.value.trim();
    if (raw === '') continue;
    const value = Number(raw);
    if (!Number.isInteger(value)) { shopSetNotice('“' + field + '”必须是整数。'); return; }
    const old = shopGetField(field);
    current[field] = old;
    if (value !== old) changed[field] = value;
  }
  if (!Object.keys(changed).length) { shopSetNotice('没有修改任何数值。'); return; }
  shopScalarPreview = {set: changed, old: current};
  shopSetNotice('');
  shopRender();
}
function shopScalarPreviewBox() {
  const rows = Object.entries(shopScalarPreview.set).map(([field, value]) =>
    '<div class="shopKv"><span>' + esc(field) + '</span><b>' + esc(shopScalarPreview.old[field]) + ' → ' + esc(value) + '</b></div>').join('');
  return '<div class="shopCard"><div class="hint">将写入以下数值</div>' + rows +
    '<div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopConfirmScalars()">确认写入数值</button> <button onclick="shopScalarPreview=null;shopRender()">取消</button></div></div>';
}
function shopConfirmScalars() {
  if (!shopScalarPreview) return;
  const spec = {baseSha256: shopSave.sha256, baseMtimeNs: shopSave.mtimeNs, savePath: shopSave.savePath, set: shopScalarPreview.set};
  shopScalarPreview = null;
  shopRequestApply(spec);
}
function shopAskRestore(name) {
  shopPendingRestore = name;
  shopSetNotice('恢复备份会覆盖当前存档；确认前请退出游戏。');
  shopRender();
}
function shopConfirmRestore() {
  const name = shopPendingRestore;
  shopPendingRestore = null;
  if (name) shopRequestRestore(name);
}

/* ---------- warehouse ---------- */

function shopRenderWarehouse() {
  const body = el('shopBody');
  if (!shopSave) { body.innerHTML = '<p class="empty">正在读取存档…</p>'; return; }
  if (!shopSave.ok) { body.innerHTML = '<p class="empty">' + esc(shopSave.error || '读取存档失败') + '</p>'; return; }
  const gearList = shopSave.spire.gear;
  const loadout = shopSave.spire.loadout || {};
  const equipped = new Set(Object.values(loadout));
  let list = gearList.slice().sort((a, b) => b.uid - a.uid);
  if (shopGearSlotFilter) list = list.filter(g => shopGearSlot(g) === shopGearSlotFilter);
  const needle = norm(shopGearFilter);
  if (needle) list = list.filter(g => norm([shopGearTitle(g), shopBaseName(g.base), g.uid, g.lines.map(l => l.id).join(' ')].join('|')).includes(needle));
  if (!shopSelectedGear && list.length) shopSelectedGear = list[0].uid;
  const selected = list.find(g => g.uid === shopSelectedGear) || gearList.find(g => g.uid === shopSelectedGear) || null;
  const counts = shopCurrentCounts();
  const listHtml = list.map(g => {
    const item = shopItem(g.base);
    const mark = equipped.has(g.uid) ? ' · 装备中' : '';
    return '<button class="' + (g.uid === shopSelectedGear ? 'active' : '') + '" onclick="shopSelectGear(' + g.uid + ')">' +
      '<span class="row">' + esc(shopGearTitle(g)) + '<i>+' + esc(g.enhance) + '</i></span>' +
      '<small>' + esc(shopGradeName(g.grade)) + ' · ' + esc(shopSlotName(item ? item.slot : '')) + ' · #' + g.uid + mark + '</small></button>';
  }).join('') || '<div class="empty">没有匹配的装备。</div>';
  body.innerHTML = '<div class="shopGrid"><div class="shopSide">' +
    '<div class="shopToolbar"><input id="shopGearSearch" type="search" placeholder="搜索装备 / 底材 / uid" value="' + shopAttr(shopGearFilter) + '">' +
    '<select id="shopGearSlot"><option value="">全部部位</option>' + shopSlotIds().map(s => '<option value="' + s + '"' + (shopGearSlotFilter === s ? ' selected' : '') + '>' + esc(shopSlotName(s)) + '</option>').join('') + '</select></div>' +
    '<div class="shopList">' + listHtml + '</div></div><div class="shopDetail">' +
    '<div class="hint">装备 ' + gearList.length + ' 件 · 符文 ' + shopSave.spire.runes.length + ' 枚</div>' +
    shopActiveCombosBox(counts) + (selected ? shopGearDetail(selected) : '<p class="empty">选择一件装备查看。</p>') +
    '</div></div>';
  const search = el('shopGearSearch'), slot = el('shopGearSlot');
  if (search) {
    const applySearch = () => {
      shopGearFilter = search.value;
      const pos = search.selectionStart;
      shopRenderWarehouse();
      const again = el('shopGearSearch');
      if (again) { again.focus(); again.setSelectionRange(pos, pos); }
    };
    search.oninput = e => { if (fgImeComposing(e)) return; applySearch(); };
    search.addEventListener('compositionend', applySearch);
  }
  if (slot) slot.onchange = () => { shopGearSlotFilter = slot.value; shopRenderWarehouse(); };
}
function shopSelectGear(uid) {
  const snapshot = shopScrollSnapshot();
  shopSelectedGear = uid;
  shopRenderWarehouse();
  shopRestoreScroll(snapshot);
}
function shopGearDetail(gear) {
  const item = shopItem(gear.base);
  const look = gear.look ? shopLook(gear.look) : null;
  const lines = (gear.lines || []).map((line, i) =>
    '<div class="lineText"><span class="pill">' + esc(shopLineName(line)) + '</span> ' + esc(shopLineText(line, gear)) +
    ' <small>roll ' + esc(line.roll) + '</small></div>').join('') || '<p class="hint">没有词条</p>';
  const sockets = shopGearSockets(gear).map((rune, i) =>
    '<div class="lineText"><span class="pill">孔 ' + (i + 1) + '</span> ' + (rune ? esc(shopRuneLabel(rune)) + '<br><small>' + esc(shopRuneEffects(rune)) + '</small>' : '<span class="hint">空</span>') + '</div>').join('');
  return '<div class="shopCard"><div class="row"><strong>' + esc(shopGearTitle(gear)) + '</strong><i>#' + gear.uid + '</i></div>' +
    '<div class="hint">' + esc(shopSlotName(item ? item.slot : '')) + ' · ' + esc(item ? item.kindName : '') + ' · ' + esc(shopGradeName(gear.grade)) + ' · 强化 +' + esc(gear.enhance) + (gear.crest10 ? ' · 纹章十 ' + esc(shopCrestName(gear.crest10)) : '') + '</div>' +
    (item ? '<div class="hint">底材：' + esc(item.n) + '；特性：' + esc(item.trait || '无') + '</div>' : '') +
    (look ? '<div class="hint">外观：' + esc(look.n) + '</div>' : '') +
    (gear.apex ? '<div class="hint">Apex：' + esc(shopApexText(gear.apex.id)) + '</div>' : '') +
    (gear.maker ? '<div class="hint">打造者：' + esc(gear.maker) + '</div>' : '') +
    '<h2>词条</h2>' + lines + '<h2>符文孔</h2>' + (sockets || '<p class="hint">没有符文孔。</p>') +
    '<div class="shopActions"><button onclick="shopCloneToCreate(' + gear.uid + ')">克隆到装备工坊</button></div></div>';
}

/* ---------- create ---------- */

function shopDefaultLines(slot, weapon, currentLines) {
  const existing = (currentLines || []).map(l => Object.assign({}, l));
  const used = new Set(existing.map(l => l.id));
  const maxLines = shopMaxLines();
  const rollMax = shopRollMax();
  const defaults = slot === 'weapon'
    ? ['sp_damage', 'sp_crit_dmg', 'sp_speed', 'sp_skill', 'sp_element_dmg', 'sp_crit']
    : slot === 'head'
      ? ['sp_damage', 'sp_crit_dmg', 'sp_speed', 'sp_skill', 'sp_life', 'sp_guard']
      : slot === 'body'
        ? ['sp_damage', 'sp_life', 'sp_guard', 'sp_element_dmg', 'sp_dash', 'sp_skill_cd']
        : ['sp_damage', 'sp_speed', 'sp_move', 'sp_dash', 'sp_guard', 'sp_life'];
  for (const id of defaults) {
    if (existing.length >= maxLines) break;
    if (used.has(id)) continue;
    if (id === 'sp_element') continue;
    existing.push({id, roll: rollMax});
    used.add(id);
  }
  while (existing.length < maxLines) existing.push({id: defaults[0], roll: rollMax});
  return existing.slice(0, maxLines).map(l => ({id: l.id, roll: l.roll !== undefined ? l.roll : rollMax, element: l.element}));
}
function shopCreateDefault(slot) {
  const gear = shopCurrentGear(slot);
  if (gear) return shopCreateFromGear(gear);
  const candidates = Object.keys(shopCatalog.items).filter(k => shopCatalog.items[k].slot === slot && !shopCatalog.items[k].material && !shopCatalog.items[k].legend);
  const base = candidates[0] || Object.keys(shopCatalog.items).find(k => shopCatalog.items[k].slot === slot && !shopCatalog.items[k].legend);
  return {
    sourceUid: null, slot, base, grade: shopMaxGrade(), enhance: shopMaxEnhance(),
    look: '', apex: '', crest10: '', custom: '',
    lines: shopDefaultLines(slot, null, null),
    sockets: Array.from({length: shopSocketCountMax()}, () => 0), showMaterials: false, showLegends: false
  };
}
function shopCreateFromGear(gear) {
  const item = shopItem(gear.base) || {slot: 'weapon'};
  const lines = shopDefaultLines(item.slot, null, gear.lines || []);
  return {
    sourceUid: gear.uid, slot: item.slot, base: gear.base,
    grade: gear.grade, enhance: gear.enhance,
    look: gear.look || '', apex: gear.apex ? gear.apex.id : '',
    crest10: gear.crest10 || '', custom: gear.custom || '',
    lines,
    sockets: Array.from({length: shopSocketCountMax()}, (_, i) => (gear.sockets || [])[i] || 0),
    showMaterials: !!(shopItem(gear.base) && shopItem(gear.base).material),
    showLegends: !!(shopItem(gear.base) && shopItem(gear.base).legend)
  };
}
function shopEnsureCreate() {
  if (!shopCreate) {
    const temp = shopCreatePendingClone ? shopSave.spire.gear.find(g => g.uid === shopCreatePendingClone) : null;
    shopCreate = temp ? shopCreateFromGear(temp) : shopCreateDefault('weapon');
    shopCreatePendingClone = null;
    if (temp) {
      const sanitized = shopSanitizeCreate(shopCreate);
      const messages = [];
      if (sanitized.removed.length) messages.push('已移除当前装备不适用的词条：' + sanitized.removed.join('、'));
      if (sanitized.apexRemoved) messages.push('已移除不适用的 apex');
      if (messages.length) shopSetNotice(messages.join('；') + '。');
    }
  }
  return shopCreate;
}
function shopCloneToCreate(uid) {
  const gear = shopSave.spire.gear.find(g => g.uid === uid);
  if (!gear) return;
  shopCreatePendingClone = uid;
  shopCreate = null;
  shopTabName = 'create';
  shopRender();
}
function shopCreateStateSet(slot) {
  shopCreate = shopCreateDefault(slot);
  shopCreatePreview = null;
  shopRender();
}
function shopCreateClone(uid) {
  const gear = shopSave.spire.gear.find(g => g.uid === uid);
  if (!gear) return;
  shopCreate = shopCreateFromGear(gear);
  const sanitized = shopSanitizeCreate(shopCreate);
  const messages = [];
  if (sanitized.removed.length) messages.push('已移除当前装备不适用的词条：' + sanitized.removed.join('、'));
  if (sanitized.apexRemoved) messages.push('已移除不适用的 apex');
  if (messages.length) shopSetNotice(messages.join('；') + '。');
  shopCreatePreview = null;
  shopRender();
}
function shopCreateChange(key, value) {
  if (!shopCreate) return;
  if (key === 'slot') { shopCreateStateSet(value); return; }
  if (key === 'showMaterials') { shopCreate.showMaterials = !!value; shopCreatePreview = null; shopRender(); return; }
  if (key === 'showLegends') {
    shopCreate.showLegends = !!value;
    const base = shopItem(shopCreate.base);
    if (!value && base && base.legend) {
      const fallback = Object.keys(shopCatalog.items).find(k => shopCatalog.items[k].slot === shopCreate.slot && !shopCatalog.items[k].legend && !shopCatalog.items[k].material);
      if (fallback) shopCreate.base = fallback;
    }
    shopCreatePreview = null;
    shopRender();
    return;
  }
  if (key === 'enhance') {
    shopCreate.enhance = shopNum(value, shopMaxEnhance());
    if (shopCreate.enhance !== shopCrest10MinEnhance()) shopCreate.crest10 = '';
    if (shopCreate.enhance < shopApexMinEnhance()) shopCreate.apex = '';
    shopCreatePreview = null;
    shopRender();
    return;
  }
  if (key === 'base') {
    shopCreate.base = value;
    const look = shopCreate.look ? shopLook(shopCreate.look) : null;
    if (look && look.host !== value) shopCreate.look = '';
    const sanitized = shopSanitizeCreate(shopCreate);
    const messages = [];
    if (sanitized.removed.length) messages.push('已移除新底材不适用的词条：' + sanitized.removed.join('、'));
    if (sanitized.apexRemoved) messages.push('已移除不适用的 apex');
    if (messages.length) shopSetNotice(messages.join('；') + '。');
    shopCreatePreview = null;
    shopRender();
    return;
  }
  if (key === 'apex') {
    const id = String(value || '');
    const apex = id ? shopCatalog.apex[id] : null;
    if (id && (!apex || !shopApexAllowedForCreate(apex, shopCreate, shopCreateWeaponItem(shopCreate)))) {
      shopSetNotice('该 apex 不适用于当前部位或武器。');
      return;
    }
    shopCreate.apex = id;
    shopCreatePreview = null;
    shopRender();
    return;
  }
  shopCreate[key] = value;
  shopCreatePreview = null;
  shopRender();
}
function shopCreateLine(i, id) {
  if (!shopCreate) return;
  if (id) {
    const affix = shopCatalog.affixes.find(a => a.id === id);
    const problem = shopAffixLineProblem(affix, shopCreate, shopCreateWeaponItem(shopCreate), i);
    if (problem) { shopSetNotice(problem + '。'); return; }
  }
  const old = shopCreate.lines[i] || {roll: shopRollMax()};
  shopCreate.lines[i] = {id, roll: old.roll !== undefined ? old.roll : shopRollMax(), element: old.element};
  shopCreatePreview = null;
  shopRender();
}
function shopCreateLineRoll(i, value) {
  if (!shopCreate) return;
  const line = shopCreate.lines[i] || {id: ''};
  line.roll = shopNum(value, shopRollMax());
  shopCreate.lines[i] = line;
  shopCreatePreview = null;
}
function shopCreateLineRollInput(e, i, node) {
  if (fgImeComposing(e)) return;
  shopCreateLineRoll(i, node.value);
}
function shopCreateLineElement(i, value) {
  if (!shopCreate) return;
  const line = shopCreate.lines[i] || {id: ''};
  line.element = shopNum(value, 1);
  shopCreate.lines[i] = line;
  shopCreatePreview = null;
}
function shopCreateSocket(i, value) {
  if (!shopCreate) return;
  shopCreate.sockets[i] = shopNum(value, 0);
  shopCreatePreview = null;
}
function shopCreateCustom(value) {
  if (!shopCreate) return;
  shopCreate.custom = value;
  shopCreatePreview = null;
}
function shopCreateCustomInput(e, node) {
  if (fgImeComposing(e)) return;
  shopCreateCustom(node.value);
}
function shopCountsForEnhance(enhance) {
  const spire = shopCatalog.spire;
  return {
    lines: spire.lineLevels.filter(x => x <= enhance).length,
    sockets: spire.socketLevels.filter(x => x <= enhance).length
  };
}
/* A weapon item knows its own type. Armor affixes are rolled in game against
   whichever weapon is equipped at roll time, but that result survives later
   weapon swaps and the future loadout is unknown here, so armor is not gated
   by the current loadout weapon. */
function shopCreateWeaponItem(s) {
  if (!s) return null;
  if (s.slot === 'weapon') return shopItem(s.base) || null;
  return null;
}
function shopWeaponIsRanged(item) {
  return !!(item && (shopCatalog.spire.rangedKinds || []).includes(item.kind));
}
function shopOnlyAllowed(only, weaponItem) {
  if (!only) return true;
  if (!weaponItem) return false;
  const ranged = shopWeaponIsRanged(weaponItem);
  if (only === 'ranged') return ranged;
  if (only === 'melee') return !ranged;
  // 'charge' also depends on the weapon's generated hold move. The catalog
  // does not carry move data, so require a weapon context here and explain
  // the move-level caveat in the form hint.
  if (only === 'charge') return true;
  return false;
}
function shopAffixRestrictionProblem(affix, s, weaponItem) {
  if (!affix) return '词条不存在';
  const name = affix.name || affix.id || '';
  if (Array.isArray(affix.slots) && !affix.slots.includes(s.slot)) {
    return '词条「' + name + '」只能用于' + affix.slots.map(shopSlotName).join('、');
  }
  if (s.slot === 'weapon' && affix.only) {
    if (!weaponItem) return '词条「' + name + '」需要有效武器底材';
    const ranged = shopWeaponIsRanged(weaponItem);
    const kind = weaponItem.kindName || weaponItem.kind || '未知武器';
    if (affix.only === 'ranged' && !ranged) return '词条「' + name + '」需要远程武器；当前判定武器：' + kind;
    if (affix.only === 'melee' && ranged) return '词条「' + name + '」需要近战武器；当前判定武器：' + kind;
    if (affix.only !== 'charge' && affix.only !== 'ranged' && affix.only !== 'melee') {
      return '词条「' + name + '」的武器限制类型未知';
    }
  }
  return '';
}
function shopAffixDuplicateProblem(affix, s, lineIndex) {
  if (!affix || !affix.unique || lineIndex === undefined) return '';
  const used = (s.lines || []).some((l, j) => j !== lineIndex && l && l.id === affix.id);
  return used ? '词条「' + (affix.name || affix.id) + '」是唯一词条，只能出现一条' : '';
}
function shopAffixLineProblem(affix, s, weaponItem, lineIndex) {
  return shopAffixRestrictionProblem(affix, s, weaponItem) || shopAffixDuplicateProblem(affix, s, lineIndex);
}
function shopApexAllowedForCreate(apex, s, weaponItem) {
  if (!apex) return false;
  if (Array.isArray(apex.slots) && !apex.slots.includes(s.slot)) return false;
  return s.slot === 'weapon' ? shopOnlyAllowed(apex.only, weaponItem) : true;
}
function shopApexRestrictionProblem(apex, s, weaponItem) {
  if (!apex) return 'apex 不存在';
  if (Array.isArray(apex.slots) && !apex.slots.includes(s.slot)) {
    return 'apex 只能用于' + apex.slots.map(shopSlotName).join('、');
  }
  if (s.slot === 'weapon' && apex.only) {
    if (!weaponItem) return 'apex 需要有效武器底材';
    const ranged = shopWeaponIsRanged(weaponItem);
    const kind = weaponItem.kindName || weaponItem.kind || '未知武器';
    if (apex.only === 'ranged' && !ranged) return 'apex 需要远程武器；当前判定武器：' + kind;
    if (apex.only === 'melee' && ranged) return 'apex 需要近战武器；当前判定武器：' + kind;
    if (apex.only !== 'charge' && apex.only !== 'ranged' && apex.only !== 'melee') {
      return 'apex 的武器限制类型未知';
    }
  }
  return '';
}
function shopSanitizeCreateLines(s, weaponItem) {
  const removed = [];
  const unique = new Set();
  if (!s || !Array.isArray(s.lines)) return removed;
  for (const line of s.lines) {
    if (!line || !line.id) continue;
    const affix = shopCatalog.affixes.find(a => a.id === line.id);
    let ok = !!affix && !shopAffixRestrictionProblem(affix, s, weaponItem);
    if (ok && affix.unique) {
      if (unique.has(affix.id)) ok = false;
      else unique.add(affix.id);
    }
    if (!ok) {
      removed.push(affix ? (affix.name || affix.id) : line.id);
      line.id = '';
    }
  }
  return removed;
}
function shopSanitizeCreate(s) {
  const weaponItem = shopCreateWeaponItem(s);
  const removed = shopSanitizeCreateLines(s, weaponItem);
  let apexRemoved = false;
  if (s.apex) {
    const apex = shopCatalog.apex[s.apex];
    if (!apex || !shopApexAllowedForCreate(apex, s, weaponItem)) {
      s.apex = '';
      apexRemoved = true;
    }
  }
  return {weaponItem, removed, apexRemoved};
}
function shopCreateContextText(s) {
  if (!s || s.slot !== 'weapon') {
    return '护甲不校验当前武器类型：远程/蓄力限制词条可以保留，但所配武器不匹配时可能不生效';
  }
  const item = shopCreateWeaponItem(s);
  if (!item) return '当前底材无效';
  return '当前底材：' + (item.n || item.kindName || item.kind) + '（' +
    (shopWeaponIsRanged(item) ? '远程' : '近战') + '，' + (item.kindName || item.kind || '未知类型') + '）';
}
function shopRenderCreate() {
  const body = el('shopBody');
  if (!shopCatalog || !shopSave || !shopSave.ok) { body.innerHTML = '<p class="empty">正在读取工坊数据…</p>'; return; }
  const s = shopEnsureCreate();
  if (s.grade > shopMaxGrade()) s.grade = shopMaxGrade();
  if (s.enhance > shopMaxEnhance()) s.enhance = shopMaxEnhance();
  if (s.crest10 && !shopCatalog.crests[s.crest10]) s.crest10 = '';
  const counts = shopCountsForEnhance(s.enhance);
  const bases = Object.keys(shopCatalog.items).filter(k => shopCatalog.items[k].slot === s.slot && (s.showMaterials || !shopCatalog.items[k].material) && (s.showLegends || !shopCatalog.items[k].legend))
    .sort((a, b) => (shopCatalog.items[a].kindName + shopCatalog.items[a].n).localeCompare(shopCatalog.items[b].kindName + shopCatalog.items[b].n, 'zh'));
  // Lazy-loaded/clone/test states may carry a legendary base while the toggle
  // is off; keep the current base rather than silently resetting the form.
  if (shopCatalog.items[s.base] && shopCatalog.items[s.base].slot === s.slot && !bases.includes(s.base)) bases.unshift(s.base);
  if (!bases.includes(s.base)) s.base = bases[0] || '';
  const looks = Object.entries(shopCatalog.looks).filter(([k, v]) => v.host === s.base);
  if (s.look && !looks.some(([k]) => k === s.look)) s.look = '';
  const weaponContext = shopCreateWeaponItem(s);
  if (shopSanitizeCreateLines(s, weaponContext).length) shopCreatePreview = null;
  if (s.apex) {
    const apex = shopCatalog.apex[s.apex];
    if (!apex || !shopApexAllowedForCreate(apex, s, weaponContext)) {
      s.apex = '';
      shopCreatePreview = null;
    }
  }
  const runes = shopSave.spire.runes.slice().sort((a, b) => (b.grade - a.grade) || (a.uid - b.uid));
  const gearList = shopSave.spire.gear.slice().sort((a, b) => b.uid - a.uid);
  const rollMin = shopRollMin(), rollMax = shopRollMax();
  const socketMax = shopSocketCountMax();
  const maxEnhance = shopMaxEnhance();
  const maxLines = shopMaxLines();
  const elements = shopElementNames();
  let lineRows = '';
  for (let i = 0; i < counts.lines; i++) {
    const line = s.lines[i] || {id: '', roll: rollMax};
    const isElem = line.id === 'sp_element';
    const lineOptions = '<option value="">（空）</option>' + shopCatalog.affixes
      .filter(a => !shopAffixLineProblem(a, s, weaponContext, i))
      .map(a => {
        const onlyLabel = a.only === 'charge' ? ' · 需蓄力招式' : a.only === 'ranged' ? ' · 远程' : a.only === 'melee' ? ' · 近战' : '';
        return '<option value="' + a.id + '"' + (a.id === line.id ? ' selected' : '') + '>' + esc(a.name) + ' · ' + esc(a.id) + onlyLabel + '</option>';
      }).join('');
    lineRows += '<div class="lineRow' + (isElem ? '' : ' noElem') + '" data-line="' + i + '">' +
      '<select onchange="shopCreateLine(' + i + ',this.value)">' + lineOptions + '</select>' +
      '<input type="number" min="' + shopAttr(rollMin) + '" max="' + shopAttr(rollMax) + '" step="0.01" value="' + shopAttr(line.roll) + '" oninput="shopCreateLineRollInput(event,' + i + ',this)" oncompositionend="shopCreateLineRoll(' + i + ',this.value)">' +
      (isElem ? '<select onchange="shopCreateLineElement(' + i + ',this.value)">' + elements.map((name, j) => '<option value="' + (j + 1) + '"' + ((line.element || 1) === j + 1 ? ' selected' : '') + '>' + esc(name) + '</option>').join('') + '</select>' : '') +
      '</div>';
  }
  let socketRows = '';
  for (let i = 0; i < counts.sockets; i++) {
    const val = s.sockets[i] || 0;
    socketRows += '<div class="formRow shopSocketRow"><label>符文孔 ' + (i + 1) + '</label><select onchange="shopCreateSocket(' + i + ',this.value)"><option value="0">不镶</option>' +
      runes.map(r => '<option value="' + r.uid + '"' + (val === r.uid ? ' selected' : '') + '>' + esc(shopRuneLabel(r)) + '</option>').join('') + '</select></div>';
  }
  const showApex = s.enhance >= shopApexMinEnhance();
  const showCrest10 = s.enhance === shopCrest10MinEnhance();
  const lineSection = counts.lines
    ? '<h2>词条</h2>' + lineRows +
      '<div class="hint">roll 范围 ' + esc(rollMin) + '-' + esc(rollMax) + '；数值会随品质成长。相同词条可重复；游戏里唯一的互斥词条是 sp_element（只能用于武器且最多一条），其他词条没有互斥。</div>' +
      '<div class="hint">' + esc(shopCreateContextText(s)) + (s.slot === 'weapon'
        ? '。远程/蓄力限制词条按此筛选；蓄力类还要求该武器有对应蓄力招式，具体招式以游戏内为准。'
        : '。') + '</div>'
    : '';
  const socketSection = counts.sockets
    ? '<h2>符文孔（从现有符文克隆，不改动原符文）</h2>' + socketRows + '<div class="hint">需要全新符文？<button onclick="shopSwitch(\'runes\')">去符文工坊新建</button>，写入并刷新后即可在本页符文孔中选择。</div>'
    : '';
  const apexOptions = '<option value="">无</option>' + Object.entries(shopCatalog.apex).filter(([id, a]) => shopApexAllowedForCreate(a, s, weaponContext)).map(([id, a]) =>
    '<option value="' + id + '"' + (s.apex === id ? ' selected' : '') + '>' + esc(a.text.replaceAll('{0}', String(a.min))) + ' · ' + id + '</option>').join('');
  const crestOptions = '<option value="">无</option>' + shopCatalog.crestOrder.map(id =>
    '<option value="' + id + '"' + (s.crest10 === id ? ' selected' : '') + '>' + esc(shopCrestName(id)) + '</option>').join('');
  const baseOptions = bases.map(k => '<option value="' + k + '"' + (s.base === k ? ' selected' : '') + '>' + esc(shopCatalog.items[k].n) + (shopCatalog.items[k].material ? ' · ' + esc(shopCatalog.items[k].kindName) : '') + '</option>').join('');
  const lookOptions = '<option value="">无外观</option>' + looks.map(([k, v]) => '<option value="' + k + '"' + (s.look === k ? ' selected' : '') + '>' + esc(v.n) + '</option>').join('');
  const cloneOptions = '<option value="">从现有装备克隆…</option>' + gearList.map(g => '<option value="' + g.uid + '"' + (s.sourceUid === g.uid ? ' selected' : '') + '>' + esc(shopGearTitle(g)) + ' #' + g.uid + ' +' + g.enhance + '</option>').join('');
  body.innerHTML = '<div class="shopCard"><div class="hint">装备工坊 · 新建一件高塔装备（写入仓库，不自动装备）</div>' +
    '<div class="formRow"><label>从现有装备克隆</label><select onchange="if(this.value)shopCreateClone(Number(this.value))">' + cloneOptions + '</select></div>' +
    '<div class="formRow"><label>部位</label><select onchange="shopCreateChange(\'slot\',this.value)">' + shopSlotIds().map(x => '<option value="' + x + '"' + (s.slot === x ? ' selected' : '') + '>' + esc(shopSlotName(x)) + '</option>').join('') + '</select></div>' +
    '<div class="formRow"><label>底材 <input type="checkbox" ' + (s.showMaterials ? 'checked' : '') + ' onchange="shopCreateChange(\'showMaterials\',this.checked)"> 显示材质变体 <input type="checkbox" ' + (s.showLegends ? 'checked' : '') + ' onchange="shopCreateChange(\'showLegends\',this.checked)"> 显示传说底材</label><select onchange="shopCreateChange(\'base\',this.value)">' + baseOptions + '</select></div>' +
    '<div class="hint">底材特性：' + esc((shopItem(s.base) || {}).trait || '无') + '；类型：' + esc((shopItem(s.base) || {}).kindName || '') + '</div>' +
    '<div class="formRow"><label>品质</label><select onchange="shopCreateChange(\'grade\',Number(this.value))">' + shopCatalog.spire.grades.map(g => '<option value="' + g.id + '"' + (s.grade === g.id ? ' selected' : '') + '>' + esc(g.n) + '</option>').join('') + '</select></div>' +
    '<div class="formRow"><label>强化 +</label><select onchange="shopCreateChange(\'enhance\',Number(this.value))">' + Array.from({length: maxEnhance + 1}, (_, i) => '<option value="' + i + '"' + (s.enhance === i ? ' selected' : '') + '>' + i + '</option>').join('') + '</select></div>' +
    '<div class="formRow"><label>外观</label><select onchange="shopCreateChange(\'look\',this.value)">' + lookOptions + '</select></div>' +
    '<div class="hint">+' + maxEnhance + ' 时 ' + maxLines + ' 条词条 / ' + socketMax + ' 个符文孔；+' + shopApexMinEnhance() + ' 起可选 apex；+' + shopCrest10MinEnhance() + ' 可用纹章十。当前需要 ' + counts.lines + ' 条词条 / ' + counts.sockets + ' 个符文孔。</div>' +
    lineSection + socketSection +
    '<h2>特殊</h2>' +
    (showApex ? '<div class="formRow" id="shopCreateApexRow"><label>Apex</label><select onchange="shopCreateChange(\'apex\',this.value)">' + apexOptions + '</select></div>' : '') +
    (showApex ? '<div class="hint">' + (s.slot === 'weapon'
      ? 'Apex 只列出当前底材可用且满足武器类型限制的选项。'
      : 'Apex 只列出当前部位可用的选项。') + '</div>' : '') +
    (showCrest10 ? '<div class="formRow" id="shopCreateCrest10Row"><label>纹章十</label><select onchange="shopCreateChange(\'crest10\',this.value)">' + crestOptions + '</select></div>' : '') +
    '<div class="formRow"><label>自定义名称</label><input maxlength="' + shopNameMax() + '" value="' + shopAttr(s.custom) + '" oninput="shopCreateCustomInput(event,this)" oncompositionend="shopCreateCustom(this.value)"></div>' +
    '<div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopCreatePreviewBuild()">预览</button></div>' +
    (shopCreatePreview ? '<div class="shopCard"><div class="hint">将写入仓库</div><pre>' + esc(JSON.stringify(shopCreatePreview, null, 2)) + '</pre><div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopCreateCommit()">确认写入</button> <button onclick="shopCreatePreview=null;shopRender()">取消</button></div></div>' : '') +
    '</div>';
}
function shopCreateSpec() {
  const s = shopCreate;
  const counts = shopCountsForEnhance(s.enhance);
  const lines = s.lines.slice(0, counts.lines).map(l => {
    const out = {id: l.id, roll: l.roll !== undefined ? l.roll : shopRollMax()};
    if (l.id === 'sp_element') out.element = l.element || 1;
    return out;
  });
  const sockets = s.sockets.slice(0, counts.sockets).map(x => x || 0);
  return {
    sourceUid: s.sourceUid || null,
    base: s.base, grade: s.grade, enhance: s.enhance, look: s.look,
    lines, sockets, apex: s.apex, crest10: s.crest10, custom: s.custom
  };
}
function shopCreatePreviewBuild() {
  const item = shopCreateSpec();
  const base = shopItem(item.base);
  if (!base) { shopSetNotice('请选择底材。'); return; }
  const counts = shopCountsForEnhance(item.enhance);
  if (item.lines.some(l => !l.id)) { shopSetNotice('还有词条没有选择。'); return; }
  const weaponContext = shopCreateWeaponItem(shopCreate);
  const seenUnique = new Set();
  for (const line of item.lines) {
    const affix = shopCatalog.affixes.find(a => a.id === line.id);
    let problem = shopAffixRestrictionProblem(affix, shopCreate, weaponContext);
    if (!problem && affix && affix.unique && seenUnique.has(affix.id)) {
      problem = '词条「' + (affix.name || affix.id) + '」是唯一词条，只能出现一条';
    }
    if (problem) { shopSetNotice(problem + '。'); return; }
    if (affix && affix.unique) seenUnique.add(affix.id);
  }
  if (item.apex) {
    const problem = shopApexRestrictionProblem(shopCatalog.apex[item.apex], shopCreate, weaponContext);
    if (problem) { shopSetNotice(problem + '。'); return; }
  }
  if (item.apex && item.enhance < shopApexMinEnhance()) { shopSetNotice('apex 至少需要 +' + shopApexMinEnhance() + ' 强化。'); return; }
  if (item.crest10 && item.enhance !== shopCrest10MinEnhance()) { shopSetNotice('纹章十需要 +' + shopCrest10MinEnhance() + ' 强化。'); return; }
  if (item.look && (shopLook(item.look) || {}).host !== item.base) { shopSetNotice('外观与底材不匹配。'); return; }
  shopCreatePreview = {baseSha256: shopSave.sha256, baseMtimeNs: shopSave.mtimeNs, savePath: shopSave.savePath, gear: [item], equip: false};
  shopSetNotice('');
  shopRender();
}
function shopCreateCommit() {
  if (!shopCreatePreview) return;
  const spec = shopCreatePreview;
  shopCreatePreview = null;
  shopRequestApply(spec);
}

/* ---------- rune workshop ---------- */

function shopEnsureRune() {
  if (!shopCatalog || !shopCatalog.runes) return null;
  const keys = Object.keys(shopCatalog.runes);
  if (!shopRune || !shopCatalog.runes[shopRune.key]) {
    let firstKey = keys[0] || '';
    try {
      const current = shopCurrentRuneBaseKeys()[0];
      if (current && shopCatalog.runes[current]) firstKey = current;
    } catch (e) {}
    shopRune = {
      key: firstKey,
      grade: shopLegendRuneGrade(),
      crest: (shopCatalog.crestOrder && shopCatalog.crestOrder[0]) || '',
      effect: shopDefaultRuneEffect(),
      effect_crest: '',
      search: '',
      type: ''
    };
  }
  if (shopRune.grade > shopMaxRuneGrade()) shopRune.grade = shopMaxRuneGrade();
  if (shopRune.grade >= shopRuneCrestMinGrade() && !shopRune.crest) shopRune.crest = (shopCatalog.crestOrder && shopCatalog.crestOrder[0]) || '';
  if (shopRune.grade === shopLegendRuneGrade() && !shopRune.effect) shopRune.effect = shopDefaultRuneEffect();
  return shopRune;
}
function shopRuneSpec() {
  const s = shopEnsureRune();
  if (!s) return null;
  return {
    key: s.key,
    grade: s.grade,
    crest: s.grade >= shopRuneCrestMinGrade() ? s.crest : '',
    effect: s.grade === shopLegendRuneGrade() ? s.effect : '',
    effect_crest: s.grade === shopLegendRuneGrade() && s.effect === shopAnyCrestEffect() ? s.effect_crest : ''
  };
}
function shopRuneChange(key, value) {
  const s = shopEnsureRune();
  if (!s) return;
  if (key === 'grade') {
    s.grade = shopNum(value, shopLegendRuneGrade());
    if (s.grade < shopRuneCrestMinGrade()) s.crest = '';
    if (s.grade < shopLegendRuneGrade()) { s.effect = ''; s.effect_crest = ''; }
    else if (!s.effect) s.effect = shopDefaultRuneEffect();
    if (s.grade >= shopRuneCrestMinGrade() && !s.crest) s.crest = (shopCatalog.crestOrder && shopCatalog.crestOrder[0]) || '';
  } else if (key === 'effect') {
    s.effect = value;
    if (value !== shopAnyCrestEffect()) s.effect_crest = '';
    else if (!s.effect_crest) s.effect_crest = (shopCatalog.crestOrder && shopCatalog.crestOrder[0]) || '';
  } else {
    s[key] = value;
  }
  shopRunePreview = null;
  shopRender();
}
function shopRuneSearch(value) {
  const s = shopEnsureRune();
  if (!s) return;
  s.search = value;
  shopRunePreview = null;
  shopRender();
  const input = el('shopRuneSearch');
  if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
}
function shopRuneSearchInput(e, node) {
  if (fgImeComposing(e)) return;
  shopRuneSearch(node.value);
}
function shopRenderRuneWorkshop() {
  const body = el('shopBody');
  if (!shopCatalog || !shopCatalog.runes || !shopSave || !shopSave.ok) {
    body.innerHTML = '<p class="empty">正在读取符文目录…</p>';
    return;
  }
  const s = shopEnsureRune();
  const types = Array.from(new Set(Object.values(shopCatalog.runes).map(r => r.g))).sort((a, b) => a.localeCompare(b, 'zh'));
  const needle = norm(s.search || '');
  const filtered = Object.keys(shopCatalog.runes).filter(key => {
    const r = shopCatalog.runes[key];
    if (s.type && r.g !== s.type) return false;
    if (needle && !norm([r.n, key, r.g, (r.a || []).join(' ')].join('|')).includes(needle)) return false;
    return true;
  }).sort((a, b) => {
    const ra = shopCatalog.runes[a], rb = shopCatalog.runes[b];
    return (ra.g + ra.n).localeCompare(rb.g + rb.n, 'zh');
  });
  if (filtered.length && !filtered.includes(s.key)) s.key = filtered[0];
  const groups = {};
  for (const key of filtered) {
    const r = shopCatalog.runes[key];
    (groups[r.g] = groups[r.g] || []).push(r);
  }
  const baseOptions = Object.keys(groups).sort((a, b) => a.localeCompare(b, 'zh')).map(g =>
    '<optgroup label="' + shopAttr(g) + '">' + groups[g].sort((a, b) => a.n.localeCompare(b.n, 'zh')).map(r =>
      '<option value="' + r.k + '"' + (s.key === r.k ? ' selected' : '') + '>' + esc(r.n) + ' · ' + esc(r.k) + '</option>').join('') + '</optgroup>').join('');
  const base = shopBaseRune(s.key) || {n: s.key, g: '', a: []};
  const ownCrests = (base.a || []).map(name => shopCrestName(shopCrestToId()[name] || name)).filter(Boolean);
  const crestOptions = shopCatalog.crestOrder.map(id => '<option value="' + id + '"' + (s.crest === id ? ' selected' : '') + '>' + esc(shopCrestName(id)) + '</option>').join('');
  const effectFallback = {
    level_up: '符文等级 +1',
    echo_crest: '附加纹章再算一次',
    own_crest: '本身纹章再算一次',
    any_crest: '指定纹章（额外增加一个纹章）'
  };
  const runeEffects = shopCatalog.spire.runeEffects || {};
  const effectKeys = Object.keys(runeEffects).length ? Object.keys(runeEffects) : Object.keys(effectFallback);
  const effectOptions = effectKeys.map(id =>
    '<option value="' + shopAttr(id) + '"' + (s.effect === id ? ' selected' : '') + '>' + esc(runeEffects[id] || effectFallback[id] || id) + '</option>').join('');
  const runeGrades = shopCatalog.spire.runeGrades || [];
  const gradeNames = runeGrades.length ? runeGrades : ['普通', '稀有', '传说'];
  const legendName = gradeNames[shopLegendRuneGrade()] || '传说';
  const crestFromName = gradeNames[shopRuneCrestMinGrade()] || '稀有';
  const effectCrestOptions = shopCatalog.crestOrder.map(id => '<option value="' + id + '"' + (s.effect_crest === id ? ' selected' : '') + '>' + esc(shopCrestName(id)) + '</option>').join('');
  const showExtraCrest = s.grade >= shopRuneCrestMinGrade();
  const showEffect = s.grade === shopLegendRuneGrade();
  const showEffectCrest = showEffect && s.effect === shopAnyCrestEffect();
  let html = '<div class="shopCard"><div class="hint">符文工坊 · 凭空生成高塔符文（只写入 [spire] runes，不自动镶到装备）</div>' +
    '<div class="formRow"><label>类型筛选</label><select onchange="shopRuneChange(\'type\',this.value)"><option value="">全部类型</option>' + types.map(t => '<option value="' + shopAttr(t) + '"' + (s.type === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select></div>' +
    '<div class="formRow"><label>搜索</label><input id="shopRuneSearch" type="search" value="' + shopAttr(s.search || '') + '" oninput="shopRuneSearchInput(event,this)" oncompositionend="shopRuneSearch(this.value)" placeholder="名称 / ID / 类型 / 纹章"></div>' +
    '<div class="formRow"><label>基础符文</label><select onchange="shopRuneChange(\'key\',this.value)">' + baseOptions + '</select></div>' +
    '<div class="hint">当前：' + esc(base.n) + ' · ' + esc(base.g) + ' · 本体纹章：' + esc(ownCrests.join('、') || '无') + '</div>' +
    '<div class="formRow"><label>品质</label><select onchange="shopRuneChange(\'grade\',Number(this.value))">' + gradeNames.map((name, id) => '<option value="' + id + '"' + (s.grade === id ? ' selected' : '') + '>' + esc(name) + '</option>').join('') + '</select></div>' +
    (showExtraCrest ? '<div class="formRow" id="shopRuneCrestRow"><label>额外纹章</label><select onchange="shopRuneChange(\'crest\',this.value)">' + crestOptions + '</select></div>' : '') +
    (showEffect ? '<div class="formRow" id="shopRuneEffectRow"><label>效果</label><select onchange="shopRuneChange(\'effect\',this.value)">' + effectOptions + '</select></div>' : '') +
    (showEffectCrest ? '<div class="formRow" id="shopRuneEffectCrestRow"><label>指定纹章</label><select onchange="shopRuneChange(\'effect_crest\',this.value)">' + effectCrestOptions + '</select></div>' : '') +
    '<div class="hint">从「' + esc(crestFromName) + '」起可带额外纹章；「' + esc(legendName) + '」可带效果。效果「附加纹章再算一次」会再计一次额外纹章，「本身纹章再算一次」会再计一次本体纹章，「指定纹章」会额外增加一个纹章。</div>' +
    '<div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopRunePreviewBuild()">预览</button></div>';
  if (shopRunePreview) {
    const rune = shopRunePreview.runes[0];
    const crests = shopRuneCrests(rune);
    html += '<div class="shopCard"><div class="hint">将写入仓库</div><div>' + esc(shopRuneSpecLabel(rune)) + '</div>' +
      '<div class="hint">实际计入纹章：' + esc(crests.map(id => shopCrestName(id)).join('、') || '无') + '</div>' +
      '<div class="hint">基础符文：' + esc(shopBaseRune(rune.key).n) + '；额外纹章：' + esc(shopCrestName(rune.crest) || '无') + '；效果：' + esc((shopCatalog.spire.runeEffects[rune.effect] || rune.effect) || '无') + '</div>' +
      '<div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopRuneCommit()">确认写入</button> <button onclick="shopRunePreview=null;shopRender()">取消</button></div></div>';
  }
  html += '</div>';
  body.innerHTML = html;
}
function shopRunePreviewBuild() {
  const s = shopRuneSpec();
  if (!s || !shopCatalog.runes[s.key]) { shopSetNotice('请选择有效的基础符文。'); return; }
  if (s.grade >= shopRuneCrestMinGrade() && !s.crest) { shopSetNotice('高品质符文需要额外纹章。'); return; }
  if (s.grade === shopLegendRuneGrade() && !s.effect) { shopSetNotice('传说符文需要选择效果。'); return; }
  if (s.grade === shopLegendRuneGrade() && s.effect === shopAnyCrestEffect() && !s.effect_crest) { shopSetNotice('指定纹章效果需要选择纹章。'); return; }
  shopRunePreview = {baseSha256: shopSave.sha256, baseMtimeNs: shopSave.mtimeNs, savePath: shopSave.savePath, runes: [s]};
  shopSetNotice('');
  shopRender();
}
function shopRuneCommit() {
  if (!shopRunePreview) return;
  const spec = shopRunePreview;
  shopRunePreview = null;
  shopRequestApply(spec);
}

/* ---------- one-click build ---------- */

function shopBuildComboById(id) {
  return (data[3] || []).find(o => o.k === id) || null;
}
function shopBuildSelectedCombos() {
  return shopBuildCombos.map(shopBuildComboById).filter(Boolean);
}
function shopBuildComboReqMerged() {
  const req = {};
  for (const combo of shopBuildSelectedCombos()) {
    for (const [id, n] of Object.entries(shopComboReq(combo))) {
      req[id] = Math.max(req[id] || 0, n);
    }
  }
  return req;
}
function shopBuildTargetReq() {
  const req = shopBuildComboReqMerged();
  for (const [id, n] of Object.entries(shopBuildCrestTargets)) {
    if (n > 0) req[id] = Math.max(req[id] || 0, n);
  }
  return req;
}
function shopBuildEnsureState() {
  if (!shopBuildInitialized) {
    const counts = shopCurrentCounts();
    const activeCombo = (data[3] || []).find(o => shopComboActive(o, counts));
    shopBuildCombos = activeCombo ? [activeCombo.k] : ((data[3] && data[3][0]) ? [data[3][0].k] : []);
    shopBuildInitialized = true;
  }
  const validCombos = new Set((data[3] || []).map(o => o.k));
  shopBuildCombos = Array.from(new Set(shopBuildCombos.filter(id => validCombos.has(id))));
  for (const id of Object.keys(shopBuildCrestTargets)) {
    const n = Number(shopBuildCrestTargets[id]);
    if (!shopCatalog.crests || !shopCatalog.crests[id] || !Number.isFinite(n) || n <= 0) {
      delete shopBuildCrestTargets[id];
    } else {
      shopBuildCrestTargets[id] = n;
    }
  }
}
function shopBuildComboMissing(combo, counts) {
  const req = shopComboReq(combo);
  const missing = {};
  let total = 0;
  for (const [id, n] of Object.entries(req)) {
    const gap = Math.max(0, n - (counts[id] || 0));
    if (gap) {
      missing[id] = gap;
      total += gap;
    }
  }
  return {total, missing};
}
function shopBuildCrestTiers(id) {
  const entry = (data[4] || []).find(c => c.k === id);
  const tiers = entry && entry.tiers
    ? entry.tiers.map(t => Number(t.tier)).filter(n => Number.isFinite(n))
    : [2, 4, 6];
  return Array.from(new Set(tiers.length ? tiers : [2, 4, 6])).sort((a, b) => a - b);
}
function shopBuildCrestNextTier(id, current) {
  return shopBuildCrestTiers(id).find(t => t > current) || 0;
}
function shopBuildCrestOrder() {
  const order = (shopCatalog && shopCatalog.crestOrder && shopCatalog.crestOrder.length)
    ? shopCatalog.crestOrder.slice()
    : [];
  for (const c of data[4] || []) if (!order.includes(c.k)) order.push(c.k);
  for (const id of Object.keys((shopCatalog && shopCatalog.crests) || {})) if (!order.includes(id)) order.push(id);
  return order;
}
function shopBuildCrestCap(id) {
  const tiers = shopBuildCrestTiers(id);
  return tiers.length ? tiers[tiers.length - 1] : 6;
}
function shopBuildCrestProgress(tiers, count, cap) {
  const value = Math.max(0, Math.min(count, cap));
  let score = value;
  for (const tier of tiers) if (value >= tier) score += 8;
  return score;
}
function shopBuildRecommendedBaseKeys(req, initialCounts, count, initialKeys) {
  const candidates = [];
  const usedNames = new Set();
  for (const key of initialKeys || []) {
    const rune = shopCatalog.runes && shopCatalog.runes[key];
    usedNames.add((rune && rune.n) || key);
  }
  for (const key of Object.keys(shopCatalog.runes || {})) {
    const crests = shopBaseRuneCrests(key);
    if (!crests.length) continue;
    const freq = {};
    for (const id of crests) freq[id] = (freq[id] || 0) + 1;
    const rune = shopCatalog.runes[key];
    candidates.push({key, name: (rune && rune.n) || key, entries: Object.entries(freq).map(([id, n]) => ({id, n: Number(n)}))});
  }
  const ids = shopBuildCrestOrder();
  const caps = {}, tiers = {};
  for (const id of ids) {
    const list = shopBuildCrestTiers(id);
    tiers[id] = list;
    caps[id] = list.length ? list[list.length - 1] : 6;
  }
  const work = {};
  for (const id of ids) work[id] = 0;
  for (const [id, n] of Object.entries(initialCounts || {})) work[id] = Number(n) || 0;
  const picked = [];
  for (let i = 0; i < count; i++) {
    let freeTarget = null, freeTargetScore = -1, freeTargetUtility = -Infinity;
    let anyTarget = null, anyTargetScore = -1, anyTargetUtility = -Infinity;
    let freeBest = null, freeBestUtility = -Infinity;
    let anyBest = null, anyBestUtility = -Infinity;
    for (const candidate of candidates) {
      let fits = true;
      for (const entry of candidate.entries) {
        if ((work[entry.id] || 0) + entry.n > (caps[entry.id] || 6)) {
          fits = false;
          break;
        }
      }
      if (!fits) continue;
      let targetScore = 0, utility = 0;
      for (const entry of candidate.entries) {
        const before = work[entry.id] || 0;
        const remaining = Math.max(0, (req[entry.id] || 0) - before);
        targetScore += Math.min(entry.n, remaining);
        utility += shopBuildCrestProgress(tiers[entry.id] || shopBuildCrestTiers(entry.id), before + entry.n, caps[entry.id] || 6) -
          shopBuildCrestProgress(tiers[entry.id] || shopBuildCrestTiers(entry.id), before, caps[entry.id] || 6);
      }
      const unused = !usedNames.has(candidate.name);
      if (unused) {
        if (targetScore > 0 && (targetScore > freeTargetScore || (targetScore === freeTargetScore && utility > freeTargetUtility))) {
          freeTarget = candidate;
          freeTargetScore = targetScore;
          freeTargetUtility = utility;
        }
        if (utility > freeBestUtility) {
          freeBest = candidate;
          freeBestUtility = utility;
        }
      }
      if (targetScore > 0 && (targetScore > anyTargetScore || (targetScore === anyTargetScore && utility > anyTargetUtility))) {
        anyTarget = candidate;
        anyTargetScore = targetScore;
        anyTargetUtility = utility;
      }
      if (utility > anyBestUtility) {
        anyBest = candidate;
        anyBestUtility = utility;
      }
    }
    const best = freeTarget || anyTarget || freeBest || anyBest;
    if (!best) break;
    picked.push(best.key);
    usedNames.add(best.name);
    for (const entry of best.entries) work[entry.id] = (work[entry.id] || 0) + entry.n;
  }
  return picked.slice(0, count);
}
function shopBuildAllocateCrests(baseCounts, req, total, strategy) {
  const ids = shopBuildCrestOrder();
  const counts = {}, caps = {};
  for (const id of ids) {
    counts[id] = 0;
    caps[id] = shopBuildCrestCap(id);
  }
  for (const [id, n] of Object.entries(baseCounts || {})) counts[id] = Number(n) || 0;
  const assigned = [];
  let slots = Math.max(0, total);
  let targetSlots = 0;
  for (const id of Object.keys(req || {})) {
    let need = Math.max(0, (Number(req[id]) || 0) - (counts[id] || 0));
    while (need > 0 && slots > 0 && (counts[id] || 0) < caps[id]) {
      counts[id] = (counts[id] || 0) + 1;
      assigned.push(id);
      need--;
      slots--;
      targetSlots++;
    }
  }
  while (slots > 0) {
    let bestId = '', bestPrimary = Infinity, bestSecondary = Infinity;
    for (const id of ids) {
      const current = counts[id] || 0;
      if (current >= caps[id]) continue;
      const next = shopBuildCrestNextTier(id, current);
      const gap = next ? next - current : Infinity;
      const primary = strategy === 'focus' ? -current : gap;
      const secondary = strategy === 'focus' ? gap : current;
      if (primary < bestPrimary || (primary === bestPrimary && secondary < bestSecondary)) {
        bestId = id;
        bestPrimary = primary;
        bestSecondary = secondary;
      }
    }
    if (!bestId) break;
    counts[bestId] = (counts[bestId] || 0) + 1;
    assigned.push(bestId);
    slots--;
  }
  return {ids: assigned, counts, targetSlots, utilitySlots: total - targetSlots - slots, leftover: slots};
}

function shopStrongLines(gear) {
  const item = shopItem(gear.base) || {slot: 'weapon'};
  const maxLines = shopMaxLines();
  const rollMax = shopRollMax();
  const lines = (gear.lines || []).slice(0, maxLines).map(l => {
    const out = {id: l.id, roll: rollMax};
    if (l.id === 'sp_element') out.element = l.element || 1;
    return out;
  });
  if (lines.length < maxLines) {
    const filled = shopDefaultLines(item.slot, null, lines);
    while (lines.length < maxLines) {
      const candidate = filled.find(l => !lines.some(x => x.id === l.id)) || filled[0];
      if (candidate.id === 'sp_element' && lines.some(x => x.id === 'sp_element')) {
        lines.push({id: 'sp_damage', roll: rollMax});
      } else {
        lines.push({id: candidate.id, roll: rollMax});
      }
    }
  }
  return lines.slice(0, maxLines);
}
function shopBuildCurrentSpec() {
  const gears = shopLoadoutGearList();
  const slots = shopSlotIds();
  const socketMax = shopSocketCountMax();
  if (gears.length !== slots.length) {
    shopSetNotice('当前高塔配装不完整（需要' + slots.map(shopSlotName).join('、') + '各一件）。');
    return null;
  }
  const weapon = shopCurrentGear('weapon');
  const buildGear = gears.map(g => ({
    sourceUid: g.uid,
    base: g.base, look: g.look || '', grade: shopMaxGrade(), enhance: shopMaxEnhance(),
    lines: shopStrongLines(g),
    sockets: Array.from({length: socketMax}, (_, i) => (g.sockets || [])[i] || 0),
    apex: g.apex ? g.apex.id : '', crest10: g.crest10 || '', forging: g.forging || 0,
    custom: g.custom || ''
  }));
  return {gears, weapon, buildGear};
}
function shopBaseRune(key) {
  const c = shopCatalog && shopCatalog.runes && shopCatalog.runes[key];
  return c || shopRuneIndex()[key] || null;
}
function shopBaseRuneCrests(key) {
  const rune = shopBaseRune(key);
  const toId = shopCrestToId();
  const out = [];
  if (rune && rune.a) for (const name of rune.a) {
    const id = toId[name] || toId[name.replace('纹章', '')];
    if (id) out.push(id);
  }
  return out;
}
function shopCurrentRuneBaseKeys() {
  const keys = [];
  const total = shopSlotIds().length * shopSocketCountMax();
  for (const gear of shopLoadoutGearList()) {
    for (const uid of gear.sockets || []) {
      if (!uid) continue;
      const rune = shopRuneByUid(uid);
      if (rune) keys.push(rune.key);
    }
  }
  const inventory = (shopSave && shopSave.ok ? shopSave.spire.runes : []).map(r => r.key);
  for (const key of inventory) { if (keys.length >= total) break; keys.push(key); }
  const catalogKeys = Object.keys((shopCatalog && shopCatalog.runes) || {});
  for (const key of catalogKeys) { if (keys.length >= total) break; keys.push(key); }
  return keys.slice(0, total);
}
function shopBuildRuneKeyName(key) {
  const rune = shopCatalog && shopCatalog.runes && shopCatalog.runes[key];
  return rune ? rune.n : key;
}
function shopBuildRuneTip(key) {
  const rune = shopCatalog && shopCatalog.runes && shopCatalog.runes[key];
  const guide = shopRuneIndex()[key] || null;
  const title = (guide && guide.n) || (rune && rune.n) || shopBuildRuneKeyName(key);
  const group = (guide && guide.g) || (rune && rune.g) || '';
  const crests = (guide && guide.a) || (rune && rune.a) || [];
  const lines = [];
  if (group) lines.push('类型：' + group);
  lines.push('本体纹章：' + (crests.length ? crests.join('、') : '无'));
  if (guide && guide.d) {
    const text = String(guide.d);
    if (Array.isArray(guide.v) && guide.v.length && text.includes('{0}')) {
      guide.v.forEach((value, index) => {
        lines.push('Lv.' + (index + 1) + '：' + text.replaceAll('{0}', value));
      });
    } else {
      lines.push('效果：' + text);
    }
  }
  return {title, body: lines.join('\n')};
}
function shopBuildCrestTipText(id) {
  const entry = (data[4] || []).find(c => c.k === id);
  return (entry && entry.tiers || []).map(t => t.tier + '件：' + (t.branches ? t.branches.map(b => b.n + ' ' + b.t).join(' / ') : (t.text || ''))).join('\n');
}
function shopBuildCrestTip(id) {
  const entry = (data[4] || []).find(c => c.k === id);
  return {
    title: (entry && entry.n) || shopCrestName(id) || id,
    body: shopBuildCrestTipText(id) || (entry && entry.d) || ''
  };
}
function shopBuildComboTip(combo) {
  return {
    title: combo.n || combo.k || '',
    body: '激活条件：' + (combo.c || '') + '\n共鸣效果：' + (combo.d || '')
  };
}
function shopBuildPlannedRuneTip(rune, slot, position, source) {
  const base = shopBuildRuneTip(rune.key);
  const lines = [];
  lines.push('装备：' + shopSlotName(slot) + ' · 孔' + position);
  if (source) lines.push('来源：' + source);
  if (base.body) {
    lines.push('');
    lines.push(base.body);
  }
  const extra = [];
  if (rune.crest) extra.push('额外纹章：' + shopCrestName(rune.crest));
  if (rune.effect) extra.push('附加效果：' + ((shopCatalog && shopCatalog.spire && shopCatalog.spire.runeEffects && shopCatalog.spire.runeEffects[rune.effect]) || rune.effect));
  if (extra.length) {
    lines.push('');
    lines.push(extra.join('\n'));
  }
  return {title: base.title, body: lines.join('\n')};
}
function shopBuildBaseOverrideMark(slot, freeIndex) {
  return slot + ':' + freeIndex;
}
function shopBuildBaseOverrideFor(slot, freeIndex) {
  const key = shopBuildBaseOverrides[shopBuildBaseOverrideMark(slot, freeIndex)];
  return key && shopCatalog && shopCatalog.runes && shopCatalog.runes[key] ? key : '';
}
function shopBuildBaseOverridesReset() {
  shopBuildBaseOverrides = {};
  shopBuildBasePicker = null;
  shopBuildBasePickerFilter = '';
  shopBuildBasePickerGroup = '';
  shopBuildBaseRunePickerWatchStop();
}
function shopBuildEnsureBaseOverrides() {
  if (!shopCatalog || !shopCatalog.runes) return;
  const slots = shopSlotIds();
  const socketMax = shopSocketCountMax();
  for (const mark of Object.keys(shopBuildBaseOverrides)) {
    const split = mark.lastIndexOf(':');
    const slot = split >= 0 ? mark.slice(0, split) : '';
    const freeIndex = Number(split >= 0 ? mark.slice(split + 1) : '');
    const room = Math.max(0, socketMax - shopBuildRuneReqFor(slot).length);
    const key = shopBuildBaseOverrides[mark];
    if (!slots.includes(slot) || !Number.isInteger(freeIndex) || freeIndex < 0 || freeIndex >= room || !shopCatalog.runes[key]) {
      delete shopBuildBaseOverrides[mark];
    }
  }
  if (shopBuildBasePicker) {
    const room = Math.max(0, socketMax - shopBuildRuneReqFor(shopBuildBasePicker.slot).length);
    if (!slots.includes(shopBuildBasePicker.slot) || shopBuildBasePicker.freeIndex < 0 || shopBuildBasePicker.freeIndex >= room) {
      shopBuildBasePicker = null;
      shopBuildBasePickerFilter = '';
      shopBuildBasePickerGroup = '';
      shopBuildBaseRunePickerWatchStop();
    }
  }
}
function shopBuildRuneReqFor(slot) {
  const list = shopBuildRuneReq && shopBuildRuneReq[slot];
  return Array.isArray(list) ? list : [];
}
function shopBuildEnsureRuneReq() {
  const slots = shopSlotIds();
  const max = shopSocketCountMax();
  if (!shopBuildRuneReq || typeof shopBuildRuneReq !== 'object') shopBuildRuneReq = {};
  for (const slot of slots) {
    const list = shopBuildRuneReq[slot];
    if (!Array.isArray(list)) { delete shopBuildRuneReq[slot]; continue; }
    const next = list.filter(key => shopCatalog && shopCatalog.runes && shopCatalog.runes[key]).slice(0, max);
    if (next.length) shopBuildRuneReq[slot] = next;
    else delete shopBuildRuneReq[slot];
  }
  for (const slot of Object.keys(shopBuildRuneReq)) if (!slots.includes(slot)) delete shopBuildRuneReq[slot];
  if (shopBuildRunePickerSlot && !slots.includes(shopBuildRunePickerSlot)) {
    shopBuildRunePickerSlot = '';
    shopBuildRunePickerFilter = '';
    shopBuildRunePickerGroup = '';
  }
}
function shopBuildTargetBaseKeys(req) {
  const slots = shopSlotIds();
  const socketMax = shopSocketCountMax();
  const total = slots.length * socketMax;
  const current = shopCurrentRuneBaseKeys();
  shopBuildEnsureBaseOverrides();
  const required = {};
  const requiredCounts = {};
  let requiredTotal = 0;
  const initialKeys = [];
  for (const slot of slots) {
    const list = shopBuildRuneReqFor(slot).slice(0, socketMax);
    required[slot] = list;
    requiredTotal += list.length;
    for (const key of list) {
      initialKeys.push(key);
      for (const id of shopBaseRuneCrests(key)) requiredCounts[id] = (requiredCounts[id] || 0) + 1;
    }
  }
  const initialCounts = Object.assign({}, requiredCounts);
  const overrides = {};
  let overrideCount = 0;
  for (const slot of slots) {
    const room = Math.max(0, socketMax - (required[slot] || []).length);
    for (let fi = 0; fi < room; fi++) {
      const key = shopBuildBaseOverrideFor(slot, fi);
      if (!key) continue;
      overrides[shopBuildBaseOverrideMark(slot, fi)] = key;
      initialKeys.push(key);
      overrideCount++;
      for (const id of shopBaseRuneCrests(key)) initialCounts[id] = (initialCounts[id] || 0) + 1;
    }
  }
  const freeCount = Math.max(0, total - requiredTotal - overrideCount);
  let recommended = [];
  if (shopBuildRecommendBases) {
    recommended = shopBuildRecommendedBaseKeys(req || {}, initialCounts, freeCount, initialKeys);
  }
  const keys = [];
  let recommendedIndex = 0;
  for (let gi = 0; gi < slots.length; gi++) {
    const slot = slots[gi];
    const reqList = required[slot] || [];
    const room = socketMax - reqList.length;
    const gearCurrent = current.slice(gi * socketMax, gi * socketMax + socketMax);
    const freeCurrent = [];
    {
      const remaining = gearCurrent.slice();
      for (const key of reqList) {
        const idx = remaining.indexOf(key);
        if (idx >= 0) remaining.splice(idx, 1);
      }
      for (let j = 0; j < room; j++) freeCurrent.push(remaining[j] || '');
    }
    const gearKeys = reqList.slice();
    for (let fi = 0; fi < room; fi++) {
      const overrideKey = overrides[shopBuildBaseOverrideMark(slot, fi)];
      if (overrideKey) {
        gearKeys.push(overrideKey);
      } else if (shopBuildRecommendBases) {
        const key = recommended[recommendedIndex++];
        if (key) gearKeys.push(key);
      } else if (freeCurrent[fi]) {
        gearKeys.push(freeCurrent[fi]);
      }
    }
    while (gearKeys.length < socketMax) {
      const key = current[gi * socketMax + gearKeys.length];
      if (!key) break;
      gearKeys.push(key);
    }
    keys.push(...gearKeys.slice(0, socketMax));
  }
  return keys;
}
function shopRuneSpecLabel(rune) {
  const base = shopRuneBase(rune);
  const name = base ? base.n : rune.key;
  const extra = [];
  if (rune.crest) extra.push(shopCrestName(rune.crest));
  if (rune.effect === shopAnyCrestEffect()) extra.push('附加纹章 ' + shopCrestName(rune.effect_crest));
  else if (rune.effect) extra.push((shopCatalog && shopCatalog.spire.runeEffects[rune.effect]) || rune.effect);
  return name + ' · ' + shopRuneGradeName(rune.grade) + (extra.length ? ' · ' + extra.join(' / ') : '');
}
function shopBuildTargetPlan() {
  shopBuildEnsureState();
  shopBuildEnsureRuneReq();
  shopBuildEnsureBaseOverrides();
  const combos = shopBuildSelectedCombos();
  const req = shopBuildTargetReq();
  if (!Object.keys(req).length) { shopSetNotice('请先选择目标共鸣或纹章数目标。'); return null; }
  const base = shopBuildCurrentSpec();
  if (!base) return null;
  const gearCount = shopSlotIds().length;
  const socketMax = shopSocketCountMax();
  const runeCount = gearCount * socketMax;
  const baseKeys = shopBuildTargetBaseKeys(req);
  if (baseKeys.length < runeCount) { shopSetNotice('当前配装符文不足 ' + runeCount + ' 个孔位，无法生成完整配装。'); return null; }
  const baseCounts = {};
  for (const key of baseKeys) for (const id of shopBaseRuneCrests(key)) baseCounts[id] = (baseCounts[id] || 0) + 1;
  const capacity = gearCount + runeCount;
  let deficit = 0;
  for (const [id, n] of Object.entries(req)) deficit += Math.max(0, n - (baseCounts[id] || 0));
  if (deficit > capacity) {
    shopSetNotice('目标纹章还缺 ' + deficit + ' 件，超过可分配的 ' + capacity + ' 个槽位（纹章十 + 额外纹章）' +
      (shopBuildRecommendBases ? '；可尝试减少目标。' : '；可尝试勾选「按目标推荐基础符文」。'));
    return null;
  }
  const allocation = shopBuildAllocateCrests(baseCounts, req, capacity, shopBuildCrestStrategy);
  if (allocation.leftover > 0) { shopSetNotice('没有足够的未满纹章槽位可用于剩余额外纹章。'); return null; }
  if (Object.entries(req).some(([id, n]) => (allocation.counts[id] || 0) < n)) {
    shopSetNotice('目标纹章无法在 6 件上限内全部满足；可尝试减少目标或更换基础符文。');
    return null;
  }
  const crest10 = allocation.ids.slice(0, gearCount);
  const extra = allocation.ids.slice(gearCount, capacity);
  while (crest10.length < gearCount) crest10.push('');
  while (extra.length < runeCount) extra.push('');
  const runes = baseKeys.map((key, i) => ({key, grade: shopLegendRuneGrade(), crest: extra[i], effect: shopDefaultRuneEffect(), effect_crest: ''}));
  const gear = base.buildGear.map((g, i) => Object.assign({}, g, {
    crest10: crest10[i] || '',
    sockets: Array.from({length: socketMax}, (_, j) => ({new: i * socketMax + j}))
  }));
  const spec = {baseSha256: shopSave.sha256, baseMtimeNs: shopSave.mtimeNs, savePath: shopSave.savePath, gear, runes, equip: true};
  const runeRequired = {};
  for (const slot of shopSlotIds()) {
    const list = shopBuildRuneReqFor(slot);
    if (list.length) runeRequired[slot] = list.slice();
  }
  return {spec, combos, target: req, crest10, runes, newRunes: true, baseRecommended: !!shopBuildRecommendBases, runeRequired, crestStrategy: shopBuildCrestStrategy, spareExtra: allocation.utilitySlots};
}
function shopBuildModeSpec() {
  if (shopBuildMode === 'combo') {
    return shopBuildTargetPlan();
  }
  const base = shopBuildCurrentSpec();
  if (!base) return null;
  const spec = {baseSha256: shopSave.sha256, baseMtimeNs: shopSave.mtimeNs, savePath: shopSave.savePath, gear: base.buildGear, equip: true};
  return {spec, combos: [], target: {}, crest10: base.buildGear.map(g => g.crest10), runes: base.gears.flatMap(g => shopGearSockets(g).filter(Boolean)), newRunes: false, baseRecommended: false, runeRequired: {}};
}
function shopBuildCounts(plan) {
  const counts = {};
  const add = id => { if (id) counts[id] = (counts[id] || 0) + 1; };
  for (const id of plan.crest10) add(id);
  for (const rune of plan.runes) for (const id of shopRuneCrests(rune)) add(id);
  return counts;
}
function shopBuildPlanText(plan) {
  if (!plan) return '';
  const finalCounts = shopBuildCounts(plan);
  const finalActive = shopActiveCombos(finalCounts);
  const target = plan.target || {};
  const targetCombos = plan.combos || [];
  const effectLabel = (shopCatalog.spire.runeEffects || {})[shopDefaultRuneEffect()] || shopDefaultRuneEffect();
  const manualBaseCount = Object.keys(shopBuildBaseOverrides).length;
  const gearCount = shopSlotIds().length;
  const socketMax = shopSocketCountMax();
  const runeCount = gearCount * socketMax;
  const out = [];
  out.push('【ForgeGuide 一键流派】游戏版本 ' + shopCatalog.version);
  out.push('模式：' + (plan.newRunes ? '按目标筛选生成' : '升级当前配装'));
  if (plan.newRunes) {
    const lockedCount = Object.values(plan.runeRequired || {}).reduce((total, list) => total + (Array.isArray(list) ? list.length : 0), 0);
    out.push('基础符文：' + (plan.baseRecommended ? '按目标智能推荐' : '沿用当前配装') + (lockedCount ? '；锁定 ' + lockedCount + ' 个必须符文' : '') + (manualBaseCount ? '；手动更换 ' + manualBaseCount + ' 枚' : ''));
    out.push('符文效果：' + effectLabel);
    out.push('');
    out.push('目标共鸣（' + targetCombos.length + '）：');
    if (targetCombos.length) for (const combo of targetCombos) out.push('- ' + combo.n + '（' + combo.c + '）：' + combo.d);
    else out.push('- 无');
    out.push('目标纹章：' + (shopCountsText(target) || '无'));
    if ((plan.spareExtra || 0) > 0) {
      out.push('额外纹章思路：' + shopBuildStrategyInfo(plan.crestStrategy).title + '（剩余 ' + plan.spareExtra + ' 个额外纹章槽）');
    }
    const mustRunes = plan.runeRequired || {};
    const mustSlots = shopSlotIds().filter(slot => (mustRunes[slot] || []).length);
    if (mustSlots.length) {
      out.push('必须基础符文：');
      for (const slot of mustSlots) out.push('- ' + shopSlotName(slot) + '：' + mustRunes[slot].map(shopBuildRuneKeyName).join('、'));
    }
  } else {
    out.push('保留当前配装的底材、外观、apex 与 ' + runeCount + ' 枚符文（克隆）。');
  }
  out.push('');
  out.push('装备（' + gearCount + ' 件）：');
  plan.spec.gear.forEach((gear, index) => {
    const slot = shopItem(gear.base) ? shopItem(gear.base).slot : (shopSlotIds()[index] || '');
    out.push('【' + shopSlotName(slot) + '】' + shopGearTitle(gear) + ' · ' + shopGradeName(gear.grade) + ' · +' + gear.enhance);
    out.push('  纹章十：' + (gear.crest10 ? shopCrestName(gear.crest10) : '无') + '；Apex：' + (gear.apex ? shopApexText(gear.apex) : '无'));
    (gear.lines || []).forEach((line, i) => out.push('  词条 ' + (i + 1) + ' · ' + shopLineName(line) + '：' + shopLineText(line, gear)));
  });
  out.push('');
  if (plan.newRunes) {
    out.push('推荐符文（' + plan.runes.length + ' 枚）：');
    plan.runes.forEach((rune, i) => {
      const slot = shopSlotIds()[Math.floor(i / socketMax)] || '';
      out.push('- ' + shopSlotName(slot) + '孔' + (i % socketMax + 1) + '：' + shopRuneSpecLabel(rune));
    });
  } else {
    out.push('克隆当前符文（' + plan.runes.length + ' 枚）：');
    for (const rune of plan.runes) out.push('- ' + shopRuneLabel(rune));
  }
  out.push('');
  out.push('结果纹章：' + (shopCountsText(finalCounts) || '无'));
  out.push('结果共鸣（' + finalActive.length + '）：');
  if (finalActive.length) for (const combo of finalActive) out.push('- ' + combo.n + '（' + combo.c + '）：' + combo.d);
  else out.push('- 无');
  const targetsMet = Object.entries(target).every(([id, n]) => (finalCounts[id] || 0) >= n);
  const combosMet = targetCombos.every(combo => shopComboActive(combo, finalCounts));
  const crestOverflow = shopBuildOverflowInfo(plan);
  if (crestOverflow.length) {
    out.push('注意：' + crestOverflow.map(o => shopCrestName(o.id) + ' ×' + o.n + '（上限 ' + o.cap + '，溢出 ' + o.overflow + ' 件）').join('；') + '。溢出部分不增加纹章羁绊。');
  }
  if (!targetsMet || !combosMet) out.push('注意：' + (!targetsMet ? '目标纹章未全部满足。' : '') + (!combosMet ? '目标共鸣未全部满足。' : ''));
  return out.join('\n');
}
function shopBuildSuggestions(counts) {
  const combos = [];
  for (const combo of data[3] || []) {
    if (shopComboActive(combo, counts)) continue;
    if (shopBuildCombos.includes(combo.k)) continue;
    const gap = shopBuildComboMissing(combo, counts);
    if (gap.total > 0 && gap.total <= 2) combos.push({combo, gap});
  }
  combos.sort((a, b) => a.gap.total - b.gap.total || a.combo.n.localeCompare(b.combo.n, 'zh'));
  const bonds = [];
  const target = shopBuildTargetReq();
  for (const id of (shopCatalog.crestOrder || [])) {
    const current = counts[id] || 0;
    if (!current) continue;
    const next = shopBuildCrestNextTier(id, current);
    if (!next) continue;
    const gap = next - current;
    if (gap > 2) continue;
    if ((target[id] || 0) >= next) continue;
    bonds.push({id, current, next, gap});
  }
  bonds.sort((a, b) => a.gap - b.gap || b.current - a.current);
  return {combos: combos.slice(0, 6), bonds: bonds.slice(0, 8)};
}
function shopBuildToggleCombo(id, checked) {
  const snapshot = shopScrollSnapshot();
  if (!shopBuildComboById(id)) return;
  if (checked) {
    if (!shopBuildCombos.includes(id)) shopBuildCombos.push(id);
  } else {
    shopBuildCombos = shopBuildCombos.filter(x => x !== id);
  }
  shopBuildPreview = null;
  shopRender();
  shopRestoreScroll(snapshot);
}
function shopBuildComboListHtml(activeIds) {
  const active = activeIds || new Set(shopActiveCombos(shopCurrentCounts()).map(o => o.k));
  const needle = norm(shopBuildComboFilter || '');
  const rows = (data[3] || []).filter(o => !needle || norm([o.n, o.k, o.c, o.d, (o.a || []).join(' ')].join('|')).includes(needle));
  if (!rows.length) return '<div class="hint">没有匹配的共鸣。</div>';
  return rows.map(o => {
    const on = shopBuildCombos.includes(o.k);
    return '<label class="buildComboItem' + (on ? ' on' : '') + '" data-tip-title="' + shopAttr(o.n) + '" data-tip="' + shopAttr('激活条件：' + o.c + '\n共鸣效果：' + o.d) + '">' +
      '<input type="checkbox" ' + (on ? 'checked' : '') + ' onchange="shopBuildToggleCombo(\'' + shopAttr(o.k) + '\',this.checked)">' +
      '<span><b>' + (active.has(o.k) ? '★ ' : '') + esc(o.n) + '</b> <small>' + esc(o.c) + '</small></span></label>';
  }).join('');
}
function shopBuildComboSearch(value) {
  const next = String(value || '');
  if (next === shopBuildComboFilter) return;
  shopBuildComboFilter = next;
  const list = el('shopBuildComboList');
  if (list) list.innerHTML = shopBuildComboListHtml();
}
function shopBuildComboSearchInput(e, node) {
  shopBuildComboSearch(node.value);
}
function shopBuildComboCompositionEnd(node) {
  shopBuildComboSearch(node.value);
  shopBuildComboWatch();
  // WebKit can expose the final committed value just after compositionend.
  // Re-read the same input on the next turn without rebuilding the input.
  setTimeout(() => {
    if (node && node.isConnected !== false) shopBuildComboSearch(node.value);
  }, 0);
}
function shopBuildComboWatch() {
  if (shopBuildComboWatchTimer) clearInterval(shopBuildComboWatchTimer);
  const input = el('shopBuildComboSearch');
  if (!input) {
    shopBuildComboWatchTimer = 0;
    shopBuildComboWatchInput = null;
    return;
  }
  // IME candidate selection on macOS WebKit does not always deliver a final
  // input event. Poll the focused search field while it is active so the
  // search still follows the committed value.
  shopBuildComboWatchInput = input;
  shopBuildComboWatchTimer = setInterval(() => {
    const current = el('shopBuildComboSearch');
    if (!current || current !== shopBuildComboWatchInput) {
      shopBuildComboWatchStop();
      return;
    }
    if (current.value !== shopBuildComboFilter) shopBuildComboSearch(current.value);
  }, 60);
}
function shopBuildComboWatchStop() {
  if (shopBuildComboWatchTimer) clearInterval(shopBuildComboWatchTimer);
  shopBuildComboWatchTimer = 0;
  shopBuildComboWatchInput = null;
}
function shopBuildRuneListHtml() {
  if (!shopCatalog.runes) return '';
  const slot = shopBuildRunePickerSlot;
  const req = shopBuildRuneReqFor(slot);
  const group = shopBuildRunePickerGroup || '';
  const needle = norm(shopBuildRunePickerFilter || '');
  const entries = Object.values(shopCatalog.runes).filter(rune => {
    if (group && rune.g !== group) return false;
    if (!needle) return true;
    return norm([rune.n, rune.k, rune.g, (rune.a || []).join(' ')].join('|')).includes(needle);
  }).sort((a, b) => String(a.g || '').localeCompare(String(b.g || ''), 'zh') || String(a.n || a.k).localeCompare(String(b.n || b.k), 'zh'));
  if (!entries.length) return '<div class="hint">没有匹配的符文。</div>';
  const max = shopSocketCountMax();
  return entries.map(rune => {
    const count = req.filter(key => key === rune.k).length;
    const full = req.length >= max;
    const info = shopBuildRuneTip(rune.k);
    return '<button type="button" class="buildRuneOption' + (count ? ' on' : '') + '"' + (full ? ' disabled' : '') +
      ' data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(info.body) + '"' +
      ' onclick="shopBuildAddRuneReq(\'' + shopAttr(slot) + '\',\'' + shopAttr(rune.k) + '\')">' +
      '<span class="buildRuneOptionInfo"><b>' + esc(rune.n || rune.k) + '</b><small>' + esc(rune.g || '') +
      (rune.a && rune.a.length ? ' · 本体 ' + esc(rune.a.join('、')) : '') + '</small></span>' +
      '<em>' + (count ? '已选 ×' + count : (full ? '已满' : '＋ 添加')) + '</em></button>';
  }).join('');
}
function shopBuildRunePickerSearch(value) {
  const next = String(value || '');
  if (next === shopBuildRunePickerFilter) return;
  shopBuildRunePickerFilter = next;
  const list = el('shopBuildRuneList');
  if (list) list.innerHTML = shopBuildRuneListHtml();
}
function shopBuildRunePickerSearchInput(e, node) {
  shopBuildRunePickerSearch(node.value);
}
function shopBuildRunePickerCompositionEnd(node) {
  shopBuildRunePickerSearch(node.value);
  shopBuildRunePickerWatch();
  setTimeout(() => {
    if (node && node.isConnected !== false) shopBuildRunePickerSearch(node.value);
  }, 0);
}
function shopBuildRunePickerGroupChange(value) {
  shopBuildRunePickerGroup = String(value || '');
  const list = el('shopBuildRuneList');
  if (list) list.innerHTML = shopBuildRuneListHtml();
}
function shopBuildRunePickerWatch() {
  if (shopBuildRunePickerWatchTimer) clearInterval(shopBuildRunePickerWatchTimer);
  const input = el('shopBuildRunePickerSearch');
  if (!input) {
    shopBuildRunePickerWatchTimer = 0;
    shopBuildRunePickerWatchInput = null;
    return;
  }
  shopBuildRunePickerWatchInput = input;
  shopBuildRunePickerWatchTimer = setInterval(() => {
    const current = el('shopBuildRunePickerSearch');
    if (!current || current !== shopBuildRunePickerWatchInput) {
      shopBuildRunePickerWatchStop();
      return;
    }
    if (current.value !== shopBuildRunePickerFilter) shopBuildRunePickerSearch(current.value);
  }, 60);
}
function shopBuildRunePickerWatchStop() {
  if (shopBuildRunePickerWatchTimer) clearInterval(shopBuildRunePickerWatchTimer);
  shopBuildRunePickerWatchTimer = 0;
  shopBuildRunePickerWatchInput = null;
}
function shopBuildRunePickerHtml(slot) {
  if (!shopCatalog.runes) return '';
  const groups = Array.from(new Set(Object.values(shopCatalog.runes).map(rune => rune.g).filter(Boolean))).sort((a, b) => String(a).localeCompare(String(b), 'zh'));
  if (shopBuildRunePickerGroup && !groups.includes(shopBuildRunePickerGroup)) shopBuildRunePickerGroup = '';
  const options = '<option value="">全部类型</option>' + groups.map(group =>
    '<option value="' + shopAttr(group) + '"' + (group === shopBuildRunePickerGroup ? ' selected' : '') + '>' + esc(group) + '</option>').join('');
  return '<div class="buildRunePicker" id="shopBuildRunePicker">' +
    '<div class="buildRunePickerToolbar">' +
    '<input id="shopBuildRunePickerSearch" type="search" value="' + shopAttr(shopBuildRunePickerFilter || '') + '" oninput="shopBuildRunePickerSearchInput(event,this)" oncompositionend="shopBuildRunePickerCompositionEnd(this)" onfocus="shopBuildRunePickerWatch()" onblur="shopBuildRunePickerWatchStop()" placeholder="搜索符文：名称 / ID / 类型 / 纹章">' +
    '<select id="shopBuildRuneGroup" onchange="shopBuildRunePickerGroupChange(this.value)">' + options + '</select>' +
    '</div>' +
    '<div class="hint">点击符文即可加入；重复点击叠加数量，最多 ' + shopSocketCountMax() + ' 个。</div>' +
    '<div class="buildRuneList" id="shopBuildRuneList">' + shopBuildRuneListHtml() + '</div>' +
    '</div>';
}
function shopBuildRuneReqHtml() {
  shopBuildEnsureRuneReq();
  const slots = shopSlotIds();
  const max = shopSocketCountMax();
  const any = slots.some(slot => shopBuildRuneReqFor(slot).length);
  const lockTipTitle = '必须符文（锁定）';
  const lockTip = '为每件装备锁定最多 ' + max + ' 个必须带的基础符文；同一符文可重复。\n' +
    '点击「选择符文」打开高塔符文库，可按名称、类型、纹章搜索；再次点击同一符文会叠加数量。\n' +
    '只锁定基础符文；额外纹章、纹章十和符文效果仍由目标规划器决定。关闭「按目标智能推荐基础符文」时，空余孔位沿用当前基础符文。';
  const clearRuneTip = '只清空各装备已锁定的必须符文，不会改变目标共鸣、纹章数目标或其他设置。';
  let html = '<div class="hint" style="margin-top:8px">每件装备必须带的基础符文（高塔符文库；可选；每件最多 ' + max + ' 个，可重复）' +
    ' <button type="button" class="tipInfo" aria-label="必须符文说明" data-tip-title="' + shopAttr(lockTipTitle) + '" data-tip="' + shopAttr(lockTip) + '">?</button>' +
    (any ? ' <button type="button" data-tip-title="清空必须符文" data-tip="' + shopAttr(clearRuneTip) + '" onclick="shopBuildClearRuneReq()">清空必须符文</button>' : '') + '</div>' +
    '<div class="hint">只锁定基础符文；额外纹章、纹章十和符文效果仍由目标规划器决定。关闭智能推荐时，空余孔位沿用当前基础符文。</div>' +
    '<div class="buildRuneGearList">';
  for (const slot of slots) {
    const list = shopBuildRuneReqFor(slot);
    const open = shopBuildRunePickerSlot === slot;
    const gear = shopCurrentGear(slot);
    const title = shopSlotName(slot) + (gear ? ' · ' + shopGearTitle(gear) : '');
    const chips = list.length ? list.map((key, index) => {
      const info = shopBuildRuneTip(key);
      return '<span class="buildRuneChip" data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(info.body) + '">' + esc(shopBuildRuneKeyName(key)) +
        ' <button type="button" onclick="shopBuildRemoveRuneReq(\'' + shopAttr(slot) + '\',' + index + ')">×</button></span>';
    }).join('') : '<span class="hint">未指定，由规划器决定。</span>';
    const pickerTipTitle = open ? '收起必须符文选择器' : '选择必须符文';
    const pickerTip = open ? '收起该装备的必须符文选择器。' : '打开该装备的必须符文选择器：点击符文即可加入；同一符文可重复，最多 ' + max + ' 个。';
    html += '<div class="buildRuneGear' + (open ? ' open' : '') + '"><div class="buildRuneGearHead"><span><b>' + esc(title) + '</b>' +
      '<small>' + list.length + ' / ' + max + '</small></span>' +
      '<button type="button" data-tip-title="' + shopAttr(pickerTipTitle) + '" data-tip="' + shopAttr(pickerTip) + '" onclick="shopBuildSetRunePicker(\'' + shopAttr(slot) + '\')">' + (open ? '收起' : '选择符文') + '</button></div>' +
      '<div class="buildRuneChips">' + chips + '</div>' +
      (open ? shopBuildRunePickerHtml(slot) : '') + '</div>';
  }
  html += '</div>';
  return html;
}
function shopBuildSetRunePicker(slot) {
  if (!slot || !shopSlotIds().includes(slot)) return;
  const snapshot = shopScrollSnapshot();
  shopBuildEnsureRuneReq();
  if (shopBuildRunePickerSlot === slot) {
    shopBuildRunePickerSlot = '';
    shopBuildRunePickerFilter = '';
    shopBuildRunePickerGroup = '';
  } else {
    shopBuildRunePickerSlot = slot;
    shopBuildRunePickerFilter = '';
    shopBuildRunePickerGroup = '';
    snapshot.runeList = 0;
  }
  shopBuildRunePickerWatchStop();
  shopRender();
  shopRestoreScroll(snapshot);
}
function shopBuildAddRuneReq(slot, key) {
  if (!shopCatalog.runes || !shopCatalog.runes[key] || !shopSlotIds().includes(slot)) return;
  const snapshot = shopScrollSnapshot();
  shopBuildEnsureRuneReq();
  const list = (shopBuildRuneReq[slot] || []).slice();
  if (list.length >= shopSocketCountMax()) return;
  list.push(key);
  shopBuildRuneReq[slot] = list;
  shopBuildBaseOverridesReset();
  shopBuildPreview = null;
  shopRender();
  shopRestoreScroll(snapshot);
}
function shopBuildRemoveRuneReq(slot, index) {
  const snapshot = shopScrollSnapshot();
  shopBuildEnsureRuneReq();
  const list = (shopBuildRuneReq[slot] || []).slice();
  if (index < 0 || index >= list.length) return;
  list.splice(index, 1);
  if (list.length) shopBuildRuneReq[slot] = list;
  else delete shopBuildRuneReq[slot];
  shopBuildBaseOverridesReset();
  shopBuildPreview = null;
  shopRender();
  shopRestoreScroll(snapshot);
}
function shopBuildClearRuneReq() {
  const snapshot = shopScrollSnapshot();
  shopBuildRuneReq = {};
  shopBuildBaseOverridesReset();
  shopBuildRunePickerSlot = '';
  shopBuildRunePickerFilter = '';
  shopBuildRunePickerGroup = '';
  shopBuildRunePickerWatchStop();
  shopBuildPreview = null;
  shopRender();
  shopRestoreScroll(snapshot);
}
function shopBuildBasePickerPosition(slot, freeIndex) {
  const slots = shopSlotIds();
  const slotIndex = slots.indexOf(slot);
  const index = Number(freeIndex);
  if (slotIndex < 0 || !Number.isInteger(index) || index < 0) return -1;
  const position = shopBuildRuneReqFor(slot).length + index;
  if (position >= shopSocketCountMax()) return -1;
  return slotIndex * shopSocketCountMax() + position;
}
function shopBuildBasePickerCurrentKey() {
  if (!shopBuildBasePicker || !shopBuildPreview || !shopBuildPreview.runes) return '';
  const index = shopBuildBasePickerPosition(shopBuildBasePicker.slot, shopBuildBasePicker.freeIndex);
  return index >= 0 ? (shopBuildPreview.runes[index] ? shopBuildPreview.runes[index].key : '') : '';
}
function shopBuildCloseBasePicker() {
  shopBuildBasePicker = null;
  shopBuildBasePickerFilter = '';
  shopBuildBasePickerGroup = '';
  shopBuildBaseRunePickerWatchStop();
}
function shopBuildSetBasePicker(slot, freeIndex) {
  if (!shopBuildPreview || !shopCatalog.runes || !shopSlotIds().includes(slot)) return;
  const room = Math.max(0, shopSocketCountMax() - shopBuildRuneReqFor(slot).length);
  const index = Number(freeIndex);
  if (!Number.isInteger(index) || index < 0 || index >= room) return;
  const same = shopBuildBasePicker && shopBuildBasePicker.slot === slot && shopBuildBasePicker.freeIndex === index;
  const snapshot = shopScrollSnapshot();
  shopBuildCloseBasePicker();
  if (!same) shopBuildBasePicker = {slot, freeIndex: index};
  shopRender();
  shopRestoreScroll(snapshot);
}
function shopBuildBaseRunePickerSearch(value) {
  const next = String(value || '');
  if (next === shopBuildBasePickerFilter) return;
  shopBuildBasePickerFilter = next;
  const list = el('shopBuildBaseRuneList');
  if (list) list.innerHTML = shopBuildBaseRuneListHtml();
}
function shopBuildBaseRunePickerSearchInput(e, node) {
  shopBuildBaseRunePickerSearch(node.value);
}
function shopBuildBaseRunePickerCompositionEnd(node) {
  shopBuildBaseRunePickerSearch(node.value);
  shopBuildBaseRunePickerWatch();
  setTimeout(() => {
    if (node && node.isConnected !== false) shopBuildBaseRunePickerSearch(node.value);
  }, 0);
}
function shopBuildBaseRunePickerGroupChange(value) {
  shopBuildBasePickerGroup = String(value || '');
  const list = el('shopBuildBaseRuneList');
  if (list) list.innerHTML = shopBuildBaseRuneListHtml();
}
function shopBuildBaseRunePickerWatch() {
  if (shopBuildBasePickerWatchTimer) clearInterval(shopBuildBasePickerWatchTimer);
  const input = el('shopBuildBaseRuneSearch');
  if (!input) {
    shopBuildBasePickerWatchTimer = 0;
    shopBuildBasePickerWatchInput = null;
    return;
  }
  shopBuildBasePickerWatchInput = input;
  shopBuildBasePickerWatchTimer = setInterval(() => {
    const current = el('shopBuildBaseRuneSearch');
    if (!current || current !== shopBuildBasePickerWatchInput) {
      shopBuildBaseRunePickerWatchStop();
      return;
    }
    if (current.value !== shopBuildBasePickerFilter) shopBuildBaseRunePickerSearch(current.value);
  }, 60);
}
function shopBuildBaseRunePickerWatchStop() {
  if (shopBuildBasePickerWatchTimer) clearInterval(shopBuildBasePickerWatchTimer);
  shopBuildBasePickerWatchTimer = 0;
  shopBuildBasePickerWatchInput = null;
}
function shopBuildBaseRuneListHtml() {
  if (!shopBuildBasePicker || !shopCatalog.runes) return '';
  const slot = shopBuildBasePicker.slot;
  const freeIndex = shopBuildBasePicker.freeIndex;
  const group = shopBuildBasePickerGroup || '';
  const needle = norm(shopBuildBasePickerFilter || '');
  const entries = Object.values(shopCatalog.runes).filter(rune => {
    if (group && rune.g !== group) return false;
    if (!needle) return true;
    return norm([rune.n, rune.k, rune.g, (rune.a || []).join(' ')].join('|')).includes(needle);
  }).sort((a, b) => String(a.g || '').localeCompare(String(b.g || ''), 'zh') || String(a.n || a.k).localeCompare(String(b.n || b.k), 'zh'));
  if (!entries.length) return '<div class="hint">没有匹配的符文。</div>';
  const currentKey = shopBuildBasePickerCurrentKey();
  const currentIndex = shopBuildBasePickerPosition(slot, freeIndex);
  const usedNames = new Set();
  if (shopBuildPreview && shopBuildPreview.runes) {
    shopBuildPreview.runes.forEach((rune, index) => {
      if (index === currentIndex || !rune) return;
      usedNames.add(shopBuildRuneKeyName(rune.key));
    });
  }
  return entries.map(rune => {
    const info = shopBuildRuneTip(rune.k);
    const current = rune.k === currentKey;
    const used = !current && usedNames.has(rune.n || rune.k);
    const body = info.body + (used ? '\n该基础符文已在当前方案的其他孔位使用。' : '');
    return '<button type="button" class="buildRuneOption' + (current ? ' on' : '') + (used ? ' used' : '') + '"' +
      ' data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(body) + '"' +
      ' onclick="shopBuildChooseBaseOverride(\'' + shopAttr(slot) + '\',' + freeIndex + ',\'' + shopAttr(rune.k) + '\')">' +
      '<span class="buildRuneOptionInfo"><b>' + esc(rune.n || rune.k) + '</b><small>' + esc(rune.g || '') +
      (rune.a && rune.a.length ? ' · 本体 ' + esc(rune.a.join('、')) : '') + '</small></span>' +
      '<em>' + (current ? '当前' : used ? '已用' : '选择') + '</em></button>';
  }).join('');
}
function shopBuildBasePickerHtml() {
  if (!shopBuildBasePicker || !shopBuildPreview || !shopCatalog.runes) return '';
  const slot = shopBuildBasePicker.slot;
  const freeIndex = shopBuildBasePicker.freeIndex;
  const index = shopBuildBasePickerPosition(slot, freeIndex);
  if (index < 0) return '';
  const groups = Array.from(new Set(Object.values(shopCatalog.runes).map(rune => rune.g).filter(Boolean))).sort((a, b) => String(a).localeCompare(String(b), 'zh'));
  if (shopBuildBasePickerGroup && !groups.includes(shopBuildBasePickerGroup)) shopBuildBasePickerGroup = '';
  const options = '<option value="">全部类型</option>' + groups.map(group =>
    '<option value="' + shopAttr(group) + '"' + (group === shopBuildBasePickerGroup ? ' selected' : '') + '>' + esc(group) + '</option>').join('');
  const currentKey = shopBuildBasePickerCurrentKey();
  const currentInfo = currentKey ? shopBuildRuneTip(currentKey) : null;
  const override = shopBuildBaseOverrideFor(slot, freeIndex);
  const position = shopBuildRuneReqFor(slot).length + freeIndex + 1;
  return '<div class="buildRunePicker" id="shopBuildBasePicker">' +
    '<div class="hint">更换基础符文 · ' + esc(shopSlotName(slot)) + ' 孔' + position +
    (currentInfo ? '（当前：' + esc(currentInfo.title) + '）' : '') +
    (override ? ' <button type="button" class="buildRuneChoiceBtn" data-tip-title="恢复自动基础符文" data-tip="' + shopAttr('清除这一孔的手动选择，恢复自动推荐或当前基础符文，并重新规划。') + '" onclick="shopBuildClearBaseOverride(\'' + shopAttr(slot) + '\',' + freeIndex + ')">恢复自动</button>' : '') +
    ' <button type="button" class="buildRuneChoiceBtn" data-tip-title="收起基础符文选择器" data-tip="' + shopAttr('收起当前基础符文选择器，保留已经改好的选择。') + '" onclick="shopBuildSetBasePicker(\'' + shopAttr(slot) + '\',' + freeIndex + ')">收起</button></div>' +
    '<div class="hint">悬停可查看基础符文的完整等级效果；点击即可更换，预览会重新规划。自动推荐会尽量避免同名基础符文。</div>' +
    '<div class="buildRunePickerToolbar">' +
    '<input id="shopBuildBaseRuneSearch" type="search" value="' + shopAttr(shopBuildBasePickerFilter || '') + '" oninput="shopBuildBaseRunePickerSearchInput(event,this)" oncompositionend="shopBuildBaseRunePickerCompositionEnd(this)" onfocus="shopBuildBaseRunePickerWatch()" onblur="shopBuildBaseRunePickerWatchStop()" placeholder="搜索符文：名称 / ID / 类型 / 纹章">' +
    '<select id="shopBuildBaseRuneGroup" onchange="shopBuildBaseRunePickerGroupChange(this.value)">' + options + '</select>' +
    '</div>' +
    '<div class="buildRuneList" id="shopBuildBaseRuneList">' + shopBuildBaseRuneListHtml() + '</div>' +
    '</div>';
}
function shopBuildApplyBaseOverride(slot, freeIndex, key) {
  if (!shopBuildPreview || shopBuildMode !== 'combo' || !shopCatalog.runes || !shopSlotIds().includes(slot)) return false;
  const room = Math.max(0, shopSocketCountMax() - shopBuildRuneReqFor(slot).length);
  const index = Number(freeIndex);
  if (!Number.isInteger(index) || index < 0 || index >= room) return false;
  if (key && !shopCatalog.runes[key]) return false;
  const mark = shopBuildBaseOverrideMark(slot, index);
  const hasOverride = Object.prototype.hasOwnProperty.call(shopBuildBaseOverrides, mark);
  const previous = hasOverride ? shopBuildBaseOverrides[mark] : undefined;
  const currentKey = shopBuildBasePickerCurrentKey();
  if (!key) {
    if (!hasOverride) {
      shopBuildCloseBasePicker();
      shopRender();
      return true;
    }
  } else if (key === previous || (!hasOverride && key === currentKey)) {
    shopBuildCloseBasePicker();
    shopRender();
    return true;
  }
  const snapshot = shopScrollSnapshot();
  const oldPreview = shopBuildPreview;
  const oldOverrides = Object.assign({}, shopBuildBaseOverrides);
  if (key) shopBuildBaseOverrides[mark] = key;
  else delete shopBuildBaseOverrides[mark];
  shopBuildPreview = null;
  const plan = shopBuildModeSpec();
  if (!plan) {
    shopBuildBaseOverrides = oldOverrides;
    shopBuildPreview = oldPreview;
    shopSetNotice('这个基础符文无法在目标与 6 件上限内完成当前规划，已保留原选择。');
    shopRender();
    shopRestoreScroll(snapshot);
    return false;
  }
  shopBuildPreview = plan;
  shopSetNotice('');
  shopBuildCloseBasePicker();
  shopRender();
  shopRestoreScroll(snapshot);
  return true;
}
function shopBuildChooseBaseOverride(slot, freeIndex, key) {
  return shopBuildApplyBaseOverride(slot, freeIndex, key);
}
function shopBuildClearBaseOverride(slot, freeIndex) {
  return shopBuildApplyBaseOverride(slot, freeIndex, '');
}
function shopBuildClearBaseOverrides() {
  if (!Object.keys(shopBuildBaseOverrides).length) return;
  const snapshot = shopScrollSnapshot();
  const hadPreview = !!shopBuildPreview;
  shopBuildBaseOverridesReset();
  if (hadPreview) {
    shopBuildPreview = null;
    const plan = shopBuildModeSpec();
    if (plan) {
      shopBuildPreview = plan;
      shopSetNotice('');
    }
  } else {
    shopSetNotice('');
  }
  shopRender();
  shopRestoreScroll(snapshot);
}
function shopBuildSetCrestTarget(id, value) {
  if (!shopCatalog.crests[id]) return;
  const n = Number(value) || 0;
  const comboMin = shopBuildComboReqMerged()[id] || 0;
  if (n < comboMin) {
    shopSetNotice('当前所选共鸣要求' + shopCrestName(id) + '至少 ' + comboMin + ' 件。');
    shopRender();
    return;
  }
  if (n > 0) shopBuildCrestTargets[id] = n;
  else delete shopBuildCrestTargets[id];
  shopBuildPreview = null;
  shopRender();
}
function shopBuildToggleRecommendBases(checked) {
  shopBuildRecommendBases = !!checked;
  shopBuildPreview = null;
  shopRender();
}
function shopBuildClearTargets() {
  shopBuildCombos = [];
  shopBuildCrestTargets = {};
  shopBuildPreview = null;
  shopBuildInitialized = true;
  shopRender();
}
function shopBuildOverflowInfo(plan) {
  if (!plan) return [];
  const counts = shopBuildCounts(plan);
  const out = [];
  for (const [id, n] of Object.entries(counts)) {
    const cap = shopBuildCrestCap(id);
    if (n > cap) out.push({id, n, cap, overflow: n - cap});
  }
  out.sort((a, b) => b.overflow - a.overflow || b.n - a.n);
  return out;
}
function shopBuildOverflowRequired(overflow) {
  if (!overflow || !overflow.length) return [];
  const ids = new Set(overflow.map(o => o.id));
  const out = [];
  const seen = new Map();
  for (const slot of shopSlotIds()) {
    const list = shopBuildRuneReqFor(slot);
    for (let index = 0; index < list.length; index++) {
      const key = list[index];
      const crests = shopBaseRuneCrests(key);
      if (!crests.some(id => ids.has(id))) continue;
      const mark = slot + '\u0000' + key;
      if (seen.has(mark)) {
        out[seen.get(mark)].count++;
      } else {
        seen.set(mark, out.length);
        out.push({slot, index, key, crests, count: 1});
      }
    }
  }
  return out;
}
function shopBuildStrategyInfo(value) {
  if (value === 'focus') return {
    title: '冲高已有羁绊',
    body: '目标满足后，优先把当前件数最高的纹章继续补高，尽量顶到 6 件。\n会集中拿到高阶效果，新开的 2/4 件羁绊较少；适合已经围绕少数纹章构筑的配装。\n不会把任何纹章补过 6 件上限。'
  };
  return {
    title: '补齐新羁绊（推荐）',
    body: '目标满足后，优先把剩余槽位补到离下一档（2/4/6）最近的纹章，尽量多开新奇绊。\n整体更均衡；不会把任何纹章补过 6 件上限。'
  };
}
function shopBuildStrategyButtons(active) {
  return [['spread', '补齐新羁绊（推荐）'], ['focus', '冲高已有']].map(([value, label]) => {
    const info = shopBuildStrategyInfo(value);
    return '<button type="button" class="buildStrategy' + (value === active ? ' on' : '') + '" data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(info.body) + '" onclick="shopBuildSetCrestStrategy(\'' + value + '\')">' + esc(label) + '</button>';
  }).join('');
}
function shopBuildSetCrestStrategy(value) {
  const next = value === 'focus' ? 'focus' : 'spread';
  if (next === shopBuildCrestStrategy) return;
  const hadPreview = !!shopBuildPreview;
  shopBuildCrestStrategy = next;
  if (hadPreview) shopBuildPreviewBuild();
  else shopRender();
}
function shopBuildDropRuneReqAndPreview(slot, index) {
  const list = (shopBuildRuneReq[slot] || []).slice();
  if (index < 0 || index >= list.length) return;
  list.splice(index, 1);
  if (list.length) shopBuildRuneReq[slot] = list;
  else delete shopBuildRuneReq[slot];
  shopBuildBaseOverridesReset();
  shopBuildPreview = null;
  shopBuildPreviewBuild();
}
function shopBuildEnableRecommendPreview() {
  shopBuildRecommendBases = true;
  shopBuildPreview = null;
  shopBuildPreviewBuild();
}
function shopBuildAutoCombo(id) {
  if (!shopBuildComboById(id)) return;
  shopBuildEnsureState();
  if (!shopBuildCombos.includes(id)) shopBuildCombos.push(id);
  shopBuildMode = 'combo';
  shopBuildPreview = null;
  shopRender();
  shopBuildPreviewBuild();
}
function shopBuildAutoBond(id, tier) {
  if (!shopCatalog.crests[id]) return;
  shopBuildEnsureState();
  shopBuildCrestTargets[id] = Math.max(shopBuildCrestTargets[id] || 0, Number(tier) || 0);
  shopBuildMode = 'combo';
  shopBuildPreview = null;
  shopRender();
  shopBuildPreviewBuild();
}
function shopRenderBuild() {
  const body = el('shopBody');
  if (!shopSave || !shopSave.ok || !shopCatalog) { body.innerHTML = '<p class="empty">正在读取存档…</p>'; return; }
  shopBuildEnsureState();
  shopBuildEnsureRuneReq();
  shopBuildEnsureBaseOverrides();
  const gears = shopLoadoutGearList();
  const counts = shopCurrentCounts();
  const active = shopActiveCombos(counts);
  const activeIds = new Set(active.map(o => o.k));
  const gearCount = shopSlotIds().length;
  const socketMax = shopSocketCountMax();
  const runeCount = gearCount * socketMax;
  const effectLabel = (shopCatalog.spire.runeEffects || {})[shopDefaultRuneEffect()] || shopDefaultRuneEffect();
  const crestCapTip = '每个纹章最多按 6 件结算羁绊；超过 6 件的部分没有额外收益。\n目标满足后，规划器会把剩余的纹章十/额外纹章槽分配到其他纹章，尽量避免溢出；如果必须符文或沿用的基础符文本身就超出上限，预览会提示原因和可选思路。';
  const manualBaseCount = Object.keys(shopBuildBaseOverrides).length;
  const selectedCombos = shopBuildSelectedCombos();
  const comboReq = shopBuildComboReqMerged();
  const targetReq = shopBuildTargetReq();
  const targetText = Object.keys(targetReq).length ? shopCountsText(targetReq) : '尚未选择';
  let html = '<div class="shopCard"><div class="hint">一键流派 · 当前高塔配装</div>' +
    (gears.length ? gears.map(g => '<div class="lineText"><span class="pill">' + esc(shopSlotName(shopGearSlot(g))) + '</span> ' + esc(shopGearTitle(g)) + ' #' + g.uid + ' · ' + esc(shopGradeName(g.grade)) + ' · +' + esc(g.enhance) + '</div>').join('') : '<p class="hint">当前没有完整配装。</p>') +
    '</div>' + shopActiveCombosBox(counts) +
    '<div class="shopCard"><div class="hint">模式</div>' +
    '<div class="formRow"><label>生成方式</label><select onchange="shopBuildMode=this.value;shopBuildPreview=null;shopRender()">' +
    '<option value="combo"' + (shopBuildMode === 'combo' ? ' selected' : '') + '>按目标筛选生成（多选共鸣/纹章目标，推荐符文）</option>' +
    '<option value="upgrade"' + (shopBuildMode === 'upgrade' ? ' selected' : '') + '>升级当前配装（保留当前符文与纹章）</option></select></div>';
  if (shopBuildMode === 'upgrade') {
    html += '<div class="hint">沿用当前 ' + gearCount + ' 件装备的底材、外观、apex 与当前 ' + runeCount + ' 枚符文，把品质拉到 ' + shopMaxGrade() + '、强化 +' + shopMaxEnhance() + '、词条 roll 拉到 ' + shopRollMax() + '，并设为当前装备。必须符文只对「按目标筛选生成」生效，本模式保留当前符文。</div>' +
      '<div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopBuildPreviewBuild()">生成预览</button></div></div>';
  } else {
    html += '<div class="hint">先选目标，再生成。可多选共鸣，也可直接设定任意纹章的 2/4/6 件羁绊；下方还能按装备锁定必须带的基础符文。基础符文（可选按目标推荐）、额外纹章和纹章十会一起补齐目标，装备词条沿用当前配装并拉满 roll。下方「马上要凑齐」会列出当前配装差 1-2 件的共鸣/羁绊，点击即可加入并生成预览。</div></div>';
    const comboListHtml = shopBuildComboListHtml(activeIds);
    const selectedHtml = selectedCombos.length ? selectedCombos.map(o =>
      '<div class="lineText"><span class="pill">' + esc(o.n) + '</span> ' + esc(o.d) +
      ' <button onclick="shopBuildToggleCombo(\'' + shopAttr(o.k) + '\',false)">移除</button></div>').join('') : '<div class="hint">未选择共鸣。</div>';
    const runeReqHtml = shopBuildRuneReqHtml();
    const bondIndex = {};
    for (const c of data[4] || []) bondIndex[c.k] = c;
    const crestOrder = (shopCatalog.crestOrder && shopCatalog.crestOrder.length) ? shopCatalog.crestOrder.slice() : [];
    for (const c of data[4] || []) if (!crestOrder.includes(c.k)) crestOrder.push(c.k);
    const crestGroups = {};
    for (const id of crestOrder) {
      const c = bondIndex[id] || {k: id, n: shopCrestName(id), short: shopCrestName(id).replace('纹章', ''), g: '其他'};
      const groupName = c.g || '其他';
      (crestGroups[groupName] = crestGroups[groupName] || []).push(c);
    }
    let crestHtml = '';
    for (const groupName of Object.keys(crestGroups)) {
      crestHtml += '<div class="hint">' + esc(groupName) + '</div><div class="buildCrestGrid">';
      for (const c of crestGroups[groupName]) {
        const id = c.k;
        const current = counts[id] || 0;
        const comboMin = comboReq[id] || 0;
        const manual = shopBuildCrestTargets[id] || 0;
        const effective = Math.max(comboMin, manual);
        const values = Array.from(new Set([0, 2, 4, 6, effective, ...shopBuildCrestTiers(id)])).sort((a, b) => a - b);
        const options = values.map(v => '<option value="' + v + '"' + (v === effective ? ' selected' : '') + (v < comboMin ? ' disabled' : '') + '>' + (v ? v + '件' : '无') + '</option>').join('');
        const crestTip = shopBuildCrestTip(id);
        crestHtml += '<label class="buildCrestItem" data-tip-title="' + shopAttr(crestTip.title) + '" data-tip="' + shopAttr(crestTip.body) + '"><span><b>' +
          esc(c.short || c.n || shopCrestName(id)) + '</b><small>当前 ' + current + '</small></span>' +
          '<select onchange="shopBuildSetCrestTarget(\'' + shopAttr(id) + '\',this.value)">' + options + '</select></label>';
      }
      crestHtml += '</div>';
    }
    html += '<div class="shopCard" id="shopBuildTargetCard"><div class="hint">目标筛选 · 共鸣与纹章数羁绊</div>' +
      '<div class="formRow"><label>搜索共鸣</label><input id="shopBuildComboSearch" type="search" value="' + shopAttr(shopBuildComboFilter || '') + '" oninput="shopBuildComboSearchInput(event,this)" oncompositionend="shopBuildComboCompositionEnd(this)" onfocus="shopBuildComboWatch()" onblur="shopBuildComboWatchStop()" placeholder="名称 / 效果 / 纹章"></div>' +
      '<div class="hint">勾选要激活的共鸣（可多选，★ 是当前已激活）；搜索只过滤列表，不会清掉已选目标。</div>' +
      '<div class="buildComboList" id="shopBuildComboList">' + comboListHtml + '</div>' +
      '<div class="hint" style="margin-top:8px">已选共鸣</div>' + selectedHtml +
      runeReqHtml +
      '<div class="hint"><label><input type="checkbox" ' + (shopBuildRecommendBases ? 'checked' : '') + ' onchange="shopBuildToggleRecommendBases(this.checked)"> 按目标智能推荐基础符文（只影响未锁定的孔位；尽量不重复，可在预览中逐枚更换；关闭则沿用当前基础符文）</label>' +
      (manualBaseCount ? ' <span>已手动更换 ' + manualBaseCount + ' 枚基础符文</span> <button type="button" class="buildRuneChoiceBtn" data-tip-title="恢复自动基础符文" data-tip="' + shopAttr('清除所有手动更换的基础符文，恢复自动推荐或当前配装，并按当前目标重新规划。') + '" onclick="shopBuildClearBaseOverrides()">恢复自动</button>' : '') + '</div>' +
      '<div class="hint" style="margin-top:8px">目标纹章数/羁绊（2/4/6 件；所选共鸣会抬高对应要求，下拉可继续提高）</div>' + crestHtml +
      '<div class="hint">当前目标：' + esc(targetText) + '；符文效果：' + esc(effectLabel) + '。基础符文提供本体纹章，' + gearCount + ' 个纹章十 + ' + runeCount + ' 个额外纹章补齐缺口。每个纹章最多按 6 件上限计算，规划会尽量避免溢出。 <button type="button" class="tipInfo" aria-label="纹章上限说明" data-tip-title="纹章上限保护" data-tip="' + shopAttr(crestCapTip) + '">?</button></div>' +
      '<div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopBuildPreviewBuild()">按目标生成预览</button> <button data-tip-title="清空目标" data-tip="' + shopAttr('清空目标共鸣和纹章数目标，不影响已指定的必须符文') + '" onclick="shopBuildClearTargets()">清空目标</button></div>' +
      '</div>';
    const suggestions = shopBuildSuggestions(counts);
    const suggestionsTip = '根据当前配装，列出差 1–2 件就能激活的共鸣或纹章数羁绊。\n点击右侧按钮会把对应目标加入并立即生成预览；悬停每一行可查看完整效果和当前缺口。';
    let suggestionsHtml = '<div class="shopCard" id="shopBuildSuggestions"><div class="hint">马上要凑齐（按当前配装；点击会加入目标并生成预览） <button type="button" class="tipInfo" aria-label="马上要凑齐说明" data-tip-title="马上要凑齐" data-tip="' + shopAttr(suggestionsTip) + '">?</button></div>';
    if (suggestions.combos.length) {
      suggestionsHtml += '<div class="hint">共鸣</div>' + suggestions.combos.map(s => {
        const missingText = Object.entries(s.gap.missing).map(([id, n]) => shopCrestName(id).replace('纹章', '') + '差' + n).join('、');
        const info = shopBuildComboTip(s.combo);
        const tip = info.body + '\n当前配装差 ' + s.gap.total + ' 件：' + missingText + '\n点击右侧按钮会加入目标并生成预览。';
        return '<div class="lineText" data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(tip) + '"><span class="pill">' + esc(s.combo.n) + '</span> ' + esc(s.combo.c) + ' <small>' + esc(missingText) + '</small> <button onclick="shopBuildAutoCombo(\'' + shopAttr(s.combo.k) + '\')">补 ' + s.gap.total + ' 件并预览</button></div>';
      }).join('');
    }
    if (suggestions.bonds.length) {
      suggestionsHtml += '<div class="hint">纹章数羁绊</div>' + suggestions.bonds.map(s => {
        const info = shopBuildCrestTip(s.id);
        const tip = '当前 ' + s.current + ' 件 → 下一档 ' + s.next + ' 件（差 ' + s.gap + '）。\n' + (info.body || '') + '\n点击右侧按钮会补齐这一档并生成预览。';
        return '<div class="lineText" data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(tip) + '"><span class="pill">' + esc(shopCrestName(s.id).replace('纹章', '')) + '</span> ' + s.current + ' → ' + s.next + ' 件（差 ' + s.gap + '） <button onclick="shopBuildAutoBond(\'' + shopAttr(s.id) + '\',' + s.next + ')">补到 ' + s.next + ' 件并预览</button></div>';
      }).join('');
    }
    if (!suggestions.combos.length && !suggestions.bonds.length) {
      suggestionsHtml += '<div class="hint">当前没有 1-2 件内可补齐的共鸣或纹章数羁绊。</div>';
    }
    suggestionsHtml += '</div>';
    html += suggestionsHtml;
  }
  if (shopBuildPreview) {
    const plan = shopBuildPreview;
    const finalCounts = shopBuildCounts(plan);
    const finalActive = shopActiveCombos(finalCounts);
    const target = plan.target || {};
    const combosMet = (plan.combos || []).every(c => shopComboActive(c, finalCounts));
    const targetsMet = Object.entries(target).every(([id, n]) => (finalCounts[id] || 0) >= n);
    const overflow = shopBuildOverflowInfo(plan);
    const activeStrategy = plan.crestStrategy || shopBuildCrestStrategy;
    let previewHtml = '<div class="shopCard" id="shopBuildPreview"><div class="hint">预览</div>';
    if ((plan.combos || []).length) {
      previewHtml += '<div class="hint">目标共鸣</div>' + plan.combos.map(c =>
        '<div class="lineText"><span class="pill">' + esc(c.n) + '</span> ' + esc(c.d) + '</div>').join('');
    }
    if (Object.keys(target).length) previewHtml += '<div class="hint">目标纹章：' + esc(shopCountsText(target)) + '</div>';
    if (plan.newRunes && (plan.spareExtra || 0) > 0) {
      const extraTip = '每个纹章最多 6 件有效羁绊。目标满足后剩下的纹章十和额外纹章槽，可以从下面两种思路中选一种；两种都不会把纹章补过 6 件。\n补齐新羁绊：优先补离下一档（2/4/6）最近的纹章，整体更均衡。\n冲高已有：优先把已有高件数纹章补到 6 件，高阶效果更集中。';
      previewHtml += '<div class="hint">纹章上限保护 · 剩余额外纹章槽 ' + plan.spareExtra + ' 个 <button type="button" class="tipInfo" aria-label="剩余纹章槽思路说明" data-tip-title="剩余纹章槽思路" data-tip="' + shopAttr(extraTip) + '">?</button></div>' +
        '<div class="hint">已按「' + esc(shopBuildStrategyInfo(activeStrategy).title) + '」分配；可切换思路：</div>' +
        '<div class="buildStrategyRow" id="shopBuildStrategyRow">' + shopBuildStrategyButtons(activeStrategy) + '</div>';
    }
    if (plan.newRunes) {
      const lockedCount = Object.values(plan.runeRequired || {}).reduce((total, list) => total + (Array.isArray(list) ? list.length : 0), 0);
      previewHtml += '<div class="hint">符文：基础符文' + (plan.baseRecommended ? '按目标智能推荐' : '沿用当前配装') + (lockedCount ? '（锁定 ' + lockedCount + ' 个必须符文）' : '') + (manualBaseCount ? '；手动更换 ' + manualBaseCount + ' 枚' : '') + '；效果：' + esc(effectLabel) + '</div>';
    }
    const crest10Html = plan.crest10.filter(Boolean).map(id => {
      const info = shopBuildCrestTip(id);
      return '<span class="pill" data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(info.body) + '">' + esc(shopCrestName(id)) + '</span>';
    }).join(' / ');
    previewHtml += '<div class="hint">纹章十：' + (crest10Html || '不变') + '</div>';
    if (plan.newRunes) {
      const runeHeadingTip = '每枚推荐符文都可以悬停查看基础符文的类型、本体纹章和完整等级效果。\n非必须符文可以点「更换」选择替代；选择后目标和纹章分配会重新计算。\n智能推荐会尽量避开同名基础符文，并优先满足目标和 6 件上限；具体强度/联动可对照悬停效果自行更换。';
      previewHtml += '<div class="hint">推荐符文（' + runeCount + ' 枚） <button type="button" class="tipInfo" aria-label="推荐符文说明" data-tip-title="推荐符文" data-tip="' + shopAttr(runeHeadingTip) + '">?</button></div>';
      previewHtml += plan.runes.map((r, i) => {
        const slot = shopSlotIds()[Math.floor(i / socketMax)] || '';
        const positionIndex = i % socketMax;
        const requiredCount = ((plan.runeRequired && plan.runeRequired[slot]) || []).length;
        const must = positionIndex < requiredCount;
        const freeIndex = positionIndex - requiredCount;
        const override = !must ? shopBuildBaseOverrideFor(slot, freeIndex) : '';
        const manual = !!override && r.key === override;
        const source = must ? '必须符文（锁定）' : manual ? '手动更换' : (plan.baseRecommended ? '自动推荐' : '沿用当前基础符文');
        const tip = shopBuildPlannedRuneTip(r, slot, positionIndex + 1, source);
        const pickerOpen = !must && !!shopBuildBasePicker && shopBuildBasePicker.slot === slot && shopBuildBasePicker.freeIndex === freeIndex;
        let row = '<div class="lineText buildPlanRuneLine" data-tip-title="' + shopAttr(tip.title) + '" data-tip="' + shopAttr(tip.body) + '">' +
          '<span class="pill">' + esc(shopSlotName(slot)) + '孔' + (positionIndex + 1) + '</span> ' +
          (must ? '<span class="pill">必须</span> ' : '') +
          (manual ? '<span class="pill">手动</span> ' : '') +
          esc(shopRuneSpecLabel(r));
        if (!must) {
          row += ' <button type="button" class="buildRuneChoiceBtn" data-tip-title="' + shopAttr(pickerOpen ? '收起基础符文选择器' : '更换基础符文') + '" data-tip="' + shopAttr(pickerOpen ? '收起当前基础符文选择器，保留已经改好的选择。' : '打开基础符文选择器，可按名称、类型、纹章搜索，并逐个悬停查看效果。选择后预览会重新规划。') + '" onclick="shopBuildSetBasePicker(\'' + shopAttr(slot) + '\',' + freeIndex + ')">' + (pickerOpen ? '收起' : '更换') + '</button>';
          if (manual) row += ' <button type="button" class="buildRuneChoiceBtn" data-tip-title="恢复自动基础符文" data-tip="' + shopAttr('清除这一孔的手动选择，恢复自动推荐或当前基础符文，并重新规划。') + '" onclick="shopBuildClearBaseOverride(\'' + shopAttr(slot) + '\',' + freeIndex + ')">恢复自动</button>';
        }
        row += '</div>';
        if (!must && pickerOpen) row += shopBuildBasePickerHtml();
        return row;
      }).join('');
    } else {
      previewHtml += '<div class="hint">克隆当前符文（' + runeCount + ' 枚）</div>' + plan.runes.map(r => '<span class="pill">' + esc(shopRuneLabel(r)) + '</span>').join('');
    }
    const resultCrestHtml = Object.entries(finalCounts).sort((a, b) => b[1] - a[1]).map(([id, n]) => {
      const info = shopBuildCrestTip(id);
      const tip = '当前结果：' + shopCrestName(id) + ' ×' + n + '\n\n' + (info.body || '');
      return '<span class="pill" data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(tip) + '">' + esc(shopCrestName(id).replace('纹章', '') + ' ×' + n) + '</span>';
    }).join(' ');
    previewHtml += '<div class="hint" style="margin-top:8px">结果纹章</div><div>' + (resultCrestHtml || '无') + '</div>' +
      '<div class="hint">结果共鸣 ' + finalActive.length + '</div>' + finalActive.map(o => '<div class="lineText"><span class="pill">' + esc(o.n) + '</span> ' + esc(o.d) + '</div>').join('');
    if (!targetsMet) previewHtml += '<div class="hint">注意：目标纹章未全部满足。</div>';
    if (!combosMet) previewHtml += '<div class="hint">注意：目标共鸣未全部满足。</div>';
    if (overflow.length && plan.newRunes) {
      previewHtml += '<div class="buildCapWarn" id="shopBuildCapWarn"><div class="hint">纹章溢出：以下纹章超过 6 件上限，多出的件数不增加羁绊。</div>';
      for (const item of overflow) {
        previewHtml += '<div class="hint">' + esc(shopCrestName(item.id)) + ' ×' + item.n + '（上限 ' + item.cap + '，溢出 ' + item.overflow + ' 件）</div>';
      }
      if (!plan.baseRecommended) {
        previewHtml += '<div class="hint">原因：当前基础符文是手动沿用的。可以先开启智能推荐基础符文，让规划器避开上限：</div>' +
          '<div class="buildStrategyRow"><button type="button" class="buildStrategy" data-tip-title="重新开启智能推荐基础符文" data-tip="' + shopAttr('勾选「按目标智能推荐基础符文」并重新生成预览。\n规划器会优先满足目标，同时尽量把每个纹章的本体纹章和额外纹章都控制在 6 件以内。\n如果必须符文本身仍然导致溢出，预览会继续列出可拆的必须符文。') + '" onclick="shopBuildEnableRecommendPreview()">开启智能推荐并预览</button></div>';
      } else {
        const contributors = shopBuildOverflowRequired(overflow);
        if (contributors.length) {
          previewHtml += '<div class="hint">原因：必须符文本身带出的纹章已经超过上限。可以拆掉其中一个，或保留现状（溢出无法消除）：</div><div class="buildStrategyRow">';
          for (const item of contributors) {
            const name = shopBuildRuneKeyName(item.key);
            const extraTip = item.count > 1 ? '\n该槽位还有 ' + item.count + ' 个相同的必须符文；点击一次只移除 1 个。' : '';
            const tip = '从「' + shopSlotName(item.slot) + '」移除 1 个必须符文「' + name + '」。\n它提供本体纹章：' + item.crests.map(shopCrestName).join('、') + '。' + extraTip + '\n移除后会重新生成预览；如果它还支撑着目标，规划器会尝试用其他基础符文和额外纹章补上。';
            previewHtml += '<button type="button" class="buildStrategy" data-tip-title="' + shopAttr('移除必须符文：' + name) + '" data-tip="' + shopAttr(tip) + '" onclick="shopBuildDropRuneReqAndPreview(\'' + shopAttr(item.slot) + '\',' + item.index + ')">移除 ' + esc(shopSlotName(item.slot)) + ' 的 ' + esc(name) + (item.count > 1 ? ' ×' + item.count : '') + '</button>';
          }
          previewHtml += '</div>';
        } else {
          previewHtml += '<div class="hint">基础符文推荐已经尽量避开溢出，但当前输入仍无法全部压回 6 件上限；可以尝试减少目标或调整必须符文。</div>';
        }
      }
      previewHtml += '</div>';
    } else if (overflow.length) {
      previewHtml += '<div class="buildCapWarn"><div class="hint">注意：当前配装中存在超过 6 件上限的纹章，多出的件数不会增加羁绊。</div></div>';
    }
    previewHtml += '<details class="buildPlanText"><summary>文字版方案（可复制）</summary><textarea id="shopBuildPlanTextArea" readonly spellcheck="false" onclick="this.select()">' + esc(shopBuildPlanText(plan)) + '</textarea></details>';
    previewHtml += '<div class="hint" style="margin-top:8px">将新增 ' + gearCount + ' 件装备与 ' + runeCount + ' 枚符文，旧装备与旧符文保留，并替换当前装备。写入前自动备份。</div>' +
      '<div class="shopActions"><button onclick="shopBuildCopyText()">复制文字方案</button> <button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopBuildCommit()">确认写入</button> <button onclick="shopBuildPreview=null;shopRender()">取消</button></div></div>';
    html += previewHtml;
  }
  body.innerHTML = html;
}
function shopBuildPreviewBuild() {
  shopBuildEnsureBaseOverrides();
  shopBuildCloseBasePicker();
  shopBuildPreview = null;
  const plan = shopBuildModeSpec();
  if (!plan) return;
  shopBuildPreview = plan;
  shopSetNotice('');
  shopRender();
  const previewNode = el('shopBuildPreview');
  if (previewNode && previewNode.scrollIntoView) previewNode.scrollIntoView({block: 'nearest'});
}
function shopBuildCommit() {
  if (!shopBuildPreview) return;
  const spec = shopBuildPreview.spec;
  shopBuildPreview = null;
  shopRequestApply(spec);
}
function shopBuildCopyText() {
  if (!shopBuildPreview) { shopSetNotice('请先生成预览，再复制文字方案。'); return; }
  const text = shopBuildPlanText(shopBuildPreview);
  const done = ok => shopSetNotice(ok ? '已复制一键流派文字方案。' : '复制失败，请在「文字版方案」中手动全选复制。');
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      const result = navigator.clipboard.writeText(text);
      if (result && typeof result.then === 'function') result.then(() => done(true), () => shopBuildCopyFallback(text, done));
      else shopBuildCopyFallback(text, done);
      return;
    }
  } catch (e) {
    // Fall through to the selection-based copy path.
  }
  shopBuildCopyFallback(text, done);
}
function shopBuildCopyFallback(text, done) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  ta.style.top = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, ta.value.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) {}
  ta.remove();
  done(ok);
}

/* ---------- init ---------- */

function shopInit() {
  fgTipBind();
  const open = el('shopBtn'), close = el('shopClose'), refresh = el('shopRefresh'), backup = el('shopBackup');
  if (open) open.onclick = shopOpenShop;
  if (close) close.onclick = shopCloseShop;
  if (refresh) refresh.onclick = shopRefresh;
  if (backup) backup.onclick = shopRequestBackup;
  const tabs = el('shopTabs');
  if (tabs) {
    tabs.innerHTML = [['save', '存档'], ['warehouse', '高塔仓库'], ['create', '装备工坊'], ['runes', '符文工坊'], ['build', '一键流派'], ['perfect', '完美配装']]
      .map(([id, name]) => '<button data-shop="' + id + '" onclick="shopSwitch(\'' + id + '\')">' + name + '</button>').join('');
  }
  shopUpdateEntry();
  shopRequestCatalog();
  shopRequestRead();
}
const _shopInstallData = installData;
installData = function(payload){
  const result = _shopInstallData(payload);
  shopRuneIndexCache = null;
  shopCrestNameCache = null;
  shopCreatePreview = null;
  shopBuildPreview = null;
  shopRunePreview = null;
  if (shopOverlayOpen) shopRender();
  return result;
};
shopInit();
