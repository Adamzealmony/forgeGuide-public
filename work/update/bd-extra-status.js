/* 锻炉手册 · 1.2.0 当前 BD 补充状态
 *
 * shopBdStatusExtraHtml(gears, counts) renders the parts of the current build
 * that the upper realtime panels do not count: the etching board (talents),
 * the active banethrall + its rune sockets, and the character's passive.
 *
 * Among the content of this section, only the character's built-in crest is
 * already counted (shopBdCrestCounts adds +1).  Everything else is display
 * only: names, levels, numbers and effect texts come straight from the save
 * summary / spire_catalog.json and are never re-derived with hand-written
 * formulas.  Nothing here writes the save.
 */

function shopBdStatusExtraEsc(value) {
  return esc(value === undefined || value === null ? '' : String(value));
}

function shopBdStatusExtraArray(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return Object.keys(value).map(function (key) { return value[key]; });
  return [];
}

function shopBdStatusExtraIndex(list) {
  const out = {};
  if (Array.isArray(list)) {
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const id = item.id !== undefined && item.id !== null ? item.id : item.k;
      if (id !== undefined && id !== null && id !== '') out[String(id)] = item;
    }
    return out;
  }
  if (list && typeof list === 'object') {
    for (const key of Object.keys(list)) {
      const item = list[key];
      if (!item || typeof item !== 'object') continue;
      const id = item.id !== undefined && item.id !== null ? item.id : (item.k !== undefined && item.k !== null ? item.k : key);
      out[String(id)] = item;
    }
  }
  return out;
}

function shopBdStatusExtraNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function shopBdStatusExtraTalentKindName(kind) {
  const names = {
    origin: '起点', small: '小节点', notable: '要点', strong: '强力',
    key: '誓约', endless: '无尽', bridge: '桥接'
  };
  if (kind === undefined || kind === null || kind === '') return '节点';
  return names[String(kind)] || String(kind);
}

/* catalog.talents.nodes[].effects is the readable text.  Some nodes may only
 * carry effectTemplates; use their template strings as a last-resort fallback
 * (never substitute numbers ourselves). */
function shopBdStatusExtraTalentEffect(node) {
  if (!node) return '';
  const effects = [];
  if (Array.isArray(node.effects)) {
    for (const item of node.effects) {
      if (item !== undefined && item !== null && String(item) !== '') effects.push(String(item));
    }
  }
  if (effects.length) return effects.join('；');
  const templates = [];
  if (Array.isArray(node.effectTemplates)) {
    for (const item of node.effectTemplates) {
      if (item && item.template !== undefined && item.template !== null && String(item.template) !== '') {
        templates.push(String(item.template));
      }
    }
  }
  return templates.length ? '模板：' + templates.join('；') : '';
}

