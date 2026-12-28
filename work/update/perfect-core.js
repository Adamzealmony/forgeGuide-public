/* 高塔工坊 · 完美配装
 *
 * 纯计算核心：底材/词条/符文/角色/触发/场景计算，不依赖 DOM。
 * 预设库在 perfect-presets.js，状态与 UI 在 perfect-ui.js；构建时按
 * core → presets → ui 的顺序注入同一页面脚本。
 */
let shopPerfectState = null;
let shopPerfectPresetCache = null;
let shopPerfectRunePicker = null;
let shopPerfectBaseSearch = null;
const shopPerfectPresetDrafts = {};

/* Rune-branch rule shared with workshop.js.  Kept in both files (guarded) so
 * pure perfect-core UI tests that do not load workshop.js still get the real
 * GameState.branch_info behaviour.  See workshop.js for the full comment. */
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

function shopPerfectCatalog() {
  return shopCatalog && typeof shopCatalog === "object" ? shopCatalog : null;
}
function shopPerfectSpire() {
  const catalog = shopPerfectCatalog();
  return (catalog && catalog.spire) || {};
}
function shopPerfectNum(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}
function shopPerfectClamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}
function shopPerfectItem(key) {
  const catalog = shopPerfectCatalog();
  if (!catalog) return null;
  return (catalog.items && catalog.items[key]) || (catalog.artifacts && catalog.artifacts[key]) ||
    (catalog.wings && catalog.wings[key]) || null;
}
function shopPerfectIsArtifact(gear) {
  const catalog = shopPerfectCatalog();
  return !!(gear && catalog && catalog.artifacts && catalog.artifacts[gear.base]);
}
function shopPerfectIsUncapped(gear) {
  if (shopPerfectIsArtifact(gear)) return true;
  const item = shopPerfectItem(gear && gear.base) || {};
  return !!(item.hidden || item.legend);
}
function shopPerfectSetInfo(id) {
  const catalog = shopPerfectCatalog();
  return id && catalog && catalog.sets ? catalog.sets[id] : null;
}
function shopPerfectSetAllowed(id, slot) {
  const info = shopPerfectSetInfo(id);
  return !!info && (!Array.isArray(info.slots) || !info.slots.length || info.slots.includes(slot));
}
function shopPerfectEnhanceCap(gear) {
  const spire = shopPerfectSpire();
  if (shopPerfectIsUncapped(gear)) {
    const catalog = shopPerfectCatalog();
    return shopPerfectNum(catalog && catalog.gearExtras && catalog.gearExtras.enhance && catalog.gearExtras.enhance.top, 999);
  }
  const caps = spire.enhanceCaps || [];
  if (Array.isArray(caps) && caps.length) {
    const index = Math.max(0, Math.min(Number(gear && gear.grade) || 0, caps.length - 1));
    return shopPerfectNum(caps[index], shopPerfectNum(spire.maxEnhance, 10));
  }
  return shopPerfectNum(spire.maxEnhance, 10);
}
function shopPerfectRuleVersion() {
  const catalog = shopPerfectCatalog();
  return (catalog && catalog.version) || "1.3.1";
}
function shopPerfectWingRules() {
  const rules = shopPerfectSpire().wingRules;
  if (!rules || typeof rules !== "object") return null;
  return ["reachAt", "reach", "twiceAt", "echoAt", "echoDelay", "echoPower"]
    .some(key => Number.isFinite(Number(rules[key]))) ? rules : null;
}
function shopPerfectRuleDecimal(value) {
  const number = Number(value);
  return Number.isFinite(number) ? String(Math.round(number * 100) / 100) : "";
}
function shopPerfectWingRuleSummary() {
  const rules = shopPerfectWingRules();
  if (!rules) return "";
  const parts = [];
  const reachAt = shopPerfectNum(rules.reachAt, NaN);
  const reach = shopPerfectNum(rules.reach, NaN);
  if (Number.isFinite(reachAt) && Number.isFinite(reach)) {
    parts.push("+" + reachAt + " 滑翔距离 +" + Math.round((reach - 1) * 100) + "%");
  }
  // The game's +5 step upgrades the wing's attached rune effect; this has no
  // dedicated field in Balance.SPIRE_WINGS, so only show it with wingRules.
  parts.push("+5 尾翼效果升至 2 级");
  const twiceAt = shopPerfectNum(rules.twiceAt, NaN);
  if (Number.isFinite(twiceAt)) parts.push("+" + twiceAt + " 额外闪避 +1 次，并可连续滑翔两次");
  const echoAt = shopPerfectNum(rules.echoAt, NaN);
  if (Number.isFinite(echoAt)) {
    let text = "+" + echoAt + " 落地效果";
    const delay = shopPerfectNum(rules.echoDelay, NaN);
    if (Number.isFinite(delay)) text += "延迟 " + shopPerfectRuleDecimal(delay) + " 秒";
    text += "再触发一次";
    const power = shopPerfectNum(rules.echoPower, NaN);
    if (Number.isFinite(power)) text += "（" + Math.round(power * 100) + "% 威力）";
    parts.push(text);
    parts.push("+" + echoAt + " 后每级尾翼效果再 +1 级");
  }
  return parts.join("；");
}
function shopPerfectRuneCatalogStats() {
  const runes = (shopPerfectCatalog() || {}).runes || {};
  const keys = Object.keys(runes);
  const multiplierKeys = keys.filter(key => runes[key] && runes[key].type === "multiplier");
  const effectNames = new Set(multiplierKeys.map(key => runes[key] && runes[key].n).filter(Boolean));
  return { total: keys.length, multiplier: multiplierKeys.length, multiplierEffects: effectNames.size };
}
function shopPerfectEnhanceValue(gear) {
  const spire = shopPerfectSpire();
  const item = shopPerfectItem(gear && gear.base);
  // Wing enhancement improves wing-specific gliding / echo effects instead of
  // the generic weapon damage or life bonus modelled here.  It is still a
  // legal 0..20 enhancement; only its contribution to this generic stat is 0.
  if (!item || item.slot === "wings") return 0;
  const weapon = item.slot === "weapon";
  const table = weapon ? spire.enhanceDamage : spire.enhanceLife;
  if (!Array.isArray(table) || !table.length) return 0;
  const level = Math.max(0, Math.floor(shopPerfectNum(gear && gear.enhance, 0)));
  const top = table.length - 1;
  let value;
  if (level <= top) {
    value = shopPerfectNum(table[level], 0);
  } else {
    // 1.2.0 Balance.spire_enhance(): past +10 the base bonus (weapon damage
    // percentage, or life measured against the 3 × base-life life share)
    // grows by SPIRE_ENHANCE_PAST_GROWTH each level, snapped to 0.1.
    const grow = Math.pow(shopPerfectNum(spire.enhancePastGrowth, 1.04), level - top);
    const topValue = shopPerfectNum(table[top], 0);
    if (weapon) {
      value = ((1 + topValue / 100) * grow - 1) * 100;
    } else {
      const share = shopPerfectNum(spire.enhanceLifeShare, shopPerfectNum(spire.heroBaseLife, 50) * 3);
      value = (topValue + share) * grow - share;
    }
  }
  return Math.round(value * 10) / 10;
}
function shopPerfectCrest10Enhance() {
  return shopPerfectNum(shopPerfectSpire().crest10MinEnhance, 10);
}
function shopPerfectOwedSockets(gear) {
  // 1.2.0: rune holes are opened by the forge, not granted by enhancement.
  // Normal gear uses three sockets; artifact weapons can use five.  Wings
  // carry no rune sockets.
  const item = shopPerfectItem(gear && gear.base);
  if (item && item.slot === "wings") return 0;
  if (shopPerfectIsArtifact(gear)) return shopPerfectNum(shopPerfectSpire().artifactSocketMax, 5);
  return shopPerfectNum(shopPerfectSpire().plainSocketMax, 3);
}
function shopPerfectAffix(id) {
  const catalog = shopPerfectCatalog();
  if (!catalog || !catalog.affixes) return null;
  return catalog.affixes.find(entry => entry.id === id) || null;
}
function shopPerfectApex(id) {
  const catalog = shopPerfectCatalog();
  return catalog && catalog.apex ? catalog.apex[id] : null;
}
function shopPerfectSetCounts(state) {
  const out = {};
  for (const gear of (state && state.gear) || []) {
    const id = String((gear && gear.set) || "");
    if (!id) continue;
    out[id] = (out[id] || 0) + 1;
  }
  return out;
}
function shopPerfectSetStats(state, counts) {
  const catalog = shopPerfectCatalog() || {};
  const extras = (catalog.gearExtras || {}).sets || {};
  const bonus = {
    damage_pct: 0, crit_chance: 0, crit_damage: 0, attack_speed_pct: 0,
    low_life_attack_speed: 0, life_scale: 1, move_speed: 0,
  };
  for (const [id, count] of Object.entries(counts || {})) {
    if (count < 2) continue;
    const info = extras[id];
    if (!info) continue;
    for (const [name, value] of Object.entries(info.stat || {})) {
      if (Object.prototype.hasOwnProperty.call(bonus, name)) bonus[name] += shopPerfectNum(value, 0);
    }
    const tier = number => (info.tiers && info.tiers[String(number)] && info.tiers[String(number)].args) || [];
    if (id === "crystal" && count >= 4) bonus.crit_damage += shopPerfectNum(tier(4)[0], 0);
    if (id === "minotaur") bonus.life_scale *= 1 + shopPerfectNum(tier(2)[0], 0) / 100;
    if (id === "bloodmoon" && count >= 4) bonus.low_life_attack_speed += shopPerfectNum(tier(4)[1], 0);
  }
  return bonus;
}
function shopPerfectCrestName(id) {
  const catalog = shopPerfectCatalog();
  return catalog && catalog.crests && catalog.crests[id] ? catalog.crests[id] : (id || "");
}
function shopPerfectCrestMap() {
  const catalog = shopPerfectCatalog();
  const map = {};
  if (catalog) {
    for (const [id, name] of Object.entries(catalog.crests || {})) {
      map[name] = id;
      map[String(name).replace("纹章", "")] = id;
      map[id] = id;
    }
  }
  return map;
}
function shopPerfectCrestId(name, map) {
  if (!name) return "";
  const table = map || shopPerfectCrestMap();
  return table[name] || table[String(name).replace("纹章", "")] || "";
}
function shopPerfectRuneBase(key) {
  const catalog = shopPerfectCatalog();
  return catalog && catalog.runes ? catalog.runes[key] : null;
}
function shopPerfectOnlyAllowed(only, weaponItem) {
  if (!only) return true;
  if (!weaponItem) return false;
  const ranged = (shopPerfectSpire().rangedKinds || []).includes(weaponItem.kind);
  if (only === "ranged") return ranged;
  if (only === "melee") return !ranged;
  // Move data is not in the catalog; charge-only lines cannot be checked here.
  if (only === "charge") return true;
  return false;
}

