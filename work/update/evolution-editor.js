/* 1.2.x 红装 / 神话 · 进化装备（legacy.showcase）
 *
 * The GearEvolution records live only in the legacy show-case lists.  They
 * are snapshots (not the equipped tower gear).  Per the PCK-derived rules in
 * work/update/sync/gear_evolution_rules.py only the top-level level (0-10)
 * and rarity (0-4) are safe to edit here.  Every other field (evo, affixes,
 * crests, ...) stays untouched/read-only, and any values the game would not
 * normally produce are shown as warnings before writing.
 */
let shopEvolutionDraft = null;
let shopEvolutionPreview = null;

function shopEvolutionLists() {
  return ['showcase', 'showcase_stored', 'showcase_parked'];
}

function shopEvolutionListLabel(name) {
  return name === 'showcase' ? '展示墙 showcase'
    : name === 'showcase_stored' ? '仓库 stored'
      : '暂存 parked';
}

function shopEvolutionEnsure() {
  if (!shopSave || !shopSave.ok) return null;
  if (!shopEvolutionDraft || shopEvolutionDraft.sha !== shopSave.sha256) {
    shopEvolutionDraft = {
      sha: shopSave.sha256,
      edits: {},
      list: 'showcase'
    };
    shopEvolutionPreview = null;
  }
  return shopEvolutionDraft;
}

function shopEvolutionKey(listName, id) {
  return listName + ':' + id;
}

function shopEvolutionRows(listName) {
  if (!shopSave || !shopSave.ok) return [];
  const lists = shopSave.gearEvolution || {};
  const rows = lists[listName];
  return Array.isArray(rows) ? rows : [];
}

function shopEvolutionRow(listName, id) {
  const rows = shopEvolutionRows(listName);
  for (const row of rows) if (row && Number(row.id) === Number(id)) return row;
  return null;
}

function shopEvolutionView(listName, id) {
  const row = shopEvolutionRow(listName, id);
  return row && row.view ? row.view : null;
}

function shopEvolutionChanges(listName, id) {
  const draft = shopEvolutionEnsure();
  if (!draft) return {};
  return draft.edits[shopEvolutionKey(listName, id)] || {};
}

function shopEvolutionAnyDirty() {
  const draft = shopEvolutionEnsure();
  if (!draft) return false;
  for (const key of Object.keys(draft.edits)) {
    if (draft.edits[key] && Object.keys(draft.edits[key]).length) return true;
  }
  return false;
}

function shopEvolutionSet(listName, id, field, value) {
  const view = shopEvolutionView(listName, id);
  if (!view) return;
  if (field !== 'level' && field !== 'rarity') return;
  const n = Number(value);
  const max = field === 'level' ? 10 : 4;
  if (!Number.isInteger(n) || n < 0 || n > max) {
    shopSetNotice((field === 'level' ? '等级' : '稀有度') + '必须是 0-' + max + ' 的整数。');
    shopRender();
    return;
  }
  const draft = shopEvolutionEnsure();
  const key = shopEvolutionKey(listName, id);
  const changes = Object.assign({}, draft.edits[key] || {});
  if (n === Number(view[field])) delete changes[field];
  else changes[field] = n;
  if (Object.keys(changes).length) draft.edits[key] = changes;
  else delete draft.edits[key];
  shopEvolutionPreview = null;
  shopSetNotice('');
  shopRender();
}

function shopEvolutionDiscard() {
  shopEvolutionDraft = null;
  shopEvolutionPreview = null;
  shopEvolutionEnsure();
  shopSetNotice('已放弃展示柜编辑草稿。');
  shopRender();
}

/* Local preview warnings mirror the PCK-derived rules in
 * gear_evolution_rules.py.  The authoritative check still happens inside
 * save_engine.validate_and_prepare when the spec is applied. */