function shopBdStatusExtraTalentHtml(spire, catalog) {
  const doc = catalog && catalog.talents && typeof catalog.talents === 'object' ? catalog.talents : null;
  const nodeList = doc && Array.isArray(doc.nodes) ? doc.nodes : [];
  const nodeMap = {};
  for (const node of nodeList) {
    if (node && node.id !== undefined && node.id !== null) nodeMap[String(node.id)] = node;
  }
  const branchMap = {};
  if (doc && Array.isArray(doc.branches)) {
    for (const b of doc.branches) if (b && b.id !== undefined && b.id !== null) branchMap[String(b.id)] = b.name || b.id;
  }

  let html = '<div class="bdMeta"><b>刻纹盘</b> <span class="bdPill warn">仅展示 · 未计入</span></div>';
  const talents = spire && spire.talents && typeof spire.talents === 'object' ? spire.talents : null;
  if (!talents) return html + '<div class="hint">存档没有 <code>spire.talents</code> 数据。</div>';

  const ownedRaw = talents.owned;
  const owned = ownedRaw && typeof ownedRaw === 'object' && !Array.isArray(ownedRaw) ? ownedRaw : {};
  const ownedIds = Object.keys(owned);
  const repeatRaw = talents.repeat;
  const repeat = repeatRaw && typeof repeatRaw === 'object' && !Array.isArray(repeatRaw) ? repeatRaw : {};
  const constants = doc && doc.constants ? doc.constants : {};
  const plansCount = Number.isInteger(Number(constants.PLANS)) && Number(constants.PLANS) > 0 ? Number(constants.PLANS) : 3;
  const keysLimit = Number.isInteger(Number(constants.KEYS_LIT)) && Number(constants.KEYS_LIT) >= 0 ? Number(constants.KEYS_LIT) : 2;

  if (!nodeList.length) {
    return html + '<div class="hint">当前 catalog 没有 <code>talents.nodes</code> 数据：只读到存档 <code>owned</code> ' +
      shopBdStatusExtraEsc(ownedIds.length) + ' 个节点、<code>repeat</code> ' + shopBdStatusExtraEsc(Object.keys(repeat).length) +
      ' 条，无法显示节点名与效果原文。</div>';
  }

  const plans = talents.plans;
  const planNumber = shopBdStatusExtraNumber(talents.plan);
  const planOk = planNumber !== null && Number.isInteger(planNumber) && planNumber >= 0 && planNumber < plansCount;
  const planList = planOk && Array.isArray(plans) && Array.isArray(plans[planNumber]) ? plans[planNumber] : null;
  const fallback = !planList;

  let activeIds;
  if (fallback) activeIds = ownedIds.slice();
  else {
    activeIds = [];
    for (const id of planList) {
      if (id !== undefined && id !== null) activeIds.push(String(id));
    }
  }

  const activeSet = new Set(activeIds);
  const purchased = nodeList.filter(function (n) { return n && n.kind !== 'origin'; }).length;
  const unknownIds = activeIds.filter(function (id) { return !nodeMap[id]; });
  const missingOwned = fallback ? [] : activeIds.filter(function (id) { return !Object.prototype.hasOwnProperty.call(owned, id); });
  const endlessIds = activeIds.filter(function (id) { return nodeMap[id] && nodeMap[id].kind === 'endless'; });
  const repeatIds = Object.keys(repeat);
  const repeatInActive = repeatIds.filter(function (id) { return activeSet.has(id); });
  const repeatMissing = endlessIds.filter(function (id) {
    const value = repeat[id];
    return !(value !== undefined && value !== null && Number.isInteger(Number(value)) && Number(value) >= 1);
  });
  const pointsTotal = shopTalentPointsTotal();
  const talentPointCost = function (node, rank) {
    return shopTalentPoints(node, rank);
  };
  let pointsUsed = 0;
  let keysLit = 0;
  if (!fallback) {
    for (const id of activeIds) {
      const node = nodeMap[id];
      if (!node) continue;
      const rank = node.kind === 'endless' ? Number(repeat[id] || 1) : 1;
      pointsUsed += talentPointCost(node, rank);
      if (node.kind === 'key') keysLit += 1;
    }
  }

  html += '<div class="bdStatRow">';
  if (fallback) html += '<span>已解锁（回退列表）<b>' + shopBdStatusExtraEsc(activeIds.length) + '</b> 个节点</span>';
  else html += '<span>当前方案 <b>方案 ' + shopBdStatusExtraEsc(planNumber + 1) + '</b> / ' + plansCount + '</span><span>方案点亮 <b>' + shopBdStatusExtraEsc(activeIds.length) + '</b> 个节点</span>';
  if (!fallback) {
    html += '<span>刻纹点 <b>' + shopBdStatusExtraEsc(pointsUsed) + ' / ' + shopBdStatusExtraEsc(pointsTotal) + '</b>' +
      (pointsUsed > pointsTotal ? ' <span class="bdPill warn">超过上限</span>' : '') + '</span>' +
      '<span>誓约 <b>' + shopBdStatusExtraEsc(keysLit) + '</b> / ' + keysLimit + '</span>';
  } else {
    html += '<span>刻纹点上限 <b>' + shopBdStatusExtraEsc(pointsTotal) + '</b></span>';
  }
  html += '<span>已解锁 <b>' + shopBdStatusExtraEsc(ownedIds.length) + '</b>' + (purchased ? ' / ' + shopBdStatusExtraEsc(purchased) : '') + '</span>';
  if (endlessIds.length) html += '<span>无尽节点 <b>' + shopBdStatusExtraEsc(endlessIds.length) + '</b> 个</span>';
  html += '</div>';

  if (fallback) {
    html += '<div class="hint"><b>无法确定当前方案</b>：<code>talents.plan</code> 不是 0–' + (plansCount - 1) + ' 的整数，或 <code>talents.plans[plan]</code> 不是数组（旧档/损坏）。已回退显示 <code>owned</code> 中的 ' +
      shopBdStatusExtraEsc(ownedIds.length) + ' 个已解锁节点（无尽节点等级取 <code>repeat[id]</code>，其余固定 1 级）。' +
      '回退列表只表示已解锁，不代表当前点亮；<b>无法判断</b>当前实际生效的是哪些节点。</div>';
  } else {
    const planCounts = [];
    for (let i = 0; i < plansCount; i++) planCounts.push('方案 ' + (i + 1) + ' = ' + (Array.isArray(plans[i]) ? plans[i].length : '—'));
    html += '<div class="hint">口径：当前方案 = <code>talents.plan</code>（0 基，显示为方案 ' + shopBdStatusExtraEsc(planNumber + 1) + '）→ <code>talents.plans[plan]</code>；' +
      '无尽节点等级 = <code>talents.repeat[id]</code>（缺省 1 级）；<code>owned</code> 的值是<b>累计已付碎片，不是等级</b>。' +
      plansCount + ' 个方案节点数：' + shopBdStatusExtraEsc(planCounts.join(' · ')) + '（当前用方案 ' + shopBdStatusExtraEsc(planNumber + 1) + '）。</div>';
    const pr = constants.POINT_RULES && typeof constants.POINT_RULES === 'object' ? constants.POINT_RULES : {};
    const cap = constants.POINT_CAP && typeof constants.POINT_CAP === 'object' ? constants.POINT_CAP : {};
    const pKey = Number.isFinite(Number(pr.key)) ? Number(pr.key) : 3;
    const pMin = Number.isFinite(Number(pr.endlessMin)) ? Number(pr.endlessMin) : 1;
    const pOther = Number.isFinite(Number(pr.other)) ? Number(pr.other) : 1;
    const pStep = Number(pr.endlessStep) > 0 ? Number(pr.endlessStep) : (Number(constants.ENDLESS_POINTS_PER_RANK) > 0 ? Number(constants.ENDLESS_POINTS_PER_RANK) : 5);
    const pBase = Number.isFinite(Number(constants.BASE_POINTS)) ? Number(constants.BASE_POINTS) : 3;
    const pFirst = Number(cap.first) > 0 ? Number(cap.first) : 100;
    const pFirstDiv = Number(cap.firstDiv) > 0 ? Number(cap.firstDiv) : 2;
    const pLaterDiv = Number(cap.laterDiv) > 0 ? Number(cap.laterDiv) : 10;
    html += '<div class="hint">刻纹点按游戏 <code>SpireTalents.points_used / points_total</code> 重算：' +
      '<code>key</code> ' + pKey + ' 点；<code>endless</code> 每 ' + pStep + ' 级 1 点（至少 ' + pMin + ' 点，<code>ceil(等级 / ' + pStep + ')</code>）；其余 ' + pOther + ' 点。' +
      '上限 = <code>' + pBase + ' + floor(min(best_floor,' + pFirst + ')/' + pFirstDiv + ') + floor(max(0,best_floor-' + pFirst + ')/' + pLaterDiv + ')</code>。</div>';
  }

  if (fallback) {
    html += '<div class="hint"><b>可确定</b>：<code>owned</code> 里已解锁的节点与目录效果原文；<b>无法确定</b>：当前方案点亮列表（<code>talents.plan</code> / <code>talents.plans</code> 异常）与已用刻纹点（只显示上限）。' +
      '本区不换算 Lv.N 的数值、不汇总属性，也不把这些效果纳入上方实时判定。</div>';
  } else {
    html += '<div class="hint"><b>可确定</b>：当前方案的点亮列表、按游戏公式重算的刻纹点、节点名称与目录效果原文、无尽节点等级。' +
      '存档本身不保存刻纹点/属性合计（游戏按方案重算）；本区不换算 Lv.N 的数值、不汇总属性，也不把这些效果纳入上方实时判定。</div>';
  }

  const warnings = [];
  if (unknownIds.length) {
    warnings.push(shopBdStatusExtraEsc(unknownIds.length) + ' 个节点 id 不在当前 <code>catalog.talents.nodes</code> 中（' +
      shopBdStatusExtraEsc(unknownIds.slice(0, 6).join('、')) + (unknownIds.length > 6 ? ' 等' : '') + '）');
  }
  if (missingOwned.length) {
    warnings.push(shopBdStatusExtraEsc(missingOwned.length) + ' 个方案节点不在 <code>owned</code> 中，存档可能不一致（' +
      shopBdStatusExtraEsc(missingOwned.slice(0, 6).join('、')) + (missingOwned.length > 6 ? ' 等' : '') + '）');
  }
  if (repeatMissing.length) {
    warnings.push(shopBdStatusExtraEsc(repeatMissing.length) + ' 个方案内无尽节点缺少合法 <code>repeat</code> 等级，已按 1 级显示（' +
      shopBdStatusExtraEsc(repeatMissing.slice(0, 6).join('、')) + (repeatMissing.length > 6 ? ' 等' : '') + '）');
  }
  if (warnings.length) html += '<div class="hint"><span class="bdPill warn">数据提示</span> ' + warnings.join('；') + '。</div>';

  if (!activeIds.length) {
    if (fallback) html += '<div class="hint">无法确定当前方案，且 <code>owned</code> 为空，没有可回退显示的节点。</div>';
    else html += '<div class="hint">当前方案（方案 ' + shopBdStatusExtraEsc(planNumber + 1) + '）没有点亮任何节点。</div>';
  } else {
    const kindCounts = {};
    for (const id of activeIds) {
      const node = nodeMap[id];
      const kind = node ? String(node.kind === undefined || node.kind === null ? '' : node.kind) : '__unknown__';
      kindCounts[kind] = (kindCounts[kind] || 0) + 1;
    }
    const kindOrder = ['small', 'notable', 'strong', 'key', 'endless', 'bridge', 'origin', '__unknown__'];
    const kindText = kindOrder.filter(function (k) { return kindCounts[k]; }).map(function (k) {
      return (k === '__unknown__' ? '目录缺节点' : shopBdStatusExtraTalentKindName(k)) + ' ' + kindCounts[k];
    }).join(' · ');

    const summary = fallback ? '已解锁节点（回退列表，非当前点亮）' : '当前方案点亮节点';
    html += '<details open><summary class="hint">' + shopBdStatusExtraEsc(summary) + '（' + shopBdStatusExtraEsc(activeIds.length) + '）' +
      (kindText ? ' · ' + shopBdStatusExtraEsc(kindText) : '') + '</summary>' +
      '<ul class="bdTierList" style="max-height:300px;overflow:auto;border:1px solid #263441;border-radius:8px;padding:2px 8px">';

    for (const id of activeIds) {
      const node = nodeMap[id];
      if (!node) {
        html += '<li><b>' + shopBdStatusExtraEsc(id) + '</b> <span class="bdPill warn">目录无此节点</span>' +
          ' <small>无法显示名称与效果原文</small></li>';
        continue;
      }
      const isEndless = node.kind === 'endless';
      let level = 1;
      let levelNote = '';
      if (isEndless) {
        const rawLevel = repeat[id];
        const levelNumber = shopBdStatusExtraNumber(rawLevel);
        if (rawLevel !== undefined && rawLevel !== null && levelNumber !== null && Number.isInteger(levelNumber) && levelNumber >= 1) {
          level = levelNumber;
        } else {
          levelNote = '（repeat 缺失/异常，按 1 级）';
        }
      }
      const kindLabel = shopBdStatusExtraTalentKindName(node.kind);
      const branchName = branchMap[String(node.branch)] || node.label || node.branch || '';
      const effect = shopBdStatusExtraTalentEffect(node);
      let effectLine;
      if (isEndless) {
        effectLine = '每级：' + (effect || '（目录无效果文本）') + '；当前 Lv.' + level + levelNote + '（未按等级换算）';
      } else {
        effectLine = effect || '（目录无效果文本）';
      }
      html += '<li><b>' + shopBdStatusExtraEsc(node.name || node.label || id) + '</b> ' +
        '<span class="bdPill' + (isEndless ? ' on' : '') + '">' + shopBdStatusExtraEsc(kindLabel) + '</span> ' +
        '<small>' + shopBdStatusExtraEsc(id) + (branchName ? ' · ' + shopBdStatusExtraEsc(branchName) : '') + ' · Lv.' + shopBdStatusExtraEsc(level) + '</small>' +
        '<div>' + shopBdStatusExtraEsc(effectLine) + '</div></li>';
    }
    html += '</ul></details>';
  }
  if (repeatIds.length && !fallback) {
    html += '<div class="hint">存档 <code>repeat</code> 共 ' + shopBdStatusExtraEsc(repeatIds.length) + ' 条，其中 ' +
      shopBdStatusExtraEsc(repeatInActive.length) + ' 条属于当前方案；未在当前方案的 repeat 条目不在本区点亮列表里。</div>';
  }
  return html;
}

