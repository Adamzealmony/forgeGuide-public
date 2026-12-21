/* 锻炉手册 · 1.2.x 全能「当前 BD」工作台
 *
 * Read the equipped loadout from shopSave, keep every change in a client-side
 * draft, and write only after the player sees an explicit preview.  The page
 * adds no new data source: it reuses the existing catalog, crest/combination
 * rules and save_engine validation (loadout-only + in-place gear edits).
 */

function shopBdSlotIds() {
  const out = shopSlotIds().slice();
  if (!out.includes('wings')) out.push('wings');
  return out;
}

function shopBdVersionLabel() {
  return (shopCatalog && shopCatalog.version) || '1.2.2';
}

function shopBdRarityName(value) {
  const n = Number(value);
  const names = shopCatalog && shopCatalog.spire && shopCatalog.spire.rarityNames;
  if (Array.isArray(names) && Number.isInteger(n) && names[n] !== undefined) return names[n];
  const fallback = ['普通', '精良', '稀有', '史诗', '神话'];
  return Number.isInteger(n) && fallback[n] ? fallback[n] : String(value);
}

function shopBdGearExtraText(gear) {
  if (!gear) return '';
  const parts = [];
  if (gear.rarity !== undefined && gear.rarity !== null && gear.rarity !== '') {
    parts.push('稀有度 ' + shopBdRarityName(gear.rarity));
  }
  if (gear.level !== undefined && gear.level !== null && gear.level !== '') {
    parts.push('等级 ' + gear.level + '/' + shopRuleNumber('maxForgeLevel', 10));
  }
  if (gear.evo && typeof gear.evo === 'object') {
    const done = Array.isArray(gear.evo.done) ? gear.evo.done.length : 0;
    parts.push('进化' + (done ? '（已选 ' + done + ' 点）' : ''));
  }
  return parts.join(' · ');
}

function shopBdWeaponClassFor(gearSpec) {
  const item = shopItem(gearSpec && gearSpec.base) || {};
  let kind = item.kind || '';
  if (item.slot !== 'weapon' && shopSave && shopSave.ok) {
    const weapon = shopBdGearByUid((shopSave.spire.loadout || {}).weapon);
    if (weapon) kind = (shopItem(weapon.base) || {}).kind || kind;
  }
  const table = (shopCatalog && shopCatalog.spire && shopCatalog.spire.weaponClasses) || {};
  return table[kind] || '';
}

function shopBdGameWarningsForSpec(spec) {
  const out = [];
  if (!spec || !shopCatalog) return out;
  const runeByUid = {};
  for (const rune of (shopSave && shopSave.ok && shopSave.spire.runes) || []) runeByUid[rune.uid] = rune;
  const newRunes = Array.isArray(spec.runes) ? spec.runes : [];
  const gears = Array.isArray(spec.gear) ? spec.gear : [];
  for (const gear of gears) {
    if (!gear) continue;
    const item = shopItem(gear.base) || {};
    const label = (gear.custom || item.n || gear.base || '?') + (gear.uid ? ' #' + gear.uid : '');
    const wclass = shopBdWeaponClassFor(gear);
    const grade = Number(gear.grade);
    if (item.legend && Number.isFinite(grade) && grade < 3) {
      out.push(label + '：传说底材「' + (item.n || gear.base) + '」的高塔品质最低为史诗（3），当前是' +
        shopGradeName(grade) + '（' + grade + '）；正常游戏流程不会自然获得，建议改为史诗或传说。');
    }
    if (item.hidden && !item.legend && Number.isFinite(grade) && grade !== 4) {
      out.push(label + '：神器「' + (item.n || gear.base) + '」固定为传说品质（4），当前是' +
        shopGradeName(grade) + '（' + grade + '）；正常游戏流程不会自然获得，建议改为传说。');
    }
    for (const entry of (gear.sockets || [])) {
      let rune = null;
      if (entry && typeof entry === 'object' && entry.new !== undefined) {
        const raw = newRunes[Number(entry.new)];
        if (raw) rune = raw;
      } else if (entry) {
        rune = runeByUid[Number(entry)] || null;
      }
      if (!rune || !rune.key) continue;
      const meta = (shopCatalog.runes || {})[rune.key] || {};
      const fits = meta.fits || 'all';
      if (fits !== 'all' && wclass && fits !== wclass) {
        out.push(label + '：符文「' + (meta.n || rune.key) + '」标记适配 ' + fits + '，当前武器类别是 ' + wclass + '；可能不满足游戏内适配条件。');
      }
    }
  }
  return out;
}

function shopBdWarningsHtml(warnings) {
  if (!warnings || !warnings.length) return '';
  return '<div class="bdWarnBox"><b>⚠ 游戏适配提示（非阻断，请确认）</b>' +
    '<ul class="bdWarnList">' + warnings.map(w => '<li>' + esc(w) + '</li>').join('') + '</ul>' +
    '<div class="hint">这些组合引擎/目录允许，但游戏内是否接受或实际生效尚未实机核对；如不确定请改回或在游戏内验证。</div></div>';
}

function shopBdCharacter() {
  if (!shopCatalog || !shopCatalog.characters || !shopSave || !shopSave.ok) return null;
  const looks = shopSave.feats && shopSave.feats.looks;
  const id = looks && looks.character;
  return (id && shopCatalog.characters[id]) || null;
}

function shopBdEnsureDraft() {
  if (!shopSave || !shopSave.ok || !shopSave.spire) return null;
  if (!shopBdDraft || shopBdDraftSha !== shopSave.sha256) {
    shopBdDraft = Object.assign({}, shopSave.spire.loadout || {});
    shopBdDraftSha = shopSave.sha256;
    shopBdPreview = null;
    shopBdPick = null;
  }
  return shopBdDraft;
}

function shopBdGearByUid(uid) {
  if (!shopSave || !shopSave.ok || uid === undefined || uid === null || uid === '') return null;
  const list = shopSave.spire.gear || [];
  for (const gear of list) if (gear && gear.uid === Number(uid)) return gear;
  return null;
}

function shopBdGearForLoadout(loadout, slot) {
  if (!loadout) return null;
  const uid = loadout[slot];
  return uid ? shopBdGearByUid(uid) : null;
}

function shopBdLoadoutGears(loadout) {
  const out = [];
  const seen = {};
  for (const slot of shopBdSlotIds()) {
    const gear = shopBdGearForLoadout(loadout, slot);
    if (gear && !seen[gear.uid]) {
      out.push(gear);
      seen[gear.uid] = true;
    }
  }
  return out;
}

function shopBdChangeMap() {
  const cur = (shopSave && shopSave.ok && shopSave.spire.loadout) || {};
  const draft = shopBdDraft || {};
  const keys = new Set(Object.keys(cur).concat(Object.keys(draft)));
  const out = {};
  for (const slot of keys) {
    const a = Object.prototype.hasOwnProperty.call(cur, slot) && cur[slot] ? cur[slot] : null;
    const b = Object.prototype.hasOwnProperty.call(draft, slot) && draft[slot] ? draft[slot] : null;
    if (a !== b) out[slot] = b;
  }
  return out;
}

function shopBdChangedSlots() {
  return Object.keys(shopBdChangeMap());
}

function shopBdChangeLinesHtml() {
  const changes = shopBdChangeMap();
  const slots = Object.keys(changes);
  if (!slots.length) return '';
  return slots.map(slot => {
    const oldUid = (shopSave.spire.loadout || {})[slot];
    const newUid = changes[slot];
    return '<div class="bdDiffLine"><b>' + esc(shopSlotName(slot)) + '</b>：' +
      esc(shopBdUidName(oldUid)) + ' → ' + esc(shopBdUidName(newUid)) + '</div>';
  }).join('');
}

function shopBdUidName(uid) {
  if (!uid) return '（空）';
  const gear = shopBdGearByUid(uid);
  return gear ? (shopGearTitle(gear) + ' #' + gear.uid) : ('#' + uid);
}

function shopBdCrestCounts(gears) {
  const counts = shopGearCrestCounts(gears || []);
  const character = shopBdCharacter();
  if (character && character.crest) {
    counts[character.crest] = (counts[character.crest] || 0) + 1;
  }
  return counts;
}

function shopBdSetCatalog() {
  return (shopCatalog && shopCatalog.gearExtras && shopCatalog.gearExtras.sets) ||
    (shopCatalog && shopCatalog.sets) || {};
}

function shopBdSetCounts(gears) {
  const sets = shopBdSetCatalog();
  const counts = {};
  for (const gear of gears || []) {
    if (!gear || !gear.set || !sets[gear.set]) continue;
    const info = sets[gear.set];
    const slot = (shopItem(gear.base) || {}).slot;
    if (Array.isArray(info.slots) && info.slots.length && !info.slots.includes(slot)) continue;
    counts[gear.set] = (counts[gear.set] || 0) + 1;
  }
  return counts;
}

function shopBdTierKeys(info) {
  if (!info || !info.tiers) return [];
  if (Array.isArray(info.tiers)) return info.tiers.slice().sort((a, b) => Number(a) - Number(b));
  return Object.keys(info.tiers).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
}

function shopBdTierEffectText(tier) {
  if (!tier) return '';
  if (Array.isArray(tier.branches) && tier.branches.length) {
    return tier.branches.map(b => (b.n ? b.n + '：' : '') + (b.t || '')).join(' ／ ');
  }
  return tier.text || '';
}