function shopEvolutionLocalWarnings(listName, id, changes) {
  const view = shopEvolutionView(listName, id);
  if (!view) return [];
  const out = [];
  const beforeLevel = Number(view.level);
  const beforeRarity = Number(view.rarity);
  const level = changes.level !== undefined ? Number(changes.level) : beforeLevel;
  const rarity = changes.rarity !== undefined ? Number(changes.rarity) : beforeRarity;
  const label = listName + ' id=' + id + '（' + (view.name || view.key || '?') + '）';
  if (level !== beforeLevel) {
    if (!Number.isInteger(level) || level < 0 || level > 10) out.push(label + '：level 必须在 0..10。');
  }
  if (rarity !== beforeRarity) {
    if (!Number.isInteger(rarity) || rarity < 0 || rarity > 4) out.push(label + '：rarity 必须在 0..4。');
  }
  const evo = view.evo || {};
  if (Array.isArray(evo.points) && evo.points.length && Array.isArray(evo.done)) {
    const due = evo.points.filter(p => Number(p.requiredLevel) <= level).map(p => p.point).sort((a, b) => a - b);
    const done = evo.done.filter(x => Number.isInteger(Number(x))).map(Number).sort((a, b) => a - b);
    if (due.join(',') !== done.join(',') && (level !== beforeLevel)) {
      out.push(label + '：按游戏的自然解锁节奏，Lv.' + level + ' 应对应已选进化点 [' + due.join(', ') +
        ']，但当前 done=[' + done.join(', ') + ']。游戏通常不会产生这种组合（可能仍能读取）。');
    }
  }
  if (Array.isArray(evo.doneAboveLevel) && evo.doneAboveLevel.length) {
    out.push(label + '：已有进化点高于当前等级门槛：' + evo.doneAboveLevel.join('、') + '。');
  }
  if ((view.isLegendary || view.isArtifact || view.isWings) && rarity !== 3) {
    out.push(label + '：传说/神器/尾翼的 rarity 会被游戏的 sync_tier 归一为 ORANGE(3)；' +
      '改成 rarity=' + rarity + ' 后下一次同步可能被改回 3（显示标签也仍是特殊神器）。');
  }
  if (rarity === 4) {
    out.push(label + '：rarity=4「神话」是合法枚举，但 1.2.x 的普通掉落/升级路径里没有找到自然来源（可能是旧档/特殊奖励）；写入后可能看起来不像游戏内正常产物。');
  }
  if (view.showcaseWorthy === false) {
    out.push(label + '：按游戏规则该条目目前不满足 showcase_worthy（level>=7 或 传说/神器 或 rarity==4）；展示墙可能不会把它当作正常条目。');
  }
  if (view.issues) {
    for (const e of (view.issues.errors || [])) out.push(label + '：' + e);
    for (const w of (view.issues.warnings || [])) out.push(label + '：' + w);
  }
  if (view.catalogKnown === false) {
    out.push(label + '：catalog 查不到这个底材（可能是模组/命名变体）；只按原始 key 显示，无法核对底材规则。');
  }
  return Array.from(new Set(out));
}