function shopBdStatusExtraRuneText(base, rune, runeGradeNames) {
  if (!base) return '';
  const effects = Array.isArray(base.effectByGrade) ? base.effectByGrade : [];
  const gradeNumber = shopBdStatusExtraNumber(rune.grade);
  let hit = null;
  for (const item of effects) {
    if (item && gradeNumber !== null && Number(item.grade) === gradeNumber) { hit = item; break; }
  }
  if (!hit) return '';
  return hit.text !== undefined && hit.text !== null ? String(hit.text) : '';
}

function shopBdStatusExtraThrallSocketHtml(thrall, runeByUid, runeIndex, runeGradeNames, runeCount) {
  const sockets = Array.isArray(thrall.sockets) ? thrall.sockets : [];
  let html = '';
  let filled = 0;
  let empty = 0;
  const rows = [];
  for (let i = 0; i < sockets.length; i++) {
    const rawUid = sockets[i];
    const uidNumber = shopBdStatusExtraNumber(rawUid);
    if (rawUid === 0 || rawUid === '0' || uidNumber === 0 || rawUid === '' || rawUid === undefined || rawUid === null) {
      empty++;
      rows.push('<li><span class="bdPill">孔 ' + (i + 1) + '</span> 空（未镶魔仆符文）</li>');
      continue;
    }
    const rune = runeByUid[String(rawUid)] || null;
    if (!rune) {
      rows.push('<li><span class="bdPill warn">孔 ' + (i + 1) + '</span> 存档引用符文 #' + shopBdStatusExtraEsc(rawUid) +
        '，但 <code>thrall_runes</code> 里找不到它，无法显示效果。</li>');
      continue;
    }
    filled++;
    const runeId = rune.id === undefined || rune.id === null ? '' : String(rune.id);
    const base = runeIndex[runeId] || null;
    const gradeNumber = shopBdStatusExtraNumber(rune.grade);
    if (!base) {
      rows.push('<li><span class="bdPill warn">孔 ' + (i + 1) + '</span> 符文 <b>' + shopBdStatusExtraEsc(runeId || '（无 id）') +
        '</b> #' + shopBdStatusExtraEsc(rune.uid) + '：当前 catalog 没有这个魔仆符文，无法显示效果。</li>');
      continue;
    }
    const hit = (Array.isArray(base.effectByGrade) ? base.effectByGrade : []).find(function (item) {
      return item && gradeNumber !== null && Number(item.grade) === gradeNumber;
    });
    const gradeName = (hit && hit.gradeName) ||
      (gradeNumber !== null && Array.isArray(runeGradeNames) && runeGradeNames[gradeNumber] !== undefined ? runeGradeNames[gradeNumber] : '') ||
      (gradeNumber !== null ? '品质 ' + gradeNumber : '品质未知');
    const effectText = shopBdStatusExtraRuneText(base, rune, runeGradeNames);
    let effectLine;
    if (effectText) effectLine = effectText;
    else if (base.descriptionTemplate !== undefined && base.descriptionTemplate !== null && String(base.descriptionTemplate) !== '') {
      effectLine = '模板：' + String(base.descriptionTemplate) + '（该等级没有 effectByGrade 文本，未代入数值）';
    } else {
      effectLine = '目录没有该等级的 effectByGrade 文本（不猜测效果）。';
    }
    rows.push('<li><b>孔 ' + (i + 1) + ' · ' + shopBdStatusExtraEsc(base.name || runeId) + '</b> ' +
      '<span class="bdPill">' + shopBdStatusExtraEsc(gradeName) + '</span> ' +
      '<small>#' + shopBdStatusExtraEsc(rune.uid) + ' · ' + shopBdStatusExtraEsc(runeId) + '</small>' +
      '<div>' + shopBdStatusExtraEsc(effectLine) + '</div></li>');
  }
  html = '<div class="hint">符文孔（' + shopBdStatusExtraEsc(filled) + ' / ' + shopBdStatusExtraEsc(sockets.length) + ' 已镶' +
    (empty ? '，' + shopBdStatusExtraEsc(empty) + ' 空' : '') + '）' +
    (runeCount !== undefined ? ' · <code>thrall_runes</code> 共 ' + shopBdStatusExtraEsc(runeCount) + ' 枚' : '') + '</div>';
  if (!rows.length) html += '<div class="hint">该魔仆存档没有 <code>sockets</code> 字段或没有符文孔。</div>';
  else html += '<ul class="bdTierList">' + rows.join('') + '</ul>';
  return html;
}