function shopPerfectPlainRate(gear, item) {
  const spire = shopPerfectSpire();
  const itemRate = item && Number(item.plainRate);
  if (Number.isFinite(itemRate) && itemRate > 0) return itemRate;
  const table = spire.plainRate || {};
  const keyRate = table[gear && gear.base];
  if (Number.isFinite(Number(keyRate)) && Number(keyRate) > 0) return Number(keyRate);
  const baseKey = ((spire.weaponBase || {})[item && item.kind]) || "";
  const baseRate = table[baseKey];
  if (Number.isFinite(Number(baseRate)) && Number(baseRate) > 0) return Number(baseRate);
  return 1;
}
function shopPerfectLegendLifeScale(state) {
  const spire = shopPerfectSpire();
  const head = (state.gear || []).find(gear => {
    const item = shopPerfectItem(gear && gear.base);
    return item && item.slot === "head";
  });
  if (!head || head.base !== "bloodoath_helm") return 1;
  const effects = (spire.legendEffects || {})["bloodoath_helm"] || {};
  return 1 + shopPerfectNum(effects.life, 0) / 100;
}

function shopPerfectCharacter(id) {
  const catalog = shopPerfectCatalog();
  return catalog && catalog.characters ? catalog.characters[id] : null;
}
function shopPerfectCurrentCharacter() {
  return (shopSave && shopSave.ok && shopSave.legacy && shopSave.legacy.character) || "wanderer";
}
function shopPerfectUnlocked() {
  const set = {};
  if (shopSave && shopSave.ok && shopSave.legacy) {
    for (const id of shopSave.legacy.characters || []) set[id] = true;
    if (shopSave.legacy.character) set[shopSave.legacy.character] = true;
  }
  set.wanderer = true;
  return set;
}
function shopPerfectCharacterWriteProblem(state) {
  if (!state || !state.writeCharacter) return "";
  if (!shopPerfectSaveLoaded()) return "存档尚未读取完成，无法写入角色";
  const character = shopPerfectCharacter(state.character);
  if (!character) return "角色数据不存在：" + state.character;
  if (!shopPerfectUnlocked()[state.character]) return "角色「" + character.n + "」尚未解锁";
  return "";
}
function shopPerfectCharacterOrder() {
  const catalog = shopPerfectCatalog();
  const order = catalog && Array.isArray(catalog.characterOrder) ? catalog.characterOrder.slice() : [];
  for (const id of Object.keys((catalog && catalog.characters) || {})) {
    if (!order.includes(id)) order.push(id);
  }
  return order;
}
function shopPerfectQualityIndex(item, grade) {
  const spire = shopPerfectSpire();
  if (item && item.legend) {
    return Math.max(0, Math.round(shopPerfectNum(spire.legendQuality, 2)));
  }
  // High-tower items use rarity = min(grade, ORANGE); dark items keep the
  // orange base quality and gain their extra power from line grade scaling.
  return Math.max(0, Math.min(3, Math.round(shopPerfectNum(grade, 0))));
}
function shopPerfectQualityScale(item, grade) {
  const spire = shopPerfectSpire();
  const scales = Array.isArray(spire.qualityScale) && spire.qualityScale.length
    ? spire.qualityScale
    : [1, 1.02, 1.03, 1.05, 1.05];
  const index = Math.min(scales.length - 1, shopPerfectQualityIndex(item, grade));
  return shopPerfectNum(scales[index], 1);
}
function shopPerfectBaseStats(gear) {
  const item = shopPerfectItem(gear && gear.base);
  if (!item) return {};
  const spire = shopPerfectSpire();
  const base = item.baseStats || {};
  const scale = shopPerfectQualityScale(item, gear.grade);
  const out = {};
  for (const [stat, raw] of Object.entries(base)) {
    let value = shopPerfectNum(raw, 0);
    if (stat === "damage" || stat === "life") {
      value *= scale;
      if (stat === "life" && item.slot !== "weapon") {
        value *= shopPerfectNum(spire.armourLifeScale, 0.4);
      }
    }
    out[stat] = value;
  }
  if (item.slot === "weapon") {
    const kind = item.kind || "";
    const damageScale = shopPerfectNum((spire.lineDamage || {})[kind], 1);
    const speedScale = shopPerfectNum((spire.lineSpeed || {})[kind], 1);
    out.damage = shopPerfectNum(out.damage, 0) * damageScale;
    out.attack_speed = shopPerfectNum(out.attack_speed, 0) * speedScale;
  }
  return out;
}
function shopPerfectLineFactor(gear, line) {
  const spire = shopPerfectSpire();
  const gradeScale = Array.isArray(spire.gradeScale) && spire.gradeScale.length
    ? spire.gradeScale
    : [1, 1.2, 1.5, 2, 2.5];
  const grade = shopPerfectClamp(Math.round(shopPerfectNum(gear.grade, 0)), 0, gradeScale.length - 1);
  const roll = shopPerfectClamp(shopPerfectNum(line.roll, 1.2), 0, 2);
  return shopPerfectNum(gradeScale[grade], 1) * roll;
}
function shopPerfectLineValues(gear, line) {
  if (!line || !line.id) return [];
  if (line.id === "sp_element") {
    return [{id: "weapon_element", value: shopPerfectClamp(Math.round(shopPerfectNum(line.element, 1)), 1, 5)}];
  }
  const spec = shopPerfectAffix(line.id);
  if (!spec) return [];
  const factor = shopPerfectLineFactor(gear, line);
  return (spec.grants || []).map(grant => {
    const base = shopPerfectNum(grant[1], 0);
    const fixed = grant[2] === "fixed";
    const value = fixed
      ? Math.sign(base) * Math.ceil(Math.abs(base) * factor - 0.0001)
      : base * factor;
    return {id: grant[0], value};
  });
}
function shopPerfectRuneCrests(rune) {
  const spire = shopPerfectSpire();
  const catalog = shopPerfectCatalog();
  const base = shopPerfectRuneBase(rune && rune.key);
  if (!base || !catalog) return [];
  const map = shopPerfectCrestMap();
  const out = [];
  const add = id => { if (id) out.push(id); };
  for (const name of base.a || []) add(shopPerfectCrestId(name, map));
  const grade = shopPerfectNum(rune.grade, 0);
  const crestMin = shopPerfectNum(spire.runeCrestMinGrade, 1);
  const legend = shopPerfectNum(spire.legendRuneGrade, 2);
  if (grade >= crestMin && rune.crest) add(rune.crest);
  if (grade >= legend) {
    if (rune.effect === String(spire.echoCrestEffect || "echo_crest")) {
      if (rune.crest) add(rune.crest);
    } else if (rune.effect === String(spire.ownCrestEffect || "own_crest")) {
      for (const name of base.a || []) add(shopPerfectCrestId(name, map));
    } else if (rune.effect === String(spire.anyCrestEffect || "any_crest")) {
      if (rune.effect_crest) add(rune.effect_crest);
    }
  }
  return out;
}
function shopPerfectBranchInfo(state) {
  const socketKeys = [], engravedKeys = [];
  for (const gear of (state && state.gear) || []) {
    for (const rune of gear.runes || []) {
      const key = String((rune && rune.key) || "");
      if (!key) continue;
      if (shopRuneIsEngraving(key)) engravedKeys.push(key);
      else socketKeys.push(key);
    }
  }
  /* GameState.worn_keys = socketed keys in slot/socket order, then engraved
   * (multiplier) keys.  Keep that order for branch ties. */
  return shopBranchInfoFromKeys(socketKeys.concat(engravedKeys));
}
function shopPerfectBranchCounts(state) {
  return shopPerfectBranchInfo(state).counts;
}
function shopPerfectRuneLevels(state) {
  const spire = shopPerfectSpire();
  const legend = shopPerfectNum(spire.legendRuneGrade, 2);
  const rows = [];
  for (const gear of (state && state.gear) || []) {
    for (const rune of gear.runes || []) {
      const base = shopPerfectRuneBase(rune.key);
      if (!base) continue;
      let level = shopPerfectNum((spire.runeLevels || [1, 1, 1])[shopPerfectNum(rune.grade, 0)], 1);
      if (shopPerfectNum(rune.grade, 0) >= legend && rune.effect === "level_up") level += 1;
      if (base.type === "element" && gear.apex === "apex_element") {
        const apex = shopPerfectApex("apex_element");
        level += shopPerfectNum(apex && apex.max, 2);
      }
      // GemCatalog.value clamps to 1..MAX_LEVEL (3 in 1.1.4).
      level = Math.max(1, Math.min(3, level));
      rows.push({gear, rune, base, level});
    }
  }
  return rows;
}