function shopBdActiveBranchForTier(entry, tier, branchInfo) {
  const list = tier && tier.branches;
  if (!Array.isArray(list) || !list.length) return null;
  const tags = ((shopCatalog && shopCatalog.crestBranches) || {})[entry.k] || [];
  const info = branchInfo && branchInfo.crests ? branchInfo.crests[entry.k] : null;
  const active = info && tags.includes(info.active) ? info.active : (tags[0] || '');
  const index = tags.indexOf(active);
  const branch = list[index] || list[0] || null;
  if (!branch) return null;
  return {tag: active, name: branch.n || shopBranchName(active), text: branch.t || '', info};
}

function shopBdStatusNumbers(loadout) {
  const gears = shopBdLoadoutGears(loadout || {});
  const counts = shopBdCrestCounts(gears);
  const combos = (data[3] || []).filter(o => shopComboActive(o, counts)).length;
  let crestTiers = 0;
  for (const entry of (data[4] || [])) {
    const count = counts[entry.k] || 0;
    for (const tier of (entry.tiers || [])) {
      if (count >= Number(tier.tier)) crestTiers++;
    }
  }
  const setCounts = shopBdSetCounts(gears);
  const sets = shopBdSetCatalog();
  let setTiers = 0;
  for (const id of Object.keys(setCounts)) {
    for (const tier of shopBdTierKeys(sets[id])) if (setCounts[id] >= tier) setTiers++;
  }
  return {gears: gears.length, combos, crestTiers, setTiers};
}

function shopBdStatusComparisonHtml(before, after) {
  const a = shopBdStatusNumbers(before || {});
  const b = shopBdStatusNumbers(after || {});
  const mark = (x, y) => '<b>' + x + '</b>' + (x === y ? '（不变）' : ' → <b>' + y + '</b>');
  return '<div class="bdStatRow"><span>激活共鸣 ' + mark(a.combos, b.combos) + '</span>' +
    '<span>已生效纹章档 ' + mark(a.crestTiers, b.crestTiers) + '</span>' +
    '<span>已生效套装档 ' + mark(a.setTiers, b.setTiers) + '</span></div>';
}

/* ---------- slot overview ---------- */

function shopBdItemCrestNames(item) {
  return (item && Array.isArray(item.crests) ? item.crests : []).map(shopCrestName).filter(Boolean);
}
function shopBdSlotCardHtml(slot, gear, changed) {
  const cls = 'bdSlotCard' + (changed ? ' changed' : '') + (gear ? '' : ' empty');
  let html = '<div class="' + cls + '"><div class="bdSlotHead"><strong>' + esc(shopSlotName(slot)) +
    '</strong><small>' + (gear ? '#' + esc(gear.uid) : '空槽') + '</small></div>';
  if (!gear) {
    html += '<div class="hint">这个槽位当前没有装备。</div>' +
      '<div class="shopActions"><button type="button" onclick="shopBdPickOpen(\'' + slot + '\')">选择装备</button></div></div>';
    return html;
  }
  const item = shopItem(gear.base) || {};
  const effectText = shopItemEffectSummary(item);
  const baseBadge = shopBaseSpecialBadgeText(item);
  const baseStats = shopBaseStatsText(item);
  const crestNames = shopBdItemCrestNames(item);
  const extra = shopBdGearExtraText(gear);
  const setInfo = gear.set && shopCatalog.sets ? shopCatalog.sets[gear.set] : null;
  const maxPlaces = shopGearMaxPlacesFor(gear.base);
  const holes = gear.holes === undefined || gear.holes === null ? (gear.sockets || []).length : Number(gear.holes);
  const broken = Number(gear.broken || 0);
  const sockets = (gear.sockets || []).length;
  const bits = [];
  bits.push('孔位 ' + holes + '/' + Math.max(0, maxPlaces - broken) + (broken ? '（破损 ' + broken + '）' : ''));
  if (gear.apex) bits.push('Apex ' + shopApexText(gear.apex.id));
  if (gear.crest10) bits.push('纹章十 ' + shopCrestName(gear.crest10));
  if (gear.set) bits.push('套装 ' + (setInfo ? setInfo.n : gear.set));
  if (gear.look) bits.push('外观 ' + ((shopLook(gear.look) || {}).n || gear.look));
  html += '<div class="bdGearName">' + esc(shopGearTitle(gear)) + (changed ? ' <span class="bdDraftMark">草稿</span>' : '') + '</div>' +
    '<div class="hint">底材 ' + esc(item.n || gear.base) + (baseBadge ? '（' + esc(baseBadge) + '）' : '') + ' · ' + esc(item.kindName || shopSlotName(slot)) +
    ' · ' + esc(shopGradeName(gear.grade)) + ' · 强化 +' + esc(gear.enhance) + '</div>' +
    (baseStats ? '<div class="hint">基础属性：' + esc(baseStats) + '</div>' : '') +
    (effectText ? '<div class="bdMeta">' + esc(effectText) + '</div>' : '') +
    (crestNames.length ? '<div class="hint">关联纹章：' + esc(crestNames.join('、')) + '</div>' : '') +
    (extra ? '<div class="bdMeta">' + esc(extra) + '</div>' : '') +
    '<div class="bdMeta">' + esc(bits.join(' · ')) + '</div>';
  const socketHtml = (gear.sockets || []).map((uid, i) => {
    const rune = uid ? shopRuneByUid(uid) : null;
    if (!rune) return '';
    const base = shopRuneBase(rune) || {};
    const isMult = base.g === '倍率符文';
    const branchName = shopRuneBranchName(rune);
    return '<div class="bdSocketLine"><span class="bdPill' + (isMult ? ' mult' : '') + '">' + (isMult ? '倍率符文' : '孔 ' + (i + 1)) + '</span> ' +
      esc(base.n || rune.key) + ' · ' + esc(shopRuneGradeName(rune.grade)) +
      (branchName ? ' · 分支 ' + esc(branchName) : '') + ' #' + esc(rune.uid) + '</div>';
  }).join('');
  html += socketHtml || '<div class="hint">没有符文孔 / 没有已镶嵌符文。</div>';
  if ((gear.lines || []).length) {
    html += '<details class="bdLines"><summary class="hint">词条 ' + gear.lines.length + ' 条（点击展开）</summary>' +
      gear.lines.map(line => '<div class="lineText"><span class="pill">' + esc(shopLineName(line)) + '</span> ' +
        esc(shopLineText(line, gear)) + ' <small>roll ' + esc(line.roll) + '</small></div>').join('') + '</details>';
  }
  html += '<div class="shopActions">' +
    '<button type="button" onclick="shopBdPickOpen(\'' + slot + '\')">选装 / 替换</button>' +
    '<button type="button" onclick="shopBdEditGear(' + gear.uid + ')">编辑已穿装备</button>' +
    '<button type="button" onclick="shopBdUnequip(\'' + slot + '\')">卸下草稿</button>' +
    '</div></div>';
  return html;
}

function shopBdDraftBarHtml() {
  const changes = shopBdChangeMap();
  const slots = Object.keys(changes);
  if (!slots.length) {
    return '<div class="bdDraftBar"><div class="hint">当前 BD 与存档一致，没有未写入的草稿改动。直接点槽位「选装 / 替换」或「编辑已穿装备」开始；修改只进草稿，确认预览后才写入。</div></div>';
  }
  return '<div class="bdDraftBar"><div class="bdMeta"><b>未写入的草稿</b>（' + slots.length + ' 个槽位）</div>' +
    shopBdChangeLinesHtml() +
    '<div class="shopActions">' +
    '<button type="button" class="primary" onclick="shopBdPreviewBuild()">预览并写入整套</button>' +
    '<button type="button" onclick="shopBdDiscardDraft()">放弃草稿 / 重新读取</button>' +
    '</div></div>';
}

function shopBdPreviewHtml() {
  if (!shopBdPreview) return '';
  const changes = shopBdPreview.loadout || {};
  let lines = '';
  for (const slot of Object.keys(changes)) {
    const oldUid = (shopSave.spire.loadout || {})[slot];
    lines += '<div class="bdDiffLine"><b>' + esc(shopSlotName(slot)) + '</b>：' +
      esc(shopBdUidName(oldUid)) + ' → ' + esc(shopBdUidName(changes[slot])) + '</div>';
  }
  const after = Object.assign({}, shopSave.spire.loadout || {});
  for (const slot of Object.keys(changes)) {
    if (changes[slot] === null) delete after[slot];
    else after[slot] = changes[slot];
  }
  return '<div class="bdSection"><h2>写入预览（只改 loadout）</h2>' +
    '<div class="hint">只写 [spire] loadout 的指定槽位；不改装备本体与 UID。确认后会先自动备份，写后复读校验。</div>' +
    lines + shopBdStatusComparisonHtml(shopSave.spire.loadout || {}, after) +
    '<pre class="bdPre">' + esc(JSON.stringify(shopBdPreview, null, 2)) + '</pre>' +
    (shopWriteBlocked() ? '<div class="hint">当前只读：' + esc(shopWriteBlockReason()) + '</div>' : '') +
    '<div class="shopActions"><button type="button" class="primary" ' + (shopWriteBlocked() ? 'disabled ' : '') +
    'onclick="shopBdCommit()">确认写入</button> <button type="button" onclick="shopBdPreview=null;shopRender()">取消</button></div></div>';
}

/* ---------- status panels ---------- */

