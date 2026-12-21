/* 更多存档字段（只读）
 *
 * The older "remaining save fields" checklist (legacy discoveries, feats
 * progress, codex discoveries, collection, history, luck, forms, moves,
 * settings, throne trophy) is shown here for inspection only.  These fields
 * carry progression/achievement/statistical meaning; writing them without a
 * game-derived validator would be less safe than leaving them read-only.
 */
function shopExtraArchiveJson(value) {
  try { return JSON.stringify(value, null, 1); } catch (e) { return String(value); }
}

function shopExtraArchiveDetails(title, value, summary) {
  if (value === undefined) return '';
  const text = shopExtraArchiveJson(value);
  if (text === undefined) return '';
  return '<details><summary class="hint"><b>' + esc(title) + '</b>' +
    (summary ? ' · ' + esc(summary) : '') + '</summary>' +
    '<pre class="bdPre">' + esc(text.length > 40000 ? text.slice(0, 40000) + '\n…（已截断）' : text) + '</pre></details>';
}

function shopExtraLastRunsHtml(history) {
  const builds = Array.isArray(history && history.builds) ? history.builds : [];
  const slots = ['weapon', 'head', 'body', 'boots', 'wings'];
  const gearName = (entry) => {
    if (!entry || typeof entry !== 'object') return '';
    if (entry.custom) return String(entry.custom);
    const base = String(entry.base || entry.key || '');
    const item = (typeof shopItem === 'function' ? shopItem(base) : null) || {};
    return item.n || base || '?';
  };
  let html = '<div class="shopCard" id="shopLastRuns"><h2>上一局 · 最近 5 次结束配装（只读）</h2>' +
    '<div class="hint">来自 [history] builds；记录的是每局<span style="color:inherit">结束时</span>的配装，模式包含普通征程与高塔。这里只读展示，不参与写入，也不会因高塔工坊写其它页签而被改动。</div>';
  if (!builds.length) {
    return html + '<p class="empty">还没有上一局记录。完成一局后再打开这里，游戏会写入最近 5 次配装。</p></div>';
  }
  html += '<div class="shopLastRunsGrid">';
  for (let i = builds.length - 1; i >= 0; i--) {
    const b = builds[i] || {};
    const gear = b.gear && typeof b.gear === 'object' ? b.gear : {};
    const modeName = b.mode === 'spire' ? '高塔' : '征程';
    const outcome = b.won ? '通关' : '撤离/结束';
    const progress = b.mode === 'spire'
      ? ('最高层 ' + (Number(b.stage) || 0))
      : ('到达关卡 ' + (Number(b.stage) || 0));
    const when = Number(b.time) > 0 ? new Date(Number(b.time) * 1000).toLocaleString() : '时间未知';
    const gearRows = slots.map(slot => {
      const item = gear[slot];
      if (!item || typeof item !== 'object') return '';
      return '<span class="pill">' + esc({weapon:'武器', head:'头盔', body:'护甲', boots:'靴子', wings:'尾翼'}[slot]) +
        '</span> ' + esc(gearName(item)) + (Number(item.enhance) ? ' +' + esc(item.enhance) : '');
    }).filter(Boolean);
    const crestParts = Object.entries(b.crests && typeof b.crests === 'object' ? b.crests : {})
      .filter(([, tier]) => Number(tier) > 0)
      .map(([id, tier]) => esc(id) + ' Lv.' + esc(tier));
    html += '<div class="shopLastRunCard">' +
      '<div class="row"><strong>#' + (i + 1) + ' ' + esc(modeName) + ' · ' + esc(b.won ? '通关' : '未通关') + '</strong>' +
      '<span class="pill' + (b.won ? ' on' : '') + '">' + esc(outcome) + '</span></div>' +
      '<div class="hint">' + esc(when) + ' · ' + esc(progress) +
      (b.tier !== undefined && b.tier !== null ? ' · 难度档 ' + esc(b.tier) : '') +
      (b.biome ? ' · ' + esc(b.biome) : '') + (b.area ? ' / ' + esc(b.area) : '') + '</div>' +
      '<div class="hint">角色：' + esc(b.hero || '未知') + '</div>' +
      '<div class="shopLastRunGear">' + (gearRows.length ? gearRows.map(x => '<div>' + x + '</div>').join('') : '<span class="hint">没有保存装备</span>') + '</div>' +
      (crestParts.length ? '<div class="hint">纹章：' + crestParts.join(' · ') + '</div>' : '') +
      '</div>';
  }
  html += '</div></div>';
  return html;
}