/* ---------- 终焉之刻（corrode_end）专用估算 ----------
 * 常规 DPS 模型只算直伤/元素/少量传说，不模拟倍率符文。
 * 这里只估算“虚蚀满层 → 终焉之刻核爆”的最大生命部分：
 * 读取符文当前等级、apex_amplify ×3、15 层基础上限、每次攻击实际段数。
 * 不包含 100% 武器伤害、普通直伤、迅捷 6·鼓点叠攻速、虚空裂隙叠层，
 * 也不把血契 2 / 枯萎 4 等条件增伤计入基础值（单列 boostedPct 供参考）。
 */
function shopPerfectTerminalHour(calc) {
  if (!calc || !Array.isArray(calc.runes)) return null;
  const spire = shopPerfectSpire();
  const totals = {};
  for (const row of calc.runes) {
    const key = row.rune && row.rune.key;
    if (key !== "corrode_touch" && key !== "corrode_end" && key !== "corrode_deep") continue;
    const values = (row.base && row.base.values) || [];
    const level = Math.max(1, Math.min(values.length, shopPerfectNum(row.level, 1)));
    let value = shopPerfectNum(values[level - 1], 0);
    if (key !== "corrode_touch" && row.gear && row.gear.apex === "apex_amplify") {
      value *= shopPerfectNum((shopPerfectApex("apex_amplify") || {}).max, 3);
    }
    totals[key] = (totals[key] || 0) + value;
  }
  const touch = shopPerfectNum(totals.corrode_touch, 0);
  const end = shopPerfectNum(totals.corrode_end, 0);
  if (!(touch > 0) || !(end > 0)) return null;
  const cap = 15 + shopPerfectNum(totals.corrode_deep, 0);
  const hitsToFull = Math.max(1, Math.ceil(cap / touch));
  const weaponRow = (calc.gear || []).find(row => row && row.slot === "weapon");
  const weaponItem = (weaponRow && weaponRow.item) || (weaponRow && shopPerfectItem(weaponRow.base)) || null;
  const attackSpeed = shopPerfectNum(calc.stats && calc.stats.attackSpeed, 0);
  const nativeScale = shopPerfectNum(calc.stats && calc.stats.nativeScale, 1);
  /* 实际命中速率不能用 comboHits（那是 UI 元数据）。按 HasteTempo/HasteChain：
   * base=武器原始攻击速度；rate=min(attackSpeed/base,5)；motion=min(rate,2.5)；
   * 近战：主挥击周期 wait=1/(base*motion)，每挥击预算 rate/motion-1 条额外 cut，
   * 持续近似为 hits/s = attackSpeed（最高 5×base）。
   * 远程/魂灵：主挥击周期被 cycle=hits/(base*rate) 拉长，hits/s 也≈min(attackSpeed,5×base)。
   * 两者在 rate>=2.5 后统一成 min(attackSpeed,5×base)；用逐类公式以保留低速率/上限。 */
  const weaponClass = String((spire.weaponClasses || {})[(weaponItem && weaponItem.kind) || ""] || "");
  const baseSpeed = shopPerfectNum(weaponItem && weaponItem.baseStats && weaponItem.baseStats.attack_speed, 1);
  const rate = Math.min(5, attackSpeed / Math.max(0.1, baseSpeed));
  const motion = Math.min(rate, 2.5);
  const wait = 1 / Math.max(0.1, baseSpeed * Math.max(0.1, motion));
  const chainHits = rate < 2 - 0.0001 ? 1 : Math.max(2, Math.min(5, Math.floor(rate + 0.0001)));
  let hitsPerAttack = 1;
  let hitsPerSec = attackSpeed;
  if (weaponClass === "melee" && (weaponItem && weaponItem.kind) !== "furnace") {
    // HasteChain 的持续额外 cut 预算：每挥击 rate/motion - 1（可跨挥击累积），
    // 主挥击仍按 wait；因此总命中 ≈ (1+perSwing)/wait = attackSpeed，封顶 5×base。
    const perSwing = Math.max(0, rate / motion - 1);
    hitsPerAttack = 1 + perSwing;
    hitsPerSec = Math.min(5 * baseSpeed, (1 + perSwing) / wait);
  } else if (weaponClass === "soul" || weaponClass === "ranged" || weaponClass === "tome") {
    // 远程/魂灵主挥击周期：max(wait, cycle)，cycle=chainHits/(base*rate)。
    const cycle = chainHits / Math.max(0.1, baseSpeed * Math.max(0.0001, rate));
    hitsPerAttack = chainHits;
    hitsPerSec = Math.min(5 * baseSpeed, chainHits / Math.max(wait, cycle));
  } else {
    // furnace 没有 HasteChain；/ 未知类别按主挥击单次命中保守估算。
    hitsPerAttack = 1;
    hitsPerSec = 1 / wait;
  }
  const explosionsPerSec = hitsPerSec / hitsToFull;
  const normalPct = end * nativeScale;
  const bossPct = normalPct * 0.1;
  const crest = calc.crestCounts || {};
  const weakened = shopPerfectNum(crest.wither, 0) >= 4 ? 15 : 0;
  // 血契 2 的“高血 +15%”只在带 blood_rage/strong_blood 装备特性时计入（见 blood.gd damage_scale）；
  // 本模板没有这些特性，所以不乘。枯萎 4 的瘟疫 +15% 是实际生效的通用 action damage_scale。
  const boostedPct = normalPct * (1 + weakened / 100);
  return {
    ok: true,
    weaponKey: weaponItem && weaponItem.key,
    weaponName: weaponItem && weaponItem.n,
    weaponClass, baseSpeed, rate, motion, wait, chainHits,
    touch, end, cap, hitsToFull, hitsPerAttack, attackSpeed, hitsPerSec, explosionsPerSec,
    nativeScale, normalPct, bossPct, weakened, boostedPct,
    normalPctPerSec: normalPct * explosionsPerSec,
    bossPctPerSec: bossPct * explosionsPerSec,
    boostedPctPerSec: boostedPct * explosionsPerSec,
  };
}

