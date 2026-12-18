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
    shopExtraArchiveDetails('legacy.weapons / hidden_found', {weapons: l.weapons, hidden_found: l.hidden_found}) +
    shopExtraArchiveDetails('feats.progress', p) +
    '<div class="bdMeta">图鉴发现（codex）：' +
    codexArr.map(k => k + ' ' + (Array.isArray(c[k]) ? c[k].length : (c[k] && typeof c[k] === 'object' ? Object.keys(c[k]).length : 0))).join(' · ') +
    '</div>' +
    codexArr.map(k => shopExtraArchiveDetails('codex.' + k, c[k])).join('') +
    shopExtraArchiveDetails('codex.combos', c.combos) +
    shopExtraArchiveDetails('collection', collection) +
    shopExtraArchiveDetails('history.runs', history.runs, historyRuns + ' 局') +
    shopExtraArchiveDetails('luck.counts', luck.counts) +
    shopExtraArchiveDetails('forms.chosen', forms.chosen) +
    shopExtraArchiveDetails('moves', moves) +
    shopExtraArchiveDetails('settings.hints_done', settings.hints_done) +
    shopExtraArchiveDetails('throne.trophy（只读）', shopSave.throne ? shopSave.throne.trophy : undefined) +
    '</div>';
  return html;
}