function shopBdStatusExtraThrallHtml(spire, catalog) {
  const doc = catalog && catalog.thralls && typeof catalog.thralls === 'object' ? catalog.thralls : null;
  const kinds = shopBdStatusExtraIndex(doc && doc.kinds);
  const bossKinds = shopBdStatusExtraIndex(doc && doc.bossKinds);
  for (const key of Object.keys(kinds)) {
    if (kinds[key] && kinds[key].boss && !bossKinds[key]) bossKinds[key] = kinds[key];
  }
  for (const key of Object.keys(bossKinds)) if (!kinds[key]) kinds[key] = bossKinds[key];
  const bossRules = doc && doc.rules && typeof doc.rules === 'object' ? doc.rules : {};
  const bossGradeRaw = shopBdStatusExtraNumber(bossRules.bossGrade);
  const bossEveryRaw = shopBdStatusExtraNumber(bossRules.bossEverySeconds);
  const bossShareRaw = shopBdStatusExtraNumber(bossRules.bossShare);
  const tempers = shopBdStatusExtraIndex(doc && doc.tempers);
  const runeIndex = shopBdStatusExtraIndex(doc && doc.runes);
  const grades = shopBdStatusExtraArray(doc && doc.grades);
  const gradeMap = {};
  for (const grade of grades) {
    if (grade && grade.id !== undefined && grade.id !== null) gradeMap[String(grade.id)] = grade;
  }
  const bossGradeName = bossGradeRaw !== null && gradeMap[String(bossGradeRaw)] ? (gradeMap[String(bossGradeRaw)].name || ('阶位 ' + bossGradeRaw)) : '四阶';
  const bossEveryText = bossEveryRaw !== null && bossEveryRaw > 0 ? String(Number(bossEveryRaw.toFixed(2))) : '10';
  const runeGradeNames = Array.isArray(doc && doc.runeGradeNames) ? doc.runeGradeNames : [];

  const rawThralls = Array.isArray(spire.thralls) ? spire.thralls : [];
  const thrallList = rawThralls.filter(function (t) { return t && typeof t === 'object'; });
  const rawRunes = Array.isArray(spire.thrall_runes) ? spire.thrall_runes : [];
  const runeList = rawRunes.filter(function (r) { return r && typeof r === 'object'; });
  const runeByUid = {};
  for (const rune of runeList) {
    if (rune.uid !== undefined && rune.uid !== null) runeByUid[String(rune.uid)] = rune;
  }

  let html = '<div class="bdMeta"><b>魔仆</b> <span class="bdPill warn">仅展示 · 未计入</span></div>';
  if (!thrallList.length) {
    html += '<div class="bdMeta"><b>暂无出战魔仆</b>。</div>';
    html += '<div class="hint">存档没有魔仆（<code>thralls</code> 为空，<code>thrall_active</code> = ' +
      shopBdStatusExtraEsc(spire.thrall_active === undefined ? '（缺失）' : spire.thrall_active) + '）' +
      (runeList.length ? '；<code>thrall_runes</code> 仍有 ' + shopBdStatusExtraEsc(runeList.length) + ' 枚魔仆符文在背包，未计入实时判定' : '') + '。</div>';
    return html;
  }

  const rawActive = shopBdStatusExtraNumber(spire.thrall_active);
  let active = null;
  for (const t of thrallList) {
    if (rawActive !== null && Number(t.uid) === rawActive) { active = t; break; }
  }
  let activeFallback = false;
  if (!active) { active = thrallList[0]; activeFallback = true; }
  const activeKind = kinds[String(active.kind)] || null;
  const activeKindName = activeKind ? (activeKind.name || active.kind) : (active.kind !== undefined && active.kind !== null ? active.kind : '未知魔仆');
  const activeIsBoss = !!(activeKind && (activeKind.boss || Object.prototype.hasOwnProperty.call(bossKinds, String(active.kind))));
  const activeUid = active.uid === undefined || active.uid === null ? '?' : active.uid;

  let totalSockets = 0, filledSockets = 0;
  // Count sockets across all thralls only for the compact summary lines (no effect math).
  for (const t of thrallList) {
    const socks = Array.isArray(t.sockets) ? t.sockets : [];
    totalSockets += socks.length;
    for (const uid of socks) if (uid !== 0 && uid !== '0' && uid !== null && uid !== undefined && uid !== '') filledSockets++;
  }

  html += '<div class="bdStatRow"><span>魔仆总数 <b>' + shopBdStatusExtraEsc(thrallList.length) + '</b> 只</span>' +
    '<span>出战 <b>#' + shopBdStatusExtraEsc(activeUid) + ' ' + shopBdStatusExtraEsc(activeKindName) + '</b></span>' +
    '<span>魔仆符文 <b>' + shopBdStatusExtraEsc(runeList.length) + '</b> 枚</span>' +
    '<span>已镶 <b>' + shopBdStatusExtraEsc(filledSockets) + '</b> / ' + shopBdStatusExtraEsc(totalSockets) + ' 孔</span></div>';

  if (activeFallback) {
    html += '<div class="hint"><b>出战魔仆按读取规则回退</b>：<code>thrall_active</code> = ' +
      shopBdStatusExtraEsc(spire.thrall_active === undefined ? '（缺失）' : spire.thrall_active) +
      ' 不对应任何魔仆，按 catalog 的 loadNormalization 回退到 <code>thralls[0]</code>（#' + shopBdStatusExtraEsc(activeUid) + '）。</div>';
  }

  const activeGrade = gradeMap[String(active.grade)] || null;
  const gradeName = activeGrade && activeGrade.name ? activeGrade.name : (active.grade !== undefined && active.grade !== null ? '阶位 ' + active.grade : '阶位未知');
  const activeTemper = tempers[String(active.temper)] || null;
  const temperName = activeTemper && activeTemper.name ? activeTemper.name : (active.temper !== undefined && active.temper !== null ? active.temper : '秉性未知');
  const level = active.level !== undefined && active.level !== null && shopBdStatusExtraNumber(active.level) !== null ? active.level : '?';

  html += '<div class="bdSetCard active"><div class="bdSlotHead"><strong>#' + shopBdStatusExtraEsc(activeUid) + ' ' +
    shopBdStatusExtraEsc(activeKindName) + '</strong>' + (activeIsBoss ? '<span class="bdPill on">首领魔仆</span>' : '') +
    '<span class="bdPill on">出战中</span></div>';

  let attrs = '阶位：<b>' + shopBdStatusExtraEsc(gradeName) + '</b> · 秉性：<b>' + shopBdStatusExtraEsc(temperName) + '</b> · 强化等级：<b>Lv.' + shopBdStatusExtraEsc(level) + '</b>';
  const attrBits = [];
  if (active.atk !== undefined && active.atk !== null) attrBits.push('攻击 ' + active.atk);
  if (active.speed !== undefined && active.speed !== null) attrBits.push('速度 ' + active.speed);
  if (active.growth !== undefined && active.growth !== null) attrBits.push('成长 ' + active.growth);
  if (attrBits.length) attrs += ' · ' + shopBdStatusExtraEsc(attrBits.join(' · ')) + ' <small>（atk / speed / growth 为存档原值）</small>';
  html += '<div class="bdMeta">' + attrs + '</div>';

  if (!activeKind) {
    html += '<div class="hint"><span class="bdPill warn">目录缺魔仆种类</span> 当前 catalog 找不到 kind「' + shopBdStatusExtraEsc(active.kind === undefined ? '' : active.kind) +
      '」，无法显示招式与秉性原文。</div>';
  } else {
    const moveName = activeKind.moveName !== undefined && activeKind.moveName !== null && String(activeKind.moveName) !== '' ? String(activeKind.moveName) : (activeKind.move || '');
    const moveDesc = activeKind.moveDesc !== undefined && activeKind.moveDesc !== null ? String(activeKind.moveDesc) : '';
    if (moveName || moveDesc) {
      const moveLabel = activeIsBoss ? '天生绝招' : '招式';
      html += '<div class="bdMeta">' + moveLabel + '：<b>' + shopBdStatusExtraEsc(moveName || '（无名称）') + '</b>' +
        (moveDesc ? ' — ' + shopBdStatusExtraEsc(moveDesc) : '') + '</div>';
      if (activeIsBoss) {
        const lowGrade = bossGradeRaw !== null && shopBdStatusExtraNumber(active.grade) !== null && Number(active.grade) < bossGradeRaw;
        html += '<div class="bdMeta"><span class="bdPill on">首领魔仆</span> 天生绝招不占魔仆符文孔；<b>' +
          shopBdStatusExtraEsc(bossGradeName) + '起每 ' + shopBdStatusExtraEsc(bossEveryText) + ' 秒自动施放</b>' +
          (bossShareRaw !== null ? '；鉴定时 ' + shopBdStatusExtraEsc(bossGradeName) + '起有 ' + shopBdStatusExtraEsc(Math.round(bossShareRaw * 100)) + '% 概率落入首领池' : '') + '。' +
          (lowGrade ? ' 当前存档阶位低于' + shopBdStatusExtraEsc(bossGradeName) + '（非自然鉴定结果）。' : '') + '</div>';
      }
    } else {
      html += '<div class="hint">catalog 里这个魔仆种类没有 moveName / moveDesc 文本。</div>';
    }
    if (activeTemper && activeTemper.desc !== undefined && activeTemper.desc !== null && String(activeTemper.desc) !== '') {
      html += '<div class="bdMeta">秉性：<b>' + shopBdStatusExtraEsc(temperName) + '</b> — ' + shopBdStatusExtraEsc(activeTemper.desc) + '</div>';
    }
  }

  html += shopBdStatusExtraThrallSocketHtml(active, runeByUid, runeIndex, runeGradeNames, runeList.length);
  html += '</div>';

  if (thrallList.length > 1) {
    const others = thrallList.filter(function (t) { return t !== active; });
    html += '<details><summary class="hint">其它魔仆（' + shopBdStatusExtraEsc(others.length) + ' 只，仅列名称）</summary><ul class="bdTierList">';
    for (const t of others) {
      const kind = kinds[String(t.kind)] || null;
      const otherIsBoss = !!(kind && (kind.boss || Object.prototype.hasOwnProperty.call(bossKinds, String(t.kind))));
      const g = gradeMap[String(t.grade)] || null;
      const temper = tempers[String(t.temper)] || null;
      const socks = Array.isArray(t.sockets) ? t.sockets : [];
      let sockFilled = 0;
      for (const uid of socks) if (uid !== 0 && uid !== '0' && uid !== null && uid !== undefined && uid !== '') sockFilled++;
      html += '<li><b>#' + shopBdStatusExtraEsc(t.uid) + ' ' + shopBdStatusExtraEsc(kind ? (kind.name || t.kind) : t.kind) + '</b> ' +
        (otherIsBoss ? '<span class="bdPill on">首领</span> ' : '') +
        '<small>' + shopBdStatusExtraEsc(g ? g.name : ('阶位 ' + t.grade)) + ' · ' + shopBdStatusExtraEsc(temper ? temper.name : t.temper) +
        ' · Lv.' + shopBdStatusExtraEsc(t.level) + ' · 符文 ' + shopBdStatusExtraEsc(sockFilled) + '/' + shopBdStatusExtraEsc(socks.length) + '</small></li>';
    }
    html += '</ul></details>';
  }

  html += '<div class="hint">口径：出战取 <code>thrall_active</code> 对应的 uid（无效/为 0 时按 catalog 的 loadNormalization 回退到 <code>thralls[0]</code>）；' +
    '种类名、阶位、秉性、招式、魔仆符文与 <code>effectByGrade</code> 效果文本取自 <code>catalog.thralls</code>（首领种类取自 <code>bossKinds</code>，含天生绝招与每 ' + shopBdStatusExtraEsc(bossEveryText) + ' 秒说明）；' +
    'atk / speed / growth 只是存档原值，未按等级或秉性做换算。魔仆与魔仆符文的效果<b>未计入</b>上方实时判定。</div>';
  return html;
}