function shopBdKitsHtml() {
  if (!shopSave || !shopSave.ok || !shopSave.spire) return '';
  const saved = Array.isArray(shopSave.spire.kits) ? shopSave.spire.kits : [];
  const slots = ['weapon', 'head', 'body', 'boots', 'wings'];
  const slotName = {weapon: '武器', head: '头盔', body: '护甲', boots: '靴子', wings: '尾翼'};
  let html = '<div class="shopCard" id="shopBdKits"><div class="row"><strong>镶嵌台 · 三套一键配装（1.2.1 起）</strong>' +
    '<span class="hint">来自 [spire] kits；只读展示，切换只改当前 BD 草稿，仍需预览确认后才会写入</span></div>';
  if (!saved.length) {
    return html + '<div class="hint">这份旧存档还没有 kits 字段。进入 1.2.1 或更新版本的游戏并在镶嵌台保存配装后，这里会显示最多 3 套；其它页签写入不会改动它。</div></div>';
  }
  html += '<div class="shopKitsGrid">';
  for (let i = 0; i < 3; i++) {
    const kit = saved[i] && typeof saved[i] === 'object' ? saved[i] : {};
    const rows = slots.map(slot => {
      const uid = Number(kit[slot]);
      const gear = uid ? shopBdGearByUid(uid) : null;
      const info = gear ? shopItem(gear.base) : null;
      const setLabel = gear && gear.set ? (((shopCatalog.sets || {})[gear.set] || {}).n || gear.set) : '';
      return '<div class="shopKitSlot' + (gear ? '' : ' empty') + '"><span class="hint">' + slotName[slot] + '</span>' +
        (gear ? '<b>' + esc((typeof shopGearTitle === 'function' && shopGearTitle(gear)) || (info && info.n) || gear.base) + '</b>' +
          '<small>+' + esc(Number(gear.enhance) || 0) + (setLabel ? ' · ' + esc(setLabel) : '') + '</small>'
          : '<span class="hint">空</span>') + '</div>';
    }).filter(Boolean).join('');
    const count = Object.keys(kit).filter(k => slots.includes(k) && Number(kit[k]) > 0).length;
    html += '<div class="shopKitCard"><div class="row"><strong>配装 ' + (i + 1) + '</strong><span class="pill' +
      (count ? ' on' : '') + '">' + (count ? count + ' / 5 槽' : '空') + '</span></div>' +
      '<div class="shopKitSlots">' + (rows || '<span class="hint">尚未保存配装</span>') + '</div>' +
      '<div class="shopActions"><button type="button" ' + (count ? '' : 'disabled ') +
      'onclick="shopBdApplyKit(' + i + ')">在草稿中切换此套</button></div></div>';
  }
  return html + '</div></div>';
}

function shopBdApplyKit(index) {
  if (!shopBdEnsureDraft()) return;
  const saved = (shopSave.spire && Array.isArray(shopSave.spire.kits)) ? shopSave.spire.kits : [];
  const kit = saved[index] && typeof saved[index] === 'object' ? saved[index] : {};
  const next = {};
  const skipped = [];
  for (const slot of shopBdSlotIds()) {
    const uid = Number(kit[slot]);
    if (!uid) continue;
    const gear = shopBdGearByUid(uid);
    const info = gear ? shopItem(gear.base) : null;
    if (!gear || !info || info.slot !== slot) { skipped.push(slot); continue; }
    next[slot] = uid;
  }
  shopBdDraft = next;
  shopBdPreview = null;
  shopBdPick = null;
  shopSetNotice('已把配装 ' + (Number(index) + 1) + ' 装入当前 BD 草稿' +
    (skipped.length ? '；原套装中这 ' + skipped.map(s => slotNameForKits(s)).join('、') + ' 引用的装备已不存在，已留空' : '') +
    '。请检查共鸣/纹章预览后手动确认写入。');
  shopRender();
}

