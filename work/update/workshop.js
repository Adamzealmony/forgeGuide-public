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
let shopCreateEditUid = null;
let shopRune = null, shopRunePreview = null;
let shopBdDraft = null, shopBdDraftSha = null, shopBdPick = null, shopBdPreview = null;
let shopRuneDrawer = null;
let shopBaseDrawer = null;
let shopOptionDrawer = null;
let shopBuildMode = 'combo', shopBuildPreview = null;
let shopBuildCombos = [], shopBuildCrestTargets = {}, shopBuildComboFilter = '';
let shopBuildCrestStrategy = 'spread';
let shopBuildSetTarget = '', shopBuildSetTier = 0, shopBuildWingBase = '';
let shopBuildRecommendBases = false, shopBuildInitialized = false;
let shopBuildComboWatchTimer = 0;
let shopBuildComboWatchInput = null;
let shopBuildRuneReq = {}, shopBuildRunePickerSlot = '', shopBuildRunePickerFilter = '', shopBuildRunePickerGroup = '';
let shopBuildRunePickerCrest = '', shopBuildRunePickerSort = 'name';
let shopBuildRunePickerWatchTimer = 0;
let shopBuildRunePickerWatchInput = null;
let shopBuildBaseOverrides = {};
let shopBuildBasePicker = null;
let shopBuildBasePickerFilter = '', shopBuildBasePickerGroup = '', shopBuildBasePickerCrest = '', shopBuildBasePickerSort = 'name';
let shopBuildBasePickerWatchTimer = 0;
let shopBuildBasePickerWatchInput = null;
let shopScalarPreview = null;
let shopRuneIndexCache = null, shopCrestNameCache = null;
let fgTipTarget = null, fgTipShowTimer = 0, fgTipHideTimer = 0;
let SHOP_ELEMENTS = ['火焰', '寒冰', '剧毒', '雷霆', '流血'];
let SHOP_SLOTS = ['weapon', 'head', 'body', 'boots'];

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
function shopRuleVersion() {
  return (shopCatalog && shopCatalog.version) || '1.3.0';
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
function shopIsArtifactBase(base) {
  return !!(shopCatalog && shopCatalog.artifacts && shopCatalog.artifacts[base]);
}
function shopIsWingsBase(base) {
  return !!(shopCatalog && shopCatalog.wings && shopCatalog.wings[base]);
}
function shopIsUncappedBase(base) {
  if (shopIsArtifactBase(base)) return true;
  const item = shopItem(base) || {};
  return !!(item.hidden || item.legend);
}
function shopEnhanceCapFor(grade, base) {
  // SpireGear.uncapped(): artifacts (hidden) and legendary regular items
  // (e.g. ransom_crown) use the 999 top; quality caps apply to the rest.
  if (shopIsUncappedBase(base)) return shopRuleNumber('enhanceTop', 999);
  const caps = shopRule('enhanceCaps', null);
  if (Array.isArray(caps) && caps.length) {
    const index = Math.max(0, Math.min(Number(grade) || 0, caps.length - 1));
    return Number(caps[index]) || 0;
  }
  // 1.2.1 wings use the normal quality cap instead of the artifact 999 cap:
  // grade 3 (epic) is SPIRE_ENHANCE_CAPS[3] = 20.
  return shopIsWingsBase(base) ? 20 : shopMaxEnhance();
}
function shopWingEnhanceRules() {
  const spire = shopCatalog && shopCatalog.spire;
  const rules = spire && spire.wingRules;
  if (!rules || typeof rules !== 'object') return null;
  return ['reachAt', 'reach', 'twiceAt', 'echoAt', 'echoDelay', 'echoPower']
    .some(key => Number.isFinite(Number(rules[key]))) ? rules : null;
}
function shopRuleDecimal(value) {
  const number = Number(value);
  return Number.isFinite(number) ? String(Math.round(number * 100) / 100) : '';
}
function shopWingEnhanceRuleSummary() {
  const rules = shopWingEnhanceRules();
  if (!rules) return '';
  const parts = [];
  const reachAt = Number(rules.reachAt);
  const reach = Number(rules.reach);
  if (Number.isFinite(reachAt) && Number.isFinite(reach)) {
    parts.push('+' + reachAt + ' 滑翔距离 +' + Math.round((reach - 1) * 100) + '%');
  }
  // The +5 effect-level-up threshold has no separate SPIRE_WINGS field; only
  // show the full rule summary when the catalog actually provides wingRules.
  parts.push('+5 尾翼效果升至 2 级');
  const twiceAt = Number(rules.twiceAt);
  if (Number.isFinite(twiceAt)) parts.push('+' + twiceAt + ' 额外闪避 +1 次，并可连续滑翔两次');
  const echoAt = Number(rules.echoAt);
  if (Number.isFinite(echoAt)) {
    let text = '+' + echoAt + ' 落地效果';
    const delay = Number(rules.echoDelay);
    if (Number.isFinite(delay)) text += '延迟 ' + shopRuleDecimal(delay) + ' 秒';
    text += '再触发一次';
    const power = Number(rules.echoPower);
    if (Number.isFinite(power)) text += '（' + Math.round(power * 100) + '% 威力）';
    parts.push(text);
    parts.push('+' + echoAt + ' 后每级尾翼效果再 +1 级');
  }
  return parts.join('；');
}
function shopGearMaxPlacesFor(base) {
  if (shopIsWingsBase(base)) return 0;
  return shopIsArtifactBase(base) ? shopRuleNumber('artifactSocketMax', 5) : shopRuleNumber('plainSocketMax', 3);
}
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
function shopApexMinEnhance() { return shopRuleNumber('apexMinEnhance', 10); }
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

/* ---------- rune branch rules (mirror GameState.branch_info) ----------
 *
 * Crest 4/6-piece effects choose one branch.  The choice counts every worn
 * rune whose GemCatalog spec has a non-empty `branch`: all socketed runes
 * first (in equipped-slot and socket order), then all engraved runes.
 * Highest count wins; an equal count keeps the branch first seen in that
 * order; with no branch rune at all the first BRANCHES entry (default) wins.
 * Do not sort by branch id/name and do not use branch-order from BRANCHES
 * except for the no-rune fallback: that would pick the wrong branch on ties.
 *
 * This block is also present in perfect-core.js (guarded by this typeof) so
 * perfect-core tests that do not load workshop.js get the same rule.
 */
if (typeof shopBranchInfoFromKeys !== "function") {
  globalThis.shopBranchNamesMap = function () {
    if (typeof shopCatalog !== "undefined" && shopCatalog && shopCatalog.branchNames) return shopCatalog.branchNames;
    const out = {};
    const branches = (typeof shopCatalog !== "undefined" && shopCatalog && shopCatalog.crestBranches) || {};
    const entries = (typeof data !== "undefined" && data && data[4]) || [];
    for (const crest of Object.keys(branches)) {
      const entry = entries.find(item => item && item.k === crest);
      let list = null;
      for (const tier of (entry && entry.tiers) || []) {
        if (tier && Array.isArray(tier.branches) && tier.branches.length) { list = tier.branches; break; }
      }
      (branches[crest] || []).forEach((tag, index) => {
        const hit = list && list[index];
        if (hit && hit.n) out[tag] = hit.n;
      });
    }
    return out;
  };
  globalThis.shopBranchName = function (tag) {
    if (!tag) return "";
    const name = shopBranchNamesMap()[tag];
    return name || tag;
  };
  globalThis.shopBranchCrestId = function (tag) {
    if (!tag) return "";
    if (typeof shopCatalog !== "undefined" && shopCatalog && shopCatalog.branchCrests && shopCatalog.branchCrests[tag]) {
      return shopCatalog.branchCrests[tag];
    }
    if (typeof shopCatalog === "undefined" || !shopCatalog) return "";
    const branches = shopCatalog.crestBranches || {};
    for (const crest of (shopCatalog.crestOrder || Object.keys(branches))) {
      if ((branches[crest] || []).includes(tag)) return crest;
    }
    return "";
  };
  globalThis.shopRuneBranchTag = function (keyOrRune) {
    if (keyOrRune === undefined || keyOrRune === null) return "";
    if (typeof keyOrRune === "string") {
      const meta = typeof shopCatalog !== "undefined" && shopCatalog && shopCatalog.runes && shopCatalog.runes[keyOrRune];
      if (meta) return String(meta.branch || "");
      if (typeof data !== "undefined" && data && data[0]) {
        const guide = data[0].find(row => row && row.k === keyOrRune);
        if (guide) return String(guide.branch || "");
      }
      return "";
    }
    if (keyOrRune.branch !== undefined) return String(keyOrRune.branch || "");
    return shopRuneBranchTag(keyOrRune.key || keyOrRune.k || "");
  };
  globalThis.shopRuneBranchName = function (keyOrRune) {
    return shopBranchName(shopRuneBranchTag(keyOrRune));
  };
  globalThis.shopRuneIsEngraving = function (key) {
    const meta = typeof shopCatalog !== "undefined" && shopCatalog && shopCatalog.runes && shopCatalog.runes[key];
    if (!meta) return false;
    if (meta.type) return meta.type === "multiplier";
    return meta.g === "倍率符文";
  };
  globalThis.shopBranchInfoFromKeys = function (keys) {
    const counts = {}, order = [], crests = {};
    for (const key of keys || []) {
      const tag = shopRuneBranchTag(key);
      if (!tag) continue;
      if (!Object.prototype.hasOwnProperty.call(counts, tag)) order.push(tag);
      counts[tag] = (counts[tag] || 0) + 1;
    }
    const branches = (typeof shopCatalog !== "undefined" && shopCatalog && shopCatalog.crestBranches) || {};
    const crestOrder = (typeof shopCatalog !== "undefined" && shopCatalog && shopCatalog.crestOrder) || Object.keys(branches);
    for (const crest of crestOrder) {
      const tags = branches[crest] || [];
      if (!tags.length) continue;
      let active = tags[0] || "", top = 0;
      for (const tag of order) {
        if (!tags.includes(tag)) continue;
        const n = counts[tag] || 0;
        if (n > top) { top = n; active = tag; }
      }
      const own = {};
      for (const tag of tags) own[tag] = counts[tag] || 0;
      crests[crest] = {active, counts: own};
    }
    return {counts, order, crests};
  };
  globalThis.shopGearBranchInfo = function (gears) {
    const socketKeys = [], engravedKeys = [];
    for (const gear of gears || []) {
      if (!gear) continue;
      for (const entry of gear.sockets || []) {
        let key = "";
        if (entry && typeof entry === "object") key = entry.key ? String(entry.key) : "";
        else if (entry && typeof shopRuneByUid === "function") {
          const rune = shopRuneByUid(Number(entry));
          if (rune) key = rune.key || "";
        }
        if (!key) continue;
        if (shopRuneIsEngraving(key)) engravedKeys.push(key);
        else socketKeys.push(key);
      }
      for (const entry of gear.engraved || []) {
        const key = typeof entry === "string" ? entry : (entry && (entry.key || entry.k));
        if (key) engravedKeys.push(String(key));
      }
    }
    return shopBranchInfoFromKeys(socketKeys.concat(engravedKeys));
  };
}

function shopRuneBaseDesc(key, grade) {
  const guide = shopRuneIndex()[key] || {};
  let desc = String(guide.d || '');
  if (Array.isArray(guide.v) && guide.v.length) {
    const gi = Math.max(0, Math.min(Number(grade) || 0, guide.v.length - 1));
    if (guide.v[gi] !== undefined) desc = desc.replaceAll('{0}', String(guide.v[gi]));
  }
  const branch = shopRuneBranchTag(key);
  if (branch) {
    const crest = shopBranchCrestId(branch);
    const crestName = crest ? shopCrestName(crest) : '';
    desc += (desc ? '\n' : '') + '符文分支：' + shopRuneBranchName(branch) +
      (crestName ? '（计入' + crestName + ' 4/6 件分支）' : '');
  }
  return desc;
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
function shopItem(key) {
  if (!shopCatalog) return null;
  return shopCatalog.items[key] || (shopCatalog.artifacts && shopCatalog.artifacts[key]) || (shopCatalog.wings && shopCatalog.wings[key]) || null;
}
function shopItemSpecialEffectText(item) {
  if (!item || !item.legendText) return '';
  const label = item.legend ? '传说效果' : (item.slot === 'wings' ? '尾翼效果' : (item.hidden ? '神器效果' : '特殊效果'));
  return label + '：' + item.legendText;
}
function shopWeaponBookText(item) {
  const kind = typeof item === 'string' ? item : (item && item.kind) || '';
  const book = kind && shopCatalog && shopCatalog.weaponBook ? shopCatalog.weaponBook[kind] : null;
  if (!book || !book.rows || !book.rows.length) return '';
  return book.rows.map(row => row.title + '：' + row.text).join('；');
}
function shopItemEffectSummary(item) {
  if (!item) return '';
  const parts = [];
  if (item.trait) parts.push('特性：' + item.trait);
  const book = shopWeaponBookText(item);
  if (book) parts.push('武器特性：' + book);
  const special = shopItemSpecialEffectText(item);
  if (special) parts.push(special);
  return parts.join('；');
}
const SHOP_BASE_STAT_LABELS = {
  damage: '伤害', attack_speed: '攻速', reach: '攻击距离', crit_chance: '暴击率',
  projectile_speed: '弹速', pierce: '穿透', life: '生命', move_speed: '移速',
  damage_taken: '受到伤害', dash_cooldown: '闪避冷却', crit_damage: '暴击伤害', gold_find: '金币掉落'
};
const SHOP_BASE_STAT_PERCENT = new Set(['crit_chance', 'crit_damage', 'move_speed', 'damage_taken', 'dash_cooldown', 'gold_find']);
function shopBaseStatsText(statsOrItem) {
  if (!statsOrItem || typeof statsOrItem !== 'object') return '';
  const stats = statsOrItem.baseStats || statsOrItem;
  const parts = [];
  for (const [key, raw] of Object.entries(stats)) {
    if (!SHOP_BASE_STAT_LABELS[key]) continue;
    const n = Number(raw);
    if (!Number.isFinite(n)) continue;
    const valueText = Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
    parts.push(SHOP_BASE_STAT_LABELS[key] + ' ' + (SHOP_BASE_STAT_PERCENT.has(key) && n > 0 ? '+' : '') + valueText + (SHOP_BASE_STAT_PERCENT.has(key) ? '%' : ''));
  }
  return parts.join(' · ');
}
function shopGearEffectLine(gear) {
  const item = shopItem(gear && gear.base);
  const stats = shopBaseStatsText(item);
  const text = [stats ? '基础属性：' + stats : '', shopItemEffectSummary(item)].filter(Boolean).join('；');
  return text ? '<div class="hint" style="margin:2px 0 6px 44px">' + esc(text) + '</div>' : '';
}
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
  if (slot === 'wings') return '尾翼';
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
  const branchName = shopRuneBranchName(rune);
  if (branchName) extra.push('分支 ' + branchName);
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
function shopItemCrestIds(item) {
  if (!item || !Array.isArray(item.crests)) return [];
  const known = (shopCatalog && shopCatalog.crests) || {};
  return item.crests.filter(id => id && known[id]);
}
function shopGearInnateCrests(gear) {
  if (!gear) return [];
  return shopItemCrestIds(shopItem(gear.base));
}
function shopGearCrestCounts(gearList) {
  const counts = {};
  const add = id => { if (id) counts[id] = (counts[id] || 0) + 1; };
  for (const gear of gearList || []) {
    if (!gear) continue;
    // 1.2.0 wings carry two fixed crests on their base (catalog.wings[].crests).
    // Regular gear has no innate crests, so this only adds wing crests today.
    for (const id of shopGearInnateCrests(gear)) add(id);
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
function shopLoadoutGearListAll() {
  const list = shopLoadoutGearList();
  const seen = {};
  for (const gear of list) seen[gear.uid] = true;
  const uid = shopSave && shopSave.ok && shopSave.spire && shopSave.spire.loadout
    ? shopSave.spire.loadout.wings : 0;
  if (uid && !seen[uid]) {
    const wing = (shopSave.spire.gear || []).find(g => g && g.uid === uid);
    if (wing) list.push(wing);
  }
  return list;
}
function shopCurrentGear(slot) {
  if (!shopSave || !shopSave.ok) return null;
  const uid = shopSave.spire.loadout && shopSave.spire.loadout[slot];
  if (!uid) return null;
  return shopSave.spire.gear.find(g => g.uid === uid) || null;
}
function shopCurrentCounts() {
  return shopGearCrestCounts(shopLoadoutGearListAll());
}
function shopCurrentBranchInfo() {
  if (typeof shopSave === 'undefined' || !shopSave || !shopSave.ok) return null;
  return shopGearBranchInfo(shopLoadoutGearListAll());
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
  const branchInfo = shopCurrentBranchInfo();
  const branchBits = [];
  if (branchInfo) {
    for (const crest of (shopCatalog.crestOrder || Object.keys(branchInfo.crests || {}))) {
      if ((counts[crest] || 0) < 4) continue;
      const info = branchInfo.crests[crest];
      if (info) branchBits.push(esc(shopCrestName(crest)) + '：<b>' + esc(shopBranchName(info.active)) + '</b>');
    }
  }
  return '<div class="shopCard"><div class="hint">当前纹章（含尾翼关联纹章）</div><div>' + (shopCountsText(counts) || '无') + '</div>' +
    (branchBits.length ? '<div class="hint">当前 4/6 件生效分支：' + branchBits.join(' · ') + '</div>' : '') +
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
  if (shopSave.gameRunning) { shopRequestLiveBackup(spec); return; }
  const block = shopWriteBlockReason();
  if (block) { shopSetNotice(block + '。'); return; }
  if (shopBusy) return;
  shopBusy = true;
  shopSetNotice('正在写入并校验…');
  shopRender();
  shopPost('apply', {spec: Object.assign({}, spec, {gameVersion})});
}
function shopRequestLiveBackup(spec) {
  if (!shopSave || !shopSave.ok) return;
  const block = shopWriteBlockReason();
  if (block) { shopSetNotice(block + '。'); return; }
  if (shopBusy) return;
  shopBusy = true;
  shopSetNotice('正在生成游戏内恢复备份（不改动当前存档）…');
  shopRender();
  shopPost('liveBackup', {spec: Object.assign({}, spec, {gameVersion})});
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
  // A failed apply/restore validation must not replace the last good save
  // snapshot with an {ok:false} error object.  Keeping the old snapshot lets
  // the current tab keep its draft/input state and retry after fixing the form.
  if (!(payload && payload.ok) && shopSave && shopSave.ok) {
    shopBusy = false;
    shopSetNotice((payload && payload.error) || '操作未完成，请检查输入后重试');
    if (shopOverlayOpen) shopRender();
    return;
  }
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
  if (payload && payload.ok && Array.isArray(payload.warnings) && payload.warnings.length) {
    shopSetNotice((shopNoticeText ? shopNoticeText + '\n' : '') +
      '⚠ 游戏适配提示（非阻断，请确认）：' + payload.warnings.join('；'));
  }
  shopCreatePreview = null;
  shopBuildPreview = null;
  shopRunePreview = null;
  shopScalarPreview = null;
  if (shopOverlayOpen) shopRender();
}
function refreshLiveBackup(payload) {
  shopBusy = false;
  if (payload && payload.ok && payload.liveBackup) {
    if (shopSave && shopSave.ok) {
      shopSave.backups = payload.backups || shopSave.backups;
      if (typeof payload.gameRunning === 'boolean') shopSave.gameRunning = payload.gameRunning;
    }
    const bits = [];
    if (payload.addedGear && payload.addedGear.length) bits.push('新增装备 ' + payload.addedGear.length + ' 件');
    if (payload.addedRunes && payload.addedRunes.length) bits.push('新增符文 ' + payload.addedRunes.length + ' 枚');
    if (payload.editedGear && payload.editedGear.length) bits.push('修改装备 ' + payload.editedGear.length + ' 件');
    shopSetNotice('已生成游戏内恢复备份：' + payload.liveBackup +
      (bits.length ? '（' + bits.join('、') + '）' : '') +
      '。当前存档未改动；无需退出：请在游戏主菜单 →「存档备份」→ 选它 →「恢复」，恢复后回来点「刷新」。' +
      (payload.warnings && payload.warnings.length ? '\n⚠ 游戏适配提示（非阻断，请确认）：' + payload.warnings.join('；') : ''));
  } else {
    shopSetNotice((payload && payload.error) || '生成游戏内恢复备份失败');
  }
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
  // The old 200-floor entry gate was removed by request; the workshop now
  // opens whenever a readable save is available.  (Earlier edits of low
  // floors can still be rejected by the engine's own best_floor checks.)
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
  shopBaseDrawer = null;
  shopOptionDrawer = null;
  if (typeof window.fgAfterShopClose === 'function') window.fgAfterShopClose();
  shopOverlayOpen = false;
  const node = el('shop');
  if (node) node.hidden = true;
  document.body.classList.remove('shopOpen');
}
function shopSwitch(name) {
  // The meta page edits a DOM form without a persistent draft object.  Keep
  // its current values when leaving the tab so switching away and back does
  // not silently discard them (discard/save clear the pending snapshot).
  if (shopTabName === 'meta' && name !== 'meta' && typeof shopMetaCaptureForm === 'function' &&
      shopSave && shopSave.ok && document.getElementById('shopMetaStartPick')) {
    shopMetaPending = shopMetaCaptureForm();
  }
  shopTabName = name;
  shopPendingRestore = null;
  shopScalarPreview = null;
  shopCreateEditUid = null;
  shopRuneDrawer = null;
  shopBdPick = null;
  shopBaseDrawer = null;
  shopOptionDrawer = null;
  shopBdPreview = null;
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
  if (shopSave.gameRunning) return '游戏运行中 · 可生成游戏内恢复备份';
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
  else if (shopTabName === 'bd') shopRenderBd();
  else if (shopTabName === 'warehouse') shopRenderWarehouse();
  else if (shopTabName === 'create') shopRenderCreate();
  else if (shopTabName === 'runes') shopRenderRuneWorkshop();
  else if (shopTabName === 'talents') shopRenderTalents();
  else if (shopTabName === 'thralls') shopRenderThralls();
  else if (shopTabName === 'meta') shopRenderMeta();
  else if (shopTabName === 'looks') shopRenderLooks();
  else if (shopTabName === 'throne') shopRenderThrone();
  else if (shopTabName === 'build') shopRenderBuild();
  else if (shopTabName === 'evolution') shopRenderEvolution();
  else shopRenderPerfect();
  if (shopTabName === 'save' && typeof shopExtraArchiveHtml === 'function') {
    body.insertAdjacentHTML('beforeend', shopExtraArchiveHtml());
  }
  if (typeof window.fgAfterShopRender === 'function') window.fgAfterShopRender(body);
  if (shopRuneDrawer) body.insertAdjacentHTML('beforeend', shopBdRuneDrawerHtml());
  if (shopBdPick) body.insertAdjacentHTML('beforeend', shopBdPickHtml());
  if (shopBaseDrawer) body.insertAdjacentHTML('beforeend', shopBaseDrawerHtml());
  if (shopOptionDrawer) body.insertAdjacentHTML('beforeend', shopOptionDrawerHtml());
}

/* ---------- save panel ---------- */

function shopTierName(value) {
  const names = ['学徒', '熟手', '噩梦', '地狱'];
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n < names.length ? names[n] : String(value);
}
function shopTierLabel(value) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n < 4 ? n + ' ' + shopTierName(n) : String(value);
}
function shopHasTierFields() {
  return !!(shopSave && shopSave.legacy && shopSave.legacy.tier_pick !== null && shopSave.legacy.tier_pick !== undefined);
}
function shopFieldMeta() {
  const fields = [
    ['legacy.embers', '余烬'],
    ['legacy.runs', '累计出征'],
    ['legacy.hard_runs', '熟手及以上出征'],
  ];
  if (shopHasTierFields()) {
    fields.push(
      ['legacy.tier_pick', '当前难度（0 学徒 / 1 熟手 / 2 噩梦 / 3 地狱）'],
      ['legacy.tier_open', '已开放难度（同上）'],
      ['codex.best_clear', '图鉴最高难度（-1 未通关 / 0-3）']
    );
  } else {
    fields.push(
      ['legacy.difficulty', '当前难度（旧五档索引）'],
      ['legacy.difficulty_open', '已开放难度（旧五档索引）'],
      ['codex.best_tier', '图鉴最高难度（旧五档索引）']
    );
  }
  fields.push(
    ['legacy.play_seconds', '游戏时长（秒）'],
    ['spire.shards', '高塔碎片'],
    ['spire.earned', '高塔累计获得'],
    ['spire.best_floor', '高塔最高层'],
    ['spire.best_floor_coop', '高塔合作最高层'],
  );
  return fields;
}
function shopFieldLabel(field) {
  const hit = shopFieldMeta().find(item => item[0] === field);
  return hit ? hit[1] : field;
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
  const tierText = shopHasTierFields()
    ? shopTierLabel(l.tier_pick) + ' / ' + shopTierLabel(l.tier_open)
    : esc(l.difficulty) + ' / ' + esc(l.difficulty_open);
  const writeHint = writeBlock
    ? '写入已禁用：' + esc(writeBlock)
    : (shopSave.gameRunning
      ? '游戏运行中：确认写入会生成游戏内恢复备份，不直接改 legacy.cfg。然后到游戏主菜单 →「存档备份」→ 选新备份 →「恢复」，无需退出；恢复后回来点「刷新」。' + (writeNotice ? '（' + esc(writeNotice) + '）' : '')
      : (writeNotice ? '兼容模式：' + esc(writeNotice) + '。写入前会自动备份。' : '游戏已退出，可以写入。写入前会自动备份。'));
  let html = '<div class="shopCard"><div class="hint">存档</div><code>' + esc(shopSave.savePath) + '</code>' +
    '<div class="hint">' + writeHint + '</div>' +
    '<div class="shopActions"><button onclick="shopRefresh()">刷新</button><button onclick="shopOpenShop()">重新读取</button></div></div>';

  html += '<div class="shopCard"><div class="hint">概览</div><div class="shopKv">' +
    '<span>余烬</span><b>' + esc(l.embers) + '</b>' +
    '<span>高塔碎片</span><b>' + esc(s.shards) + '</b>' +
    '<span>高塔最高层</span><b>' + esc(s.best_floor) + '</b>' +
    '<span>累计出征</span><b>' + esc(l.runs) + '</b>' +
    '<span>难度</span><b>' + tierText + '</b>' +
    '<span>游戏时长</span><b>' + esc(shopHours(l.play_seconds)) + '</b>' +
    '<span>收藏墙</span><b>' + esc(l.showcase_count) + '</b>' +
    '<span>高塔装备 / 符文</span><b>' + esc(s.gear_count) + ' / ' + esc(s.rune_count) + '</b>' +
    '<span>已激活共鸣</span><b>' + active.length + '</b>' +
    '</div></div>' + shopActiveCombosBox(counts);

  if (typeof window.fgSaveExtraHtml === 'function') html += window.fgSaveExtraHtml(shopSave);

  html += '<div class="shopCard"><div class="hint">修改数值（高塔最高层、难度等会影响记录/成就/云同步，写入前会备份）</div>';
  if (shopHasTierFields()) html += '<div class="hint">难度读取新的 tier 索引：0 学徒、1 熟手、2 噩梦、3 地狱；旧 difficulty 字段会按游戏的 TO_FIVE 映射同步写入。</div>';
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
        ? '<span><button class="danger" ' + (shopWriteBlocked() || shopSave.gameRunning ? 'disabled' : '') + ' onclick="shopConfirmRestore()">确认恢复</button> <button onclick="shopPendingRestore=null;shopRender()">取消</button></span>'
        : '<button ' + (shopWriteBlocked() || shopSave.gameRunning ? 'disabled' : '') + ' onclick="shopAskRestore(\'' + shopAttr(b.name) + '\')">恢复</button>') + '</div>';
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
  if (shopHasTierFields()) {
    const pick = Object.prototype.hasOwnProperty.call(changed, 'legacy.tier_pick') ? changed['legacy.tier_pick'] : current['legacy.tier_pick'];
    const open = Object.prototype.hasOwnProperty.call(changed, 'legacy.tier_open') ? changed['legacy.tier_open'] : current['legacy.tier_open'];
    if (Number(pick) > Number(open)) { shopSetNotice('当前难度不能高于已开放难度。'); return; }
    if (Number(pick) < 0 || Number(pick) > 3 || Number(open) < 0 || Number(open) > 3) { shopSetNotice('难度索引必须在 0-3。'); return; }
    if (Object.prototype.hasOwnProperty.call(changed, 'codex.best_clear') && (changed['codex.best_clear'] < -1 || changed['codex.best_clear'] > 3)) { shopSetNotice('图鉴最高难度必须在 -1 到 3。'); return; }
  }
  shopScalarPreview = {set: changed, old: current};
  shopSetNotice('');
  shopRender();
}
function shopScalarPreviewBox() {
  const rows = Object.entries(shopScalarPreview.set).filter(([field]) => shopScalarPreview.old[field] !== undefined).map(([field, value]) =>
    '<div class="shopKv"><span>' + esc(shopFieldLabel(field)) + '</span><b>' + esc(shopScalarPreview.old[field]) + ' → ' + esc(value) + '</b></div>').join('');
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
    const badge = shopBaseSpecialBadgeText(item);
    const stats = shopBaseStatsText(item);
    const mark = equipped.has(g.uid) ? ' · 装备中' : '';
    return '<button class="' + (g.uid === shopSelectedGear ? 'active' : '') + '" onclick="shopSelectGear(' + g.uid + ')">' +
      '<span class="row">' + esc(shopGearTitle(g)) + '<i>+' + esc(g.enhance) + '</i></span>' +
      '<small>' + esc((badge ? badge + ' · ' : '') + shopGradeName(g.grade) + ' · ' + shopSlotName(item ? item.slot : '') + ' · #' + g.uid + mark) + '</small>' +
      (stats ? '<small>基础属性：' + esc(stats) + '</small>' : '') + '</button>';
  }).join('') || '<div class="empty">没有匹配的装备。</div>';
  body.innerHTML = '<div class="shopGrid"><div class="shopSide">' +
    '<div class="shopToolbar"><input id="shopGearSearch" type="search" placeholder="搜索装备 / 底材 / uid" value="' + shopAttr(shopGearFilter) + '">' +
    '<select id="shopGearSlot"><option value="">全部部位</option>' + shopSlotIds().concat(shopCatalog.wings ? ['wings'] : []).map(s => '<option value="' + s + '"' + (shopGearSlotFilter === s ? ' selected' : '') + '>' + esc(shopSlotName(s)) + '</option>').join('') + '</select></div>' +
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
  const maxPlaces = shopGearMaxPlacesFor(gear.base);
  const holes = gear.holes === undefined || gear.holes === null ? (gear.sockets || []).length : Number(gear.holes);
  const broken = Number(gear.broken || 0);
  const holeText = ' · 孔位 ' + holes + '/' + Math.max(0, maxPlaces - broken) + (broken ? '（破损 ' + broken + '）' : '');
  const setInfo = gear.set && shopCatalog.sets ? shopCatalog.sets[gear.set] : null;
  const setText = gear.set ? ' · 套装 ' + (setInfo ? setInfo.n : gear.set) : '';
  const extraText = typeof shopBdGearExtraText === 'function' ? shopBdGearExtraText(gear) : '';
  return '<div class="shopCard"><div class="row"><strong>' + esc(shopGearTitle(gear)) + '</strong><i>#' + gear.uid + '</i></div>' +
    '<div class="hint">' + esc([shopSlotName(item ? item.slot : ''), shopBaseSpecialBadgeText(item), item ? item.kindName : '', shopGradeName(gear.grade), '强化 +' + gear.enhance].filter(Boolean).join(' · ')) + holeText + setText + (gear.crest10 ? ' · 纹章十 ' + esc(shopCrestName(gear.crest10)) : '') + (extraText ? ' · ' + esc(extraText) : '') + '</div>' +
    (shopBaseStatsText(item) ? '<div class="hint">基础属性：' + esc(shopBaseStatsText(item)) + '</div>' : '') +
    (item ? '<div class="hint">底材：' + esc(item.n) + '；' + esc(shopItemEffectSummary(item) || '特性：无') + '</div>' : '') +
    (shopGearInnateCrests(gear).length ? '<div class="hint">关联纹章：' + esc(shopGearInnateCrests(gear).map(shopCrestName).join('、')) + '</div>' : '') +
    (look ? '<div class="hint">外观：' + esc(look.n) + '</div>' : '') +
    (gear.apex ? '<div class="hint">Apex：' + esc(shopApexText(gear.apex.id)) + '</div>' : '') +
    (gear.maker ? '<div class="hint">打造者：' + esc(gear.maker) + '</div>' : '') +
    '<h2>词条</h2>' + lines + '<h2>符文孔</h2>' + (sockets || '<p class="hint">没有符文孔。</p>') +
    '<div class="shopActions"><button onclick="shopBdSetFromWarehouse(' + gear.uid + ')">设为当前装备</button> <button onclick="shopCloneToCreate(' + gear.uid + ')">克隆到装备工坊</button></div></div>';
}