function shopBdStatusExtraCharacterHtml(counts) {
  let character = null;
  try { character = typeof shopBdCharacter === 'function' ? shopBdCharacter() : null; } catch (err) { character = null; }
  const looks = shopSave && shopSave.feats && shopSave.feats.looks ? shopSave.feats.looks : null;
  const rawId = looks && looks.character !== undefined && looks.character !== null ? String(looks.character) : '';

  let html = '<div class="bdMeta"><b>角色被动</b> <span class="bdPill warn">仅展示 · 未计入</span></div>';
  if (!character) {
    html += '<div class="hint">' + (rawId
      ? '当前角色 id「' + shopBdStatusExtraEsc(rawId) + '」不在 <code>catalog.characters</code> 中，无法显示角色被动。'
      : '当前存档没有选择角色（<code>feats.looks.character</code> 为空），无法显示角色被动。') + '</div>';
    return html;
  }

  const name = character.n || character.id || rawId || '（未命名角色）';
  let line = '<div class="bdMeta">角色：<b>' + shopBdStatusExtraEsc(name) + '</b>';
  if (character.id !== undefined && character.id !== null) line += ' <small>' + shopBdStatusExtraEsc(character.id) + '</small>';
  line += '</div>';
  html += line;

  const crestRaw = character.crest !== undefined && character.crest !== null ? String(character.crest) : '';
  const crestText = character.crestText !== undefined && character.crestText !== null ? String(character.crestText) : '';
  if (crestRaw) {
    let crestName = crestRaw;
    try { if (typeof shopCrestName === 'function') crestName = shopCrestName(crestRaw) || crestRaw; } catch (err) {}
    let countText = '';
    if (counts && typeof counts === 'object' && Object.prototype.hasOwnProperty.call(counts, crestRaw)) {
      const n = shopBdStatusExtraNumber(counts[crestRaw]);
      if (n !== null) countText = '，当前 <code>counts</code> 中该纹章共 ' + shopBdStatusExtraEsc(n) + ' 枚';
    }
    html += '<div class="bdMeta"><span class="bdPill on">已计入 counts</span> 自带纹章：<b>' + shopBdStatusExtraEsc(crestName) + '</b>' +
      (crestText ? '（' + shopBdStatusExtraEsc(crestText) + '）' : '') +
      ' — 已在 <code>shopBdCrestCounts</code> 中 +1' + countText +
      '；参与上方「当前共鸣」与「纹章 2 / 4 / 6 档」，<b>不计入</b>「阵营套装」。</div>';
  } else {
    html += '<div class="bdMeta"><span class="bdPill">无自带纹章</span> 该角色不带纹章，未给上方纹章合计 +1。</div>';
  }

  const passiveText = character.passiveText !== undefined && character.passiveText !== null ? String(character.passiveText) : '';
  html += '<div class="bdMeta">被动文本：' + (passiveText ? '<b>' + shopBdStatusExtraEsc(passiveText) + '</b>' : '<span class="hint">目录没有 passiveText 字段。</span>') + '</div>';

  const passive = character.passive && typeof character.passive === 'object' && !Array.isArray(character.passive) ? character.passive : null;
  const numeric = [];
  if (passive) {
    for (const key of Object.keys(passive)) {
      const value = passive[key];
      if (typeof value === 'number' && Number.isFinite(value)) numeric.push({key: key, value: String(value)});
      else if (typeof value === 'boolean') numeric.push({key: key, value: value ? 'true' : 'false'});
    }
  }
  if (numeric.length) {
    html += '<div class="bdMeta">角色被动（数据）：' + numeric.map(function (item) {
      return '<code>' + shopBdStatusExtraEsc(item.key) + '</code> = ' + shopBdStatusExtraEsc(item.value);
    }).join(' · ') + '</div>';
  } else {
    html += '<div class="bdMeta">角色被动（数据）：' + (passive ? 'passive 中没有数值字段' : '目录没有 passive 字段') + '。</div>';
  }

  const nativeText = character.nativeText !== undefined && character.nativeText !== null ? String(character.nativeText) : '';
  if (nativeText) html += '<div class="hint">本命加成（目录原文，仅展示）：' + shopBdStatusExtraEsc(nativeText) + '</div>';

  html += '<div class="hint">角色被动文本与 passive 数值均为 catalog 原值，<b>不做属性换算</b>，也未计入上方实时判定；角色自身只有自带纹章（若有）计入纹章合计与共鸣/纹章档，装备（含尾翼关联纹章）、符文与纹章十由装备计数。</div>';
  return html;
}