function shopBdComboSectionHtml(counts, branchInfo) {
  const combos = data[3] || [];
  const active = combos.filter(o => shopComboActive(o, counts));
  let html = '<div class="bdSection"><h2>当前共鸣</h2>' +
    '<div class="bdStatRow"><span>已激活 <b>' + active.length + '</b> / ' + combos.length + '</span>' +
    '<span>纹章合计 <b>' + esc(shopCountsText(counts) || '无') + '</b></span></div>';
  if (!active.length) html += '<div class="hint">当前没有激活的组合共鸣。</div>';
  for (const combo of active) {
    const req = shopComboReq(combo);
    const branchBits = Object.keys(req).filter(id => (counts[id] || 0) >= 4 && branchInfo && branchInfo.crests && branchInfo.crests[id])
      .map(id => shopCrestName(id) + '当前分支「' + shopBranchName(branchInfo.crests[id].active) + '」');
    html += '<div class="lineText"><span class="pill">' + esc(combo.n) + '</span> ' +
      '<small>' + esc(combo.c || '') + (branchBits.length ? ' · ' + esc(branchBits.join('、')) : '') +
      '</small><div>' + esc(combo.d || '') + '</div></div>';
  }
  html += '<div class="hint">已计入已穿尾翼自带的关联纹章（若有）。</div>';
  const character = shopBdCharacter();
  if (character && character.crest) {
    html += '<div class="hint">已计入角色「' + esc(character.n || character.id) + '」自带的 1 件' +
      esc(shopCrestName(character.crest)) + '。</div>';
  }
  return html + '</div>';
}

function shopBdCrestRowHtml(entry, count, branchInfo) {
  const tiers = entry.tiers || [];
  const next = tiers.find(t => count < Number(t.tier));
  const tags = ((shopCatalog && shopCatalog.crestBranches) || {})[entry.k] || [];
  const crestInfo = branchInfo && branchInfo.crests ? branchInfo.crests[entry.k] : null;
  let html = '<div class="bdCrestRow"><div><b>' + esc(entry.n || entry.k) + '</b><small>' + count + ' 枚' +
    (next ? ' · 下一档差 ' + (Number(next.tier) - count) + ' 枚' : ' · 已到最高档') + '</small></div>' +
    '<ul class="bdTierList">';
  for (const tier of tiers) {
    const n = Number(tier.tier);
    const on = count >= n;
    html += '<li class="' + (on ? 'on' : 'off') + '">' + n + ' 档 ' +
      (on ? '✓ ' : '差 ' + (n - count) + ' 枚 ');
    const active = Array.isArray(tier.branches) && tier.branches.length
      ? shopBdActiveBranchForTier(entry, tier, branchInfo) : null;
    if (!active) {
      html += '：' + esc(shopBdTierEffectText(tier)) + '</li>';
      continue;
    }
    html += '：<b>' + (on ? '当前生效分支：' : '按当前符文计数，凑齐后生效：') + esc(active.name) + '</b> ' +
      esc(active.text);
    if (crestInfo && tags.length) {
      html += ' <small class="hint">分支计数：' +
        esc(tags.map(tag => shopBranchName(tag) + ' ' + (crestInfo.counts[tag] || 0)).join(' / ')) + '</small>';
    }
    html += '<details class="bdBranchOpts"><summary class="hint">全部分支 / 切换条件</summary>';
    for (let i = 0; i < tags.length; i++) {
      const tag = tags[i];
      const branch = tier.branches[i] || {};
      const current = tag === active.tag;
      let suffix = '';
      if (current) {
        suffix = on ? '（当前生效）' : (crestInfo ? '（按当前计数凑齐后生效）' : '（默认）');
      } else if (crestInfo) {
        const need = Math.max(1, (crestInfo.counts[active.tag] || 0) - (crestInfo.counts[tag] || 0) + 1);
        suffix = '（再 ' + need + ' 枚' + shopBranchName(tag) + '符文可切换）';
      }
      html += '<div' + (current ? ' class="bdBranchActive"' : '') + '><b>' + esc(branch.n || shopBranchName(tag)) + '</b>' +
        (branch.default ? ' · 默认' : '') + '：' + esc(branch.t || '') +
        (suffix ? ' <small>' + esc(suffix) + '</small>' : '') + '</div>';
    }
    html += '</details></li>';
  }
  return html + '</ul></div>';
}

function shopBdCrestSectionHtml(counts, branchInfo) {
  const entries = data[4] || [];
  const withAny = entries.filter(e => (counts[e.k] || 0) > 0)
    .sort((a, b) => (counts[b.k] || 0) - (counts[a.k] || 0) || String(a.n).localeCompare(String(b.n), 'zh'));
  const rest = entries.filter(e => !(counts[e.k] || 0));
  let html = '<div class="bdSection"><h2>纹章（2 / 4 / 6 档）</h2>' +
    '<div class="hint">件数来自已穿装备（含尾翼的关联纹章）、已镶符文、纹章十与角色自带纹章。4/6 件分支由全身已镶/刻印的符文分支计数决定：最高者生效，同票取佩戴顺序先遇到的，未佩戴分支符文则用默认分支。已凑齐显示当前生效分支；未凑齐显示下一档、缺口与按当前计数的预测分支。</div>';
  if (!withAny.length) html += '<div class="hint">当前没有任何纹章。</div>';
  else html += '<div class="bdCrestGrid">' + withAny.map(e => shopBdCrestRowHtml(e, counts[e.k] || 0, branchInfo)).join('') + '</div>';
  if (rest.length) {
    html += '<details><summary class="hint">全部 ' + entries.length + ' 种纹章（含 0 枚纹章）的 2 / 4 / 6 档门槛</summary>' +
      '<div class="bdCrestGrid" style="margin-top:8px">' +
      rest.map(e => shopBdCrestRowHtml(e, 0, branchInfo)).join('') + '</div></details>';
  }
  return html + '</div>';
}

function shopBdSetCardHtml(id, info, count) {
  const tiers = shopBdTierKeys(info);
  const next = tiers.find(n => count < n);
  let html = '<div class="bdSetCard' + (count > 0 ? ' active' : '') + '"><div class="bdSlotHead"><strong>' +
    esc(info.n || id) + '</strong><small>' + count + ' / 4 件</small></div>' +
    '<div class="hint">' + esc('可用部位：' + (info.slots || []).map(s => shopSlotName(s)).join('、')) +
    (next ? ' · 下一档差 ' + (next - count) + ' 件' : ' · 已到 4 件档') + '</div><ul class="bdTierList">';
  for (const t of tiers) {
    const on = count >= t;
    const dataTier = info.tiers && info.tiers[String(t)] ? info.tiers[String(t)] : {};
    html += '<li class="' + (on ? 'on' : 'off') + '">' + t + ' 件 ' + (on ? '✓ ' : '差 ' + (t - count) + ' 件 ') +
      '：' + esc(dataTier.text || '') + '</li>';
  }
  return html + '</ul></div>';
}

function shopBdSetSectionHtml(gears) {
  const sets = shopBdSetCatalog();
  const counts = shopBdSetCounts(gears);
  const ids = Object.keys(sets);
  let html = '<div class="bdSection"><h2>阵营套装（2 / 3 / 4 件）</h2>' +
    '<div class="hint">按当前已穿装备的 set 标签计数（头 / 甲 / 靴 / 尾翼；武器不能带套装）。件数与效果文本取自游戏数据。</div>' +
    '<div class="bdSetGrid">';
  for (const id of ids) html += shopBdSetCardHtml(id, sets[id], counts[id] || 0);
  return html + '</div></div>';
}

function shopBdRuneDesc(key, grade) {
  return shopRuneBaseDesc(key, grade);
}

function shopBdCreateSocketLabel(s, i) {
  const val = s && s.sockets ? s.sockets[i] : 0;
  if (!val) return '';
  if (typeof val === 'object' && val.new !== undefined) {
    const raw = (s.newRunes || [])[val.new];
    if (!raw) return '新建符文';
    const base = (shopCatalog.runes || {})[raw.key] || {};
    const grades = (shopCatalog.spire && shopCatalog.spire.runeGrades) || [];
    return (base.n || raw.key) + ' · ' + (grades[raw.grade] || ('品质 ' + raw.grade)) + ' · 新建';
  }
  const rune = shopRuneByUid(Number(val));
  return rune ? shopRuneLabel(rune) : '';
}

function shopBdRuneSectionHtml(gears) {
  let filled = 0, total = 0, mult = 0;
  let rows = '';
  for (const gear of gears) {
    const sockets = shopGearSockets(gear);
    for (let i = 0; i < sockets.length; i++) {
      total++;
      const rune = sockets[i];
      if (!rune) continue;
      filled++;
      const base = shopRuneBase(rune) || {};
      const meta = (shopCatalog.runes || {})[rune.key] || {};
      const isMult = (base.g || meta.g) === '倍率符文';
      if (isMult) mult++;
      const desc = shopBdRuneDesc(rune.key, rune.grade);
      const slotLabel = esc(shopSlotName(shopGearSlot(gear)));
      const needs = (meta.needs || []).join('、');
      const provides = (meta.provides || []).join('、');
      rows += '<div class="bdSocketLine"><span class="bdPill' + (isMult ? ' mult' : '') + '">' +
        (isMult ? '倍率符文' : slotLabel) + '</span> ' +
        '<b>' + esc(base.n || rune.key) + '</b> · ' + esc(shopRuneGradeName(rune.grade)) +
        ' · 孔 ' + (i + 1) + ' · #' + esc(rune.uid) +
        (desc ? '<br><small>' + esc(desc) + '</small>' : '') +
        (shopRuneEffects(rune) ? '<br><small>' + esc(shopRuneEffects(rune)) + '</small>' : '') +
        (needs ? '<br><small>需要：' + esc(needs) + '</small>' : '') +
        (provides ? '<br><small>提供：' + esc(provides) + '</small>' : '') +
        '</div>';
    }
  }
  const catalogMult = Object.keys(shopCatalog.runes || {}).filter(k => (shopCatalog.runes[k] || {}).g === '倍率符文').length;
  let html = '<div class="bdSection"><h2>符文与倍率</h2>' +
    '<div class="bdStatRow"><span>已镶 <b>' + filled + '</b> / ' + total + ' 孔</span>' +
    '<span>已镶倍率符文 <b>' + mult + '</b></span>' +
    '<span>目录倍率符文 <b>' + catalogMult + '</b> 条</span></div>';
  if (!rows) html += '<div class="hint">当前没有已镶嵌的符文。到装备工坊的符文孔里用「选择符文」抽屉选择；倍率符文已并入同一个目录。</div>';
  else html += rows;
  return html + '</div>';
}