function slotNameForKits(slot) {
  return {weapon: '武器', head: '头盔', body: '护甲', boots: '靴子', wings: '尾翼'}[slot] || slot;
}

function shopExtraArchiveHtml() {
  if (!shopSave || !shopSave.ok) return '';
  const l = shopSave.legacy || {};
  const f = shopSave.feats || {};
  const c = shopSave.codex || {};
  const p = f.progress || {};
  const counts = p.counts || {};
  const countsText = Object.keys(counts).map(k => k + '=' + counts[k]).join(' · ');
  const codexArr = ['runes', 'legends', 'bases', 'bosses', 'boss_kinds', 'fresh', 'met', 'stars'];
  const collection = shopSave.collection || {};
  const history = shopSave.history || {};
  const luck = shopSave.luck || {};
  const forms = shopSave.forms || {};
  const moves = shopSave.moves || {};
  const settings = shopSave.settings || {};
  const historyRuns = Array.isArray(history.runs) ? history.runs.length : 0;

  let html = '<div class="shopCard"><h2>更多存档字段（只读）</h2>' +
    '<div class="hint">这些字段只用于查看，暂不提供编辑：它们涉及成就、发现、统计与历史；在缺少游戏侧逐字段校验前，本工具不会写入。' +
    ' 高塔工坊的可用编辑范围仍以各页签为准。</div>' +
    '<div class="bdMeta">feats.progress 计数：' + esc(countsText || '（空）') + ' · done ' +
    esc(Object.keys(p.done || {}).length) + ' 项 · seen ' + esc(Object.keys(p.seen || {}).length) + ' 项</div>' +
    shopExtraArchiveDetails('legacy.line_legend', l.line_legend) +
    shopExtraArchiveDetails('legacy.seen_legends', l.seen_legends, Array.isArray(l.seen_legends) ? l.seen_legends.length + ' 条' : '') +
    shopExtraArchiveDetails('legacy.spire_card（塔门钥石）', l.spire_card === true ? true : false, l.spire_card ? '已获得 · 可提前开启高塔' : '未获得') +
    shopExtraArchiveDetails('legacy.weapons / hidden_found', {weapons: l.weapons, hidden_found: l.hidden_found}) +
    shopExtraArchiveDetails('feats.progress', p) +
    '<div class="bdMeta">图鉴发现（codex）：' +
    codexArr.map(k => k + ' ' + (Array.isArray(c[k]) ? c[k].length : (c[k] && typeof c[k] === 'object' ? Object.keys(c[k]).length : 0))).join(' · ') +
    '</div>' +
    codexArr.map(k => shopExtraArchiveDetails('codex.' + k, c[k])).join('') +
    shopExtraArchiveDetails('codex.combos', c.combos) +
    shopExtraArchiveDetails('collection', collection) +
    shopExtraLastRunsHtml(history) +
    shopExtraArchiveDetails('history.builds（原始）', history.builds, (Array.isArray(history.builds) ? history.builds.length : 0) + ' 局 · 最多5局') +
    shopExtraArchiveDetails('history.runs', history.runs, historyRuns + ' 局') +
    shopExtraArchiveDetails('luck.counts', luck.counts) +
    shopExtraArchiveDetails('forms.chosen', forms.chosen) +
    shopExtraArchiveDetails('moves', moves) +
    shopExtraArchiveDetails('settings.hints_done', settings.hints_done) +
    shopExtraArchiveDetails('throne.trophy（只读）', shopSave.throne ? shopSave.throne.trophy : undefined) +
    '</div>';
  return html;
}