function shopBdStatusExtraHtml(gears, counts) {
  try {
    if (typeof shopSave === 'undefined' || !shopSave || typeof shopCatalog === 'undefined' || !shopCatalog) return '';
    if (shopSave.ok === false) return '';
    const spire = shopSave.spire && typeof shopSave.spire === 'object' ? shopSave.spire : {};
    const gearList = Array.isArray(gears) ? gears : [];

    let crestTotal = 0;
    let crestKnown = false;
    if (counts && typeof counts === 'object') {
      for (const key of Object.keys(counts)) {
        const n = Number(counts[key]);
        if (Number.isFinite(n)) { crestTotal += n; crestKnown = true; }
      }
    }

    let html = '<div class="bdSection"><h2>刻纹盘 / 魔仆 / 角色被动（补充状态）</h2>';
    html += '<div class="bdMeta"><span class="bdPill on">已计入上方</span> 已穿装备的纹章（含尾翼的 2 个关联纹章）、已镶符文与纹章十由装备计数；本区内容中，只有<b>角色自带纹章（若有）</b>也已计入 <code>shopBdCrestCounts</code>（有则纹章合计 +1）：' +
      '参与上方「当前共鸣」与「纹章 2 / 4 / 6 档」，<b>不参与</b>「阵营套装」。' +
      '当前已穿装备 <b>' + shopBdStatusExtraEsc(gearList.length) + '</b> 件' +
      (crestKnown ? '、纹章合计 <b>' + shopBdStatusExtraEsc(crestTotal) + '</b> 枚（counts 合计，含角色自带与尾翼关联纹章）' : '') + '。</div>';
    html += '<div class="bdMeta"><span class="bdPill warn">仅展示 · 未计入</span> 刻纹盘节点与无尽等级、魔仆与魔仆符文、角色被动（passive 文本与数值）均<b>没有</b>纳入上方「当前共鸣 / 纹章 2 / 4 / 6 档 / 阵营套装」的实时判定；' +
      '本区只按存档与 ' + shopBdStatusExtraEsc(shopCatalog && shopCatalog.version ? shopCatalog.version : '当前') + ' 目录原文展示，不做属性换算。</div>';

    try { html += shopBdStatusExtraTalentHtml(spire, shopCatalog); }
    catch (err) { html += '<div class="bdMeta"><b>刻纹盘</b> <span class="bdPill warn">读取失败</span> <span class="hint">该部分数据格式异常，已跳过。</span></div>'; }
    try { html += shopBdStatusExtraThrallHtml(spire, shopCatalog); }
    catch (err) { html += '<div class="bdMeta"><b>魔仆</b> <span class="bdPill warn">读取失败</span> <span class="hint">该部分数据格式异常，已跳过。</span></div>'; }
    try { html += shopBdStatusExtraCharacterHtml(counts); }
    catch (err) { html += '<div class="bdMeta"><b>角色被动</b> <span class="bdPill warn">读取失败</span> <span class="hint">该部分数据格式异常，已跳过。</span></div>'; }

    return html + '</div>';
  } catch (err) {
    return '';
  }
}