function shopEvolutionListHtml(listName) {
  const rows = shopEvolutionRows(listName);
  if (!rows.length) {
    return '<div class="shopCard"><h2>' + esc(shopEvolutionListLabel(listName)) + '</h2>' +
      '<div class="hint">没有条目。</div></div>';
  }
  let html = '<div class="shopCard"><h2>' + esc(shopEvolutionListLabel(listName)) +
    ' <small>（' + rows.length + ' 条）</small></h2><div class="bdGrid">';
  for (const row of rows) {
    const view = row.view || {};
    const id = row.id;
    const changes = shopEvolutionChanges(listName, id);
    const dirty = Object.keys(changes).length > 0;
    const level = changes.level !== undefined ? changes.level : view.level;
    const rarity = changes.rarity !== undefined ? changes.rarity : view.rarity;
    const evo = view.evo || {};
    const evolutionBase = view.item && typeof shopItem === 'function' ? shopItem(view.item.key) : null;
    const evolutionStats = evolutionBase ? shopBaseStatsText(evolutionBase) : '';
    let rarityOptions = '';
    for (let r = 0; r < 5; r++) {
      rarityOptions += '<option value="' + r + '"' + (Number(rarity) === r ? ' selected' : '') + '>' +
        esc(shopBdRarityName(r)) + '</option>';
    }
    html += '<div class="bdSlotCard' + (dirty ? ' changed' : '') + '">' +
      '<div class="bdSlotHead"><strong>' + esc(view.name || view.key || '?') + '</strong>' +
      '<small>' + esc(listName) + ' #' + esc(id) + '</small></div>' +
      '<div class="hint">' + esc(view.label || '') + (dirty ? ' · <span class="bdDraftMark">草稿</span>' : '') + '</div>' +
      (evolutionStats ? '<div class="hint">基础属性：' + esc(evolutionStats) + '</div>' : '') +
      '<div class="bdMeta">稀有度：<b>' + esc(view.rarityLabel || view.rarityName || '未知') + '</b>' +
      (view.rarityName && view.rarityName !== view.rarityLabel ? '（数值稀有度 ' + esc(view.rarityName) + '）' : '') +
      ' · 等级 Lv.' + esc(view.level) + '/' + esc(view.maxLevel || 10) +
      (view.color ? ' · <span style="color:' + esc(view.color) + '">展示色</span>' : '') + '</div>' +
      '<div class="hint">' + esc(evo.summary || '无 evo（0 个进化点，未进化）') + '</div>' +
      (evo.missing && evo.missing.length ? '<div class="hint">按等级应得但未选的点：' + esc(evo.missing.join('、')) + '</div>' : '') +
      '<div class="bdRuneDrawerTools" style="padding:6px 0 0">' +
      '<label class="metaInline">等级 <input type="number" min="0" max="10" step="1" value="' + esc(level) +
      '" onchange="shopEvolutionSet(\'' + listName + '\',' + Number(id) + ',\'level\',this.value)" style="width:68px"></label>' +
      '<label class="metaInline">稀有度 <select onchange="shopEvolutionSet(\'' + listName + '\',' + Number(id) + ',\'rarity\',this.value)">' +
      rarityOptions + '</select></label></div>' +
      '<details><summary class="hint">进化详情 / 只读（点此展开）</summary>' +
      (Array.isArray(evo.points) && evo.points.length
        ? '<ul class="bdTierList">' + evo.points.map(p => '<li>' + esc(p.point) + ' 点 · ' +
          esc(p.kindLabel || p.kind || '') + ' · 需 Lv.' + esc(p.requiredLevel) + ' · ' +
          (p.done ? '已选' : '未选') + '</li>').join('') + '</ul>' : '') +
      '<pre class="bdPre">' + esc(JSON.stringify(view.item || {}, null, 1).slice(0, 30000)) + '</pre></details>' +
      '<div class="shopActions"><span class="hint">id ' + esc(id) + ' · ' + esc(view.key || '') + '</span></div>' +
      '</div>';
  }
  return html + '</div></div>';
}

function shopEvolutionPreviewHtml() {
  if (!shopEvolutionPreview) return '';
  const edits = shopEvolutionPreview.showcase_edits || [];
  const lines = edits.map(e => {
    const view = shopEvolutionView(e.list || 'showcase', e.id) || {};
    return '<div class="bdMeta">' + esc((e.list || 'showcase') + ' #' + e.id) + ' · ' +
      esc(view.name || view.key || '') + '：' +
      (e.level !== undefined ? '等级 ' + esc(view.level) + ' → ' + esc(e.level) : '') +
      (e.level !== undefined && e.rarity !== undefined ? '，' : '') +
      (e.rarity !== undefined ? '稀有度 ' + esc(view.rarityName || view.rarity) + ' → ' + esc(shopBdRarityName(e.rarity)) : '') +
      '</div>';
  }).join('');
  let warnings = [];
  for (const e of edits) warnings = warnings.concat(shopEvolutionLocalWarnings(e.list || 'showcase', e.id, {
    level: e.level, rarity: e.rarity
  }));
  warnings = Array.from(new Set(warnings));
  return '<div class="shopCard"><h2>展示柜编辑预览</h2>' +
    '<div class="hint">只改 legacy.showcase* 的 level / rarity；evo、词条、纹章、词条等只读字段原样保留。' +
    ' 展示柜是快照，不是当前高塔 loadout，不会直接改变已穿装备强度。</div>' +
    lines + shopBdWarningsHtml(warnings) +
    '<pre class="bdPre">' + esc(JSON.stringify(shopEvolutionPreview, null, 2)) + '</pre>' +
    (shopWriteBlocked() ? '<div class="hint">当前只读：' + esc(shopWriteBlockReason()) + '</div>' : '') +
    '<div class="shopActions"><button type="button" class="primary" ' + (shopWriteBlocked() ? 'disabled ' : '') +
    'onclick="shopEvolutionCommit()">确认写入展示柜</button> ' +
    '<button type="button" onclick="shopEvolutionPreview=null;shopRender()">取消预览</button></div></div>';
}