function shopBdComboMissing(combo, counts) {
  const req = shopComboReq(combo);
  let missing = 0;
  const text = [];
  for (const id of Object.keys(req)) {
    const need = req[id] - (counts[id] || 0);
    if (need > 0) {
      missing += need;
      text.push(shopCrestName(id).replace('纹章', '') + ' 差 ' + need);
    }
  }
  return {missing, text: text.join('、')};
}

function shopBdUnmetSectionHtml(gears, counts, branchInfo) {
  const nearCombos = [];
  for (const combo of (data[3] || [])) {
    if (shopComboActive(combo, counts)) continue;
    const miss = shopBdComboMissing(combo, counts);
    if (miss.missing > 0 && miss.missing <= 2) nearCombos.push({combo, miss});
  }
  nearCombos.sort((a, b) => a.miss.missing - b.miss.missing);

  const nearCrests = [];
  for (const entry of (data[4] || [])) {
    const count = counts[entry.k] || 0;
    if (!count) continue;
    const next = (entry.tiers || []).find(t => count < Number(t.tier));
    if (next && Number(next.tier) - count <= 2) nearCrests.push({entry, count, tier: next});
  }
  const setCounts = shopBdSetCounts(gears);
  const sets = shopBdSetCatalog();
  const nearSets = [];
  for (const id of Object.keys(setCounts)) {
    const info = sets[id] || {};
    const next = shopBdTierKeys(info).find(n => setCounts[id] < n);
    if (next && next - setCounts[id] <= 2) nearSets.push({id, info, count: setCounts[id], tier: next});
  }

  let html = '<div class="bdSection"><h2>未凑齐清单（差 1–2 件）</h2>';
  if (!nearCombos.length && !nearCrests.length && !nearSets.length) {
    return html + '<div class="hint">当前没有差 1–2 件即可达成的共鸣 / 纹章档 / 套装档。</div></div>';
  }
  if (nearCombos.length) {
    html += '<div class="bdMeta"><b>组合共鸣</b></div><div class="bdNearList">';
    for (const row of nearCombos) {
      html += '<div><b>' + esc(row.combo.n) + '</b> <span class="hint">差 ' + row.miss.missing + ' 枚（' +
        esc(row.miss.text) + '）</span> → ' + esc(row.combo.d || '') + '</div>';
    }
    html += '</div>';
  }
  if (nearCrests.length) {
    html += '<div class="bdMeta"><b>纹章下一档</b></div><div class="bdNearList">';
    for (const row of nearCrests) {
      const active = shopBdActiveBranchForTier(row.entry, row.tier, branchInfo);
      const effectText = active ? active.name + '：' + active.text : shopBdTierEffectText(row.tier);
      html += '<div><b>' + esc(row.entry.n) + '</b> ' + row.count + ' 枚 → ' + row.tier.tier + ' 档还差 ' +
        (Number(row.tier.tier) - row.count) + ' 枚：' + esc(effectText) +
        (active ? ' <small class="hint">（按当前符文分支计数预测）</small>' : '') + '</div>';
    }
    html += '</div>';
  }
  if (nearSets.length) {
    html += '<div class="bdMeta"><b>阵营套装下一档</b></div><div class="bdNearList">';
    for (const row of nearSets) {
      const tierData = row.info.tiers ? row.info.tiers[String(row.tier)] : null;
      html += '<div><b>' + esc(row.info.n || row.id) + '</b> ' + row.count + ' 件 → ' + row.tier + ' 件档还差 ' +
        (row.tier - row.count) + ' 件：' + esc((tierData && tierData.text) || '') + '</div>';
    }
    html += '</div>';
  }
  return html + '</div>';
}

function shopBdOtherSectionHtml() {
  const character = shopBdCharacter();
  const talents = (shopSave.spire && shopSave.spire.talents) || {};
  const nodes = talents.owned && typeof talents.owned === 'object' ? Object.keys(talents.owned).length : 0;
  const thralls = Array.isArray(shopSave.spire && shopSave.spire.thralls) ? shopSave.spire.thralls.length : 0;
  return '<div class="bdSection"><h2>其它（仅展示 / 未计入实时判定）</h2>' +
    '<div class="bdMeta">角色：<b>' + esc((character && (character.n || character.id)) || '未选择') + '</b>' +
    (character && character.crest ? ' · 自带纹章 ' + esc(shopCrestName(character.crest)) : '') +
    (character && character.passiveText ? ' · ' + esc(character.passiveText) : '') + '</div>' +
    '<div class="hint">刻纹盘已记录节点 ' + nodes + ' 个；魔仆 ' + thralls + ' 只（出战 ' +
    esc((shopSave.spire && shopSave.spire.thrall_active) || 0) + '）。这些系统与角色被动的数值尚未纳入本页的共鸣 / 纹章 / 套装判定。</div></div>';
}

function shopRenderBd() {
  const body = el('shopBody');
  if (!body) return;
  if (!shopCatalog || !shopSave || !shopSave.ok) {
    body.innerHTML = '<p class="empty">正在读取当前 BD…</p>';
    return;
  }
  const draft = shopBdEnsureDraft();
  const gears = shopBdLoadoutGears(draft);
  const counts = shopBdCrestCounts(gears);
  const branchInfo = shopGearBranchInfo(gears);
  const changed = shopBdChangedSlots();
  const ch = shopBdCharacter();
  let html = '<div class="shopCard"><h2>当前 BD · 身上穿戴</h2>' +
    '<div class="hint">直接读取存档的 loadout：武器 / 头盔 / 护甲 / 靴子 + 尾翼。每槽可「选装 / 替换」同部位仓库装备，或「编辑已穿装备」原地改（UID 不变）。' +
    ' 所有修改先进入草稿，点「预览并写入整套」确认后才会写入；写入前自动备份，写后复读校验。</div>' +
    '<div class="bdStatRow"><span>当前已穿 <b>' + gears.length + '</b> 件</span>' +
    '<span>已激活共鸣 <b>' + shopBdStatusNumbers(draft).combos + '</b> / ' + (data[3] || []).length + '</span>' +
    '<span>角色 <b>' + esc((ch && (ch.n || ch.id)) || '未选择') + '</b></span></div>' +
    '<details class="hint"><summary>' + esc(shopBdVersionLabel()) + ' 装备等级 / 分类速查（可展开）</summary>' +
    '<p>高塔装备同时存在两套容易混淆的刻度：<b>品质 grade</b> 0–4「普通 / 精良 / 稀有 / 史诗 / 传说」（存档里 spire.gear 使用的就是它）与 <b>稀有度 rarity</b> 0–4「普通 / 精良 / 稀有 / 史诗 / 神话」（锻造 / 展示柜 / 进化装备使用，最高是神话「红装」）。锻造装备另有 <b>等级 level</b> 0–10 和 <b>evo</b> 进化字段。本页按实际字段展示 rarety/level/evo，编辑时原样保留这些字段；不会把它们当成 grade 的第 6 档。</p>' +
    '<p>当前 ' + esc(shopBdVersionLabel()) + ' 数据中，神器（隐藏底材）仍是 20 个隐藏武器（19 个可载入神器 + 被 supporter 排除的 debug_wand），<b>全部是 weapon，没有任何头 / 甲 / 靴 / 尾翼神器</b>。头 / 甲 / 靴 的传说底材是传说装备，不是神器。</p></details>' +
    '</div>';
  html += '<div class="bdGrid">' +
    shopBdSlotIds().map(slot => shopBdSlotCardHtml(slot, shopBdGearForLoadout(draft, slot), changed.includes(slot))).join('') +
    '</div>';
  html += shopBdDraftBarHtml();
  html += shopBdPreviewHtml();
  html += shopBdComboSectionHtml(counts, branchInfo);
  html += shopBdCrestSectionHtml(counts, branchInfo);
  html += shopBdSetSectionHtml(gears);
  html += shopBdRuneSectionHtml(gears);
  html += shopBdUnmetSectionHtml(gears, counts, branchInfo);
  if (typeof shopBdKitsHtml === 'function') html += shopBdKitsHtml();
  if (typeof shopBdStatusExtraHtml === 'function') html += shopBdStatusExtraHtml(gears, counts);
  else html += shopBdOtherSectionHtml();
  body.innerHTML = html;
}

/* ---------- loadout draft actions ---------- */