/* ---------- shared equipment / base drawer ---------- */

function shopBaseDrawerCategory(item) {
  if (!item) return 'normal';
  if (item.slot === 'wings') return 'wing';
  if (item.material) return 'variant';
  if (item.legend) return 'legend';
  if (item.hidden) return 'artifact';
  return 'normal';
}
function shopBaseDrawerBadges(item) {
  if (!item) return [];
  const badges = [];
  if (item.slot === 'wings') badges.push('尾翼');
  else if (item.hidden && !item.legend) badges.push('神器');
  else if (item.legend) badges.push('传说');
  else if (item.material) badges.push('材质变体');
  else badges.push('普通');
  if (item.kind === 'horn') badges.push('下架');
  return badges;
}
function shopBaseDrawerBadgeText(item) {
  return shopBaseDrawerBadges(item).join(' / ');
}
function shopBaseDrawerCrestNames(row) {
  if (!row) return [];
  const ids = Array.isArray(row.crests)
    ? row.crests
    : (row.item && Array.isArray(row.item.crests) ? row.item.crests : []);
  return ids.map(shopCrestName).filter(Boolean);
}
function shopBaseSpecialBadgeText(item) {
  return shopBaseDrawerBadges(item).filter(label => label !== '普通').join(' / ');
}
function shopBaseDrawerCurrentKey() {
  const d = shopBaseDrawer;
  if (!d) return '';
  if (d.mode === 'createBase') return shopCreate ? shopCreate.base : '';
  if (d.mode === 'perfectBase') {
    const state = typeof shopPerfectState !== 'undefined' ? shopPerfectState : null;
    return state && state.gear[d.gi] ? state.gear[d.gi].base : '';
  }
  if (d.mode === 'buildWing') return shopBuildWingBase || '';
  if (d.mode === 'createClone') return shopCreate && shopCreate.sourceUid ? String(shopCreate.sourceUid) : '';
  return '';
}
function shopBaseDrawerChoices() {
  const d = shopBaseDrawer;
  if (!d) return [];
  const current = shopBaseDrawerCurrentKey();
  if (d.mode === 'createClone') {
    const rows = [];
    for (const gear of (shopSave && shopSave.ok && shopSave.spire.gear) || []) {
      const item = shopItem(gear.base) || {};
      const slot = shopGearSlot(gear);
      rows.push({
        key: String(gear.uid), item, name: shopGearTitle(gear), category: slot || '',
        badges: shopBaseDrawerBadges(item),
        crests: item.crests || [],
        detail: '#' + gear.uid + ' · ' + shopSlotName(slot) + ' · ' + shopGradeName(gear.grade) + ' · +' + gear.enhance +
          (gear.set && shopCatalog.sets && shopCatalog.sets[gear.set] ? ' · 套装 ' + shopCatalog.sets[gear.set].n : ''),
        effect: shopItemEffectSummary(item), current: String(gear.uid) === current,
      });
    }
    const order = ['weapon', 'head', 'body', 'boots', 'wings'];
    rows.sort((a, b) => (order.indexOf(a.category) - order.indexOf(b.category)) ||
      String(a.name).localeCompare(String(b.name), 'zh') || a.key.localeCompare(b.key));
    return rows;
  }
  const rows = [];
  const slot = d.slot;
  if (d.mode === 'buildWing') {
    const currentWing = shopBuildWingGear();
    rows.push({
      key: '', item: null,
      name: currentWing
        ? '保留当前尾翼（' + shopGearTitle(currentWing) + (currentWing.set ? ' / ' + shopBuildSetName(currentWing.set) : ' / 无套装') + '）'
        : '保留当前尾翼（未装备）',
      category: 'wing', badges: ['当前'],
      crests: currentWing ? ((shopItem(currentWing.base) || {}).crests || []) : [],
      detail: '不新建尾翼；选择目标套装时只原地改当前尾翼的 set，保留其强化等级与已投入强化资源。',
      effect: '', current: !shopBuildWingBase, special: true,
    });
    const wingRows = [];
    for (const [key, item] of Object.entries(shopCatalog.wings || {})) {
      wingRows.push({
        key, item, name: item.n || key, category: 'wing', badges: ['尾翼'],
        crests: item.crests || [],
        detail: item.kindName || '尾翼', effect: shopItemEffectSummary(item), current: key === current,
      });
    }
    wingRows.sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh'));
    return rows.concat(wingRows);
  }
  if (slot === 'wings') {
    for (const [key, item] of Object.entries(shopCatalog.wings || {})) {
      rows.push({
        key, item, name: item.n || key, category: 'wing', badges: shopBaseDrawerBadges(item),
        crests: item.crests || [],
        detail: item.kindName || '尾翼', effect: shopItemEffectSummary(item), current: key === current,
      });
    }
  } else {
    for (const [key, item] of Object.entries(shopCatalog.items || {})) {
      if (!item || item.slot !== slot) continue;
      rows.push({
        key, item, name: item.n || key, category: shopBaseDrawerCategory(item),
        badges: shopBaseDrawerBadges(item), detail: item.kindName || item.kind || '',
        effect: shopItemEffectSummary(item), current: key === current,
      });
    }
    if (slot === 'weapon') {
      for (const [key, item] of Object.entries(shopCatalog.artifacts || {})) {
        if (!item || item.slot !== slot) continue;
        rows.push({
          key, item, name: item.n || key, category: 'artifact', badges: shopBaseDrawerBadges(item),
          detail: item.kindName || item.kind || '', effect: shopItemEffectSummary(item), current: key === current,
        });
      }
    }
  }
  const order = ['normal', 'legend', 'artifact', 'variant', 'wing'];
  rows.sort((a, b) => {
    const cat = order.indexOf(a.category) - order.indexOf(b.category);
    if (cat) return cat;
    const horn = (a.item && a.item.kind === 'horn' ? 1 : 0) - (b.item && b.item.kind === 'horn' ? 1 : 0);
    return horn || String(a.name).localeCompare(String(b.name), 'zh') || a.key.localeCompare(b.key);
  });
  return rows;
}
function shopBaseDrawerFilterDefs() {
  const d = shopBaseDrawer;
  if (!d) return [];
  if (d.mode === 'createClone') {
    return [['all', '全部部位']].concat(shopSlotIds().concat(['wings']).map(slot => [slot, shopSlotName(slot)]));
  }
  if (d.mode === 'buildWing' || d.slot === 'wings') return [];
  return [['all', '全部'], ['normal', '普通'], ['legend', '传说'], ['artifact', '神器'], ['variant', '材质变体'], ['horn', '下架']];
}
function shopBaseDrawerFiltered() {
  const d = shopBaseDrawer;
  if (!d) return [];
  const query = norm(d.query || '');
  const filter = d.filter || 'all';
  return shopBaseDrawerChoices().filter(row => {
    if (filter !== 'all') {
      if (d.mode === 'createClone') {
        if (row.category !== filter) return false;
      } else if (filter === 'horn') {
        if (!row.item || row.item.kind !== 'horn') return false;
      } else if (row.category !== filter) {
        return false;
      }
    }
    if (!query) return true;
    const item = row.item || {};
    return norm([
      row.name, row.key, item.n || '', item.kindName || '', item.kind || '',
      item.trait || '', shopWeaponBookText(item), item.legendText || '', row.detail || '', row.effect || '',
      shopBaseStatsText(item), (row.badges || []).join(' '), shopBaseDrawerCrestNames(row).join(' '),
    ].join('|')).includes(query);
  });
}
function shopBaseDrawerCountText(rows) {
  if (!shopBaseDrawer) return '';
  const all = shopBaseDrawerChoices().length;
  const unit = shopBaseDrawer.mode === 'createClone' ? ' 件仓库装备' : ' 个候选底材';
  return '共 ' + all + unit + (rows.length !== all ? ' · 当前筛选 ' + rows.length + ' 个' : '') + ' · 点击一行即选择';
}
function shopBaseDrawerRowHtml(row) {
  const badges = (row.badges || []).join(' / ');
  const crests = shopBaseDrawerCrestNames(row);
  const idText = row.key === '' ? '' : (shopBaseDrawer && shopBaseDrawer.mode === 'createClone' ? '#' + row.key : row.key);
  const stats = shopBaseStatsText(row.item);
  return '<button type="button" class="bdDrawerItem' + (row.current ? ' on' : '') + '"' +
    (row.effect ? ' title="' + shopAttr(row.effect) + '"' : '') +
    ' onclick="shopBaseDrawerPick(\'' + shopAttr(String(row.key)) + '\')">' +
    '<span class="bdDrawerTitle"><b>' + esc(row.name) + (row.current ? ' · 当前' : '') + '</b>' +
    (idText ? '<i>' + esc(idText) + '</i>' : '') + '</span>' +
    '<small>' + esc([badges, row.detail].filter(Boolean).join(' · ')) + '</small>' +
    (stats ? '<small>基础属性：' + esc(stats) + '</small>' : '') +
    (row.effect ? '<small>' + esc(row.effect) + '</small>' : '') +
    (crests.length ? '<small class="bdDrawerCrests">关联纹章：' + esc(crests.join('、')) + '</small>' : '') +
    '</button>';
}
function shopBaseDrawerListHtml() {
  const rows = shopBaseDrawerFiltered();
  if (!rows.length) return '<p class="hint">没有匹配的底材；可换一个筛选或搜索词。</p>';
  return rows.map(shopBaseDrawerRowHtml).join('');
}
function shopBaseDrawerFilterHtml() {
  const defs = shopBaseDrawerFilterDefs();
  if (!defs.length) return '';
  const current = (shopBaseDrawer && shopBaseDrawer.filter) || 'all';
  return defs.map(([value, label]) => '<button type="button" class="perfectSmallBtn" aria-pressed="' + (current === value ? 'true' : 'false') + '"' +
    ' style="' + (current === value ? 'background:var(--accent);color:#081014;border-color:var(--accent)' : '') + '" onclick="shopBaseDrawerSetFilter(\'' + shopAttr(value) + '\')">' + esc(label) + '</button>').join(' ');
}
function shopBaseDrawerHtml() {
  if (!shopBaseDrawer) return '';
  const d = shopBaseDrawer;
  const rows = shopBaseDrawerFiltered();
  let title = '选择底材';
  let hint = '底材带「神器 / 传说 / 材质变体 / 下架」标记；可搜索名称、英文 key、特性或效果。材质变体 / 下架不是高塔自然底材，仅工具 / 存档编辑用。';
  if (d.mode === 'buildWing') {
    title = '选择尾翼底材 · 第 5 槽';
    hint = '「保留当前尾翼」不新建、不改强化；其他选项会生成一件新尾翼（史诗 +0 / 0 孔）。';
  } else if (d.mode === 'createClone') {
    title = '从仓库选择已有装备克隆';
    hint = '按部位筛选或搜索名称、底材、套装、UID；选择后会克隆到装备工坊草稿。';
  } else if (d.mode === 'perfectBase') {
    title = '选择完美配装底材';
    hint = '点选传说底材会自动打开「允许传说底材」，点选材质变体会打开「允许材质变体」；神器/传说/变体均标注。材质变体 / 下架不是高塔自然底材。';
  }
  const defs = shopBaseDrawerFilterDefs();
  return '<div class="perfectPickerBackdrop" onclick="if(event.target===this)shopBaseDrawerClose()">' +
    '<div class="perfectPicker" role="dialog" aria-modal="true" aria-label="' + shopAttr(title) + '" onkeydown="if(event.key===\'Escape\'){event.preventDefault();shopBaseDrawerClose();}">' +
    '<div class="perfectPickerHead"><div><b>' + esc(title) + '</b><div class="hint">' + esc(hint) + '</div></div>' +
    '<button type="button" onclick="shopBaseDrawerClose()">关闭</button></div>' +
    '<input id="shopBaseDrawerSearch" class="perfectPickerSearch" type="search" autocomplete="off" ' +
    'placeholder="搜索名称、底材 key、特性、效果…" value="' + shopAttr(d.query || '') + '" oninput="shopBaseDrawerSearch(this.value)" aria-label="搜索底材">' +
    '<div class="hint" id="shopBaseDrawerCount" style="padding:4px 14px 5px">' + esc(shopBaseDrawerCountText(rows)) + '</div>' +
    (defs.length ? '<div class="bdRuneDrawerTools">' + shopBaseDrawerFilterHtml() + '</div>' : '') +
    '<div class="perfectPickerList" id="shopBaseDrawerList">' + shopBaseDrawerListHtml() + '</div>' +
    '</div></div>';
}
function shopBaseDrawerRefresh() {
  if (!shopBaseDrawer) return;
  const rows = shopBaseDrawerFiltered();
  const list = document.getElementById('shopBaseDrawerList');
  if (list) list.innerHTML = shopBaseDrawerListHtml();
  const count = document.getElementById('shopBaseDrawerCount');
  if (count) count.textContent = shopBaseDrawerCountText(rows);
}
function shopBaseDrawerSearch(value) {
  if (!shopBaseDrawer) return;
  shopBaseDrawer.query = String(value || '');
  shopBaseDrawerRefresh();
}
function shopBaseDrawerSetFilter(value) {
  if (!shopBaseDrawer) return;
  shopBaseDrawer.filter = String(value || 'all');
  shopRender();
}
function shopBaseDrawerOpen(mode, gi) {
  if (mode === 'createBase') {
    if (!shopCreate) return;
    shopBaseDrawer = {mode, slot: shopCreate.slot, query: '', filter: 'all'};
  } else if (mode === 'createClone') {
    if (!shopCreate) return;
    shopBaseDrawer = {mode, slot: '', query: '', filter: 'all'};
  } else if (mode === 'buildWing') {
    shopBaseDrawer = {mode, slot: 'wings', query: '', filter: 'all'};
  } else if (mode === 'perfectBase') {
    const state = shopPerfectEnsureState();
    if (!state || !state.gear[gi]) return;
    shopBaseDrawer = {mode, gi, slot: shopPerfectExpectedSlot(gi, state), query: '', filter: 'all'};
  } else return;
  shopRender();
  const input = document.getElementById('shopBaseDrawerSearch');
  if (input) input.focus();
}
function shopBaseDrawerClose() {
  if (!shopBaseDrawer) return;
  shopBaseDrawer = null;
  shopRender();
}
function shopBaseDrawerPick(key) {
  const d = shopBaseDrawer;
  if (!d) return;
  const value = String(key === undefined || key === null ? '' : key);
  if (d.mode === 'createBase') {
    shopBaseDrawer = null;
    shopCreateChange('base', value);
  } else if (d.mode === 'createClone') {
    shopBaseDrawer = null;
    shopCreateClone(Number(value));
  } else if (d.mode === 'buildWing') {
    shopBaseDrawer = null;
    shopBuildSetWingBase(value);
  } else if (d.mode === 'perfectBase') {
    const state = shopPerfectEnsureState();
    const item = shopPerfectItem(value);
    if (!state || !item) return;
    if (item.legend) state.allowLegends = true;
    if (item.material) state.allowVariants = true;
    shopBaseDrawer = null;
    shopPerfectSetBase(d.gi, value);
  }
}