function shopEvolutionPreviewBuild() {
  const draft = shopEvolutionEnsure();
  if (!draft) return;
  const edits = [];
  for (const listName of shopEvolutionLists()) {
    const rows = shopEvolutionRows(listName);
    for (const row of rows) {
      const changes = draft.edits[shopEvolutionKey(listName, row.id)];
      if (!changes || !Object.keys(changes).length) continue;
      const edit = {list: listName, id: Number(row.id)};
      if (changes.level !== undefined) edit.level = changes.level;
      if (changes.rarity !== undefined) edit.rarity = changes.rarity;
      edits.push(edit);
    }
  }
  if (!edits.length) { shopSetNotice('没有未写入的展示柜改动。'); return; }
  shopEvolutionPreview = {
    baseSha256: shopSave.sha256,
    baseMtimeNs: shopSave.mtimeNs,
    savePath: shopSave.savePath,
    showcase_edits: edits
  };
  shopSetNotice('');
  shopRender();
}

function shopEvolutionCommit() {
  if (!shopEvolutionPreview || shopBusy) return;
  if (shopWriteBlocked()) { shopSetNotice(shopWriteBlockReason() + '。'); return; }
  const spec = shopEvolutionPreview;
  shopEvolutionPreview = null;
  shopRequestApply(spec);
}

function shopRenderEvolution() {
  const body = el('shopBody');
  if (!body) return;
  if (!shopSave || !shopSave.ok) { body.innerHTML = '<p class="empty">正在读取展示柜 / 进化装备…</p>'; return; }
  const draft = shopEvolutionEnsure();
  if (!draft) { body.innerHTML = '<p class="empty">展示柜数据不可用。</p>'; return; }
  if (!shopSave.gearEvolution) {
    body.innerHTML = '<div class="shopCard"><h2>红装 / 神话 · 进化装备</h2><div class="hint">当前存档摘要没有 gearEvolution 数据；请刷新游戏数据后重试。</div></div>';
    return;
  }
  const dirty = shopEvolutionAnyDirty();
  let html = '<div class="shopCard"><h2>红装 / 神话 · GearEvolution（legacy.showcase）</h2>' +
    '<div class="hint">这些是 ' + esc((shopCatalog && shopCatalog.version) || '1.2.1') + ' 锻造/展示柜里的进化装备快照，不是 [spire] gear 高塔装备；它们使用 <b>rarity 稀有度</b>（普通/精良/稀有/史诗/神话）和 <b>level 等级 0–10</b>，与高塔的 grade 品质是两套刻度。' +
    ' 只允许改 level / rarity（游戏规则支持的安全最小面）；evo、词条、纹章等一律只读并原样保留。</div>' +
    '<div class="hint">依据：gear_evolution.gdc / forge_build.gdc 的常量与真实存档交叉验证。evo.done 是进化点 id（3/5/7/10），不是等级；解锁等级是 3/5/8/9。' +
    ' 把等级改到与已有 done 不匹配、把传说/神器 rarity 改成非 3、rarity=4 神话等会显示“游戏适配提示”，但不会静默写入。</div>' +
    '<div class="shopActions">' +
    '<button type="button" class="primary" ' + (shopWriteBlocked() ? 'disabled ' : '') + 'onclick="shopEvolutionPreviewBuild()"' + (dirty ? '' : ' disabled') + '>预览修改（' + Object.keys(draft.edits).length + ' 条）</button> ' +
    '<button type="button" onclick="shopEvolutionDiscard()">放弃草稿 / 重新读取</button></div>' +
    '</div>';
  html += shopEvolutionListHtml('showcase');
  html += shopEvolutionListHtml('showcase_stored');
  html += shopEvolutionListHtml('showcase_parked');
  html += shopEvolutionPreviewHtml();
  body.innerHTML = html;
}