function shopBdPopupRenderKeepScroll() {
  const body = el('shopBody');
  const top = body ? body.scrollTop : 0;
  shopRender();
  if (body) body.scrollTop = top;
}

function shopBdDiscardDraft() {
  shopBdDraft = null;
  shopBdDraftSha = null;
  shopBdPreview = null;
  shopBdPick = null;
  shopBdEnsureDraft();
  shopSetNotice('已放弃未写入的草稿，重新读取当前 BD。');
  shopRender();
}

function shopBdPreviewBuild() {
  const changes = shopBdChangeMap();
  if (!Object.keys(changes).length) {
    shopSetNotice('没有未写入的草稿改动。');
    return;
  }
  shopBdPreview = {
    baseSha256: shopSave.sha256,
    baseMtimeNs: shopSave.mtimeNs,
    savePath: shopSave.savePath,
    loadout: changes
  };
  shopSetNotice('');
  shopRender();
}

function shopBdCommit() {
  if (!shopBdPreview || shopBusy) return;
  if (shopWriteBlocked()) {
    shopSetNotice(shopWriteBlockReason() + '。');
    return;
  }
  const spec = shopBdPreview;
  shopBdPreview = null;
  shopRequestApply(spec);
}

function shopBdUnequip(slot) {
  if (!shopBdEnsureDraft()) return;
  shopBdDraft[slot] = null;
  shopBdPreview = null;
  shopRender();
}

function shopBdEditGear(uid) {
  const gear = shopBdGearByUid(uid);
  if (!gear) return;
  shopCreate = shopCreateFromGear(gear);
  shopCreatePendingClone = null;
  shopCreateEditUid = uid;
  shopCreatePreview = null;
  shopTabName = 'create';
  shopRender();
}

function shopBdExitEdit() {
  shopCreateEditUid = null;
  shopCreate = null;
  shopCreatePreview = null;
  shopTabName = 'bd';
  shopRender();
}

function shopBdSetFromWarehouse(uid) {
  const gear = shopBdGearByUid(uid);
  if (!gear) return;
  const slot = shopGearSlot(gear);
  if (!slot) return;
  shopBdEnsureDraft();
  shopBdDraft[slot] = uid;
  shopBdPreview = null;
  shopTabName = 'bd';
  shopSetNotice('已把 ' + shopGearTitle(gear) + ' 设为' + shopSlotName(slot) + '槽的草稿；在「当前BD」预览后写入。');
  shopRender();
}

/* ---------- same-slot gear drawer ---------- */

function shopBdPickCandidates() {
  if (!shopBdPick || !shopSave || !shopSave.ok) return [];
  const slot = shopBdPick.slot;
  const query = norm(shopBdPick.query || '');
  const rows = [];
  for (const gear of shopSave.spire.gear) {
    if (shopGearSlot(gear) !== slot) continue;
    if (query) {
      const hay = norm([shopSlotName(slot), shopGearTitle(gear), gear.base, shopBaseName(gear.base), gear.uid, gear.set || '',
        shopGradeName(gear.grade), shopBdGearExtraText(gear)].join('|'));
      if (!hay.includes(query)) continue;
    }
    rows.push(gear);
  }
  const sort = shopBdPick.sort || '';
  const currentUid = (shopSave.spire.loadout || {})[slot];
  rows.sort((a, b) => {
    if (sort === 'enhance') return (b.enhance || 0) - (a.enhance || 0) || a.uid - b.uid;
    if (sort === 'uid') return a.uid - b.uid;
    if (sort === 'name') return String(shopGearTitle(a)).localeCompare(String(shopGearTitle(b)), 'zh') || a.uid - b.uid;
    return (a.uid === currentUid ? -1 : 0) - (b.uid === currentUid ? -1 : 0) ||
      (b.enhance || 0) - (a.enhance || 0) || a.uid - b.uid;
  });
  return rows;
}

function shopBdPickCardHtml(gear) {
  const item = shopItem(gear.base) || {};
  const effectText = shopItemEffectSummary(item);
  const baseBadge = shopBaseSpecialBadgeText(item);
  const baseStats = shopBaseStatsText(item);
  const crestNames = shopBdItemCrestNames(item);
  const currentUid = (shopSave.spire.loadout || {})[shopBdPick.slot];
  const pending = shopBdPick.pending;
  const on = pending === gear.uid;
  const isCurrent = currentUid === gear.uid;
  const setInfo = gear.set && shopCatalog.sets ? shopCatalog.sets[gear.set] : null;
  const extra = shopBdGearExtraText(gear);
  const bits = [];
  bits.push(shopGradeName(gear.grade) + ' · 强化 +' + gear.enhance);
  if (gear.set) bits.push('套装 ' + (setInfo ? setInfo.n : gear.set));
  if (gear.apex) bits.push('Apex ' + (shopApex(gear.apex.id) ? shopApex(gear.apex.id).text.replaceAll('{0}', String(shopApex(gear.apex.id).min)) : gear.apex.id));
  if (gear.crest10) bits.push('纹章十 ' + shopCrestName(gear.crest10));
  if (extra) bits.push(extra);
  const sockets = (gear.sockets || []).map(uid => {
    const rune = uid ? shopRuneByUid(uid) : null;
    if (!rune) return '';
    const branchName = shopRuneBranchName(rune);
    return rune.key + (branchName ? '（分支 ' + branchName + '）' : '');
  }).filter(Boolean);
  return '<button type="button" class="bdDrawerItem' + (on ? ' on' : '') + '"' + (effectText ? ' title="' + shopAttr(effectText) + '"' : '') + ' onclick="shopBdPickPending(' + gear.uid + ')">' +
    '<span class="bdDrawerTitle"><b>' + esc(shopGearTitle(gear)) + (isCurrent ? ' · 当前装备' : '') + '</b><i>#' + gear.uid + '</i></span>' +
    '<small>' + esc([baseBadge, item.n || gear.base, bits.join(' · ')].filter(Boolean).join(' · ')) + '</small>' +
    (baseStats ? '<small>基础属性：' + esc(baseStats) + '</small>' : '') +
    (item.legendText ? '<small>' + esc(shopItemSpecialEffectText(item)) + '</small>' : '') +
    (crestNames.length ? '<small class="bdDrawerCrests">关联纹章：' + esc(crestNames.join('、')) + '</small>' : '') +
    (sockets.length ? '<small>符文：' + esc(sockets.join('、')) + '</small>' : '') +
    '</button>';
}

function shopBdPickFilterHtml() {
  const selectedSort = shopBdPick.sort || '';
  return '<select aria-label="排序" onchange="shopBdPickSort(this.value)">' +
    [['', '推荐排序'], ['enhance', '强化从高到低'], ['uid', 'UID'], ['name', '名称']].map(([v, n]) =>
      '<option value="' + v + '"' + (selectedSort === v ? ' selected' : '') + '>' + n + '</option>').join('') +
    '</select>';
}

function shopBdPickListHtml() {
  const rows = shopBdPickCandidates();
  if (!rows.length) return '<p class="hint">没有符合筛选的同部位装备。</p>';
  return rows.map(shopBdPickCardHtml).join('');
}

function shopBdPickFootHtml() {
  const picker = shopBdPick;
  if (!picker) return '';
  const pending = picker.pending;
  const gear = pending ? shopBdGearByUid(pending) : null;
  let compare = '<span class="hint">点击一张卡片选择要换上的装备，再确认。只改 loadout，不动装备本体。</span>';
  if (gear) {
    const after = Object.assign({}, shopBdDraft || {});
    after[picker.slot] = gear.uid;
    compare = '<div class="hint">' + esc(shopBdUidName((shopBdDraft || shopSave.spire.loadout || {})[picker.slot])) +
      ' → ' + esc(shopGearTitle(gear)) + ' #' + gear.uid + '</div>' +
      shopBdStatusComparisonHtml(shopBdDraft || shopSave.spire.loadout || {}, after);
  }
  return '<div class="bdRuneDrawerFoot" id="shopBdPickFoot">' +
    '<div style="flex:1;min-width:0">' + compare + '</div>' +
    '<button type="button" onclick="shopBdPickClose()">取消</button>' +
    '<button type="button" class="primary" ' + (gear ? '' : 'disabled ') + 'onclick="shopBdPickConfirm()">确认换装</button>' +
    '</div>';
}

function shopBdPickHtml() {
  if (!shopBdPick) return '';
  const picker = shopBdPick;
  const rows = shopBdPickCandidates();
  return '<div class="perfectPickerBackdrop" onclick="if(event.target===this)shopBdPickClose()">' +
    '<div class="perfectPicker" role="dialog" aria-modal="true" aria-label="选择' + esc(shopSlotName(picker.slot)) + '" ' +
    'onkeydown="if(event.key===\'Escape\'){event.preventDefault();shopBdPickClose();}">' +
    '<div class="perfectPickerHead"><div><b>选择' + esc(shopSlotName(picker.slot)) + '</b>' +
    '<div class="hint">从仓库同部位候选里选一件换上；不改装备本体。</div></div>' +
    '<button type="button" onclick="shopBdPickClose()">关闭</button></div>' +
    '<input id="shopBdPickSearch" class="perfectPickerSearch" type="search" autocomplete="off" ' +
    'placeholder="搜索名称、底材、套装、UID…" value="' + shopAttr(picker.query || '') + '" ' +
    'oninput="shopBdPickSearch(this.value)" aria-label="搜索同部位装备">' +
    '<div class="hint" id="shopBdPickCount" style="padding:4px 14px 5px">共 ' + rows.length + ' 件同部位候选</div>' +
    '<div class="bdRuneDrawerTools">' + shopBdPickFilterHtml() + '</div>' +
    '<div class="perfectPickerList" id="shopBdPickList">' + shopBdPickListHtml() + '</div>' +
    shopBdPickFootHtml() + '</div></div>';
}