/* ---------- shared option drawer (crest / enhance / rune crest filters) ---------- */

function shopOptionCrestRows(includeEmpty) {
  const rows = [];
  if (includeEmpty) rows.push({value: '', label: '（无）', note: '不设置'});
  const ids = (shopCatalog && shopCatalog.crestOrder) || Object.keys((shopCatalog && shopCatalog.crests) || {});
  for (const id of ids) rows.push({value: id, label: shopCrestName(id), note: id});
  return rows;
}
function shopOptionEnhanceRows(gear) {
  const cap = shopPerfectEnhanceCap(gear);
  const cur = Number(gear.enhance) || 0;
  const maxStep = Math.max(0, Math.floor(cap));
  const rows = [];
  for (let i = 0; i <= maxStep; i++) rows.push({value: String(i), label: '+' + i, note: i === cap ? '上限' : ''});
  if (cur > maxStep) rows.push({value: String(cur), label: '+' + cur, note: '当前'});
  return rows;
}
function shopOptionDrawerOpen(kind, gi, ri) {
  if (!shopCatalog) return;
  let title = '', hint = '', options = [], current = '';
  if (kind === 'runeCrest' || kind === 'runeEffectCrest') {
    const s = shopEnsureRune();
    if (!s) return;
    current = kind === 'runeCrest' ? (s.crest || '') : (s.effect_crest || '');
    options = shopOptionCrestRows(false);
    title = kind === 'runeCrest' ? '选择额外纹章' : '选择指定纹章';
    hint = kind === 'runeCrest' ? '给当前符文选择额外纹章；可搜索名称或纹章 id。'
      : '给当前符文的「附加纹章」效果指定纹章；可搜索名称或纹章 id。';
  } else if (kind === 'createCrest10') {
    const s = shopEnsureCreate();
    if (!s) return;
    current = s.crest10 || '';
    options = shopOptionCrestRows(true);
    title = '选择纹章十';
    hint = '给当前装备选择纹章十；选（无）清除。只有满足强化门槛且设置 Apex 时才生效。';
  } else if (kind === 'perfectEnhance') {
    const state = shopPerfectEnsureState();
    const gear = state && state.gear[gi];
    if (!gear) return;
    current = String(gear.enhance);
    options = shopOptionEnhanceRows(gear);
    title = '选择强化等级';
    hint = '当前强化上限 +' + shopPerfectEnhanceCap(gear) + '；选择后会按新等级重算属性。';
  } else if (kind === 'perfectCrest10') {
    const state = shopPerfectEnsureState();
    const gear = state && state.gear[gi];
    if (!gear) return;
    current = gear.crest10 || '';
    options = shopOptionCrestRows(true);
    title = '选择纹章十';
    hint = '给当前装备选择纹章十；选（无）清除。';
  } else if (kind === 'perfectRuneCrest' || kind === 'perfectRuneEffectCrest') {
    const state = shopPerfectEnsureState();
    const gear = state && state.gear[gi];
    const rune = gear && gear.runes && gear.runes[ri];
    if (!rune) return;
    const isEffect = kind === 'perfectRuneEffectCrest';
    current = isEffect ? (rune.effect_crest || '') : (rune.crest || '');
    options = shopOptionCrestRows(true);
    title = isEffect ? '选择指定纹章' : '选择额外纹章';
    hint = isEffect ? '给当前符文的「附加纹章」效果指定纹章；选（无）清除。' : '给当前符文选择额外纹章；选（无）清除。';
  } else if (kind === 'buildRuneCrestFilter' || kind === 'buildBaseRuneCrestFilter') {
    const ids = shopBuildRuneCrestIdList();
    options = [{value: '', label: '全部纹章', note: ''}].concat(ids.map(id => ({value: id, label: shopCrestName(id), note: id})));
    current = kind === 'buildRuneCrestFilter' ? (shopBuildRunePickerCrest || '') : (shopBuildBasePickerCrest || '');
    title = '按纹章筛选符文';
    hint = '只筛选当前符文列表，不会修改已选中的符文。选「全部纹章」恢复。';
  } else if (kind === 'perfectSet') {
    const state = shopPerfectEnsureState();
    const gear = state && state.gear[gi];
    if (!gear) return;
    const item = shopPerfectItem(gear.base);
    const slot = item ? item.slot : "";
    current = gear.set || '';
    options = shopSetDrawerRows(slot, {current, noneLabel: '无', noneNote: '不设置阵营套装'});
    title = '选择阵营套装';
    hint = '只显示可用于当前部位的套装；每行列出 2 / 3 / 4 件效果。选「无」清除套装。';
  } else if (kind === 'createSet') {
    const s = shopEnsureCreate();
    if (!s) return;
    current = s.set || '';
    options = shopSetDrawerRows(s.slot, {current, noneLabel: '无', noneNote: '不设置阵营套装'});
    title = '选择阵营套装';
    hint = '只显示可用于当前部位的套装；每行列出 2 / 3 / 4 件效果。选「无」清除套装。';
  } else if (kind === 'buildSetTarget') {
    current = shopBuildSetTarget || '';
    options = shopSetDrawerRows('', {current, noneLabel: '不指定（保留当前套装）', noneNote: '保留当前各件 set'});
    title = '选择目标阵营套装';
    hint = '选择后会按目标件数把该套装分配给头/甲/靴与尾翼；每行列出 2 / 3 / 4 件效果。';
  } else return;
  shopOptionDrawer = {kind, gi, ri, title, hint, options, current, query: ''};
  shopRender();
  const input = document.getElementById('shopOptionDrawerSearch');
  if (input) input.focus();
}
function shopOptionDrawerClose() {
  if (!shopOptionDrawer) return;
  shopOptionDrawer = null;
  shopRender();
}
function shopOptionDrawerFiltered() {
  const d = shopOptionDrawer;
  if (!d) return [];
  const q = norm(d.query || '');
  if (!q) return d.options;
  return d.options.filter(row => norm([row.label, row.value, row.note || ''].concat(row.effects || []).join('|')).includes(q));
}
function shopOptionDrawerListHtml() {
  const d = shopOptionDrawer;
  if (!d) return '';
  const rows = shopOptionDrawerFiltered();
  if (!rows.length) return '<p class="hint">没有匹配的选项。</p>';
  return rows.map(row => {
    const effects = Array.isArray(row.effects) ? row.effects.filter(Boolean) : [];
    return '<button type="button" class="bdDrawerItem' + (String(row.value) === String(d.current) ? ' on' : '') + '"' +
      ' onclick="shopOptionDrawerPick(\'' + shopAttr(String(row.value)) + '\')">' +
      '<span class="bdDrawerTitle"><b>' + esc(row.label) + '</b><i>' + esc(row.value === '' ? (row.note || '无') : (row.note || row.value)) + '</i></span>' +
      (effects.length ? '<small class="bdDrawerEffects">' + effects.map(line => esc(line)).join('<br>') + '</small>' : '') +
      '</button>';
  }).join('');
}
function shopOptionDrawerCountText(rows) {
  if (!shopOptionDrawer) return '';
  return '共 ' + shopOptionDrawer.options.length + ' 个选项' + (rows.length !== shopOptionDrawer.options.length ? ' · 当前筛选 ' + rows.length + ' 个' : '') + ' · 点击一行即选择';
}
function shopOptionDrawerRefresh() {
  if (!shopOptionDrawer) return;
  const rows = shopOptionDrawerFiltered();
  const list = document.getElementById('shopOptionDrawerList');
  if (list) list.innerHTML = shopOptionDrawerListHtml();
  const count = document.getElementById('shopOptionDrawerCount');
  if (count) count.textContent = shopOptionDrawerCountText(rows);
}
function shopOptionDrawerSearch(value) {
  if (!shopOptionDrawer) return;
  shopOptionDrawer.query = String(value || '');
  shopOptionDrawerRefresh();
}
function shopOptionDrawerHtml() {
  if (!shopOptionDrawer) return '';
  const d = shopOptionDrawer;
  const rows = shopOptionDrawerFiltered();
  return '<div class="perfectPickerBackdrop" onclick="if(event.target===this)shopOptionDrawerClose()">' +
    '<div class="perfectPicker" role="dialog" aria-modal="true" aria-label="' + shopAttr(d.title) + '" onkeydown="if(event.key===\'Escape\'){event.preventDefault();shopOptionDrawerClose();}">' +
    '<div class="perfectPickerHead"><div><b>' + esc(d.title) + '</b><div class="hint">' + esc(d.hint) + '</div></div>' +
    '<button type="button" onclick="shopOptionDrawerClose()">关闭</button></div>' +
    '<input id="shopOptionDrawerSearch" class="perfectPickerSearch" type="search" autocomplete="off" placeholder="搜索选项名称或 id…" value="' + shopAttr(d.query || '') + '" oninput="shopOptionDrawerSearch(this.value)" aria-label="搜索选项">' +
    '<div class="hint" id="shopOptionDrawerCount" style="padding:4px 14px 5px">' + esc(shopOptionDrawerCountText(rows)) + '</div>' +
    '<div class="perfectPickerList" id="shopOptionDrawerList">' + shopOptionDrawerListHtml() + '</div>' +
    '</div></div>';
}
function shopOptionDrawerPick(value) {
  const d = shopOptionDrawer;
  if (!d) return;
  const kind = d.kind;
  const v = String(value === undefined || value === null ? '' : value);
  shopOptionDrawer = null;
  if (kind === 'runeCrest') shopRuneChange('crest', v);
  else if (kind === 'runeEffectCrest') shopRuneChange('effect_crest', v);
  else if (kind === 'createCrest10') shopCreateChange('crest10', v);
  else if (kind === 'perfectEnhance') shopPerfectSetEnhance(d.gi, v);
  else if (kind === 'perfectCrest10') shopPerfectSetCrest10(d.gi, v);
  else if (kind === 'perfectRuneCrest') shopPerfectSetRune(d.gi, d.ri, 'crest', v);
  else if (kind === 'perfectRuneEffectCrest') shopPerfectSetRune(d.gi, d.ri, 'effect_crest', v);
  else if (kind === 'perfectSet') shopPerfectSetGearSet(d.gi, v);
  else if (kind === 'createSet') shopCreateChange('set', v);
  else if (kind === 'buildSetTarget') shopBuildSetSetTarget(v);
  else if (kind === 'buildRuneCrestFilter') { shopBuildRunePickerCrestChange(v); shopRender(); }
  else if (kind === 'buildBaseRuneCrestFilter') { shopBuildBaseRunePickerCrestChange(v); shopRender(); }
  shopRender();
}

/* ---------- create ---------- */