/* ---------- 魂仓镰刀（soul_granary）专用估算 ----------
 * 收割层数没有存储上限，但 Harvest.damage_scale 只把前 200 层算进
 * 通用增伤；Harvest._scythe 里的 soul_granary 乘的是原始 layers，没有再
 * min(layers, 200)。这里把这两段分开算，避免又把 200 层误当成硬上限。
 * 未计暴击/易伤/攻速命中丢失、血税掉层和 6 猎首大镰本身。
 */
const SHOP_PERFECT_HARVEST_LAYER_CAP = 200;
function shopPerfectHarvestRuneSum(calc, key) {
  let total = 0;
  for (const row of (calc && calc.runes) || []) {
    if (!row || !row.rune || row.rune.key !== key || !row.base) continue;
    const values = row.base.values || [];
    if (!values.length) continue;
    const level = Math.max(1, Math.min(values.length, shopPerfectNum(row.level, 1)));
    let value = shopPerfectNum(values[level - 1], 0);
    if (row.base.type === "multiplier" && row.gear && row.gear.apex === "apex_amplify") {
      value *= shopPerfectNum((shopPerfectApex("apex_amplify") || {}).max, 3);
    }
    total += value;
  }
  return total;
}
function shopPerfectHarvestSoulGranary(calc) {
  if (!calc || !Array.isArray(calc.runes)) return null;
  const granary = shopPerfectHarvestRuneSum(calc, "soul_granary");
  if (!(granary > 0)) return null;
  const harvestLevel = Math.min(6, shopPerfectNum((calc.crestCounts || {}).harvest, 0));
  const branch = (calc.branches && calc.branches.harvest && calc.branches.harvest.tag) || "";
  const sweep = shopPerfectHarvestRuneSum(calc, "scythe_sweep");
  const reaper = shopPerfectHarvestRuneSum(calc, "reaper");
  const swarmArc = branch === "swarm" && harvestLevel >= 4;
  if (!(sweep > 0 || swarmArc)) return null;
  const blood = shopPerfectHarvestRuneSum(calc, "blood_tithe");
  const quick = shopPerfectHarvestRuneSum(calc, "quick_harvest");
  const bossTrophy = shopPerfectHarvestRuneSum(calc, "boss_trophy");
  const soulReap = shopPerfectHarvestRuneSum(calc, "soul_reap");
  const hunt = branch === "hunt" && harvestLevel >= 4;
  const huntSix = hunt && harvestLevel >= 6;
  const perLayer = 0.5 + (harvestLevel >= 2 ? 0.25 : 0) + blood;
  const damageScaleAtCap = 1 + perLayer * SHOP_PERFECT_HARVEST_LAYER_CAP / 100;
  const arcBasePct = (sweep > 0 ? sweep : (swarmArc ? 60 : 0)) + reaper;
  /* 4 猎首把精英/小首领/首领的层数翻倍；6 猎首每杀一只大镰再加 2。
   * 强敌战利（c.harvest.A）给精英的 +3 层不在配装计算里，单独按已点出计。
   * quick_harvest 只掷一次“多 1 层”；>=100% 时按稳定 +1 计。 */
  const quickBonus = quick >= 100 ? 1 : Math.max(0, quick) / 100;
  const eliteLayers = (3 + (bossTrophy > 0 ? 3 : 0) + soulReap) * (hunt ? 2 : 1) + quickBonus;
  const bossLayers = (3 + bossTrophy + soulReap) * (hunt ? 2 : 1) + quickBonus;
  return {
    ok: true,
    granary, blood, quick, bossTrophy, soulReap, sweep, reaper,
    perLayer, layerCap: SHOP_PERFECT_HARVEST_LAYER_CAP,
    damageScaleAtCap, arcBasePct,
    arcPctAtCap: arcBasePct + granary * SHOP_PERFECT_HARVEST_LAYER_CAP,
    effectivePctAtCap: (arcBasePct + granary * SHOP_PERFECT_HARVEST_LAYER_CAP) * damageScaleAtCap,
    arcPctAt1000: arcBasePct + granary * 1000,
    effectivePctAt1000: (arcBasePct + granary * 1000) * damageScaleAtCap,
    harvestLevel, branch, hunt, huntSix,
    eliteLayersWithTalent: eliteLayers,
    bossLayersWithTalent: bossLayers,
    quickBonus,
    bigScythePerKill: huntSix ? 2 : 0,
  };
}

const SHOP_PERFECT_ELEMENT_TAGS = {
  fire: "burn", frost: "freeze", poison: "poison", thunder: "shock", bleed: "bleed",
};
const SHOP_PERFECT_ELEMENT_TAG_VALUES = ["burn", "freeze", "poison", "shock", "bleed"];
const SHOP_PERFECT_REACTION_TAGS = ["burn", "freeze", "poison", "shock", "wet"];
const SHOP_PERFECT_REACTION_TAG_NAMES = {
  burn: "火焰", freeze: "寒冰", poison: "剧毒", shock: "雷霆", wet: "潮湿",
};

function shopPerfectWeaponElementTag(state) {
  const effective = shopPerfectEffectiveState(state);
  for (const gear of effective.gear || []) {
    for (const line of gear.lines || []) {
      if (!line || line.id !== "sp_element") continue;
      const ids = shopPerfectSpire().elementIds || [];
      const id = ids[Number(line.element) - 1];
      if (id && SHOP_PERFECT_ELEMENT_TAGS[id]) return SHOP_PERFECT_ELEMENT_TAGS[id];
    }
  }
  return "";
}

function shopPerfectHasFreezeSource(state) {
  const effective = shopPerfectEffectiveState(state);
  if (shopPerfectWeaponElementTag(effective) === "freeze") return true;
  for (const gear of effective.gear || []) {
    for (const rune of gear.runes || []) {
      const base = shopPerfectRuneBase(rune.key);
      if (base && (base.provides || []).includes("freeze")) return true;
    }
  }
  return false;
}