function shopBdPickRefresh() {
  const list = document.getElementById('shopBdPickList');
  if (list) list.innerHTML = shopBdPickListHtml();
  const count = document.getElementById('shopBdPickCount');
  if (count) count.textContent = '共 ' + shopBdPickCandidates().length + ' 件同部位候选';
  const foot = document.getElementById('shopBdPickFoot');
  if (foot) foot.outerHTML = shopBdPickFootHtml();
}

function shopBdPickOpen(slot) {
  if (!shopBdEnsureDraft()) return;
  shopBdPick = {slot, query: '', sort: '', pending: null};
  shopBdPreview = null;
  shopRender();
  const input = document.getElementById('shopBdPickSearch');
  if (input) input.focus();
}

function shopBdPickClose() {
  shopBdPick = null;
  shopRender();
}

function shopBdPickSearch(value) {
  if (!shopBdPick) return;
  shopBdPick.query = value;
  shopBdPickRefresh();
}

function shopBdPickSort(value) {
  if (!shopBdPick) return;
  shopBdPick.sort = value;
  shopBdPickRefresh();
}

function shopBdPickPending(uid) {
  if (!shopBdPick) return;
  shopBdPick.pending = uid;
  shopBdPickRefresh();
}

function shopBdPickConfirm() {
  if (!shopBdPick || !shopBdPick.pending) return;
  shopBdDraft[shopBdPick.slot] = shopBdPick.pending;
  shopBdPick = null;
  shopBdPreview = null;
  shopRender();
}

/* ---------- unified rune drawer ---------- */

function shopBdRuneRows() {
  const d = shopRuneDrawer;
  const rows = [];
  if (!d) return rows;
  if (d.mode === 'createSocket' && d.source !== 'catalog') {
    const list = (shopSave && shopSave.spire && shopSave.spire.runes) || [];
    for (const rune of list) {
      const base = shopRuneBase(rune);
      if (!base) continue;
      const meta = (shopCatalog.runes || {})[rune.key] || {};
      rows.push({kind: 'owned', uid: rune.uid, key: rune.key, rune, base, meta, grade: rune.grade, group: base.g || meta.g || '', crests: shopRuneCrests(rune)});
    }
  } else {
    for (const key of Object.keys(shopCatalog.runes || {})) {
      const meta = shopCatalog.runes[key];
      if (!meta) continue;
      const guide = shopRuneIndex()[key] || {};
      rows.push({kind: 'base', key, base: meta, meta, grade: -1, group: meta.g || guide.g || '', crests: shopBdRuneCrestIds(meta)});
    }
  }
  return rows;
}

function shopBdRuneCrestIds(meta) {
  const out = [];
  const toId = shopCrestToId();
  for (const name of (meta && meta.a) || []) {
    const id = toId[name] || toId[String(name).replace('纹章', '')];
    if (id) out.push(id);
  }
  for (const id of (meta && meta.crests) || []) if (shopCatalog.crests[id]) out.push(id);
  return Array.from(new Set(out));
}

function shopBdRuneDrawerFiltered() {
  const d = shopRuneDrawer;
  if (!d) return [];
  const q = norm(d.query || '');
  const rows = shopBdRuneRows();
  return rows.filter(row => {
    if (d.group && row.group !== d.group) return false;
    if (d.grade !== '' && d.grade !== undefined && d.grade !== null) {
      if (row.kind === 'owned' && Number(row.grade) !== Number(d.grade)) return false;
    }
    if (d.crest) {
      const ids = row.kind === 'owned' ? row.crests : shopBdRuneCrestIds(row.meta);
      if (!ids.includes(d.crest)) return false;
    }
    if (q) {
      const names = [];
      if (row.base) names.push(row.base.n, row.base.k);
      if (row.meta) names.push(row.meta.n, row.meta.k, row.meta.g, (row.meta.needs || []).join(' '), (row.meta.provides || []).join(' '), (row.meta.crests || []).join(' '));
      if (row.kind === 'owned') names.push(row.rune.key, row.rune.uid);
      if (!norm(names.filter(Boolean).join('|')).includes(q)) return false;
    }
    return true;
  }).sort((a, b) => {
    const sort = d.sort || 'name';
    if (sort === 'grade') return (b.grade || 0) - (a.grade || 0) || String(a.base.n || '').localeCompare(String(b.base.n || ''), 'zh');
    if (sort === 'group') return String(a.group).localeCompare(String(b.group), 'zh') || String(a.base.n || '').localeCompare(String(b.base.n || ''), 'zh');
    if (sort === 'uid') return (a.uid || 0) - (b.uid || 0);
    return String(a.base.n || '').localeCompare(String(b.base.n || ''), 'zh');
  });
}

function shopBdRuneDrawerValue(row) {
  return row.kind === 'owned' ? 'uid:' + row.uid : 'key:' + row.key;
}

function shopBdRuneEffectOptions() {
  const effects = (shopCatalog && shopCatalog.spire && shopCatalog.spire.runeEffects) || {};
  const fallback = {
    level_up: '符文等级 +1',
    echo_crest: '附加纹章再算一次',
    own_crest: '本身纹章再算一次',
    any_crest: '指定纹章（额外增加一个纹章）'
  };
  const keys = Object.keys(effects).length ? Object.keys(effects) : Object.keys(fallback);
  return keys.map(id => ({id, label: String(effects[id] || fallback[id] || id)}));
}

/* New runes created from the catalog inside the gear socket drawer can use the
 * same quality/extra-crest/effect fields as the rune workshop.  Normalise a
 * draft against the loaded catalog's rule set before rendering or writing it. */
function shopBdRuneCustom(d) {
  if (!d || d.mode !== 'createSocket' || !shopCatalog || !shopCatalog.runes) return null;
  const rawPick = String(d.pick || '');
  let key = '';
  if (rawPick.indexOf('key:') === 0) key = rawPick.slice(4);
  else if (rawPick.indexOf('new:') === 0) {
    const raw = ((shopCreate && shopCreate.newRunes) || [])[Number(rawPick.slice(4))] || null;
    if (raw) key = raw.key;
  }
  if (!key || !shopCatalog.runes[key]) return null;
  const grades = (shopCatalog.spire && shopCatalog.spire.runeGrades) || ['普通', '稀有', '传说'];
  let grade = Number(d.customGrade);
  if (!Number.isInteger(grade) || grade < 0 || grade >= grades.length) grade = 0;
  const crestMin = shopRuneCrestMinGrade();
  const legend = shopLegendRuneGrade();
  const crests = shopCatalog.crests || {};
  const crestOrder = (shopCatalog.crestOrder && shopCatalog.crestOrder.length) ? shopCatalog.crestOrder : Object.keys(crests);
  const baseCrests = (typeof shopBaseRuneCrests === 'function' ? shopBaseRuneCrests(key) : []) || [];
  let crest = String(d.customCrest || '');
  let effect = String(d.customEffect || '');
  let effectCrest = String(d.customEffectCrest || '');
  if (grade < crestMin) crest = '';
  else if (!crest || !crests[crest]) crest = baseCrests[0] || crestOrder[0] || '';
  if (grade < legend) {
    effect = '';
    effectCrest = '';
  } else {
    const effects = (shopCatalog.spire && shopCatalog.spire.runeEffects) || {};
    if (!Object.prototype.hasOwnProperty.call(effects, effect)) effect = shopDefaultRuneEffect();
    if (effect === shopAnyCrestEffect()) {
      if (!effectCrest || !crests[effectCrest]) effectCrest = baseCrests[0] || crestOrder[0] || '';
    } else effectCrest = '';
  }
  d.customGrade = grade;
  d.customCrest = crest;
  d.customEffect = effect;
  d.customEffectCrest = effectCrest;
  return {key, grade, crest, effect, effect_crest: effectCrest};
}

function shopBdRuneCustomProblem(custom) {
  if (!custom) return '没有选中有效的基础符文。';
  if (custom.grade >= shopRuneCrestMinGrade() && !custom.crest) return '高品质符文需要选择额外纹章。';
  if (custom.grade === shopLegendRuneGrade() && !custom.effect) return '传说符文需要选择效果。';
  if (custom.grade === shopLegendRuneGrade() && custom.effect === shopAnyCrestEffect() && !custom.effect_crest) return '指定纹章效果需要选择指定纹章。';
  return '';
}

function shopBdRuneDrawerPickLabel(value) {
  const d = shopRuneDrawer;
  if (!d || value === undefined || value === null || value === '') return '未选择';
  const text = String(value);
  if (text === '0') return '不镶符文';
  if (text.indexOf('uid:') === 0) {
    const rune = shopRuneByUid(Number(text.slice(4)));
    return rune ? shopRuneLabel(rune) : text;
  }
  if (text.indexOf('key:') === 0) {
    const key = text.slice(4);
    const base = shopCatalog.runes && shopCatalog.runes[key];
    if (!base) return key;
    if (d.mode === 'createSocket') {
      const custom = shopBdRuneCustom(d);
      if (custom && custom.key === key) return '新建：' + shopRuneSpecLabel(custom);
      return base.n + ' · ' + base.g + '（新建）';
    }
    return base.n + ' · ' + base.g;
  }
  if (text.indexOf('new:') === 0) {
    const s = shopCreate || {};
    const raw = (s.newRunes || [])[Number(text.slice(4))];
    if (raw) {
      return '新建：' + shopRuneSpecLabel(raw);
    }
  }
  return text;
}