function shopDefaultLines(slot, weapon, currentLines) {
  const existing = (currentLines || []).map(l => Object.assign({}, l));
  if (slot === 'wings') return [];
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
function shopNormalizeCreateSockets(s) {
  if (!s) return;
  const maxPlaces = shopGearMaxPlacesFor(s.base);
  let broken = Number(s.broken);
  if (!Number.isInteger(broken)) broken = 0;
  broken = Math.max(0, Math.min(maxPlaces, broken));
  s.broken = broken;
  let holes = s.holes === undefined || s.holes === null || s.holes === '' ? (s.sockets || []).length : Number(s.holes);
  if (!Number.isInteger(holes)) holes = 0;
  holes = Math.max(0, Math.min(maxPlaces - broken, holes));
  s.holes = holes;
  const sockets = Array.isArray(s.sockets) ? s.sockets.slice(0, holes) : [];
  while (sockets.length < holes) sockets.push(0);
  s.sockets = sockets;
}
function shopCreateDefault(slot) {
  const gear = shopCurrentGear(slot);
  if (gear) return shopCreateFromGear(gear);
  const isWings = slot === 'wings';
  const candidates = isWings
    ? Object.keys(shopCatalog.wings || {})
    : Object.keys(shopCatalog.items).filter(k => shopCatalog.items[k].slot === slot && !shopCatalog.items[k].material && !shopCatalog.items[k].legend);
  const base = candidates[0] || (isWings ? '' : Object.keys(shopCatalog.items).find(k => shopCatalog.items[k].slot === slot && !shopCatalog.items[k].legend));
  return {
    sourceUid: null, slot, base, grade: isWings ? 3 : shopMaxGrade(),
    enhance: isWings ? 0 : Math.min(shopMaxEnhance(), shopEnhanceCapFor(shopMaxGrade(), base)),
    look: '', apex: '', crest10: '', custom: '',
    lines: isWings ? [] : shopDefaultLines(slot, null, null),
    holes: 0, broken: 0, set: '', sockets: [], showMaterials: false, showLegends: false, showArtifacts: false
  };
}
function shopCreateFromGear(gear) {
  const item = shopItem(gear.base) || {slot: 'weapon'};
  const isWings = item.slot === 'wings';
  const lines = isWings ? [] : shopDefaultLines(item.slot, null, gear.lines || []);
  const wingGrade = 3;
  const rawEnhance = Math.max(0, Math.round(shopNum(gear.enhance, 0)));
  const enhance = isWings
    ? Math.min(rawEnhance, shopEnhanceCapFor(wingGrade, gear.base))
    : gear.enhance;
  const maxPlaces = shopGearMaxPlacesFor(gear.base);
  let broken = Number(gear.broken);
  if (!Number.isInteger(broken)) broken = 0;
  broken = Math.max(0, Math.min(maxPlaces, broken));
  let holes = gear.holes === undefined || gear.holes === null ? (gear.sockets || []).length : Number(gear.holes);
  if (!Number.isInteger(holes)) holes = 0;
  holes = Math.max(0, Math.min(maxPlaces - broken, holes));
  return {
    sourceUid: gear.uid, slot: item.slot, base: gear.base,
    grade: isWings ? wingGrade : gear.grade, enhance,
    look: isWings ? '' : (gear.look || ''), apex: isWings ? '' : (gear.apex ? gear.apex.id : ''),
    crest10: isWings ? '' : (gear.crest10 || ''), custom: gear.custom || '',
    lines,
    holes: isWings ? 0 : holes, broken: isWings ? 0 : broken, set: gear.set || '',
    sockets: isWings ? [] : Array.from({length: holes}, (_, i) => (gear.sockets || [])[i] || 0),
    newRunes: [],
    showMaterials: !!(shopItem(gear.base) && shopItem(gear.base).material),
    showLegends: !!(shopItem(gear.base) && shopItem(gear.base).legend),
    showArtifacts: !!(shopItem(gear.base) && shopIsArtifactBase(gear.base))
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
  shopCreateEditUid = null;
  shopCreatePendingClone = uid;
  shopCreate = null;
  shopTabName = 'create';
  shopRender();
}
function shopCreateStateSet(slot) {
  shopCreateEditUid = null;
  shopCreate = shopCreateDefault(slot);
  shopCreatePreview = null;
  shopRender();
}
function shopCreateClone(uid) {
  const gear = shopSave.spire.gear.find(g => g.uid === uid);
  if (!gear) return;
  shopCreateEditUid = null;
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
  if (key === 'showArtifacts') {
    shopCreate.showArtifacts = !!value;
    if (!value && shopIsArtifactBase(shopCreate.base)) {
      const fallback = Object.keys(shopCatalog.items).find(k => shopCatalog.items[k].slot === shopCreate.slot && !shopCatalog.items[k].legend && !shopCatalog.items[k].material);
      if (fallback) shopCreate.base = fallback;
    }
    shopCreatePreview = null;
    shopRender();
    return;
  }
  if (key === 'enhance') {
    const cap = shopEnhanceCapFor(shopCreate.grade, shopCreate.base);
    shopCreate.enhance = Math.max(0, Math.min(cap, Math.round(shopNum(value, shopCreate.enhance))));
    if (shopCreate.enhance < shopCrest10MinEnhance()) shopCreate.crest10 = '';
    if (shopCreate.enhance < shopApexMinEnhance()) shopCreate.apex = '';
    shopCreatePreview = null;
    shopRender();
    return;
  }
  if (key === 'grade') {
    shopCreate.grade = Math.max(0, Math.min(shopMaxGrade(), Math.round(shopNum(value, shopCreate.grade))));
    const cap = shopEnhanceCapFor(shopCreate.grade, shopCreate.base);
    if (shopCreate.enhance > cap) shopCreate.enhance = cap;
    if (shopCreate.enhance < shopCrest10MinEnhance()) shopCreate.crest10 = '';
    if (shopCreate.enhance < shopApexMinEnhance()) shopCreate.apex = '';
    shopCreatePreview = null;
    shopRender();
    return;
  }
  if (key === 'holes' || key === 'broken') {
    shopCreate[key] = Math.round(shopNum(value, 0));
    shopNormalizeCreateSockets(shopCreate);
    shopCreatePreview = null;
    shopRender();
    return;
  }
  if (key === 'base') {
    shopCreate.base = value;
    const look = shopCreate.look ? shopLook(shopCreate.look) : null;
    if (look && look.host !== value) shopCreate.look = '';
    const cap = shopEnhanceCapFor(shopCreate.grade, shopCreate.base);
    if (shopCreate.enhance > cap) shopCreate.enhance = cap;
    shopNormalizeCreateSockets(shopCreate);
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
    if (!id) shopCreate.crest10 = '';
    shopCreatePreview = null;
    shopRender();
    return;
  }
  if (key === 'set') {
    const id = String(value || '');
    const info = id && shopCatalog.sets ? shopCatalog.sets[id] : null;
    if (id && (!info || ((info.slots || []).length && !info.slots.includes(shopCreate.slot)))) {
      shopSetNotice('该套装不能用于当前部位。');
      return;
    }
    shopCreate.set = id;
  } else shopCreate[key] = value;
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
  shopRender();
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
function shopCountsForEnhance(enhance, slot) {
  const spire = shopCatalog.spire;
  if (slot === 'wings') return {lines: 0, sockets: 0};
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
  shopNormalizeCreateSockets(s);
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
  const editUid = shopCreateEditUid;
  const isWings = s.slot === 'wings';
  if (isWings) {
    s.grade = 3; s.apex = ''; s.crest10 = ''; s.look = '';
    s.lines = []; s.holes = 0; s.broken = 0; s.sockets = [];
  }
  if (s.grade > shopMaxGrade()) s.grade = shopMaxGrade();
  const maxEnhance = shopEnhanceCapFor(s.grade, s.base);
  if (s.enhance > maxEnhance) s.enhance = maxEnhance;
  if (s.enhance < 0) s.enhance = 0;
  if (s.enhance < shopCrest10MinEnhance()) s.crest10 = '';
  if (s.enhance < shopApexMinEnhance()) s.apex = '';
  shopNormalizeCreateSockets(s);
  if (s.crest10 && !shopCatalog.crests[s.crest10]) s.crest10 = '';
  if (s.set) {
    const setInfo = shopCatalog.sets ? shopCatalog.sets[s.set] : null;
    if (!setInfo || ((setInfo.slots || []).length && !setInfo.slots.includes(s.slot))) s.set = '';
  }
  const counts = shopCountsForEnhance(s.enhance, s.slot);
  const wingRuleSummary = isWings ? shopWingEnhanceRuleSummary() : '';
  let bases;
  if (isWings) {
    bases = Object.keys(shopCatalog.wings || {}).sort((a, b) => String(shopCatalog.wings[a].n || a).localeCompare(String(shopCatalog.wings[b].n || b), 'zh'));
  } else {
    // The base drawer lists every category (normal / legend / artifact /
    // material variant / shelved) with explicit badges; the old long select
    // plus three "show ..." checkboxes hid legendary bases by default.
    bases = Object.keys(shopCatalog.items).filter(k => shopCatalog.items[k].slot === s.slot);
    for (const [key, item] of Object.entries(shopCatalog.artifacts || {})) {
      if (item.slot === s.slot && !bases.includes(key)) bases.push(key);
    }
    bases.sort((a, b) => {
      const ai = shopItem(a) || {}, bi = shopItem(b) || {};
      return ((ai.kindName || '') + (ai.n || '')).localeCompare((bi.kindName || '') + (bi.n || ''), 'zh');
    });
  }
  // Lazy-loaded/clone/test states may carry a base while its toggle is off;
  // keep the current base rather than silently resetting the form.
  const currentItem = shopItem(s.base);
  if (currentItem && currentItem.slot === s.slot && !bases.includes(s.base)) bases.unshift(s.base);
  if (!bases.includes(s.base)) s.base = bases[0] || '';
  const looks = Object.entries(shopCatalog.looks).filter(([k, v]) => v.host === s.base);
  if (s.look && !looks.some(([k]) => k === s.look)) s.look = '';
  const weaponContext = shopCreateWeaponItem(s);
  if (shopSanitizeCreateLines(s, weaponContext).length) shopCreatePreview = null;
  if (s.apex) {
    const apex = shopCatalog.apex[s.apex];
    if (!apex || !shopApexAllowedForCreate(apex, s, weaponContext)) {
      s.apex = '';
      s.crest10 = '';
      shopCreatePreview = null;
    }
  }
  if (s.crest10 && !s.apex) s.crest10 = '';
  const runes = shopSave.spire.runes.slice().sort((a, b) => (b.grade - a.grade) || (a.uid - b.uid));
  const gearList = shopSave.spire.gear.slice().sort((a, b) => b.uid - a.uid);
  const rollMin = shopRollMin(), rollMax = shopRollMax();
  const maxPlaces = shopGearMaxPlacesFor(s.base);
  const openPlaces = Math.max(0, maxPlaces - (s.broken || 0));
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
  for (let i = 0; i < s.holes; i++) {
    const val = s.sockets[i] || 0;
    const label = val ? shopBdCreateSocketLabel(s, i) : '';
    socketRows += '<div class="formRow shopSocketRow"><label>符文孔 ' + (i + 1) + '</label>' +
      '<div class="bdSocketPick"><button type="button" class="perfectRunePick" onclick="shopOpenRuneDrawer(\'createSocket\',' + i + ')">' +
      '<span>' + (val ? esc(label) : '选择符文…') + '</span><span class="hint">' + (val ? '点击更换' : '搜索 / 筛选') + '</span></button>' +
      (val ? '<button type="button" class="bdSmallBtn" onclick="shopCreateSocket(' + i + ',0)">不镶</button>' : '') +
      '</div></div>';
  }
  const showApex = s.enhance >= shopApexMinEnhance() && !isWings;
  const showCrest10 = s.enhance >= shopCrest10MinEnhance() && !!s.apex && !isWings;
  const lineSection = counts.lines
    ? '<h2>词条</h2>' + lineRows +
      '<div class="hint">roll 范围 ' + esc(rollMin) + '-' + esc(rollMax) + '；数值会随品质成长。相同词条可重复；游戏里唯一的互斥词条是 sp_element（只能用于武器且最多一条），其他词条没有互斥。</div>' +
      '<div class="hint">' + esc(shopCreateContextText(s)) + (s.slot === 'weapon'
        ? '。远程/蓄力限制词条按此筛选；蓄力类还要求该武器有对应蓄力招式，具体招式以游戏内为准。'
        : '。') + '</div>'
    : '';
  const socketSection = '<h2>符文孔（克隆已有 / 目录新建可自定义）</h2>' + socketRows + '<div class="hint">' +
    (s.holes > 0 ? '每个已开孔位可镶一枚符文；' : '当前没有已开孔位。可在上方「已开孔位」中增加（受可开孔上限和破损影响）。') +
    '打开「选择符文」后，可把来源切到「符文目录（新建 / 自定义）」，直接设置新符文的品质、额外纹章、效果；不必先去符文工坊。</div>';
  const apexOptions = '<option value="">无</option>' + Object.entries(shopCatalog.apex).filter(([id, a]) => shopApexAllowedForCreate(a, s, weaponContext)).map(([id, a]) =>
    '<option value="' + id + '"' + (s.apex === id ? ' selected' : '') + '>' + esc(a.text.replaceAll('{0}', String(a.min))) + ' · ' + id + '</option>').join('');
  const crestOptions = '<option value="">无</option>' + shopCatalog.crestOrder.map(id =>
    '<option value="' + id + '"' + (s.crest10 === id ? ' selected' : '') + '>' + esc(shopCrestName(id)) + '</option>').join('');
  const holeOptions = Array.from({length: openPlaces + 1}, (_, i) =>
    '<option value="' + i + '"' + (s.holes === i ? ' selected' : '') + '>' + i + '</option>').join('');
  const brokenOptions = Array.from({length: maxPlaces + 1}, (_, i) =>
    '<option value="' + i + '"' + (s.broken === i ? ' selected' : '') + '>' + i + '</option>').join('');
  const slotChoices = shopSlotIds().slice();
  if (shopCatalog.wings && Object.keys(shopCatalog.wings).length && !slotChoices.includes('wings')) slotChoices.push('wings');
  const gradeChoices = isWings ? [shopCatalog.spire.grades[3]].filter(Boolean) : shopCatalog.spire.grades;
  const lookOptions = '<option value="">无外观</option>' + looks.map(([k, v]) => '<option value="' + k + '"' + (s.look === k ? ' selected' : '') + '>' + esc(v.n) + '</option>').join('');
  const previewWarnings = shopCreatePreview && typeof shopBdGameWarningsForSpec === 'function'
    ? shopBdWarningsHtml(shopBdGameWarningsForSpec(shopCreatePreview))
    : '';
  body.innerHTML = '<div class="shopCard"><div class="hint">装备工坊 · ' + (editUid ? '编辑已穿装备 #' + editUid + '（UID 不变，不新增装备）' : '新建一件高塔装备（写入仓库，不自动装备）') + '</div>' +
    (editUid ? '<div class="shopActions"><button type="button" onclick="shopBdExitEdit()">取消编辑，返回当前BD</button></div>' : '') +
    '<div class="formRow"><label>从现有装备克隆</label><div class="shopBaseField"><button type="button" class="perfectRunePick" onclick="shopBaseDrawerOpen(\'createClone\')">从仓库选择已有装备…<span class="hint">装备列表抽屉</span></button></div></div>' +
    '<div class="formRow"><label>部位</label><select onchange="shopCreateChange(\'slot\',this.value)">' + slotChoices.map(x => '<option value="' + x + '"' + (s.slot === x ? ' selected' : '') + '>' + esc(shopSlotName(x)) + '</option>').join('') + '</select></div>' +
    '<div class="formRow"><label for="shopCreateBaseBtn">底材</label><div class="shopBaseField"><button type="button" id="shopCreateBaseBtn" class="perfectRunePick" onclick="shopBaseDrawerOpen(\'createBase\')">' +
      esc((shopItem(s.base) || {}).n || s.base || '选择底材') + '<span class="hint">' + esc(shopBaseDrawerBadgeText(shopItem(s.base) || {})) + ' · 从抽屉选择…</span></button></div></div>' +
    '<div class="hint">底材选择已改为抽屉：可按「普通 / 传说 / 神器 / 材质变体 / 下架」筛选并搜索，神器、传说等都会直接标出；不再默认隐藏传说底材。</div>' +
    '<div class="hint">' + esc((() => {
      const baseItem = shopItem(s.base) || {};
      return '底材：' + (baseItem.n || s.base || '—') + '；' + (shopItemEffectSummary(baseItem) || '特性：无') +
        '；类型：' + (baseItem.kindName || '—');
    })()) + '</div>' +
    (shopBaseStatsText(shopItem(s.base)) ? '<div class="hint">基础属性：' + esc(shopBaseStatsText(shopItem(s.base))) + '</div>' : '') +
    (isWings && shopGearInnateCrests(s).length ? '<div class="hint">关联纹章：' + esc(shopGearInnateCrests(s).map(shopCrestName).join('、')) + '（计入纹章与共鸣）</div>' : '') +
    '<div class="formRow"><label>品质</label><select onchange="shopCreateChange(\'grade\',Number(this.value))">' + gradeChoices.map(g => '<option value="' + g.id + '"' + (s.grade === g.id ? ' selected' : '') + '>' + esc(g.n) + '</option>').join('') + '</select></div>' +
    '<div class="formRow"><label>强化 +</label><input type="number" min="0" max="' + maxEnhance + '" step="1" value="' + s.enhance + '" onchange="shopCreateChange(\'enhance\',this.value)"></div>' +
    '<div class="formRow"><label>已开孔位</label><select onchange="shopCreateChange(\'holes\',this.value)">' + holeOptions + '</select></div>' +
    '<div class="formRow"><label>破损孔位</label><select onchange="shopCreateChange(\'broken\',this.value)">' + brokenOptions + '</select></div>' +
    (Object.keys(shopCatalog.sets || {}).length ? '<div class="formRow"><label>阵营套装</label><div class="shopBaseField"><button type="button" class="perfectRunePick" onclick="shopOptionDrawerOpen(\'createSet\')">' +
      esc(s.set ? shopBuildSetName(s.set) : '无') + '<span class="hint">' + esc(s.set || '未设置') + ' · 查看套装效果…</span></button></div></div>' : '') +
    '<div class="formRow"><label>外观</label><select onchange="shopCreateChange(\'look\',this.value)">' + lookOptions + '</select></div>' +
    (isWings
      ? '<div class="hint">尾翼为史诗品质，可强化 +0..+' + maxEnhance + '；强化不产生随机词条、不开放符文孔，也不能设 apex / 纹章十，且不参与 4 槽主配装。' +
        (wingRuleSummary ? '强化收益：' + esc(wingRuleSummary) + '。' : '') +
        '它的 2 个关联纹章会计入纹章与共鸣计数。游戏读档保留底材、uid、seed、强化等级与阵营套装；部分尾翼套装在游戏内打造时漏写 set，这里可以手动补上。</div>'
      : '<div class="hint">当前品质强化上限 +' + maxEnhance + '（' + esc(shopRuleVersion()) + ' 普通按品质 +10/+10/+15/+20/+30；传说装备与神器可继续强化到 +999；尾翼按史诗档 +20）；+' + maxLines + ' 时 ' + maxLines + ' 条词条。符文孔上限 ' + maxPlaces + '（可开 ' + openPlaces + '，已开 ' + s.holes + '，破损 ' + s.broken + '）；强化不再赠送符文孔。+' + shopApexMinEnhance() + ' 起可选 apex；+' + shopCrest10MinEnhance() + ' 起可用纹章十（+10 以上继续强化保留）。当前需要 ' + counts.lines + ' 条词条。阵营套装适用于头盔/护甲/靴子（尾翼需尾翼底材）。</div>') +
    lineSection + socketSection +
    '<h2>特殊</h2>' +
    (showApex ? '<div class="formRow" id="shopCreateApexRow"><label>Apex</label><select onchange="shopCreateChange(\'apex\',this.value)">' + apexOptions + '</select></div>' : '') +
    (showApex ? '<div class="hint">' + (s.slot === 'weapon'
      ? 'Apex 只列出当前底材可用且满足武器类型限制的选项。'
      : 'Apex 只列出当前部位可用的选项。') + '</div>' : '') +
    (showCrest10 ? '<div class="formRow" id="shopCreateCrest10Row"><label>纹章十</label><div class="shopBaseField"><button type="button" class="perfectRunePick" onclick="shopOptionDrawerOpen(\'createCrest10\')">' + esc(s.crest10 ? shopCrestName(s.crest10) : '（无）') + '<span class="hint">' + esc(s.crest10 || '未选择') + ' · 从抽屉选择…</span></button></div></div>' : '') +
    '<div class="formRow"><label>自定义名称</label><input maxlength="' + shopNameMax() + '" value="' + shopAttr(s.custom) + '" oninput="shopCreateCustomInput(event,this)" oncompositionend="shopCreateCustom(this.value)"></div>' +
    '<div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopCreatePreviewBuild()">预览</button></div>' +
    (shopCreatePreview ? '<div class="shopCard"><div class="hint">' + (editUid ? '将原地修改已穿装备（UID 不变）' : '将写入仓库') + '</div>' + previewWarnings + '<pre>' + esc(JSON.stringify(shopCreatePreview, null, 2)) + '</pre><div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopCreateCommit()">确认写入</button> <button onclick="shopCreatePreview=null;shopRender()">取消</button></div></div>' : '') +
    '</div>';
}
function shopCreateSpec() {
  const s = shopCreate;
  const counts = shopCountsForEnhance(s.enhance, s.slot);
  const lines = s.lines.slice(0, counts.lines).map(l => {
    const out = {id: l.id, roll: l.roll !== undefined ? l.roll : shopRollMax()};
    if (l.id === 'sp_element') out.element = l.element || 1;
    return out;
  });
  const rawSockets = Array.from({length: s.holes || 0}, (_, i) => (s.sockets || [])[i] || 0);
  const newRuneIndex = {};
  const newRunes = [];
  const sockets = rawSockets.map(entry => {
    if (entry && typeof entry === 'object' && entry.new !== undefined) {
      const oldIndex = Number(entry.new);
      if (!Object.prototype.hasOwnProperty.call(newRuneIndex, oldIndex)) {
        const source = (s.newRunes || [])[oldIndex];
        if (!source) return 0;
        newRuneIndex[oldIndex] = newRunes.length;
        newRunes.push({
          key: source.key, grade: source.grade || 0,
          crest: source.crest || '', effect: source.effect || '',
          effect_crest: source.effect_crest || ''
        });
      }
      return {new: newRuneIndex[oldIndex]};
    }
    return entry;
  });
  const spec = {
    sourceUid: s.sourceUid || null,
    base: s.base, grade: s.grade, enhance: s.enhance, look: s.look,
    lines, sockets, holes: s.holes || 0, broken: s.broken || 0, set: s.set || '',
    apex: s.apex, crest10: s.crest10, custom: s.custom
  };
  if (newRunes.length) spec.runes = newRunes;
  if (shopCreateEditUid) {
    spec.uid = shopCreateEditUid;
    delete spec.sourceUid;
  }
  return spec;
}
function shopCreatePreviewBuild() {
  const item = shopCreateSpec();
  const newRunes = Array.isArray(item.runes) ? item.runes : [];
  delete item.runes;
  const base = shopItem(item.base);
  if (!base) { shopSetNotice('请选择底材。'); return; }
  const counts = shopCountsForEnhance(item.enhance, base.slot);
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
  if (item.crest10 && !item.apex) { shopSetNotice('纹章十需要同时设置 apex（' + shopRuleVersion() + ' 读档只保留带 apex 的纹章十）。'); return; }
  if (item.crest10 && item.enhance < shopCrest10MinEnhance()) { shopSetNotice('纹章十至少需要 +' + shopCrest10MinEnhance() + ' 强化。'); return; }
  const maxPlaces = shopGearMaxPlacesFor(item.base);
  if ((item.holes || 0) > Math.max(0, maxPlaces - (item.broken || 0))) { shopSetNotice('已开孔位与破损孔位不能超过可开孔上限 ' + maxPlaces + '。'); return; }
  if (item.look && (shopLook(item.look) || {}).host !== item.base) { shopSetNotice('外观与底材不匹配。'); return; }
  shopCreatePreview = {baseSha256: shopSave.sha256, baseMtimeNs: shopSave.mtimeNs, savePath: shopSave.savePath, gear: [item], equip: false};
  if (newRunes.length) shopCreatePreview.runes = newRunes;
  shopSetNotice('');
  shopRender();
}
function shopCreateCommit() {
  if (!shopCreatePreview) return;
  const spec = shopCreatePreview;
  shopCreatePreview = null;
  const wasEditing = !!shopCreateEditUid;
  if (wasEditing) {
    shopCreateEditUid = null;
    shopCreate = null;
    shopBdDraft = null;
    shopBdDraftSha = null;
    shopBdPreview = null;
    shopTabName = 'bd';
  }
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
  const base = shopBaseRune(s.key) || {n: s.key, g: '', a: []};
  const ownCrests = (base.a || []).map(name => shopCrestName(shopCrestToId()[name] || name)).filter(Boolean);
  const baseBranch = shopRuneBranchName(base);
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
  const showExtraCrest = s.grade >= shopRuneCrestMinGrade();
  const showEffect = s.grade === shopLegendRuneGrade();
  const showEffectCrest = showEffect && s.effect === shopAnyCrestEffect();
  let html = '<div class="shopCard"><div class="hint">符文工坊 · 凭空生成高塔符文（只写入 [spire] runes，不自动镶到装备）</div>' +
    '<div class="formRow"><label>基础符文</label><button type="button" class="perfectRunePick" onclick="shopOpenRuneDrawer(\'runeWorkshop\')"><span>' +
      esc(base.n) + ' · ' + esc(base.k) + '</span><span class="hint">' + esc(base.g || '') + ' · 点击搜索 / 筛选</span></button></div>' +
    '<div class="hint">当前：' + esc(base.n) + ' · ' + esc(base.g) +
      (baseBranch ? ' · 符文分支：' + esc(baseBranch) : ' · 不带符文分支') +
      ' · 本体纹章：' + esc(ownCrests.join('、') || '无') + '</div>' +
    '<div class="formRow"><label>品质</label><select onchange="shopRuneChange(\'grade\',Number(this.value))">' + gradeNames.map((name, id) => '<option value="' + id + '"' + (s.grade === id ? ' selected' : '') + '>' + esc(name) + '</option>').join('') + '</select></div>' +
    (showExtraCrest ? '<div class="formRow" id="shopRuneCrestRow"><label>额外纹章</label><div class="shopBaseField"><button type="button" class="perfectRunePick" onclick="shopOptionDrawerOpen(\'runeCrest\')">' + esc(s.crest ? shopCrestName(s.crest) : '选择额外纹章') + '<span class="hint">' + esc(s.crest || '未选择') + ' · 从抽屉选择…</span></button></div></div>' : '') +
    (showEffect ? '<div class="formRow" id="shopRuneEffectRow"><label>效果</label><select onchange="shopRuneChange(\'effect\',this.value)">' + effectOptions + '</select></div>' : '') +
    (showEffectCrest ? '<div class="formRow" id="shopRuneEffectCrestRow"><label>指定纹章</label><div class="shopBaseField"><button type="button" class="perfectRunePick" onclick="shopOptionDrawerOpen(\'runeEffectCrest\')">' + esc(s.effect_crest ? shopCrestName(s.effect_crest) : '选择指定纹章') + '<span class="hint">' + esc(s.effect_crest || '未选择') + ' · 从抽屉选择…</span></button></div></div>' : '') +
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
  const setDefs = shopBuildSetDefs();
  if (shopBuildSetTarget && !setDefs[shopBuildSetTarget]) {
    shopBuildSetTarget = '';
    shopBuildSetTier = 0;
  }
  if (shopBuildSetTarget) {
    const tiers = shopBuildSetTierList(setDefs[shopBuildSetTarget]);
    if (!tiers.includes(Number(shopBuildSetTier))) {
      shopBuildSetTier = tiers.includes(4) ? 4 : (tiers[tiers.length - 1] || 0);
    }
  } else {
    shopBuildSetTier = 0;
  }
  if (shopBuildWingBase && !(shopCatalog.wings || {})[shopBuildWingBase]) shopBuildWingBase = '';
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
function shopBuildWeaponClass() {
  const gear = shopCurrentGear('weapon');
  const item = gear ? shopItem(gear.base) : null;
  if (!item) return '';
  const spire = shopCatalog.spire || {};
  const classes = spire.weaponClasses || {};
  if (classes[item.kind]) return classes[item.kind];
  return (spire.rangedKinds || []).includes(item.kind) ? 'ranged' : 'melee';
}
function shopBuildRuneFitsWeapon(key) {
  const rune = shopCatalog.runes && shopCatalog.runes[key];
  if (!rune) return false;
  const fits = rune.fits || 'all';
  if (fits === 'all') return true;
  const weaponClass = shopBuildWeaponClass();
  return !!weaponClass && fits === weaponClass;
}
function shopBuildRecommendedBaseKeys(req, initialCounts, count, initialKeys) {
  const candidates = [];
  const usedNames = new Set();
  for (const key of initialKeys || []) {
    const rune = shopCatalog.runes && shopCatalog.runes[key];
    usedNames.add((rune && rune.n) || key);
  }
  for (const key of Object.keys(shopCatalog.runes || {})) {
    // Auto recommendation must respect gem_catalog fits against the actual
    // equipped weapon class.  Manually locked runes / overrides remain the
    // user's explicit choice and are warned about separately.
    if (!shopBuildRuneFitsWeapon(key)) continue;
    const crests = shopBaseRuneCrests(key);
    if (!crests.length) continue;
    const freq = {};
    for (const id of crests) freq[id] = (freq[id] || 0) + 1;
    const rune = shopCatalog.runes[key];
    candidates.push({key, name: (rune && rune.n) || key, multiplier: !!(rune && (rune.type === 'multiplier' || rune.g === '倍率符文')), entries: Object.entries(freq).map(([id, n]) => ({id, n: Number(n)}))});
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
  // Prefer up to two multiplier runes per 14-slot recommendation (after the
  // crest target is still fully satisfied); don't turn every free slot into
  // an arbitrary multiplier just because we have no 1.2.0 damage model.
  const MAX_MULTIPLIER_PICKS = 2;
  let multiplierPicks = 0;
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
      // 1.2.0 multiplier runes are damage amps rather than crest payoffs; when
      // a slot is free (or two picks tie on crests) prefer them over an equal
      // non-multiplier choice.  Target score is still the primary criterion.
      if (candidate.multiplier && multiplierPicks < MAX_MULTIPLIER_PICKS) utility += 1000;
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
    if (best.multiplier) multiplierPicks += 1;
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
/* ---------- one-click build helpers ----------
 * Per-piece sockets: artifact weapons use artifactSocketMax (5), plain gear
 * plainSocketMax (3), wings 0 — the old flat shopSocketCountMax() (3)
 * truncated artifact weapons.  Wings stay out of the four `equip` gear
 * specs (save_engine requires exactly weapon/head/body/boots); equip=true
 * builds the new loadout from the old one, so `spire.loadout.wings` is
 * preserved, and the build overview/preview/plan text list the kept wing. */

function shopBuildWingGear() {
  if (!shopSave || !shopSave.ok || !shopSave.spire) return null;
  const uid = shopSave.spire.loadout && shopSave.spire.loadout.wings;
  if (!uid) return null;
  return (shopSave.spire.gear || []).find(g => g && g.uid === uid) || null;
}
function shopBuildWingUid() {
  if (!shopSave || !shopSave.ok || !shopSave.spire) return 0;
  return Number((shopSave.spire.loadout && shopSave.spire.loadout.wings) || 0) || 0;
}
function shopBuildGearSocketMax(gear) {
  if (!gear || !gear.base) return 0;
  if (shopIsWingsBase(gear.base)) return 0;
  return shopGearMaxPlacesFor(gear.base);
}
function shopBuildSlotSocketMax(slot) {
  if (slot === 'wings') return 0;
  const gear = shopCurrentGear(slot);
  if (gear) return shopBuildGearSocketMax(gear);
  return shopRuleNumber('plainSocketMax', 3);
}
function shopBuildSlotLayout() {
  const slots = shopSlotIds();
  let offset = 0;
  const rows = slots.map(slot => {
    const socketMax = shopBuildSlotSocketMax(slot);
    const row = {slot, socketMax, offset};
    offset += socketMax;
    return row;
  });
  return {slots, rows, runeCount: offset};
}
function shopBuildRuneSlotIndex(index) {
  const layout = shopBuildSlotLayout();
  const i = Number(index);
  if (!Number.isInteger(i) || i < 0) return null;
  for (const row of layout.rows) {
    if (i >= row.offset && i < row.offset + row.socketMax) {
      return {slot: row.slot, position: i - row.offset, socketMax: row.socketMax, offset: row.offset};
    }
  }
  return null;
}
function shopBuildCurrentGearAll() {
  return shopLoadoutGearListAll();
}

/* Read-only 2/3/4-piece faction set display.  Tier thresholds and effect
 * text come from catalog.gearExtras.sets (never hard-coded); this is a
 * shallow count/threshold summary and deliberately does no DPS maths. */
function shopBuildSetDefs() {
  const extras = shopCatalog && shopCatalog.gearExtras && shopCatalog.gearExtras.sets;
  if (extras && Object.keys(extras).length) return extras;
  return (shopCatalog && shopCatalog.sets) || {};
}
function shopBuildSetName(id) {
  const def = shopBuildSetDefs()[id];
  return (def && def.n) || id || '';
}
function shopBuildSetTierList(def) {
  const raw = def && def.tiers;
  let tiers = [];
  if (Array.isArray(raw)) tiers = raw.map(t => Number(t && t.tier !== undefined ? t.tier : t));
  else if (raw && typeof raw === 'object') tiers = Object.keys(raw).map(Number);
  return Array.from(new Set(tiers.filter(n => Number.isFinite(n) && n > 0))).sort((a, b) => a - b);
}
function shopBuildSetTierText(def, tier) {
  const raw = def && def.tiers;
  if (Array.isArray(raw)) {
    const entry = raw.find(t => Number(t && t.tier !== undefined ? t.tier : t) === Number(tier));
    return (entry && entry.text) || '';
  }
  if (raw && typeof raw === 'object') {
    const entry = raw[String(tier)] || raw[tier];
    if (entry && typeof entry === 'object') return entry.text || '';
    if (typeof entry === 'string') return entry;
  }
  return '';
}
/* Set choices for the shared option drawer. Each row carries its full 2/3/4
 * piece effect text so players can compare sets before picking. */
function shopSetDrawerRows(slot, opts) {
  const options = opts || {};
  const defs = shopBuildSetDefs();
  const rows = [];
  if (options.includeNone !== false) {
    rows.push({
      value: '', label: options.noneLabel || '无',
      note: options.noneNote || '不设置阵营套装',
      effects: options.noneEffects || []
    });
  }
  for (const id of Object.keys(defs)) {
    const def = defs[id] || {};
    const allowed = Array.isArray(def.slots) ? def.slots : [];
    if (slot && allowed.length && !allowed.includes(slot)) continue;
    const tiers = shopBuildSetTierList(def);
    rows.push({
      value: id, label: def.n || id, note: id,
      effects: tiers.map(t => t + ' 件 · ' + shopBuildSetTierText(def, t))
    });
  }
  if (options.current && !rows.some(row => row.value === options.current)) {
    const def = defs[options.current];
    if (def) {
      const tiers = shopBuildSetTierList(def);
      rows.push({
        value: options.current, label: (def.n || options.current) + '（当前）',
        note: options.current + ' · 当前装备不匹配部位',
        effects: tiers.map(t => t + ' 件 · ' + shopBuildSetTierText(def, t))
      });
    }
  }
  return rows;
}
function shopBuildSetCounts(gearList) {
  const defs = shopBuildSetDefs();
  const counts = {};
  for (const gear of gearList || []) {
    if (!gear || !gear.set) continue;
    const def = defs[gear.set];
    if (!def) continue;
    const item = shopItem(gear.base);
    const slot = item ? item.slot : (gear.slot || '');
    const allowed = Array.isArray(def.slots) ? def.slots : [];
    if (allowed.length && !allowed.includes(slot)) continue;
    counts[gear.set] = (counts[gear.set] || 0) + 1;
  }
  return counts;
}
function shopBuildSetSummary(gearList) {
  const defs = shopBuildSetDefs();
  const counts = shopBuildSetCounts(gearList);
  const rows = [];
  for (const id of Object.keys(defs)) {
    const def = defs[id] || {};
    const count = counts[id] || 0;
    const tiers = shopBuildSetTierList(def);
    const active = tiers.filter(t => count >= t).map(t => ({tier: t, text: shopBuildSetTierText(def, t)}));
    const next = tiers.find(t => count < t) || 0;
    rows.push({
      id, name: def.n || id, count, tiers, active, next,
      nextGap: next ? next - count : 0,
      nextText: next ? shopBuildSetTierText(def, next) : '',
      maxTier: tiers.length ? tiers[tiers.length - 1] : 0,
      slots: Array.isArray(def.slots) ? def.slots : []
    });
  }
  return rows;
}
function shopBuildSetSummaryHtml(gearList, opts) {
  const options = opts || {};
  const rows = shopBuildSetSummary(gearList);
  const used = rows.filter(row => row.count > 0);
  const unused = rows.filter(row => row.count === 0);
  const compare = options.compareCounts || null;
  let html = '';
  if (!used.length) html += '<div class="hint">' + esc(options.emptyText || '当前没有阵营套装部件，2/3/4 件效果均未激活。') + '</div>';
  for (const row of used) {
    const previous = compare ? (compare[row.id] || 0) : null;
    const hit = row.active.length ? '已生效 ' + row.active.map(t => t.tier + ' 件档').join(' / ') : '未达 2 件档';
    html += '<div class="lineText" style="margin-top:6px"><span class="pill">' + esc(row.name) + '</span> <b>' + row.count + ' 件</b> · ' + esc(hit) +
      (previous !== null && previous !== row.count ? ' · 当前 ' + previous + ' 件 → 目标 ' + row.count + ' 件' : '') + '</div>';
    for (const tier of row.active) {
      html += '<div class="lineText"><span class="pill">' + tier.tier + ' 件</span> ' + esc(tier.text || '（该档暂无文本）') + '</div>';
    }
    html += row.next
      ? '<div class="hint">下一档 ' + row.next + ' 件（差 ' + row.nextGap + ' 件）：' + esc(row.nextText || '（该档暂无文本）') + '</div>'
      : '<div class="hint">已达最高档（' + row.maxTier + ' 件）。</div>';
  }
  if (unused.length) {
    html += '<div class="hint">未装备的套装：' + esc(unused.map(row => row.name + '（' + row.tiers.join('/') + ' 件）').join('、')) + '</div>';
  }
  return html;
}
function shopBuildSetTargetSpec() {
  const defs = shopBuildSetDefs();
  const id = shopBuildSetTarget;
  if (!id || !defs[id]) return null;
  const def = defs[id];
  const tiers = shopBuildSetTierList(def);
  let tier = Number(shopBuildSetTier);
  if (!tiers.includes(tier)) tier = tiers.includes(4) ? 4 : (tiers[tiers.length - 1] || 0);
  return {
    id, name: def.n || id, tier, tiers,
    slots: Array.isArray(def.slots) && def.slots.length ? def.slots.slice() : shopSlotIds()
  };
}
function shopBuildWingPlan() {
  /* Returns the planned wing plus any gear spec needed to install/edit it.
   * - no new base: keep the worn wing; if a target set is selected, the wing's
   *   `set` is changed in place, preserving its uid/base and enhance/spent
   *   (no extra wing generated);
   * - new base: append one new epic +0 / 0-socket wing with the target set.
   *   Only a newly created wing starts at +0 / spent 0. */
  const target = shopBuildSetTargetSpec();
  const base = shopBuildWingBase && (shopCatalog.wings || {})[shopBuildWingBase] ? shopBuildWingBase : '';
  if (base) {
    const newWing = {
      base, grade: 3, enhance: 0, spent: 0, look: '', lines: [], sockets: [], holes: 0, broken: 0,
      apex: '', crest10: '', set: target ? target.id : '', custom: ''
    };
    return {newWing, setWing: null, wing: newWing, wingUid: 0, wingNew: true};
  }
  const current = shopBuildWingGear();
  if (target && current) {
    if ((current.set || '') !== target.id) {
      const setWing = {
        uid: current.uid, base: current.base, grade: current.grade,
        enhance: Math.max(0, Math.round(shopNum(current.enhance, 0))),
        spent: Math.max(0, Math.round(shopNum(current.spent, 0))), look: '',
        lines: [], sockets: [], holes: 0, broken: 0, apex: '', crest10: '',
        set: target.id, custom: current.custom || ''
      };
      return {newWing: null, setWing, wing: Object.assign({}, current, {set: target.id}), wingUid: current.uid, wingNew: false};
    }
    return {newWing: null, setWing: null, wing: current, wingUid: current.uid, wingNew: false};
  }
  return {newWing: null, setWing: null, wing: current, wingUid: shopBuildWingUid(), wingNew: false};
}
function shopBuildPlanGearAll(plan) {
  const raw = (plan && plan.spec && Array.isArray(plan.spec.gear)) ? plan.spec.gear : [];
  // A generated wing lives in spec.gear too; keep exactly one copy by
  // dropping wing entries from the main list and using plan.wing below.
  const list = raw.filter(g => (shopItem(g.base) || {}).slot !== 'wings');
  if (plan && plan.wing) list.push(plan.wing);
  return list;
}
function shopBuildWingLabel(wing, wingUid) {
  if (wing) {
    return (wing.uid ? '#' + wing.uid + ' ' : '新建 ') + shopGearTitle(wing) + ' · ' + shopGradeName(wing.grade) + ' · +' + wing.enhance +
      (wing.set ? ' · 套装 ' + shopBuildSetName(wing.set) : '');
  }
  if (wingUid) return '#' + wingUid + '（存档中找不到这件尾翼；写入保留原值）';
  return '未装备（写入不改动尾翼槽）';
}

function shopBuildCurrentSpec() {
  const gears = shopLoadoutGearList();
  const slots = shopSlotIds();
  if (gears.length !== slots.length) {
    shopSetNotice('当前高塔配装不完整（需要' + slots.map(shopSlotName).join('、') + '各一件）。');
    return null;
  }
  const weapon = shopCurrentGear('weapon');
  const grade = shopMaxGrade();
  const buildGear = gears.map(g => {
    // Default target stays +30.  A legendary regular item already above +30
    // keeps its level (e.g. ransom_crown +31); artifacts intentionally keep
    // the old +30 practical one-click target despite their +999 cap.
    const cap = shopEnhanceCapFor(grade, g.base);
    let enhance = Math.min(cap, 30);
    if (!shopIsArtifactBase(g.base) && shopIsUncappedBase(g.base)) {
      enhance = Math.max(enhance, Math.min(cap, Number(g.enhance) || 0));
    }
    // Per-piece socket count: artifact weapons keep all 5 sockets, plain
    // gear 3, wings 0.  Existing runes fill the sockets in order; missing
    // sockets become 0 (empty) so holes still match the base's maximum.
    const socketMax = shopBuildGearSocketMax(g);
    return {
      sourceUid: g.uid,
      base: g.base, look: g.look || '', grade, enhance,
      lines: shopStrongLines(g),
      sockets: Array.from({length: socketMax}, (_, i) => (g.sockets || [])[i] || 0),
      apex: g.apex ? g.apex.id : '', crest10: g.crest10 || '', forging: g.forging || 0,
      set: g.set || '', custom: g.custom || ''
    };
  });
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
  const total = shopBuildSlotLayout().runeCount;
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
  const branch = shopRuneBranchTag(key);
  if (branch) {
    const branchCrest = shopBranchCrestId(branch);
    lines.push('符文分支：' + shopBranchName(branch) +
      (branchCrest ? '（计入' + shopCrestName(branchCrest) + ' 4/6 件分支）' : ''));
  }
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
function shopBuildCrestTipText(id, branchInfo) {
  const entry = (data[4] || []).find(c => c.k === id);
  const lines = (entry && entry.tiers || []).map(t => t.tier + '件：' + (t.branches ? t.branches.map(b => b.n + ' ' + b.t).join(' / ') : (t.text || '')));
  const info = branchInfo === undefined ? shopCurrentBranchInfo() : branchInfo;
  const current = info && info.crests && info.crests[id];
  if (current) {
    lines.unshift('当前生效分支：' + shopBranchName(current.active) +
      '（分支符文计数：' + Object.entries(current.counts).map(([tag, n]) => shopBranchName(tag) + ' ' + n).join(' / ') + '）');
  }
  return lines.join('\n');
}
function shopBuildCrestTip(id, branchInfo) {
  const entry = (data[4] || []).find(c => c.k === id);
  return {
    title: (entry && entry.n) || shopCrestName(id) || id,
    body: shopBuildCrestTipText(id, branchInfo) || (entry && entry.d) || ''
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
  shopBuildBasePickerCrest = '';
  shopBuildBasePickerSort = 'name';
  shopBuildBaseRunePickerWatchStop();
}
function shopBuildEnsureBaseOverrides() {
  if (!shopCatalog || !shopCatalog.runes) return;
  const slots = shopSlotIds();
  for (const mark of Object.keys(shopBuildBaseOverrides)) {
    const split = mark.lastIndexOf(':');
    const slot = split >= 0 ? mark.slice(0, split) : '';
    const freeIndex = Number(split >= 0 ? mark.slice(split + 1) : '');
    const room = Math.max(0, shopBuildSlotSocketMax(slot) - shopBuildRuneReqFor(slot).length);
    const key = shopBuildBaseOverrides[mark];
    if (!slots.includes(slot) || !Number.isInteger(freeIndex) || freeIndex < 0 || freeIndex >= room || !shopCatalog.runes[key]) {
      delete shopBuildBaseOverrides[mark];
    }
  }
  if (shopBuildBasePicker) {
    const room = Math.max(0, shopBuildSlotSocketMax(shopBuildBasePicker.slot) - shopBuildRuneReqFor(shopBuildBasePicker.slot).length);
    if (!slots.includes(shopBuildBasePicker.slot) || shopBuildBasePicker.freeIndex < 0 || shopBuildBasePicker.freeIndex >= room) {
      shopBuildBasePicker = null;
      shopBuildBasePickerFilter = '';
      shopBuildBasePickerGroup = '';
      shopBuildBasePickerCrest = '';
      shopBuildBasePickerSort = 'name';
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
  if (!shopBuildRuneReq || typeof shopBuildRuneReq !== 'object') shopBuildRuneReq = {};
  for (const slot of slots) {
    const list = shopBuildRuneReq[slot];
    if (!Array.isArray(list)) { delete shopBuildRuneReq[slot]; continue; }
    const max = shopBuildSlotSocketMax(slot);
    const next = list.filter(key => shopCatalog && shopCatalog.runes && shopCatalog.runes[key]).slice(0, max);
    if (next.length) shopBuildRuneReq[slot] = next;
    else delete shopBuildRuneReq[slot];
  }
  for (const slot of Object.keys(shopBuildRuneReq)) if (!slots.includes(slot)) delete shopBuildRuneReq[slot];
  if (shopBuildRunePickerSlot && !slots.includes(shopBuildRunePickerSlot)) {
    shopBuildRunePickerSlot = '';
    shopBuildRunePickerFilter = '';
    shopBuildRunePickerGroup = '';
    shopBuildRunePickerCrest = '';
    shopBuildRunePickerSort = 'name';
  }
}
function shopBuildTargetBaseKeys(req) {
  const layout = shopBuildSlotLayout();
  const total = layout.runeCount;
  const current = shopCurrentRuneBaseKeys();
  shopBuildEnsureBaseOverrides();
  const required = {};
  const requiredCounts = {};
  let requiredTotal = 0;
  const initialKeys = [];
  for (const row of layout.rows) {
    const slot = row.slot;
    const list = shopBuildRuneReqFor(slot).slice(0, row.socketMax);
    required[slot] = list;
    requiredTotal += list.length;
    for (const key of list) {
      initialKeys.push(key);
      for (const id of shopBaseRuneCrests(key)) requiredCounts[id] = (requiredCounts[id] || 0) + 1;
    }
  }
  const initialCounts = Object.assign({}, requiredCounts);
  // The planned wing's two associated crests are fixed parts of the final
  // build, so the base-rune recommender must see them as already present
  // (otherwise it overfills wing crests and underestimates target progress).
  const plannedWing = shopBuildWingPlan().wing;
  for (const id of shopGearInnateCrests(plannedWing)) initialCounts[id] = (initialCounts[id] || 0) + 1;
  const overrides = {};
  let overrideCount = 0;
  for (const row of layout.rows) {
    const slot = row.slot;
    const room = Math.max(0, row.socketMax - (required[slot] || []).length);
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
  for (let gi = 0; gi < layout.rows.length; gi++) {
    const row = layout.rows[gi];
    const slot = row.slot;
    const socketMax = row.socketMax;
    const reqList = required[slot] || [];
    const room = socketMax - reqList.length;
    const gearCurrent = current.slice(row.offset, row.offset + socketMax);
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
      const key = current[row.offset + gearKeys.length];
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
  const branchName = shopRuneBranchName(rune);
  if (branchName) extra.push('分支 ' + branchName);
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
  const layout = shopBuildSlotLayout();
  const gearCount = shopSlotIds().length;
  const runeCount = layout.runeCount;
  const baseKeys = shopBuildTargetBaseKeys(req);
  if (baseKeys.length < runeCount) { shopSetNotice('当前配装符文不足 ' + runeCount + ' 个孔位，无法生成完整配装。'); return null; }
  const wingPlan = shopBuildWingPlan();
  const baseCounts = {};
  for (const key of baseKeys) for (const id of shopBaseRuneCrests(key)) baseCounts[id] = (baseCounts[id] || 0) + 1;
  for (const id of shopGearInnateCrests(wingPlan.wing)) baseCounts[id] = (baseCounts[id] || 0) + 1;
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
  const gear = base.buildGear.map((g, i) => {
    let apex = g.apex || '';
    const useCrest = crest10[i] || '';
    const row = layout.rows[i] || {offset: i * shopBuildGearSocketMax(g), socketMax: shopBuildGearSocketMax(g)};
    const socketMax = row.socketMax;
    // 1.2.0 keeps crest10 only when an apex is also present.  The old
    // allocator could assign a crest10 to a gear without apex; pick a valid
    // apex for that base so the generated build is loadable.
    if (useCrest && !apex) {
      const item = shopItem(g.base);
      const weaponItem = item && item.slot === 'weapon' ? item : null;
      for (const [id, info] of Object.entries(shopCatalog.apex || {})) {
        if (shopApexAllowedForCreate(info, {slot: item ? item.slot : '', base: g.base, enhance: g.enhance}, weaponItem)) {
          apex = id;
          break;
        }
      }
    }
    return Object.assign({}, g, {
      apex,
      crest10: useCrest,
      // A crest10 is valid at +10 and above; keep the normal +30 target
      // (raising to at least the unlock minimum if the base target is lower).
      enhance: useCrest ? Math.max(g.enhance, shopCrest10MinEnhance()) : g.enhance,
      sockets: Array.from({length: socketMax}, (_, j) => ({new: row.offset + j}))
    });
  });
  const setTarget = shopBuildSetTargetSpec();
  let setInfo = null;
  if (setTarget) {
    const eligible = [];
    gear.forEach((g, i) => {
      const slot = (shopItem(g.base) || {}).slot || '';
      if (slot !== 'weapon' && setTarget.slots.includes(slot)) eligible.push(i);
    });
    const wingCount = wingPlan.wing ? 1 : 0;
    const need = setTarget.tier - wingCount;
    if (need < 0 || need > eligible.length) {
      shopSetNotice('目标套装「' + setTarget.name + '」' + setTarget.tier + ' 件无法满足：' +
        (wingCount ? '尾翼计入 1 件，' : (wingPlan.wing ? '' : '当前没有尾翼，')) +
        '可改套装的头/甲/靴只有 ' + eligible.length + ' 件' +
        (!wingPlan.wing && setTarget.tier === 4 ? '；4 件需要尾翼，请在「尾翼」里选新建或先装备尾翼。' : '。'));
      return null;
    }
    const existing = eligible.filter(i => gear[i].set === setTarget.id);
    const rest = eligible.filter(i => !existing.includes(i));
    const chosen = existing.concat(rest).slice(0, need);
    for (const i of eligible) {
      if (chosen.includes(i)) gear[i].set = setTarget.id;
      else if (gear[i].set === setTarget.id) gear[i].set = '';
    }
    setInfo = {
      id: setTarget.id, name: setTarget.name, tier: setTarget.tier,
      wingCount, mainSlots: chosen.map(i => (shopItem(gear[i].base) || {}).slot || ''),
      wingNew: !!wingPlan.newWing, wingChanged: !!(wingPlan.newWing || wingPlan.setWing)
    };
  }
  const extraGear = [];
  if (wingPlan.newWing) extraGear.push(wingPlan.newWing);
  else if (wingPlan.setWing) extraGear.push(wingPlan.setWing);
  const allGear = gear.concat(extraGear);
  const spec = {baseSha256: shopSave.sha256, baseMtimeNs: shopSave.mtimeNs, savePath: shopSave.savePath, gear: allGear, runes, equip: true};
  const runeRequired = {};
  for (const slot of shopSlotIds()) {
    const list = shopBuildRuneReqFor(slot);
    if (list.length) runeRequired[slot] = list.slice();
  }
  return {spec, combos, target: req, crest10, runes, newRunes: true, baseRecommended: !!shopBuildRecommendBases, runeRequired, crestStrategy: shopBuildCrestStrategy, spareExtra: allocation.utilitySlots, wing: wingPlan.wing, wingUid: wingPlan.wingUid, wingNew: wingPlan.wingNew, setInfo};
}
function shopBuildModeSpec() {
  if (shopBuildMode === 'combo') {
    return shopBuildTargetPlan();
  }
  const base = shopBuildCurrentSpec();
  if (!base) return null;
  const spec = {baseSha256: shopSave.sha256, baseMtimeNs: shopSave.mtimeNs, savePath: shopSave.savePath, gear: base.buildGear, equip: true};
  return {spec, combos: [], target: {}, crest10: base.buildGear.map(g => g.crest10), runes: base.gears.flatMap(g => shopGearSockets(g).filter(Boolean)), newRunes: false, baseRecommended: false, runeRequired: {}, wing: shopBuildWingGear(), wingUid: shopBuildWingUid()};
}
function shopBuildCounts(plan) {
  const counts = {};
  const add = id => { if (id) counts[id] = (counts[id] || 0) + 1; };
  // Both preserved and newly created wings contribute their base's two fixed
  // crests to the final build counts.
  for (const id of shopGearInnateCrests(plan.wing)) add(id);
  for (const id of plan.crest10) add(id);
  for (const rune of plan.runes) for (const id of shopRuneCrests(rune)) add(id);
  return counts;
}
function shopBuildPlanBranchInfo(plan) {
  const socketKeys = [], engravedKeys = [];
  for (const gear of (plan && plan.spec && plan.spec.gear) || []) {
    if (!gear) continue;
    for (const socket of gear.sockets || []) {
      let key = '';
      if (socket && typeof socket === 'object') {
        if (socket.new !== undefined) {
          const rune = (plan.runes || [])[Number(socket.new)];
          if (rune) key = String(rune.key || '');
        } else if (socket.key) key = String(socket.key);
      } else if (socket && typeof shopRuneByUid === 'function') {
        const rune = shopRuneByUid(Number(socket));
        if (rune) key = rune.key || '';
      }
      if (!key) continue;
      if (shopRuneIsEngraving(key)) engravedKeys.push(key);
      else socketKeys.push(key);
    }
    for (const entry of gear.engraved || []) {
      const key = typeof entry === 'string' ? entry : (entry && (entry.key || entry.k));
      if (key) engravedKeys.push(String(key));
    }
  }
  return shopBranchInfoFromKeys(socketKeys.concat(engravedKeys));
}
function shopBuildBranchLines(plan, counts) {
  const info = shopBuildPlanBranchInfo(plan);
  const lines = [];
  for (const crest of (shopCatalog.crestOrder || Object.keys((shopCatalog.crestBranches || {})))) {
    if ((counts[crest] || 0) < 4) continue;
    const branch = info.crests && info.crests[crest];
    if (!branch) continue;
    const countsText = Object.entries(branch.counts)
      .map(([tag, n]) => shopBranchName(tag) + ' ' + n).join(' / ');
    lines.push('- ' + shopCrestName(crest) + '：' + shopBranchName(branch.active) +
      (countsText ? '（分支符文计数：' + countsText + '）' : ''));
  }
  return lines;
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
  const mainGear = (plan.spec.gear || []).filter(g => (shopItem(g.base) || {}).slot !== 'wings');
  const runeCount = shopBuildSlotLayout().runeCount;
  const out = [];
  out.push('【ForgeGuide 一键流派】游戏版本 ' + shopCatalog.version);
  out.push('模式：' + (plan.newRunes ? '按目标筛选生成' : '升级当前配装'));
  if (plan.newRunes) {
    const lockedCount = Object.values(plan.runeRequired || {}).reduce((total, list) => total + (Array.isArray(list) ? list.length : 0), 0);
    const multiplierCount = plan.runes.filter(rune => {
      const base = shopRuneBase(rune);
      return base && base.type === 'multiplier';
    }).length;
    out.push('基础符文：' + (plan.baseRecommended ? '按目标智能推荐' : '沿用当前配装') + (lockedCount ? '；锁定 ' + lockedCount + ' 个必须符文' : '') + (manualBaseCount ? '；手动更换 ' + manualBaseCount + ' 枚' : '') + (multiplierCount ? '；含倍率符文 ' + multiplierCount + ' 枚' : ''));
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
    out.push('保留当前配装的底材、外观、apex 与 ' + runeCount + ' 枚符文（克隆）；尾翼保留当前及其强化等级（其关联纹章计入结果）。');
  }
  out.push('');
  out.push('装备（' + gearCount + ' 件，共 ' + runeCount + ' 个符文孔）：');
  mainGear.forEach((gear, index) => {
    const slot = shopItem(gear.base) ? shopItem(gear.base).slot : (shopSlotIds()[index] || '');
    out.push('【' + shopSlotName(slot) + '】' + shopGearTitle(gear) + ' · ' + shopGradeName(gear.grade) + ' · +' + gear.enhance);
    out.push('  纹章十：' + (gear.crest10 ? shopCrestName(gear.crest10) : '无') + '；Apex：' + (gear.apex ? shopApexText(gear.apex) : '无'));
    (gear.lines || []).forEach((line, i) => out.push('  词条 ' + (i + 1) + ' · ' + shopLineName(line) + '：' + shopLineText(line, gear)));
  });
  const wingMode = plan.wingNew ? '新建' : (plan.setInfo && plan.setInfo.wingChanged ? '套装调整' : '保留当前');
  out.push('尾翼（第 5 槽，' + wingMode + '）：' + shopBuildWingLabel(plan.wing, plan.wingUid));
  const plannedWingCrests = shopGearInnateCrests(plan.wing).map(shopCrestName);
  if (plannedWingCrests.length) out.push('  关联纹章：' + plannedWingCrests.join('、'));
  const wingRuleText = shopWingEnhanceRuleSummary();
  if (plan.wing) {
    out.push('  尾翼强化：+' + (Number(plan.wing.enhance) || 0) +
      (plan.wingNew ? '（新建尾翼从 +0 开始）' : '（沿用当前强化等级）') +
      (wingRuleText ? '；' + wingRuleText : ''));
  }
  if (plan.setInfo) {
    out.push('目标套装：' + plan.setInfo.name + ' ' + plan.setInfo.tier + ' 件（尾翼 ' + plan.setInfo.wingCount +
      ' 件 + ' + (plan.setInfo.mainSlots.map(shopSlotName).join('、') || '无') + '）');
  }
  out.push('说明：一键流派生成武器/头盔/护甲/靴子 4 件' + (plan.wingNew ? ' + 1 件新尾翼' : '') +
    '；equip=true 更新实际携带的部位' + (plan.wingNew ? '（含新尾翼）' : '（未新建尾翼时保留当前尾翼及其强化等级）') + '。');
  out.push('');
  out.push('套装件数（2/3/4 件；只读，不计算 DPS；来自 gearExtras.sets）：');
  const setRows = shopBuildSetSummary(shopBuildPlanGearAll(plan)).filter(row => row.count > 0);
  if (setRows.length) {
    for (const row of setRows) {
      const activeText = row.active.length
        ? row.active.map(t => t.tier + ' 件档（' + (t.text || '该档暂无文本') + '）').join('；')
        : '未达 2 件档';
      const nextText = row.next
        ? '；下一档 ' + row.next + ' 件（差 ' + row.nextGap + ' 件）：' + (row.nextText || '该档暂无文本')
        : '；已达最高档（' + row.maxTier + ' 件）';
      out.push('- ' + row.name + ' ' + row.count + ' 件：已生效 ' + activeText + nextText);
    }
  } else {
    out.push('- 无（当前没有任何阵营套装部件）');
  }
  out.push('');
  if (plan.newRunes) {
    out.push('推荐符文（' + plan.runes.length + ' 枚）：');
    plan.runes.forEach((rune, i) => {
      const at = shopBuildRuneSlotIndex(i);
      const slot = at ? at.slot : '';
      out.push('- ' + shopSlotName(slot) + '孔' + (at ? at.position + 1 : i + 1) + '：' + shopRuneSpecLabel(rune));
    });
  } else {
    out.push('克隆当前符文（' + plan.runes.length + ' 枚）：');
    for (const rune of plan.runes) out.push('- ' + shopRuneLabel(rune));
  }
  out.push('');
  out.push('结果纹章（含尾翼关联纹章）：' + (shopCountsText(finalCounts) || '无'));
  out.push('4/6 件生效分支（按全身符文分支计数：最高者生效；同票按佩戴顺序先遇到者；无分支符文时用默认分支）：');
  const branchLines = shopBuildBranchLines(plan, finalCounts);
  if (branchLines.length) out.push(...branchLines);
  else out.push('- 无（没有达到 4 件的分支纹章）');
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
  const warnings = (typeof shopBdGameWarningsForSpec === 'function') ? shopBdGameWarningsForSpec(plan.spec) : [];
  if (warnings.length) {
    out.push('');
    out.push('游戏适配提示（非阻断，请确认）：');
    for (const warning of warnings) out.push('- ' + warning);
  }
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
/* Shared filters for the one-click build rune pickers (must-rune picker and
 * the per-socket base-rune replacement picker).  All catalog runes (1265 in
 * 1.2.1, including the 548 multiplier runes) come from catalog.runes; category,
 * crest, search and sort are real filters.  There is deliberately no fake
 * grade filter: base runes have no quality field and the generated runes
 * are always legend (runeCrestMinGrade / legendRuneGrade). */
function shopBuildRuneCrestIds(rune) {
  const out = new Set();
  if (rune && rune.k) for (const id of shopBaseRuneCrests(rune.k)) out.add(id);
  for (const id of (rune && rune.crests) || []) if (shopCatalog && shopCatalog.crests && shopCatalog.crests[id]) out.add(id);
  return Array.from(out);
}
function shopBuildRuneGroups() {
  return Array.from(new Set(Object.values(shopCatalog.runes || {}).map(rune => rune.g).filter(Boolean)))
    .sort((a, b) => String(a).localeCompare(String(b), 'zh'));
}
function shopBuildRuneCrestIdList() {
  const used = new Set();
  for (const rune of Object.values(shopCatalog.runes || {})) for (const id of shopBuildRuneCrestIds(rune)) used.add(id);
  const order = ((shopCatalog && shopCatalog.crestOrder) || []).filter(id => used.has(id));
  for (const id of used) if (!order.includes(id)) order.push(id);
  return order;
}
function shopBuildRuneGroupOptionsHtml(selected) {
  return '<option value="">全部分类</option>' + shopBuildRuneGroups().map(group =>
    '<option value="' + shopAttr(group) + '"' + (group === selected ? ' selected' : '') + '>' + esc(group) + '</option>').join('');
}
function shopBuildRuneCrestOptionsHtml(selected) {
  return '<option value="">全部纹章</option>' + shopBuildRuneCrestIdList().map(id =>
    '<option value="' + shopAttr(id) + '"' + (id === selected ? ' selected' : '') + '>' + esc(shopCrestName(id)) + '</option>').join('');
}
function shopBuildRuneSortOptionsHtml(selected) {
  return [['name', '排序：名称'], ['group', '排序：分类'], ['crest', '排序：纹章数']].map(([value, label]) =>
    '<option value="' + value + '"' + (value === selected ? ' selected' : '') + '>' + label + '</option>').join('');
}
function shopBuildRuneFiltered(opts) {
  if (!shopCatalog || !shopCatalog.runes) return [];
  const options = opts || {};
  const group = options.group || '';
  const crest = options.crest || '';
  const needle = norm(options.query || '');
  const sort = options.sort || 'name';
  const index = shopRuneIndex();
  const entries = Object.values(shopCatalog.runes).filter(rune => {
    if (!rune) return false;
    if (group && rune.g !== group) return false;
    if (crest && !shopBuildRuneCrestIds(rune).includes(crest)) return false;
    if (!needle) return true;
    const guide = index[rune.k] || {};
    return norm([
      rune.n, rune.k, rune.g, rune.type, rune.role, rune.branch, rune.branchName || shopRuneBranchName(rune), rune.theme,
      (rune.a || []).join(' '), (rune.crests || []).map(shopCrestName).join(' '),
      (rune.needs || []).join(' '), (rune.provides || []).join(' '),
      guide.d, (guide.v || []).join(' ')
    ].join('|')).includes(needle);
  });
  const byName = (a, b) => String(a.n || a.k).localeCompare(String(b.n || b.k), 'zh');
  if (sort === 'group') entries.sort((a, b) => String(a.g || '').localeCompare(String(b.g || ''), 'zh') || byName(a, b));
  else if (sort === 'crest') entries.sort((a, b) => shopBuildRuneCrestIds(b).length - shopBuildRuneCrestIds(a).length || String(a.g || '').localeCompare(String(b.g || ''), 'zh') || byName(a, b));
  else entries.sort(byName);
  return entries;
}
function shopBuildRuneCountText() {
  const entries = shopBuildRuneFiltered({
    query: shopBuildRunePickerFilter, group: shopBuildRunePickerGroup,
    crest: shopBuildRunePickerCrest, sort: shopBuildRunePickerSort
  });
  const total = Object.keys((shopCatalog && shopCatalog.runes) || {}).length;
  const mult = entries.filter(rune => rune.g === '倍率符文').length;
  return '匹配 ' + entries.length + ' / ' + total + ' 枚' + (mult ? '（其中倍率符文 ' + mult + ' 枚）' : '');
}
function shopBuildRuneListHtml() {
  if (!shopCatalog.runes) return '';
  const slot = shopBuildRunePickerSlot;
  const req = shopBuildRuneReqFor(slot);
  const entries = shopBuildRuneFiltered({
    query: shopBuildRunePickerFilter, group: shopBuildRunePickerGroup,
    crest: shopBuildRunePickerCrest, sort: shopBuildRunePickerSort
  });
  if (!entries.length) return '<div class="hint">没有匹配的符文。</div>';
  const max = shopBuildSlotSocketMax(slot);
  return entries.map(rune => {
    const count = req.filter(key => key === rune.k).length;
    const full = req.length >= max;
    const info = shopBuildRuneTip(rune.k);
    const crestNames = shopBuildRuneCrestIds(rune).map(shopCrestName).join('、');
    const branchName = shopRuneBranchName(rune);
    return '<button type="button" class="buildRuneOption' + (count ? ' on' : '') + '"' + (full ? ' disabled' : '') +
      ' data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(info.body) + '"' +
      ' onclick="shopBuildAddRuneReq(\'' + shopAttr(slot) + '\',\'' + shopAttr(rune.k) + '\')">' +
      '<span class="buildRuneOptionInfo"><b>' + esc(rune.n || rune.k) + '</b><small>' + esc(rune.g || '') +
      (branchName ? ' · 分支 ' + esc(branchName) : '') +
      (crestNames ? ' · 纹章 ' + esc(crestNames) : '') + '</small></span>' +
      '<em>' + (count ? '已选 ×' + count : (full ? '已满' : '＋ 添加')) + '</em></button>';
  }).join('');
}
function shopBuildRunePickerRefresh() {
  const list = el('shopBuildRuneList');
  if (list) list.innerHTML = shopBuildRuneListHtml();
  const count = el('shopBuildRuneCount');
  if (count) count.textContent = shopBuildRuneCountText();
}
function shopBuildRunePickerSearch(value) {
  const next = String(value || '');
  if (next === shopBuildRunePickerFilter) return;
  shopBuildRunePickerFilter = next;
  shopBuildRunePickerRefresh();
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
  shopBuildRunePickerRefresh();
}
function shopBuildRunePickerCrestChange(value) {
  shopBuildRunePickerCrest = String(value || '');
  shopBuildRunePickerRefresh();
}
function shopBuildRunePickerSortChange(value) {
  shopBuildRunePickerSort = ['name', 'group', 'crest'].includes(value) ? value : 'name';
  shopBuildRunePickerRefresh();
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
  const groups = shopBuildRuneGroups();
  if (shopBuildRunePickerGroup && !groups.includes(shopBuildRunePickerGroup)) shopBuildRunePickerGroup = '';
  const crests = shopBuildRuneCrestIdList();
  if (shopBuildRunePickerCrest && !crests.includes(shopBuildRunePickerCrest)) shopBuildRunePickerCrest = '';
  if (!['name', 'group', 'crest'].includes(shopBuildRunePickerSort)) shopBuildRunePickerSort = 'name';
  const max = shopBuildSlotSocketMax(slot);
  return '<div class="buildRunePicker" id="shopBuildRunePicker">' +
    '<div class="buildRunePickerToolbar">' +
    '<input id="shopBuildRunePickerSearch" type="search" value="' + shopAttr(shopBuildRunePickerFilter || '') + '" oninput="shopBuildRunePickerSearchInput(event,this)" oncompositionend="shopBuildRunePickerCompositionEnd(this)" onfocus="shopBuildRunePickerWatch()" onblur="shopBuildRunePickerWatchStop()" placeholder="搜索符文：名称 / ID / 分类 / 纹章 / 效果">' +
    '<select id="shopBuildRunePickerSort" aria-label="排序" onchange="shopBuildRunePickerSortChange(this.value)">' + shopBuildRuneSortOptionsHtml(shopBuildRunePickerSort) + '</select>' +
    '</div>' +
    '<div class="bdRuneDrawerTools" style="padding:0 0 6px">' +
    '<select id="shopBuildRuneGroup" aria-label="符文分类" onchange="shopBuildRunePickerGroupChange(this.value)">' + shopBuildRuneGroupOptionsHtml(shopBuildRunePickerGroup) + '</select>' +
    '<button type="button" id="shopBuildRuneCrest" class="perfectRunePick" aria-label="纹章筛选" onclick="shopOptionDrawerOpen(\'buildRuneCrestFilter\')">' +
      esc(shopBuildRunePickerCrest ? shopCrestName(shopBuildRunePickerCrest) : '全部纹章') + '<span class="hint">筛选…</span></button>' +
    '</div>' +
    '<div class="hint" id="shopBuildRuneCount">' + esc(shopBuildRuneCountText()) + '</div>' +
    '<div class="hint" id="shopBuildRuneQualityNote">生成品质：<b>传说</b>（固定）——基础符文目录没有品质字段；纹章需稀有档以上、传说效果仅传说档，所以一键流派固定生成传说符文，不提供按品质筛选。</div>' +
    '<div class="hint">点击符文即可加入；重复点击叠加数量，最多 ' + max + ' 个（' + esc(shopSlotName(slot)) + '当前孔位上限）。</div>' +
    '<div class="buildRuneList" id="shopBuildRuneList">' + shopBuildRuneListHtml() + '</div>' +
    '</div>';
}
function shopBuildRuneReqHtml() {
  shopBuildEnsureRuneReq();
  const slots = shopSlotIds();
  const any = slots.some(slot => shopBuildRuneReqFor(slot).length);
  const lockTipTitle = '必须符文（锁定）';
  const lockTip = '为每件装备锁定基础符文，数量不超过该装备的孔位上限（普通 3、神器武器 5、尾翼 0）；同一符文可重复。\n' +
    '点击「选择符文」打开高塔符文库，可按分类、纹章、名称搜索与排序（含 ' +
    Object.values(shopCatalog.runes || {}).filter(rune => rune && rune.g === '倍率符文').length +
    ' 条倍率符文）；再次点击同一符文会叠加数量。\n' +
    '只锁定基础符文；额外纹章、纹章十和符文效果仍由目标规划器决定。关闭「按目标智能推荐基础符文」时，空余孔位沿用当前基础符文。';
  const clearRuneTip = '只清空各装备已锁定的必须符文，不会改变目标共鸣、纹章数目标或其他设置。';
  let html = '<div class="hint" style="margin-top:8px">每件装备必须带的基础符文（高塔符文库；可选；按该装备孔位上限，可重复）' +
    ' <button type="button" class="tipInfo" aria-label="必须符文说明" data-tip-title="' + shopAttr(lockTipTitle) + '" data-tip="' + shopAttr(lockTip) + '">?</button>' +
    (any ? ' <button type="button" data-tip-title="清空必须符文" data-tip="' + shopAttr(clearRuneTip) + '" onclick="shopBuildClearRuneReq()">清空必须符文</button>' : '') + '</div>' +
    '<div class="hint">只锁定基础符文；额外纹章、纹章十和符文效果仍由目标规划器决定。关闭智能推荐时，空余孔位沿用当前基础符文。</div>' +
    '<div class="buildRuneGearList">';
  for (const slot of slots) {
    const list = shopBuildRuneReqFor(slot);
    const open = shopBuildRunePickerSlot === slot;
    const max = shopBuildSlotSocketMax(slot);
    const gear = shopCurrentGear(slot);
    const title = shopSlotName(slot) + (gear ? ' · ' + shopGearTitle(gear) : '') + '（' + max + ' 孔）';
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
    shopBuildRunePickerCrest = '';
    shopBuildRunePickerSort = 'name';
  } else {
    shopBuildRunePickerSlot = slot;
    shopBuildRunePickerFilter = '';
    shopBuildRunePickerGroup = '';
    shopBuildRunePickerCrest = '';
    shopBuildRunePickerSort = 'name';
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
  if (list.length >= shopBuildSlotSocketMax(slot)) return;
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
  shopBuildRunePickerCrest = '';
  shopBuildRunePickerSort = 'name';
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
  if (position >= shopBuildSlotSocketMax(slot)) return -1;
  const layout = shopBuildSlotLayout();
  return layout.rows[slotIndex].offset + position;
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
  shopBuildBasePickerCrest = '';
  shopBuildBasePickerSort = 'name';
  shopBuildBaseRunePickerWatchStop();
}
function shopBuildSetBasePicker(slot, freeIndex) {
  if (!shopBuildPreview || !shopCatalog.runes || !shopSlotIds().includes(slot)) return;
  const room = Math.max(0, shopBuildSlotSocketMax(slot) - shopBuildRuneReqFor(slot).length);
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
  shopBuildBaseRunePickerRefresh();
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
  shopBuildBaseRunePickerRefresh();
}
function shopBuildBaseRunePickerCrestChange(value) {
  shopBuildBasePickerCrest = String(value || '');
  shopBuildBaseRunePickerRefresh();
}
function shopBuildBaseRunePickerSortChange(value) {
  shopBuildBasePickerSort = ['name', 'group', 'crest'].includes(value) ? value : 'name';
  shopBuildBaseRunePickerRefresh();
}
function shopBuildBaseRuneCountText() {
  const entries = shopBuildRuneFiltered({
    query: shopBuildBasePickerFilter, group: shopBuildBasePickerGroup,
    crest: shopBuildBasePickerCrest, sort: shopBuildBasePickerSort
  });
  const total = Object.keys((shopCatalog && shopCatalog.runes) || {}).length;
  const mult = entries.filter(rune => rune.g === '倍率符文').length;
  return '匹配 ' + entries.length + ' / ' + total + ' 枚' + (mult ? '（其中倍率符文 ' + mult + ' 枚）' : '');
}
function shopBuildBaseRunePickerRefresh() {
  const list = el('shopBuildBaseRuneList');
  if (list) list.innerHTML = shopBuildBaseRuneListHtml();
  const count = el('shopBuildBaseRuneCount');
  if (count) count.textContent = shopBuildBaseRuneCountText();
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
  const entries = shopBuildRuneFiltered({
    query: shopBuildBasePickerFilter, group: shopBuildBasePickerGroup,
    crest: shopBuildBasePickerCrest, sort: shopBuildBasePickerSort
  });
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
    const branchName = shopRuneBranchName(rune);
    return '<button type="button" class="buildRuneOption' + (current ? ' on' : '') + (used ? ' used' : '') + '"' +
      ' data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(body) + '"' +
      ' onclick="shopBuildChooseBaseOverride(\'' + shopAttr(slot) + '\',' + freeIndex + ',\'' + shopAttr(rune.k) + '\')">' +
      '<span class="buildRuneOptionInfo"><b>' + esc(rune.n || rune.k) + '</b><small>' + esc(rune.g || '') +
      (branchName ? ' · 分支 ' + esc(branchName) : '') +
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
  const groups = shopBuildRuneGroups();
  if (shopBuildBasePickerGroup && !groups.includes(shopBuildBasePickerGroup)) shopBuildBasePickerGroup = '';
  const crests = shopBuildRuneCrestIdList();
  if (shopBuildBasePickerCrest && !crests.includes(shopBuildBasePickerCrest)) shopBuildBasePickerCrest = '';
  if (!['name', 'group', 'crest'].includes(shopBuildBasePickerSort)) shopBuildBasePickerSort = 'name';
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
    '<input id="shopBuildBaseRuneSearch" type="search" value="' + shopAttr(shopBuildBasePickerFilter || '') + '" oninput="shopBuildBaseRunePickerSearchInput(event,this)" oncompositionend="shopBuildBaseRunePickerCompositionEnd(this)" onfocus="shopBuildBaseRunePickerWatch()" onblur="shopBuildBaseRunePickerWatchStop()" placeholder="搜索符文：名称 / ID / 分类 / 纹章 / 效果">' +
    '<select id="shopBuildBaseRuneSort" aria-label="排序" onchange="shopBuildBaseRunePickerSortChange(this.value)">' + shopBuildRuneSortOptionsHtml(shopBuildBasePickerSort) + '</select>' +
    '</div>' +
    '<div class="bdRuneDrawerTools" style="padding:0 0 6px">' +
    '<select id="shopBuildBaseRuneGroup" aria-label="符文分类" onchange="shopBuildBaseRunePickerGroupChange(this.value)">' + shopBuildRuneGroupOptionsHtml(shopBuildBasePickerGroup) + '</select>' +
    '<button type="button" id="shopBuildBaseRuneCrest" class="perfectRunePick" aria-label="纹章筛选" onclick="shopOptionDrawerOpen(\'buildBaseRuneCrestFilter\')">' +
      esc(shopBuildBasePickerCrest ? shopCrestName(shopBuildBasePickerCrest) : '全部纹章') + '<span class="hint">筛选…</span></button>' +
    '</div>' +
    '<div class="hint" id="shopBuildBaseRuneCount">' + esc(shopBuildBaseRuneCountText()) + '</div>' +
    '<div class="hint" id="shopBuildBaseRuneQualityNote">生成品质：<b>传说</b>（固定）——基础符文目录没有品质字段，不提供按品质筛选。</div>' +
    '<div class="buildRuneList" id="shopBuildBaseRuneList">' + shopBuildBaseRuneListHtml() + '</div>' +
    '</div>';
}
function shopBuildApplyBaseOverride(slot, freeIndex, key) {
  if (!shopBuildPreview || shopBuildMode !== 'combo' || !shopCatalog.runes || !shopSlotIds().includes(slot)) return false;
  const room = Math.max(0, shopBuildSlotSocketMax(slot) - shopBuildRuneReqFor(slot).length);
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
  shopBuildSetTarget = '';
  shopBuildSetTier = 0;
  shopBuildWingBase = '';
  shopBuildPreview = null;
  shopBuildInitialized = true;
  shopRender();
}
function shopBuildSetSetTarget(value) {
  if (value && !shopBuildSetDefs()[value]) return;
  shopBuildSetTarget = value || '';
  shopBuildSetTier = shopBuildSetTarget ? 4 : 0;
  shopBuildPreview = null;
  shopRender();
}
function shopBuildSetSetTier(value) {
  shopBuildSetTier = Number(value) || 0;
  shopBuildPreview = null;
  shopRender();
}
function shopBuildSetWingBase(value) {
  shopBuildWingBase = value && (shopCatalog.wings || {})[value] ? value : '';
  shopBuildPreview = null;
  shopRender();
}
function shopBuildSetTargetCardHtml() {
  const setDefs = shopBuildSetDefs();
  const ids = Object.keys(setDefs);
  if (!ids.length) return '';
  const target = shopBuildSetTargetSpec();
  const tiers = target ? target.tiers : [2, 3, 4];
  const current = shopBuildWingGear();
  const wingDefs = shopCatalog.wings || {};
  const currentWingText = current
    ? '保留当前尾翼（' + shopGearTitle(current) + (current.set ? ' / ' + shopBuildSetName(current.set) : ' / 无套装') + '）'
    : '保留当前尾翼（未装备）';
  let html = '<div class="shopCard" id="shopBuildSetTargetCard"><div class="hint">目标套装（可选，自动按件数分配 set）' +
    ' <button type="button" class="tipInfo" aria-label="目标套装说明" data-tip-title="目标套装自动分配" data-tip="' +
    shopAttr('选择套装与件数后，规划器会把当前尾翼也设为该套装（保留强化等级与底材，只改 set），再从头/甲/靴里把需要的件数改成该套；未选中的部位保留原套装，若原本同套会清掉，避免超过目标件数。\n4 件必须有一件该套尾翼；没有尾翼时最高 3 件。\n如果下面「尾翼」选择新建，则生成一件该套装的史诗 +0 / 0 孔新尾翼并替换第 5 槽。\n不选套装时保持当前各件的 set 不变。') + '">?</button></div>' +
    '<div class="formRow"><label>目标套装</label><div class="shopBaseField"><button type="button" class="perfectRunePick" onclick="shopOptionDrawerOpen(\'buildSetTarget\')">' +
    esc(target ? target.name : '不指定（保留当前套装）') + '<span class="hint">' + esc(target ? shopBuildSetTarget : '保留当前 set') + ' · 查看套装效果…</span></button></div></div>' +
    '<div class="formRow"><label>目标件数</label><select onchange="shopBuildSetSetTier(this.value)"' + (target ? '' : ' disabled') + '>' +
    tiers.map(t => '<option value="' + t + '"' + (Number(shopBuildSetTier) === t ? ' selected' : '') + '>' + t + ' 件</option>').join('') + '</select></div>' +
    '<div class="formRow"><label>尾翼</label><div class="shopBaseField"><button type="button" id="shopBuildWingBtn" class="perfectRunePick" onclick="shopBaseDrawerOpen(\'buildWing\')">' +
      esc(shopBuildWingBase && wingDefs[shopBuildWingBase] ? '新建：' + (wingDefs[shopBuildWingBase].n || shopBuildWingBase) : currentWingText) +
      '<span class="hint">' + (shopBuildWingBase ? '新建尾翼' : '保留当前') + ' · 从抽屉选择…</span></button></div></div>';
  if (shopBuildWingBase && wingDefs[shopBuildWingBase]) {
    html += '<div class="hint">新建尾翼：' + esc(wingDefs[shopBuildWingBase].n || shopBuildWingBase) + ' · 史诗 +0 · 0 孔 · 无词条' + (target ? ' · 套装 ' + esc(target.name) : ' · 无套装') + '；旧尾翼仍保留在仓库。</div>';
  } else if (target) {
    const hasWing = !!current;
    const maxMain = target.slots.filter(slot => slot !== 'weapon' && slot !== 'wings').length;
    if (target.tier > (hasWing ? 1 : 0) + maxMain) {
      html += '<div class="hint">⚠ 当前' + (hasWing ? '尾翼可计入 1 件' : '没有尾翼') + '，最高只能凑 ' + ((hasWing ? 1 : 0) + maxMain) + ' 件；可在上面「尾翼」选择新建该套尾翼，或把目标件数改低。</div>';
    } else {
      html += '<div class="hint">将自动分配：尾翼 → ' + esc(target.name) + (hasWing ? '（' + (current.set === target.id ? '已是该套' : '保留强化，只改 set') + '）' : '（未装备，不计）') +
        '；头/甲/靴中 ' + Math.max(0, target.tier - (hasWing ? 1 : 0)) + ' 件 → ' + esc(target.name) + '。未选中的部位保留原套装。</div>';
    }
  } else {
    html += '<div class="hint">不指定目标套装时保持当前装备的 set 不变；选「新建尾翼」时新尾翼的 set 为空。</div>';
  }
  if (target) {
    const def = setDefs[target.id] || {};
    const effects = shopBuildSetTierList(def).map(t => t + ' 件 · ' + shopBuildSetTierText(def, t));
    if (effects.length) html += '<div class="hint">「' + esc(target.name) + '」套装效果：' + esc(effects.join('；')) + '</div>';
  }
  return html + '</div>';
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
  const runeCount = shopBuildSlotLayout().runeCount;
  const wingGear = shopBuildWingGear();
  const wingUid = shopBuildWingUid();
  const currentSetCounts = shopBuildSetCounts(shopBuildCurrentGearAll());
  const effectLabel = (shopCatalog.spire.runeEffects || {})[shopDefaultRuneEffect()] || shopDefaultRuneEffect();
  const crestCapTip = '每个纹章最多按 6 件结算羁绊；超过 6 件的部分没有额外收益。\n目标满足后，规划器会把剩余的纹章十/额外纹章槽分配到其他纹章，尽量避免溢出；如果必须符文或沿用的基础符文本身就超出上限，预览会提示原因和可选思路。';
  const manualBaseCount = Object.keys(shopBuildBaseOverrides).length;
  const selectedCombos = shopBuildSelectedCombos();
  const comboReq = shopBuildComboReqMerged();
  const targetReq = shopBuildTargetReq();
  const targetText = Object.keys(targetReq).length ? shopCountsText(targetReq) : '尚未选择';
  let html = '<div class="shopCard"><div class="hint">一键流派 · 当前高塔配装（4 件主装备 + 尾翼第 5 槽；尾翼可选保留 / 新建）</div>' +
    (gears.length ? gears.map(g => {
      const badge = shopBaseSpecialBadgeText(shopItem(g.base));
      return '<div class="lineText"><span class="pill">' + esc(shopSlotName(shopGearSlot(g))) + '</span> ' + esc(shopGearTitle(g)) +
        (badge ? ' · ' + esc(badge) : '') + ' #' + g.uid + ' · ' + esc(shopGradeName(g.grade)) + ' · +' + esc(g.enhance) + '</div>' + shopGearEffectLine(g);
    }).join('') : '<p class="hint">当前没有完整配装。</p>') +
    (wingGear
      ? '<div class="lineText" data-tip-title="尾翼（第 5 槽）" data-tip="' + shopAttr('尾翼是独立部位：固定史诗品质、0 个符文孔，可强化 +0..+20（强化不产生随机词条），不能镶嵌符文，也不能设 Apex / 纹章十；它的 2 个关联纹章会计入当前与结果纹章 / 共鸣，只是不占用纹章十和额外纹章的可分配槽位。\n默认保留当前尾翼（含强化等级）；在下方「目标套装 / 尾翼」可以选择新建一件史诗 +0 尾翼并替换第 5 槽，或让当前尾翼的套装随目标套装调整（也会保留强化等级）。') + '"><span class="pill">尾翼</span> ' + esc(shopGearTitle(wingGear)) + ' #' + wingGear.uid + ' · ' + esc(shopGradeName(wingGear.grade)) + ' · +' + esc(wingGear.enhance) + (wingGear.set && shopBuildSetDefs()[wingGear.set] ? ' · 套装 ' + esc(shopBuildSetName(wingGear.set)) : '') + ' <span class="hint">（第 5 槽 · 当前）</span></div>' + shopGearEffectLine(wingGear)
      : (wingUid
        ? '<div class="lineText"><span class="pill">尾翼</span> <span class="hint">#' + wingUid + '（存档中找不到这件尾翼；写入保留原值）</span></div>'
        : '<div class="lineText"><span class="pill">尾翼</span> <span class="hint">未装备（第 5 槽；可在下方「尾翼」新建）</span></div>')) +
    '</div>' + shopActiveCombosBox(counts) +
    '<div class="shopCard" id="shopBuildSetSummary"><div class="hint">阵营套装（当前整套含尾翼；2/3/4 件；只读，不计算 DPS；来自 gearExtras.sets）</div>' + shopBuildSetSummaryHtml(shopBuildCurrentGearAll()) + '</div>' +
    '<div class="shopCard"><div class="hint">模式</div>' +
    '<div class="formRow"><label>生成方式</label><select onchange="shopBuildMode=this.value;shopBuildPreview=null;shopRender()">' +
    '<option value="combo"' + (shopBuildMode === 'combo' ? ' selected' : '') + '>按目标筛选生成（多选共鸣/纹章目标，推荐符文）</option>' +
    '<option value="upgrade"' + (shopBuildMode === 'upgrade' ? ' selected' : '') + '>升级当前配装（保留当前符文与纹章）</option></select></div>';
  if (shopBuildMode === 'upgrade') {
    html += '<div class="hint">沿用当前 ' + gearCount + ' 件主装备的底材、外观、apex 与当前 ' + runeCount + ' 枚符文（按实际孔位：神器武器 ' + shopRuleNumber('artifactSocketMax', 5) + ' 孔、普通装备 ' + shopRuleNumber('plainSocketMax', 3) + ' 孔），把品质拉到 ' + shopMaxGrade() + '、强化 +' + shopMaxEnhance() + '、词条 roll 拉到 ' + shopRollMax() + '，并设为当前装备。必须符文只对「按目标筛选生成」生效，本模式保留当前符文。尾翼（第 5 槽）保持当前不变（含强化等级）并由 equip=true 保留；它的 2 个关联纹章会计入纹章与共鸣结果。</div>' +
      '<div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopBuildPreviewBuild()">生成预览</button></div></div>';
  } else {
    html += '<div class="hint">先选目标，再生成。可多选共鸣，也可直接设定任意纹章的 2/4/6 件羁绊；下方还能按装备锁定必须带的基础符文。基础符文（可选按目标推荐）、额外纹章和纹章十会一起补齐目标，装备词条沿用当前配装并拉满 roll。目标容量按实际孔位计算（神器武器 ' + shopRuleNumber('artifactSocketMax', 5) + ' 孔、普通装备 ' + shopRuleNumber('plainSocketMax', 3) + ' 孔），尾翼默认保留当前，其自带的 2 个关联纹章会计入当前与结果计数；可在下方「目标套装 / 尾翼」新建或调整。下方「马上要凑齐」会列出当前配装差 1-2 件的共鸣/羁绊，点击即可加入并生成预览。</div></div>';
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
      '<div class="hint"><label><input type="checkbox" ' + (shopBuildRecommendBases ? 'checked' : '') + ' onchange="shopBuildToggleRecommendBases(this.checked)"> 按目标智能推荐基础符文（只影响未锁定的孔位；尽量不重复，可在预览中逐枚更换；满足目标后优先纳入倍率符文；关闭则沿用当前基础符文）</label>' +
      (manualBaseCount ? ' <span>已手动更换 ' + manualBaseCount + ' 枚基础符文</span> <button type="button" class="buildRuneChoiceBtn" data-tip-title="恢复自动基础符文" data-tip="' + shopAttr('清除所有手动更换的基础符文，恢复自动推荐或当前配装，并按当前目标重新规划。') + '" onclick="shopBuildClearBaseOverrides()">恢复自动</button>' : '') + '</div>' +
      '<div class="hint" style="margin-top:8px">目标纹章数/羁绊（2/4/6 件；所选共鸣会抬高对应要求，下拉可继续提高）</div>' + crestHtml +
      '<div class="hint">当前目标：' + esc(targetText) + '；符文效果：' + esc(effectLabel) + '。尾翼提供其关联纹章，基础符文提供本体纹章，' + gearCount + ' 个纹章十 + ' + runeCount + ' 个额外纹章补齐缺口。每个纹章最多按 6 件上限计算，规划会尽量避免溢出。 <button type="button" class="tipInfo" aria-label="纹章上限说明" data-tip-title="纹章上限保护" data-tip="' + shopAttr(crestCapTip) + '">?</button></div>' +
      '<div class="shopActions"><button ' + (shopWriteBlocked() ? 'disabled' : '') + ' onclick="shopBuildPreviewBuild()">按目标生成预览</button> <button data-tip-title="清空目标" data-tip="' + shopAttr('清空目标共鸣和纹章数目标，不影响已指定的必须符文') + '" onclick="shopBuildClearTargets()">清空目标</button></div>' +
      '</div>';
    html += shopBuildSetTargetCardHtml();
    const suggestions = shopBuildSuggestions(counts);
    const suggestionsTip = '根据当前配装（含尾翼关联纹章），列出差 1–2 件就能激活的共鸣或纹章数羁绊。\n点击右侧按钮会把对应目标加入并立即生成预览；悬停每一行可查看完整效果和当前缺口。';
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
        const curInfo = shopCurrentBranchInfo();
        const binfo = curInfo && curInfo.crests && curInfo.crests[s.id];
        const branchHint = s.next >= 4 && binfo ? ' · 按当前符文计数凑齐后走「' + shopBranchName(binfo.active) + '」分支' : '';
        const tip = '当前 ' + s.current + ' 件 → 下一档 ' + s.next + ' 件（差 ' + s.gap + '）。' + branchHint + '\n' + (info.body || '') + '\n点击右侧按钮会补齐这一档并生成预览。';
        return '<div class="lineText" data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(tip) + '"><span class="pill">' + esc(shopCrestName(s.id).replace('纹章', '')) + '</span> ' + s.current + ' → ' + s.next + ' 件（差 ' + s.gap + '）' + esc(branchHint) + ' <button onclick="shopBuildAutoBond(\'' + shopAttr(s.id) + '\',' + s.next + ')">补到 ' + s.next + ' 件并预览</button></div>';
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
    const gameWarnings = (typeof shopBdGameWarningsForSpec === 'function') ? shopBdGameWarningsForSpec(plan.spec) : [];
    if (gameWarnings.length && typeof shopBdWarningsHtml === 'function') previewHtml += shopBdWarningsHtml(gameWarnings);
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
      const runeHeadingTip = '每枚推荐符文都可以悬停查看基础符文的类型、本体纹章和完整等级效果。\n非必须符文可以点「更换」选择替代；选择后目标和纹章分配会重新计算。\n智能推荐会尽量避开同名基础符文，并优先满足目标和 6 件上限；目标满足后最多优先纳入 2 枚与当前武器适配的倍率符文（不模拟具体倍率收益，仅作搭配建议），具体强度/联动可对照悬停效果自行更换。';
      previewHtml += '<div class="hint">推荐符文（' + runeCount + ' 枚） <button type="button" class="tipInfo" aria-label="推荐符文说明" data-tip-title="推荐符文" data-tip="' + shopAttr(runeHeadingTip) + '">?</button></div>';
      previewHtml += plan.runes.map((r, i) => {
        const at = shopBuildRuneSlotIndex(i);
        const slot = at ? at.slot : '';
        const positionIndex = at ? at.position : i;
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
          row += ' <button type="button" class="buildRuneChoiceBtn" data-tip-title="' + shopAttr(pickerOpen ? '收起基础符文选择器' : '更换基础符文') + '" data-tip="' + shopAttr(pickerOpen ? '收起当前基础符文选择器，保留已经改好的选择。' : '打开基础符文选择器，可按分类、纹章、名称搜索与排序，并逐个悬停查看效果。选择后预览会重新规划。') + '" onclick="shopBuildSetBasePicker(\'' + shopAttr(slot) + '\',' + freeIndex + ')">' + (pickerOpen ? '收起' : '更换') + '</button>';
          if (manual) row += ' <button type="button" class="buildRuneChoiceBtn" data-tip-title="恢复自动基础符文" data-tip="' + shopAttr('清除这一孔的手动选择，恢复自动推荐或当前基础符文，并重新规划。') + '" onclick="shopBuildClearBaseOverride(\'' + shopAttr(slot) + '\',' + freeIndex + ')">恢复自动</button>';
        }
        row += '</div>';
        if (!must && pickerOpen) row += shopBuildBasePickerHtml();
        return row;
      }).join('');
    } else {
      previewHtml += '<div class="hint">克隆当前符文（' + runeCount + ' 枚）</div>' + plan.runes.map(r => '<span class="pill">' + esc(shopRuneLabel(r)) + '</span>').join('');
    }
    const wingModeLabel = plan.wingNew ? '新建' : (plan.setInfo && plan.setInfo.wingChanged ? '套装调整' : '保留当前');
    const wingCrestNames = shopGearInnateCrests(plan.wing).map(shopCrestName);
    previewHtml += '<div class="hint" style="margin-top:10px">尾翼（第 5 槽，' + wingModeLabel + '）</div>' +
      '<div class="lineText"><span class="pill">尾翼</span> ' + esc(shopBuildWingLabel(plan.wing, plan.wingUid)) + '</div>' +
      (wingCrestNames.length ? '<div class="hint">关联纹章：' + esc(wingCrestNames.join('、')) + '（已计入结果纹章与共鸣）</div>' : '') +
      '<div class="hint">' + (plan.wingNew ? '将追加 1 件新尾翼并装入第 5 槽（旧尾翼保留）；' : '') +
      '4 件主装备照常生成；写入使用 equip=true 更新实际携带部位。' +
      (plan.wingNew ? '新尾翼从史诗 +0 开始；' : '尾翼沿用当前强化等级（原地改套装时也不改 enhance / spent）；') +
      '尾翼 0 孔、不能 Apex / 纹章十；它的关联纹章计入结果纹章与共鸣，但不占用纹章十和额外纹章的可分配槽位。</div>' +
      (plan.setInfo ? '<div class="hint">目标套装：' + esc(plan.setInfo.name) + ' ' + plan.setInfo.tier + ' 件（尾翼 ' + plan.setInfo.wingCount + ' 件 + ' +
        esc(plan.setInfo.mainSlots.map(shopSlotName).join('、') || '无') + '）</div>' : '') +
      '<div class="hint" style="margin-top:10px">目标方案套装（2/3/4 件；只读，不计算 DPS；来自 gearExtras.sets）</div>' +
      shopBuildSetSummaryHtml(shopBuildPlanGearAll(plan), {compareCounts: currentSetCounts, emptyText: '目标方案没有阵营套装部件，2/3/4 件效果均不会激活。'});
    const resultBranchInfo = shopBuildPlanBranchInfo(plan);
    const resultCrestHtml = Object.entries(finalCounts).sort((a, b) => b[1] - a[1]).map(([id, n]) => {
      const info = shopBuildCrestTip(id, null);
      const rb = n >= 4 && resultBranchInfo.crests[id];
      const tip = '当前结果：' + shopCrestName(id) + ' ×' + n +
        (rb ? '\n当前结果 4/6 件分支：' + shopBranchName(rb.active) + '（分支符文计数：' +
          Object.entries(rb.counts).map(([tag, count]) => shopBranchName(tag) + ' ' + count).join(' / ') + '）' : '') +
        '\n\n' + (info.body || '');
      return '<span class="pill" data-tip-title="' + shopAttr(info.title) + '" data-tip="' + shopAttr(tip) + '">' + esc(shopCrestName(id).replace('纹章', '') + ' ×' + n) + '</span>';
    }).join(' ');
    const resultBranchLines = shopBuildBranchLines(plan, finalCounts);
    previewHtml += '<div class="hint" style="margin-top:8px">结果纹章</div><div>' + (resultCrestHtml || '无') + '</div>' +
      '<div class="hint" style="margin-top:8px">4/6 件生效分支（按全身符文分支计数：最高者生效；同票先遇到者；无分支符文用默认分支）</div>' +
      (resultBranchLines.length
        ? resultBranchLines.map(line => '<div class="hint">' + esc(line.replace(/^- /, '')) + '</div>').join('')
        : '<div class="hint">无（没有达到 4 件的分支纹章）</div>') +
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
    previewHtml += '<div class="hint" style="margin-top:8px">将新增 ' + gearCount + ' 件主装备' + (plan.wingNew ? ' + 1 件新尾翼' : '') + '与 ' + runeCount + ' 枚符文，旧装备与旧符文保留，并替换当前 4 件主装备' +
      (plan.wingNew ? '（尾翼第 5 槽换成新尾翼）' : (plan.setInfo && plan.setInfo.wingChanged ? '（尾翼第 5 槽的套装随目标调整）' : '（尾翼第 5 槽保留当前）')) + '。写入前自动备份。</div>' +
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
  if (typeof window.fgAfterShopInit === 'function') window.fgAfterShopInit();
  const tabs = el('shopTabs');
  if (tabs) {
  tabs.innerHTML = [['save', '存档'], ['bd', '当前BD'], ['evolution', '进化装备'], ['warehouse', '高塔仓库'], ['create', '装备工坊'], ['runes', '符文工坊'], ['talents', '刻纹盘'], ['thralls', '魔仆'], ['meta', '养成'], ['looks', '角色外观'], ['throne', '王座'], ['build', '一键流派'], ['perfect', '完美配装']]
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