function shopPerfectReactionElementSources(state) {
  const effective = shopPerfectEffectiveState(state);
  const sources = new Set();
  const weaponTag = shopPerfectWeaponElementTag(effective);
  if (weaponTag && SHOP_PERFECT_REACTION_TAGS.includes(weaponTag)) sources.add(weaponTag);
  for (const gear of effective.gear || []) {
    for (const rune of gear.runes || []) {
      const base = shopPerfectRuneBase(rune.key);
      for (const tag of (base && base.provides) || []) {
        if (SHOP_PERFECT_REACTION_TAGS.includes(tag)) sources.add(tag);
      }
    }
  }
  return Array.from(sources);
}

function shopPerfectTriggerAudit(state) {
  const effective = shopPerfectEffectiveState(state);
  const entries = [];
  const weaponTag = shopPerfectWeaponElementTag(effective);
  // Rune needs are build-wide: another gear's rune can provide the tag this
  // rune's tooltip asks for.  Audit against every equipped rune, excluding
  // only the rune being checked itself, instead of same-piece runes only.
  const allRunes = [];
  for (const gear of effective.gear || []) {
    for (const rune of gear.runes || []) {
      const base = shopPerfectRuneBase(rune.key);
      if (base) allRunes.push({rune, base});
    }
  }
  for (let gi = 0; gi < (effective.gear || []).length; gi++) {
    const gear = effective.gear[gi];
    const runes = (gear.runes || []).map(rune => ({rune, base: shopPerfectRuneBase(rune.key)})).filter(row => row.base);
    for (const row of runes) {
      const bases = allRunes.filter(other => other.rune !== row.rune).map(other => other.base);
      const provided = new Set();
      if (weaponTag) provided.add(weaponTag);
      let otherAction = false;
      let otherElement = false;
      for (const base of bases) {
        if (base.type === "action") otherAction = true;
        if (base.type === "element") otherElement = true;
        for (const tag of base.provides || []) provided.add(tag);
      }
      const needs = row.base.needs || [];
      if (!needs.length) continue;
      const missing = [];
      for (const need of needs) {
        if (need === "action") {
          if (!otherAction) missing.push("action");
        } else if (need === "elem") {
          const hasElement = !!weaponTag || otherElement ||
            SHOP_PERFECT_ELEMENT_TAG_VALUES.some(tag => provided.has(tag));
          if (!hasElement) missing.push("elem");
        } else if (!provided.has(need)) {
          missing.push(need);
        }
      }
      if (missing.length) {
        entries.push({
          gearIndex: gi, rune: row.rune, base: row.base,
          needs, missing, provided: Array.from(provided),
        });
      }
    }
  }
  return entries;
}

function shopPerfectTriggerWarnings(audit) {
  const byGear = new Map();
  for (const entry of audit) {
    if (!byGear.has(entry.gearIndex)) byGear.set(entry.gearIndex, new Map());
    const group = byGear.get(entry.gearIndex);
    const name = entry.base.n || entry.base.k;
    if (!group.has(name)) group.set(name, []);
    for (const tag of entry.missing) {
      if (!group.get(name).includes(tag)) group.get(name).push(tag);
    }
  }
  const warnings = [];
  for (const [gearIndex, group] of byGear) {
    const slot = (shopPerfectSpire().slots || [])[gearIndex] || "装备";
    const parts = [];
    for (const [name, missing] of group) {
      parts.push(name + " 缺 " + missing.join("、"));
    }
    if (parts.length) {
      warnings.push("触发需求（符文 needs 启发式）：" + (shopPerfectSpire().slotNames || {})[slot] +
        " " + parts.slice(0, 4).join("；") + (parts.length > 4 ? " 等 " + parts.length + " 项" : "") +
        "；未计底材/角色特效。");
    }
  }
  return warnings;
}

function shopPerfectComboReq(combo) {
  const req = {};
  const map = shopPerfectCrestMap();
  for (const match of String((combo && combo.c) || "").matchAll(/([^\s+]+)\s*×(\d+)/g)) {
    const id = shopPerfectCrestId(match[1], map);
    if (id) req[id] = (req[id] || 0) + Number(match[2]);
  }
  return req;
}
function shopPerfectBranchName(crest, tag) {
  const catalog = shopPerfectCatalog();
  const tags = (catalog && catalog.crestBranches && catalog.crestBranches[crest]) || [];
  const index = tags.indexOf(tag);
  if (index < 0) return tag || "";
  const entries = (typeof data !== "undefined" && data[4]) || [];
  const entry = entries.find(item => item.k === crest);
  for (const tier of (entry && entry.tiers) || []) {
    if (Array.isArray(tier.branches) && tier.branches[index]) return tier.branches[index].n || tag;
  }
  return tag || "";
}
function shopPerfectBranchEffect(crest, tag) {
  const catalog = shopPerfectCatalog();
  const tags = (catalog && catalog.crestBranches && catalog.crestBranches[crest]) || [];
  const index = tags.indexOf(tag);
  const entries = (typeof data !== "undefined" && data[4]) || [];
  const entry = entries.find(item => item.k === crest);
  for (const tier of (entry && entry.tiers) || []) {
    if (Array.isArray(tier.branches) && tier.branches[index]) {
      return tier.tier + " 件：" + tier.branches[index].n + " " + tier.branches[index].t;
    }
  }
  return "";
}