function shopBdRuneDrawerItemHtml(row) {
  const d = shopRuneDrawer;
  if (!d) return '';
  const base = row.base || {};
  const meta = row.meta || {};
  const val = shopBdRuneDrawerValue(row);
  const selected = d.pick !== undefined && d.pick !== null && String(d.pick) === String(val);
  // Base-rune rows have no stored grade.  In the rune workshop they inherit
  // the rune's currently selected quality; in the create-socket catalog they
  // preview the new rune's chosen quality.  Otherwise their {0} values would
  // always show the lowest grade regardless of the level being built.
  let descGrade = row.kind === 'owned' ? (Number(row.grade) || 0) : 0;
  if (row.kind !== 'owned') {
    if (d.mode === 'runeWorkshop' && typeof shopRune !== 'undefined' && shopRune) {
      descGrade = Number(shopRune.grade) || 0;
    } else if (d.mode === 'createSocket' && d.source === 'catalog') {
      descGrade = Number(d.customGrade) || 0;
    }
  }
  const desc = shopBdRuneDesc(row.key, descGrade);
  const crests = row.kind === 'owned'
    ? Array.from(new Set(row.crests)).map(id => shopCrestName(id)).join('、')
    : shopBdRuneCrestIds(meta).map(id => shopCrestName(id)).join('、');
  const bits = [];
  if (row.kind === 'owned') bits.push('拥有 #' + row.uid);
  else bits.push(d.mode === 'createSocket' ? '新建符文' : '基础符文');
  bits.push(row.group || '');
  bits.push('品质 ' + shopRuneGradeName(descGrade));
  if (crests) bits.push('纹章 ' + crests);
  return '<button type="button" class="bdDrawerItem' + (selected ? ' on' : '') + '" onclick="shopBdRuneDrawerPick(\'' + shopAttr(String(val)) + '\')">' +
    '<span class="bdDrawerTitle"><b>' + esc(base.n || row.key) + '</b><i>' + esc(row.key) + '</i></span>' +
    '<small>' + esc(bits.filter(Boolean).join(' · ')) + '</small>' +
    (desc ? '<small>' + esc(desc) + '</small>' : '') +
    ((meta.needs && meta.needs.length) || (meta.provides && meta.provides.length)
      ? '<small>' + esc((meta.needs && meta.needs.length ? '需 ' + meta.needs.join('/') : '') +
        (meta.needs && meta.needs.length && meta.provides && meta.provides.length ? ' · ' : '') +
        (meta.provides && meta.provides.length ? '供 ' + meta.provides.join('/') : '')) + '</small>'
      : '') +
    '</button>';
}

function shopBdRuneDrawerListHtml() {
  const rows = shopBdRuneDrawerFiltered();
  if (shopRuneDrawer && shopRuneDrawer.mode === 'createSocket') {
    const selected = shopRuneDrawer.pick;
    const finding = shopRuneDrawer.source !== 'catalog';
    return '<button type="button" class="bdDrawerItem' + (String(selected) === '0' ? ' on' : '') + '" onclick="shopBdRuneDrawerPick(\'0\')">' +
      '<span class="bdDrawerTitle"><b>不镶符文</b><i>空孔</i></span><small>把这个孔恢复为空。</small></button>' +
      (rows.length ? rows.map(shopBdRuneDrawerItemHtml).join('') :
        '<p class="hint">没有符合筛选的符文。' +
        (finding ? '没有想要的？<button type="button" onclick="shopBdRuneDrawerSet(\'source\',\'catalog\')">＋ 从符文目录新建</button>' : '可以换一个搜索词或筛选。') +
        '</p>');
  }
  return rows.length ? rows.map(shopBdRuneDrawerItemHtml).join('') : '<p class="hint">没有符合筛选的符文。</p>';
}

function shopBdRuneDrawerOptionsHtml() {
  const d = shopRuneDrawer;
  if (!d) return '';
  const groups = Array.from(new Set(Object.values(shopCatalog.runes || {}).map(r => r.g).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'zh'));
  const crests = (shopCatalog.crestOrder || []).map(id => '<option value="' + shopAttr(id) + '"' + (d.crest === id ? ' selected' : '') + '>' + esc(shopCrestName(id)) + '</option>').join('');
  const grades = (shopCatalog.spire && shopCatalog.spire.runeGrades) || ['普通', '稀有', '传说'];
  let html = '<div class="bdRuneDrawerTools">';
  html +=
    '<select aria-label="符文分类" onchange="shopBdRuneDrawerSet(\'group\',this.value)"><option value="">全部分类</option>' +
    groups.map(g => '<option value="' + shopAttr(g) + '"' + (d.group === g ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select>' +
    '<select aria-label="纹章" onchange="shopBdRuneDrawerSet(\'crest\',this.value)"><option value="">全部纹章</option>' + crests + '</select>';
  if (d.mode === 'createSocket' && d.source !== 'catalog') {
    html += '<select aria-label="品质" onchange="shopBdRuneDrawerSet(\'grade\',this.value)"><option value="">全部品质</option>' +
      grades.map((g, i) => '<option value="' + i + '"' + (String(d.grade) === String(i) ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select>';
  }
  html += '<select aria-label="排序" onchange="shopBdRuneDrawerSet(\'sort\',this.value)">' +
    [['name', '名称'], ['group', '分类'], ['grade', '品质'], ['uid', 'UID']].map(([v, n]) =>
      '<option value="' + v + '"' + ((d.sort || 'name') === v ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></div>';
  return html;
}

function shopBdRuneSourceTabsHtml(d) {
  if (!d || d.mode !== 'createSocket') return '';
  const catalog = d.source === 'catalog';
  const tab = (source, title, sub) => {
    const on = source === 'catalog' ? catalog : !catalog;
    return '<button type="button" class="' + (on ? 'on' : '') + '" aria-pressed="' + (on ? 'true' : 'false') +
      '" onclick="shopBdRuneDrawerSet(\'source\',\'' + source + '\')">' + title + '<span>' + sub + '</span></button>';
  };
  return '<div class="bdRuneSourceTabs" role="group" aria-label="符文来源">' +
    tab('owned', '我的符文', '克隆已有符文') +
    tab('catalog', '＋ 新建符文', '从符文目录自定义') +
    '</div>';
}

function shopBdRuneDrawerFootHtml() {
  const d = shopRuneDrawer;
  if (!d) return '';
  const val = d.pick;
  const label = shopBdRuneDrawerPickLabel(val);
  const custom = d.mode === 'createSocket' && d.source === 'catalog' ? shopBdRuneCustom(d) : null;
  let customHtml = '';
  if (custom) {
    const grades = (shopCatalog.spire && shopCatalog.spire.runeGrades) || ['普通', '稀有', '传说'];
    const crestOrder = (shopCatalog.crestOrder && shopCatalog.crestOrder.length) ? shopCatalog.crestOrder : Object.keys(shopCatalog.crests || {});
    const crestSelect = function (field, selected, aria) {
      return '<select aria-label="' + aria + '" onchange="shopBdRuneDrawerSet(\'' + field + '\',this.value)">' +
        crestOrder.map(id => '<option value="' + shopAttr(id) + '"' + (String(selected || '') === String(id) ? ' selected' : '') + '>' + esc(shopCrestName(id)) + '</option>').join('') + '</select>';
    };
    let fields = '<div class="bdRuneCustomFields"><label>品质<select aria-label="新符文品质" onchange="shopBdRuneDrawerSet(\'customGrade\',Number(this.value))">' +
      grades.map((g, i) => '<option value="' + i + '"' + (Number(custom.grade) === i ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select></label>';
    if (custom.grade >= shopRuneCrestMinGrade()) {
      fields += '<label>额外纹章' + crestSelect('customCrest', custom.crest, '新符文额外纹章') + '</label>';
    }
    if (custom.grade === shopLegendRuneGrade()) {
      fields += '<label>效果<select aria-label="新符文效果" onchange="shopBdRuneDrawerSet(\'customEffect\',this.value)">' +
        shopBdRuneEffectOptions().map(e => '<option value="' + shopAttr(e.id) + '"' + (custom.effect === e.id ? ' selected' : '') + '>' + esc(e.label) + '</option>').join('') + '</select></label>';
      if (custom.effect === shopAnyCrestEffect()) {
        fields += '<label>指定纹章' + crestSelect('customEffectCrest', custom.effect_crest, '新符文指定纹章') + '</label>';
      }
    }
    fields += '</div>';
    const crests = shopRuneCrests(custom).map(id => shopCrestName(id)).join('、');
    customHtml = fields + '<div class="hint">将新建：<b>' + esc(shopRuneSpecLabel(custom)) + '</b>' +
      (crests ? ' · 计入纹章：' + esc(crests) : '') + '</div>';
  }
  return '<div class="bdRuneDrawerFoot' + (custom ? ' bdRuneDrawerFootCustom' : '') + '" id="shopBdRuneDrawerFoot">' +
    '<div class="hint">当前选择：' + esc(label) + '</div>' + customHtml +
    '<div class="bdRuneDrawerActions"><button type="button" onclick="shopCloseRuneDrawer()">取消</button>' +
    '<button type="button" class="primary" onclick="shopBdRuneDrawerConfirm()">确认选择</button></div></div>';
}

function shopBdRuneDrawerHtml() {
  const d = shopRuneDrawer;
  if (!d) return '';
  const isSocket = d.mode === 'createSocket';
  const rows = shopBdRuneDrawerFiltered();
  const title = isSocket ? '选择符文（造武器 · 符文孔 ' + (d.index + 1) + '）' : '选择基础符文（造符文）';
  const drawerHint = isSocket
    ? (d.source === 'catalog'
      ? '新建模式：从全部 ' + Object.keys(shopCatalog.runes || {}).length + ' 条符文目录选基础符文，下方自定义品质 / 额外纹章 / 效果（默认普通）；确认后作为新符文加入本次写入。'
      : '从已拥有符文中选择（会克隆成新符文 uid，不改原符文）。没有想要的？用上方「＋ 新建符文」从符文目录自定义。')
    : '目录现已包含 ' + Object.values(shopCatalog.runes || {}).filter(rune => rune && rune.g === '倍率符文').length +
      ' 条倍率符文，搜索 / 分类 / 纹章筛选后确认。';
  return '<div class="perfectPickerBackdrop" onclick="if(event.target===this)shopCloseRuneDrawer()">' +
    '<div class="perfectPicker" role="dialog" aria-modal="true" aria-label="' + esc(title) + '" ' +
    'onkeydown="if(event.key===\'Escape\'){event.preventDefault();shopCloseRuneDrawer();}">' +
    '<div class="perfectPickerHead"><div><b>' + esc(title) + '</b>' +
    '<div class="hint">' + esc(drawerHint) +
    '</div></div><button type="button" onclick="shopCloseRuneDrawer()">关闭</button></div>' +
    shopBdRuneSourceTabsHtml(d) +
    '<input id="shopRuneDrawerSearch" class="perfectPickerSearch" type="search" autocomplete="off" ' +
    'placeholder="搜索名称、ID、分类、纹章、需求 / 提供…" value="' + shopAttr(d.query || '') + '" ' +
    'oninput="shopBdRuneDrawerSearch(this.value)" aria-label="搜索符文">' +
    '<div class="hint" id="shopBdRuneDrawerCount" style="padding:4px 14px 5px">共 ' + rows.length + ' 枚</div>' +
    (isSocket
      ? '<div class="bdRuneNewHint">' + (d.source === 'catalog'
        ? '正在新建符文：挑一个基础符文 → 在下方设置品质 / 纹章 / 效果 → 点「确认选择」加入本次写入。'
        : '没找到想要的？<button type="button" onclick="shopBdRuneDrawerSet(\'source\',\'catalog\')">＋ 从符文目录新建自定义符文</button>') + '</div>'
      : '') +
    shopBdRuneDrawerOptionsHtml() +
    '<div class="perfectPickerList" id="shopBdRuneDrawerList">' + shopBdRuneDrawerListHtml() + '</div>' +
    shopBdRuneDrawerFootHtml() + '</div></div>';
}

function shopBdRuneDrawerRefresh() {
  if (!shopRuneDrawer) return;
  const list = document.getElementById('shopBdRuneDrawerList');
  if (list) list.innerHTML = shopBdRuneDrawerListHtml();
  const count = document.getElementById('shopBdRuneDrawerCount');
  if (count) count.textContent = '共 ' + shopBdRuneDrawerFiltered().length + ' 枚';
  const foot = document.getElementById('shopBdRuneDrawerFoot');
  if (foot) foot.outerHTML = shopBdRuneDrawerFootHtml();
}

function shopOpenRuneDrawer(mode, index) {
  if (mode === 'createSocket') {
    if (!shopCreate) return;
    if (!Array.isArray(shopCreate.newRunes)) shopCreate.newRunes = [];
    const idx = Number(index) || 0;
    const cur = shopCreate.sockets && shopCreate.sockets[idx];
    let pick = '0';
    let source = 'owned';
    let custom = {customGrade: 0, customCrest: '', customEffect: '', customEffectCrest: ''};
    if (typeof cur === 'number' && cur) pick = 'uid:' + cur;
    else if (cur && typeof cur === 'object' && cur.new !== undefined) {
      pick = 'new:' + cur.new;
      const raw = (shopCreate.newRunes || [])[Number(cur.new)];
      if (raw) {
        source = 'catalog';
        custom = {
          customGrade: Number(raw.grade) || 0,
          customCrest: raw.crest || '',
          customEffect: raw.effect || '',
          customEffectCrest: raw.effect_crest || ''
        };
      }
    }
    shopRuneDrawer = Object.assign({mode: 'createSocket', index: idx, query: '', group: '', crest: '', grade: '', sort: 'name', source, pick}, custom);
  } else {
    const r = shopEnsureRune();
    if (!r) return;
    shopRuneDrawer = {mode: 'runeWorkshop', index: 0, query: '', group: '', crest: '', grade: '', sort: 'name', source: 'catalog', pick: 'key:' + r.key};
  }
  shopRender();
  const input = document.getElementById('shopRuneDrawerSearch');
  if (input) input.focus();
}

function shopCloseRuneDrawer() {
  shopRuneDrawer = null;
  shopRender();
}

function shopBdRuneDrawerSearch(value) {
  if (!shopRuneDrawer) return;
  shopRuneDrawer.query = value;
  shopBdRuneDrawerRefresh();
}

function shopBdRuneDrawerSet(field, value) {
  if (!shopRuneDrawer) return;
  if (field === 'source') {
    if (shopRuneDrawer.source === value) return;
    shopRuneDrawer.source = value;
    shopRuneDrawer.query = '';
    shopRuneDrawer.group = '';
    shopRuneDrawer.crest = '';
    shopRuneDrawer.grade = '';
    shopRuneDrawer.pick = '';
    shopRender();
    const input = document.getElementById('shopRuneDrawerSearch');
    if (input) input.focus();
    return;
  }
  if (field === 'customGrade') shopRuneDrawer.customGrade = Number(value) || 0;
  else shopRuneDrawer[field] = value;
  if (field.indexOf('custom') === 0) shopBdRuneCustom(shopRuneDrawer);
  shopBdRuneDrawerRefresh();
}

function shopBdRuneDrawerPick(value) {
  if (!shopRuneDrawer) return;
  const d = shopRuneDrawer;
  d.pick = String(value);
  if (d.pick.indexOf('new:') === 0) {
    const raw = ((shopCreate && shopCreate.newRunes) || [])[Number(d.pick.slice(4))];
    if (raw) {
      d.customGrade = Number(raw.grade) || 0;
      d.customCrest = raw.crest || '';
      d.customEffect = raw.effect || '';
      d.customEffectCrest = raw.effect_crest || '';
    }
  }
  if (d.pick.indexOf('key:') === 0 || d.pick.indexOf('new:') === 0) shopBdRuneCustom(d);
  shopBdRuneDrawerRefresh();
}

function shopBdRuneDrawerConfirm() {
  const d = shopRuneDrawer;
  if (!d) return;
  if (d.mode === 'createSocket') {
    const s = shopCreate;
    if (!s) { shopCloseRuneDrawer(); return; }
    const pick = String(d.pick || '0');
    if (pick === '0') {
      s.sockets[d.index] = 0;
    } else if (pick.indexOf('uid:') === 0) {
      s.sockets[d.index] = Number(pick.slice(4));
    } else if (pick.indexOf('key:') === 0) {
      const key = pick.slice(4);
      if (!shopCatalog.runes[key]) { shopCloseRuneDrawer(); return; }
      const custom = shopBdRuneCustom(d);
      const problem = shopBdRuneCustomProblem(custom);
      if (problem) { shopSetNotice(problem); shopBdRuneDrawerRefresh(); return; }
      if (!Array.isArray(s.newRunes)) s.newRunes = [];
      s.newRunes.push({key: custom.key, grade: custom.grade, crest: custom.crest || '', effect: custom.effect || '', effect_crest: custom.effect_crest || ''});
      s.sockets[d.index] = {new: s.newRunes.length - 1};
    } else if (pick.indexOf('new:') === 0) {
      const idx = Number(pick.slice(4));
      const raw = (s.newRunes || [])[idx];
      if (raw) {
        const custom = shopBdRuneCustom(d);
        const problem = shopBdRuneCustomProblem(custom);
        if (problem) { shopSetNotice(problem); shopBdRuneDrawerRefresh(); return; }
        raw.grade = custom.grade;
        raw.crest = custom.crest || '';
        raw.effect = custom.effect || '';
        raw.effect_crest = custom.effect_crest || '';
      }
      s.sockets[d.index] = {new: idx};
    }
    shopCreatePreview = null;
    shopRuneDrawer = null;
    shopRender();
  } else {
    const pick = String(d.pick || '');
    const key = pick.indexOf('key:') === 0 ? pick.slice(4) : pick;
    shopRuneDrawer = null;
    if (key && shopCatalog.runes[key]) {
      shopRuneChange('key', key);
    } else {
      shopRender();
    }
  }
}

/* Global Esc closes whichever new drawer is open.  The dialog's own keydown
 * handler also covers Esc while an input has focus. */
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    if (shopRuneDrawer) { event.preventDefault(); shopCloseRuneDrawer(); }
    else if (shopBaseDrawer) { event.preventDefault(); shopBaseDrawerClose(); }
    else if (shopOptionDrawer) { event.preventDefault(); shopOptionDrawerClose(); }
    else if (shopBdPick) { event.preventDefault(); shopBdPickClose(); }
  });
}