function shopPerfectCalc(state) {
  const catalog = shopPerfectCatalog();
  const spire = shopPerfectSpire();
  const result = {
    ok: false,
    errors: [],
    warnings: [],
    crestCounts: {},
    branches: {},
    activeCombos: [],
    runeLevels: [],
    stats: {},
  };
  if (!catalog || !catalog.items || !spire.lineDamage || !spire.qualityScale) {
    result.errors.push("当前工坊目录缺少完整配装数据，请先同步游戏数据。");
    return result;
  }
  if (!state || !Array.isArray(state.gear) || (state.gear.length !== 4 && state.gear.length !== 5)) {
    result.errors.push("配装必须包含四件主装备，可选一件尾翼。");
    return result;
  }
  const characterId = state.character || shopPerfectCurrentCharacter();
  const character = shopPerfectCharacter(characterId) || shopPerfectCharacter(shopPerfectCurrentCharacter()) || null;
  if (!character) {
    result.errors.push("找不到角色数据：" + characterId);
  }
  const mode = state.mode === "tool" ? "tool" : "rules";
  const relaxed = mode === "tool";
  const allowVariants = !!state.allowVariants;
  const allowLegends = !!state.allowLegends;
  const crestCounts = {};
  const branchInfo = shopPerfectBranchInfo(state);
  const branchCounts = branchInfo.counts;
  const sums = {};
  const fm = {};
  const counts = {};
  const baseTotal = {};
  let weaponKind = "";
  let weaponSlot = "";
  let wingCount = 0;
  const addAffix = (id, value) => {
    const defs = (catalog.affixDefs || {});
    const spec = defs[id] || {};
    const behavior = spec.behavior || id;
    sums[behavior] = shopPerfectNum(sums[behavior], 0) + value;
    counts[behavior] = shopPerfectNum(counts[behavior], 0) + 1;
    for (const [name, factor] of Object.entries(spec.effects || {})) {
      fm[name] = shopPerfectNum(fm[name], 0) + value * shopPerfectNum(factor, 1);
    }
  };
  const fail = message => result.warnings.push(message);
  const error = message => result.errors.push(message);
  const weaponGearForRules = (state.gear || [])
    .find(gear => {
      const item = shopPerfectItem(gear && gear.base);
      return item && item.slot === "weapon";
    }) || null;
  const weaponItemForRules = weaponGearForRules
    ? shopPerfectItem(weaponGearForRules.base)
    : null;
  const plainRate = shopPerfectPlainRate(weaponGearForRules, weaponItemForRules);
  const legendLifeScale = shopPerfectLegendLifeScale(state);
  for (const [index, gear] of state.gear.entries()) {
    const item = shopPerfectItem(gear.base);
    if (!item) {
      error("第 " + (index + 1) + " 件装备的底材不存在：" + gear.base);
      continue;
    }
    if (!allowVariants && item.material) error("规则模式不允许材质变体底材：" + item.n);
    if (!allowLegends && item.legend) error("规则模式不允许传说底材：" + item.n);
    if (item.legend && shopPerfectNum(gear.grade, 0) < 3) {
      result.warnings.push("传说底材「" + item.n + "」的高塔品质最低为史诗（3），当前是品质 " +
        shopPerfectNum(gear.grade, 0) + "；正常游戏流程不会自然获得，建议改为史诗或传说。");
    }
    if (item.hidden && !item.legend && shopPerfectNum(gear.grade, 0) !== 4) {
      result.warnings.push("神器「" + item.n + "」固定为传说品质（4），当前是品质 " +
        shopPerfectNum(gear.grade, 0) + "；正常游戏流程不会自然获得，建议改为传说。");
    }
    if (item.slot === "wings") {
      wingCount += 1;
      if (shopPerfectNum(gear.grade, 0) !== 3) error(item.n + " 的尾翼固定为史诗品质。");
      if ((gear.lines || []).length) error(item.n + " 的尾翼不能有词条。");
      if ((gear.runes || []).length) error(item.n + " 的尾翼不能镶嵌符文。");
    }
    const enhanceCap = shopPerfectEnhanceCap(gear);
    if (shopPerfectNum(gear.enhance, 0) > enhanceCap) {
      error(item.n + " 的强化 +" + shopPerfectNum(gear.enhance, 0) + " 超过当前品质上限 +" + enhanceCap + "。");
    }
    if (gear.set && !shopPerfectSetAllowed(gear.set, item.slot)) {
      error(item.n + " 的阵营套装「" + gear.set + "」不能用于" + item.slot + "。");
    }
    if (item.slot === "weapon") {
      weaponKind = item.kind || "";
      weaponSlot = item.slot;
    }
    const base = shopPerfectBaseStats(gear);
    for (const [name, value] of Object.entries(base)) {
      baseTotal[name] = shopPerfectNum(baseTotal[name], 0) + value;
    }
    const lineSpecs = gear.lines || [];
    const lineLevels = spire.lineLevels || [];
    // 1.2.1 wings can be enhanced up to their quality cap (+20 at epic) but
    // never gain random affixes, so they always owe zero lines.
    const owedLines = item.slot === "wings"
      ? 0
      : lineLevels.filter(level => shopPerfectNum(gear.enhance, 0) >= level).length;
    if (lineSpecs.length !== owedLines) {
      error(item.n + " 应有 " + owedLines + " 条词条，当前 " + lineSpecs.length + " 条。");
    }
    const owedSockets = shopPerfectOwedSockets(gear);
    if ((gear.runes || []).length !== owedSockets) {
      error(item.n + " 应有 " + owedSockets + " 个符文孔，当前 " + (gear.runes || []).length + " 个。");
    }
    const seenLines = {};
    for (const line of lineSpecs) {
      if (!line || !line.id) {
        error(item.n + " 存在空词条。");
        continue;
      }
      const spec = shopPerfectAffix(line.id);
      if (!spec) {
        error(item.n + " 的词条不存在：" + line.id);
        continue;
      }
      if (!relaxed) {
        if (Array.isArray(spec.slots) && spec.slots.length && !spec.slots.includes(item.slot)) {
          error("词条 " + line.id + " 不能用于" + item.slot);
        }
        if (spec.unique && seenLines[line.id]) {
          error(item.n + " 的唯一词条 " + line.id + " 只能有一条。");
        }
        if (spec.only && !shopPerfectOnlyAllowed(spec.only, weaponItemForRules)) {
          if (!weaponItemForRules) error(item.n + " 的 " + line.id + " 需要有效武器才能判断适用条件。");
          else if (spec.only === "ranged") error(item.n + " 的 " + line.id + " 只适用于远程武器。");
          else if (spec.only === "melee") error(item.n + " 的 " + line.id + " 只适用于近战武器。");
        }
      }
      seenLines[line.id] = true;
      for (const affix of shopPerfectLineValues(gear, line)) addAffix(affix.id, affix.value);
    }
    const enhance = shopPerfectNum(gear.enhance, 0);
    addAffix(item.slot === "weapon" ? "damage_pct" : "life",
      shopPerfectEnhanceValue(gear));
    if (gear.apex) {
      const apex = shopPerfectApex(gear.apex);
      if (!apex) {
        error(item.n + " 的 Apex 不存在：" + gear.apex);
      } else {
        if (!relaxed && Array.isArray(apex.slots) && !apex.slots.includes(item.slot)) {
          error("Apex " + gear.apex + " 不能用于" + item.slot);
        }
        if (!relaxed && item.slot === "weapon" && apex.only) {
          const ranged = (spire.rangedKinds || []).includes(item.kind);
          if (apex.only === "ranged" && !ranged) error("Apex " + gear.apex + " 需要远程武器。");
          if (apex.only === "melee" && ranged) error("Apex " + gear.apex + " 需要近战武器。");
        }
        if (enhance < shopPerfectNum(spire.apexMinEnhance, 10)) error(item.n + " 的 Apex 需要 +" + shopPerfectNum(spire.apexMinEnhance, 10) + " 强化。");
        addAffix(gear.apex, shopPerfectNum(apex.min, 1));
      }
    }
    if (gear.crest10) {
      if (!catalog.crests[gear.crest10]) error(item.n + " 的纹章十不存在：" + gear.crest10);
      if (enhance < shopPerfectCrest10Enhance()) {
        error(item.n + " 的纹章十至少需要 +" + shopPerfectCrest10Enhance() + "。");
      }
      if (!gear.apex) {
        error(item.n + " 的纹章十需要先设置 Apex。");
      }
      crestCounts[gear.crest10] = shopPerfectNum(crestCounts[gear.crest10], 0) + 1;
    }
    // Wings carry two fixed crests of their own.  Regular equipment carries
    // no innate crests in 1.2.0 (gear-roll crests are stored in ?crest? only
    // via wing bases), so iterate the item list here as well.
    for (const id of item.crests || []) {
      if (catalog.crests && catalog.crests[id]) crestCounts[id] = shopPerfectNum(crestCounts[id], 0) + 1;
    }
    for (const rune of gear.runes || []) {
      const baseRune = shopPerfectRuneBase(rune.key);
      if (!baseRune) {
        error(item.n + " 的符文不存在：" + rune.key);
        continue;
      }
      const grade = shopPerfectNum(rune.grade, 0);
      const crestMin = shopPerfectNum(spire.runeCrestMinGrade, 1);
      const legend = shopPerfectNum(spire.legendRuneGrade, 2);
      if (grade < crestMin && rune.crest) error(item.n + " 的 " + rune.key + " 当前品质不能带额外纹章。");
      if (grade >= crestMin && !rune.crest) error(item.n + " 的 " + rune.key + " 需要额外纹章。");
      if (grade >= legend) {
        const effects = spire.runeEffects || {};
        if (!rune.effect || !Object.prototype.hasOwnProperty.call(effects, rune.effect)) {
          error(item.n + " 的 " + rune.key + " 传说效果无效：" + (rune.effect || "空"));
        }
        if (rune.effect === String(spire.anyCrestEffect || "any_crest")) {
          if (!rune.effect_crest || !catalog.crests[rune.effect_crest]) {
            error(item.n + " 的 " + rune.key + " 需要有效的指定纹章。");
          }
        } else if (rune.effect_crest) {
          error(item.n + " 的 " + rune.key + " 指定纹章字段应为空。");
        }
      } else if (rune.effect || rune.effect_crest) {
        error(item.n + " 的 " + rune.key + " 当前品质不能带效果。");
      }
      for (const id of shopPerfectRuneCrests(rune)) {
        crestCounts[id] = shopPerfectNum(crestCounts[id], 0) + 1;
      }
    }
  }
  const addAffixCount = (id) => shopPerfectNum(counts[id], 0);
  const slotCounts = {};
  for (const gear of state.gear) {
    const item = shopPerfectItem(gear.base);
    if (item) slotCounts[item.slot] = shopPerfectNum(slotCounts[item.slot], 0) + 1;
  }
  for (const slot of (spire.slots || [])) {
    if (slotCounts[slot] !== 1) error("四件装备必须各有一件" + ((spire.slotNames || {})[slot] || slot) + "。");
  }
  if ((state.gear.length === 5) !== (wingCount === 1)) {
    error("五槽配装必须恰好带一件尾翼；四件主装备可单独配装。");
  } else if (wingCount > 1) {
    error("配装最多只能带一件尾翼。");
  }
  if (character && character.id !== shopPerfectCurrentCharacter()) {
    if (state.writeCharacter) {
      result.warnings.push("将同时写入角色「" + character.n + "」，会改变当前存档角色。");
    } else {
      result.warnings.push("角色只用于预览，不会写入存档。生成装备前请在游戏内切换到推荐角色（当前：" +
        ((shopPerfectCharacter(shopPerfectCurrentCharacter()) || {}).n || shopPerfectCurrentCharacter()) +
        "）。");
    }
  }
  if (character && shopSave && shopSave.ok && !shopPerfectUnlocked()[character.id]) {
    result.warnings.push("角色「" + character.n + "」当前存档尚未解锁" + (state.writeCharacter ? "，无法写入。" : "，仅作预览。"));
  }
  if (weaponKind && (spire.rangedKinds || []).includes(weaponKind)) {
    weaponSlot = "ranged";
  } else {
    weaponSlot = "melee";
  }
  // The character's own crest is a real extra crest in game state.
  if (character && character.crest) {
    crestCounts[character.crest] = shopPerfectNum(crestCounts[character.crest], 0) + 1;
  }
  const hasFrozenExecution = shopPerfectNum(crestCounts.frost, 0) >= 2 && shopPerfectNum(crestCounts.brutal, 0) >= 4;
  const hasFreezeSource = shopPerfectHasFreezeSource(state);
  const setCounts = shopPerfectSetCounts(state);
  const setBonus = shopPerfectSetStats(state, setCounts);
  result.setCounts = setCounts;
  result.setBonus = setBonus;
  const materialize = (character) => {
    const charPassive = (character && character.passive) || {};
    const nativeScale = character && character.weapon && character.weapon === weaponKind
      ? shopPerfectNum(character.nativeDamage, 1.1)
      : 1;
    const damagePct = shopPerfectNum(sums.damage_pct, 0) + shopPerfectNum(fm.damage_pct, 0) + setBonus.damage_pct;
    const attackSpeedPct = shopPerfectNum(sums.attack_speed_pct, 0) + shopPerfectNum(fm.attack_speed_pct, 0) + setBonus.attack_speed_pct;
    const critChance = shopPerfectNum(spire.baseCritChance, 5) +
      shopPerfectNum(baseTotal.crit_chance, 0) +
      shopPerfectNum(sums.crit_chance, 0) +
      shopPerfectNum(fm.crit_chance, 0) +
      shopPerfectNum(sums.apex_crit, 0) +
      (shopPerfectNum(crestCounts.brutal, 0) >= 2 ? 8 : 0) +
      shopPerfectNum(charPassive.crit_chance, 0) + setBonus.crit_chance;
    const critDamage = shopPerfectNum(spire.baseCritDamage, 150) +
      shopPerfectNum(baseTotal.crit_damage, 0) +
      shopPerfectNum(sums.crit_damage, 0) +
      shopPerfectNum(fm.crit_damage, 0) +
      100 * addAffixCount("apex_crit") +
      (shopPerfectNum(crestCounts.brutal, 0) >= 4 ? 50 : 0) + setBonus.crit_damage;
    const damage = shopPerfectNum(baseTotal.damage, 0) *
      (1 + damagePct / 100) *
      (1 + shopPerfectNum(sums.apex_fury, 0) / 100) *
      nativeScale;
    const attackSpeed = shopPerfectNum(baseTotal.attack_speed, 1) *
      (1 + attackSpeedPct / 100) *
      (1 + shopPerfectNum(sums.apex_swift, 0) / 100) *
      (shopPerfectNum(crestCounts.swift, 0) >= 2 ? 1.05 : 1);
    const life = (
      shopPerfectNum(spire.heroBaseLife, 50) +
      shopPerfectNum(baseTotal.life, 0) +
      shopPerfectNum(sums.life, 0) +
      shopPerfectNum(fm.life, 0) +
      shopPerfectNum(sums.apex_titan, 0)
    ) *
      Math.max(0.1, 1 + (
        shopPerfectNum(sums.life_pct, 0) + shopPerfectNum(fm.life_pct, 0)
      ) / 100) *
      shopPerfectNum(charPassive.life_scale, 1) * legendLifeScale * setBonus.life_scale;
    let damageTaken = shopPerfectNum(baseTotal.damage_taken, 0) -
      8 * addAffixCount("apex_titan") +
      shopPerfectNum(sums.damage_taken_pct, 0) +
      shopPerfectNum(fm.damage_taken_pct, 0) +
      shopPerfectNum(charPassive.damage_taken, 0);
    if (weaponSlot === "melee") damageTaken += shopPerfectNum(spire.meleeDamageTaken, -30);
    const rawDamageTaken = damageTaken;
    damageTaken = Math.max(-shopPerfectNum(spire.maxDamageReduction, 40), damageTaken);
    const critFactor = 1 + Math.min(100, Math.max(0, critChance)) / 100 *
      (critDamage / 100 - 1);
    const dps = damage * attackSpeed * critFactor * plainRate;
    const close = shopPerfectNum(fm.close_pct, 0);
    const far = shopPerfectNum(fm.far_pct, 0);
    const finisher = shopPerfectNum(fm.finisher_pct, 0);
    const rangeBonus = weaponSlot === "ranged" ? far : close;
    const conditionalDps = dps *
      (1 + rangeBonus / 100) *
      (1 + finisher / 300);
    const scenarioFreezeActive = !!state.scenarioFreeze && hasFrozenExecution && hasFreezeSource;
    const scenarioLowLifeActive = !!state.scenarioLowLife && shopPerfectNum(charPassive.low_life_damage, 1) > 1;
    const scenarioEvadeActive = !!state.scenarioEvade && shopPerfectNum(charPassive.evade_haste, 0) > 0;
    const scenarioCritDamage = critDamage * (scenarioFreezeActive ? 2 : 1);
    const scenarioCritFactor = 1 + Math.min(100, Math.max(0, critChance)) / 100 *
      (scenarioCritDamage / 100 - 1);
    const scenarioAttackSpeed = attackSpeed * (scenarioEvadeActive
      ? (1 + shopPerfectNum(charPassive.evade_haste, 0) / 100)
      : 1) * (state.scenarioLowLife ? 1 + setBonus.low_life_attack_speed / 100 : 1);
    const scenarioDamage = damage * (scenarioLowLifeActive
      ? shopPerfectNum(charPassive.low_life_damage, 1)
      : 1);
    const scenarioDps = scenarioDamage * scenarioAttackSpeed * scenarioCritFactor *
      plainRate *
      (1 + rangeBonus / 100) *
      (1 + finisher / 300);
    const lifeScale = 1 + damageTaken / 100;
    const ehp = life / Math.max(0.01, lifeScale);
    const interval = 1 / Math.max(0.1, attackSpeed);
    return {
      damage, attackSpeed, interval, critChance, critDamage, critFactor, life,
      damageTaken, ehp, dps, conditionalDps, scenarioDps, nativeScale,
      plainRate, legendLifeScale,
      scenarioCritDamage, scenarioAttackSpeed, scenarioCritFactor,
      scenarioFreezeActive, scenarioLowLifeActive, scenarioEvadeActive,
      rawDamageTaken, rawCritChance: critChance,
      damagePct, attackSpeedPct,
      elementPct: shopPerfectNum(fm.element_pct, 0),
      closePct: close, farPct: far, finisherPct: finisher,
      skillPct: shopPerfectNum(fm.skill_pct, 0),
      holdPct: shopPerfectNum(fm.hold_pct, 0),
      lifePct: shopPerfectNum(fm.life_pct, 0),
      pierce: shopPerfectNum(baseTotal.pierce, 0) +
        shopPerfectNum(charPassive.pierce, 0) +
        shopPerfectNum(fm.pierce, 0),
      dashCooldown: shopPerfectNum(fm.dash_cooldown, 0) +
        shopPerfectNum(charPassive.dash_cooldown, 0),
      dodges: shopPerfectNum(charPassive.dodges, 0),
      character: character ? {
        id: character.id, n: character.n, passiveText: character.passiveText,
        crestText: character.crestText, nativeText: character.nativeText,
        passive: charPassive, lowLife: shopPerfectNum(charPassive.low_life, 0),
        lowLifeDamage: shopPerfectNum(charPassive.low_life_damage, 1),
      } : null,
    };
  };
  const stats = materialize(character);
  if (stats.rawCritChance > 100) {
    result.warnings.push("暴击率 " + shopPerfectNum(stats.rawCritChance, 0).toFixed(1) +
      "% 超过 100% 封顶，多出的 " + (stats.rawCritChance - 100).toFixed(1) + "% 无效。");
  }
  if (stats.rawDamageTaken < -shopPerfectNum(spire.maxDamageReduction, 40)) {
    result.warnings.push("受击减伤已超过 -" + shopPerfectNum(spire.maxDamageReduction, 40) +
      "% 上限，超出的减伤无效。");
  }
  if (state.scenarioFreeze) {
    if (!hasFrozenExecution) {
      result.warnings.push("场景已勾选“目标已冻结”，但当前纹章未满足冰封处决（冰霜 2 + 暴虐 4）。");
    } else if (!hasFreezeSource) {
      result.warnings.push("场景已勾选“目标已冻结”，但当前配装没有找到冻结来源（武器元素寒冰或提供 freeze 的符文）。");
    }
  }
  if (state.scenarioLowLife && character && shopPerfectNum((character.passive || {}).low_life_damage, 1) <= 1) {
    result.warnings.push("场景已勾选“生命低于 50%”，但当前角色没有低血增伤被动。");
  }
  if (state.scenarioEvade && character && shopPerfectNum((character.passive || {}).evade_haste, 0) <= 0) {
    result.warnings.push("场景已勾选“完美闪避刚触发”，但当前角色没有闪避后攻速被动。");
  }
  // Crest levels and branches; a crest at 4/6 uses its branch at that tier.
  const crestCaps = {};
  const branches = {};
  for (const crest of (catalog.crestOrder || [])) {
    const count = shopPerfectNum(crestCounts[crest], 0);
    crestCaps[crest] = Math.min(6, count);
    if (count > 6) result.warnings.push(shopPerfectCrestName(crest) + " 计数 " + count + " 超过 6 件上限，超出部分无效。");
    if ((crestCounts[crest] || 0) >= 4) {
      const tags = (catalog.crestBranches && catalog.crestBranches[crest]) || [];
      const crestBranchInfo = branchInfo.crests[crest];
      const active = (crestBranchInfo && crestBranchInfo.active) || tags[0] || "";
      if (active) {
        branches[crest] = {tag: active, n: shopPerfectBranchName(crest, active), text: shopPerfectBranchEffect(crest, active)};
      }
    }
  }
  const activeCombos = ((typeof data !== "undefined" && data[3]) || []).filter(combo => {
    const req = shopPerfectComboReq(combo);
    return Object.keys(req).length > 0 && Object.entries(req).every(([id, count]) => shopPerfectNum(crestCounts[id], 0) >= count);
  });
  // Rune / apex warnings that do not block the build.
  for (const [index, gear] of state.gear.entries()) {
    const item = shopPerfectItem(gear.base);
    if (!item) continue;
    const actions = (gear.runes || []).filter(rune => {
      const base = shopPerfectRuneBase(rune.key);
      return base && base.type === "action";
    });
    const elements = (gear.runes || []).filter(rune => {
      const base = shopPerfectRuneBase(rune.key);
      return base && base.type === "element";
    });
    if (gear.apex === "apex_amplify" && !(state.gear.some(g => (g.runes || []).some(r => {
      const base = shopPerfectRuneBase(r.key);
      return base && base.type === "multiplier";
    })))) result.warnings.push(item.n + " 的 apex_amplify 没有可作用的倍率符文。");
    if (gear.apex === "apex_echo" && actions.length === 0) result.warnings.push(item.n + " 的 apex_echo 没有可翻倍的动作符文。");
    if (gear.apex === "apex_element" && elements.length === 0) result.warnings.push(item.n + " 的 apex_element 没有可提升的元素符文。");
    for (const rune of elements) {
      const base = shopPerfectRuneBase(rune.key);
      if (gear.apex === "apex_element" && rune.effect === "level_up") {
        result.warnings.push(item.n + " 的 " + (base ? base.n : rune.key) + " 在 apex_element 下等级封顶，等级 +1 效果浪费。");
      }
    }
    for (const rune of gear.runes || []) {
      const base = shopPerfectRuneBase(rune.key);
      if (!base) continue;
      const fits = base.fits || "all";
      if (fits === "all") continue;
      const weaponClass = (spire.weaponClasses || {})[weaponKind] ||
        ((spire.rangedKinds || []).includes(weaponKind) ? "ranged" :
          (weaponKind === "spirit" || weaponKind === "tome" ? "soul" : "melee"));
      if (fits !== weaponClass) {
        result.warnings.push("符文「" + base.n + "」适用 " + fits + " 武器，当前武器类别为 " +
          weaponClass + "，可能不会触发。");
      }
    }
  }
  result.runes = shopPerfectRuneLevels(state);
  result.gear = state.gear.map((gear, index) => ({
    index,
    slot: (shopPerfectItem(gear.base) || {}).slot || "",
    item: shopPerfectItem(gear.base),
    base: shopPerfectBaseStats(gear),
  }));
  result.stats = stats;
  result.crestCounts = crestCounts;
  result.crestCaps = crestCaps;
  result.branchCounts = branchCounts;
  result.branches = branches;
  result.activeCombos = activeCombos;
  result.sums = sums;
  result.fm = fm;
  result.affixCounts = counts;
  result.character = character;
  result.weaponKind = weaponKind;
  result.triggerAudit = shopPerfectTriggerAudit(state);
  for (const warning of shopPerfectTriggerWarnings(result.triggerAudit)) result.warnings.push(warning);
  const reactionCombos = activeCombos.filter(combo => (combo.a || []).includes("反应"));
  if (reactionCombos.length) {
    const sources = shopPerfectReactionElementSources(state);
    if (sources.length < 2) {
      result.warnings.push("已满足纹章计数的反应系共鸣（" +
        reactionCombos.map(combo => combo.n).join("、") +
        "）需要实际元素反应；按符文 provides/武器元素只找到 " + sources.length + " 种元素源" +
        (sources.length ? "（" + sources.map(tag => SHOP_PERFECT_REACTION_TAG_NAMES[tag] || tag).join("、") + "）" : "") +
        "。请确认没有未标记的元素/动作来源，或补第二元素源。");
    }
  }
  result.ok = !result.errors.length;
  return result;
}
