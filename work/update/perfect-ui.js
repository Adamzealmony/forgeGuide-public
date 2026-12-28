/* ---------- state and mutations ---------- */
let shopPerfectCurrentViewCache = null;
let shopPerfectShowCharacterFit = false;
let shopPerfectOptimizeGoal = "dps";
let shopPerfectOptimizeScope = "all";
let shopPerfectOptimizeWeaponOffense = true;
let shopPerfectOptimizeCustomWeights = {dps: 0.5, ehp: 0.5, element: 0};
let shopPerfectLineUndo = null;

function shopPerfectClone(value) {
  try { return JSON.parse(JSON.stringify(value)); } catch (_error) { return null; }
}
function shopPerfectFmt(value, digits) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "—";
  const places = Math.max(0, Math.min(3, Number(digits) || 0));
  return number.toLocaleString("zh-CN", {minimumFractionDigits: places, maximumFractionDigits: places});
}
function shopPerfectInitialCharacter() {
  const current = shopPerfectCurrentCharacter();
  if (shopPerfectCharacter(current)) return current;
  const order = shopPerfectCharacterOrder();
  return order[0] || current;
}
function shopPerfectBaseAllowed(item, state) {
  if (!item) return false;
  if (item.legend && !state.allowLegends) return false;
  if (item.material && !state.allowVariants) return false;
  return true;
}
function shopPerfectExpectedSlot(gi, state) {
  const current = shopPerfectItem(state.gear[gi] && state.gear[gi].base);
  if (current) return current.slot;
  if (gi >= (shopPerfectSpire().slots || []).length) return "wings";
  const preset = shopPerfectPresetById(state.presetId);
  const presetItem = preset && shopPerfectItem(preset.gear[gi] && preset.gear[gi].base);
  if (presetItem) return presetItem.slot;
  return (shopPerfectSpire().slots || [])[gi] || "";
}
function shopPerfectFallbackBase(gi, state) {
  const preset = shopPerfectPresetById(state.presetId);
  const slot = shopPerfectExpectedSlot(gi, state);
  const candidates = [];
  if (preset && preset.gear[gi]) candidates.push(preset.gear[gi].base);
  for (const [key, item] of Object.entries((shopPerfectCatalog() || {}).items || {})) {
    if (item && item.slot === slot && shopPerfectBaseAllowed(item, state)) candidates.push(key);
  }
  if (slot === "wings") {
    for (const [key, item] of Object.entries((shopPerfectCatalog() || {}).wings || {})) {
      if (item && item.slot === slot && shopPerfectBaseAllowed(item, state)) candidates.push(key);
    }
  }
  for (const key of candidates) {
    const item = shopPerfectItem(key);
    if (item && item.slot === slot && shopPerfectBaseAllowed(item, state)) return key;
  }
  return state.gear[gi] ? state.gear[gi].base : "";
}
function shopPerfectSanitizeBases(state) {
  for (let gi = 0; gi < state.gear.length; gi++) {
    const gear = state.gear[gi];
    if (!gear) continue;
    const slot = shopPerfectExpectedSlot(gi, state);
    const item = shopPerfectItem(gear.base);
    if (!item || item.slot !== slot || !shopPerfectBaseAllowed(item, state)) {
      const fallback = shopPerfectFallbackBase(gi, state);
      if (fallback) gear.base = fallback;
    }
  }
}
function shopPerfectApexAllowedForGear(id, gi, state) {
  const apex = shopPerfectApex(id);
  const gear = state.gear[gi];
  const item = gear ? shopPerfectItem(gear.base) : null;
  if (!apex || !item) return false;
  if (state.mode === "tool") return true;
  if (Array.isArray(apex.slots) && !apex.slots.includes(item.slot)) return false;
  if (item.slot === "weapon" && apex.only && !shopOnlyAllowed(apex.only, item)) return false;
  return true;
}
function shopPerfectSanitizeApexes(state) {
  for (let gi = 0; gi < state.gear.length; gi++) {
    const gear = state.gear[gi];
    if (gear && gear.apex && !shopPerfectApexAllowedForGear(gear.apex, gi, state)) gear.apex = "";
  }
}
function shopPerfectLookInfo(key) {
  const catalog = shopPerfectCatalog();
  return key && catalog && catalog.looks ? catalog.looks[key] : null;
}
function shopPerfectSanitizeLooks(state) {
  for (const gear of (state && state.gear) || []) {
    if (!gear || !gear.look) continue;
    const info = shopPerfectLookInfo(gear.look);
    if (!info || info.host !== gear.base) gear.look = "";
  }
}
function shopPerfectSanitize(state) {
  shopPerfectSanitizeBases(state);
  shopPerfectSanitizeLooks(state);
  shopPerfectSanitizeApexes(state);
  for (const gear of (state && state.gear) || []) {
    if (!gear) continue;
    const item = shopPerfectItem(gear.base);
    const cap = shopPerfectEnhanceCap(gear);
    gear.enhance = Math.max(0, Math.min(cap, Math.round(shopPerfectNum(gear.enhance, 0))));
    if (gear.set && (!item || !shopPerfectSetAllowed(gear.set, item.slot))) gear.set = "";
    const apexMin = shopPerfectNum(shopPerfectSpire().apexMinEnhance, 10);
    if (gear.apex && gear.enhance < apexMin) gear.apex = "";
    if (gear.crest10 && (gear.enhance < shopPerfectCrest10Enhance() || !gear.apex)) gear.crest10 = "";
    if (shopPerfectIsArtifact(gear)) shopPerfectEnsureRuneSlots(gear);
    if (item && item.slot === "wings") {
      gear.grade = 3;
      gear.apex = "";
      gear.crest10 = "";
      gear.look = "";
      gear.lines = [];
      gear.runes = [];
    }
  }
}
function shopPerfectWingGear(state) {
  return ((state && state.gear) || []).find(gear => {
    const item = shopPerfectItem(gear && gear.base);
    return item && item.slot === "wings";
  }) || null;
}
function shopPerfectMakeWingGear(base, set, enhance) {
  const cap = shopPerfectEnhanceCap({base: base || "", grade: 3});
  const level = Math.max(0, Math.min(cap, Math.round(shopPerfectNum(enhance, 0))));
  return {
    base: base || "", grade: 3, enhance: level, apex: "", crest10: "", set: set || "",
    look: "", custom: "", lines: [], runes: [],
  };
}
function shopPerfectCurrentWingGear() {
  if (!shopSave || !shopSave.ok) return null;
  const spire = shopSave.spire || {};
  const uid = spire.loadout ? spire.loadout.wings : null;
  if (uid === null || uid === undefined) return null;
  const source = (spire.gear || []).find(gear => gear && gear.uid === uid);
  if (!source) return null;
  const item = shopPerfectItem(source.base);
  if (!item || item.slot !== "wings") return null;
  return shopPerfectMakeWingGear(source.base, source.set || "", source.enhance);
}
function shopPerfectCarryWingInto(target, source) {
  if (!target || !Array.isArray(target.gear) || shopPerfectWingGear(target)) return target;
  const wing = shopPerfectWingGear(source);
  if (wing) target.gear.push(shopPerfectClone(wing));
  return target;
}
function shopPerfectEnsureState() {
  const catalog = shopPerfectCatalog();
  const presets = shopPerfectPresetList();
  if (!catalog || !presets.length) return null;
  if (!shopPerfectState && !shopPerfectLoadPersisted()) {
    const preset = presets[0];
    const initialGear = shopPerfectClone(preset.gear);
    const currentWing = shopPerfectCurrentWingGear();
    if (currentWing) initialGear.push(currentWing);
    shopPerfectState = {
      presetId: preset.id, mode: "rules", allowVariants: false, allowLegends: false,
      writeCharacter: false, character: shopPerfectInitialCharacter(),
      scenarioFreeze: false, scenarioLowLife: false, scenarioEvade: false,
      gear: initialGear,
    };
    shopPerfectOptimizeGoal = preset.optimizeGoal || "dps";
    shopPerfectOptimizeScope = "all";
    shopPerfectLineUndo = null;
  }
  const state = shopPerfectState;
  const known = presets.find(preset => preset.id === state.presetId);
  if (!known) {
    state.presetId = presets[0].id;
    state.gear = shopPerfectClone(presets[0].gear);
  }
  const preset = presets.find(p => p.id === state.presetId) || presets[0];
  const mainSlotCount = (catalog.spire.slots || []).length;
  if (!Array.isArray(state.gear) || (state.gear.length !== mainSlotCount && state.gear.length !== mainSlotCount + 1)) {
    state.gear = shopPerfectClone(preset.gear);
  }
  for (const gear of state.gear) {
    if (!Array.isArray(gear.lines)) gear.lines = [];
    if (!Array.isArray(gear.runes)) gear.runes = [];
  }
  if (!catalog.characters || !catalog.characters[state.character]) {
    state.character = shopPerfectInitialCharacter();
  }
  state.mode = state.mode === "tool" ? "tool" : "rules";
  state.allowVariants = !!state.allowVariants;
  state.allowLegends = !!state.allowLegends;
  state.writeCharacter = !!state.writeCharacter;
  state.scenarioFreeze = !!state.scenarioFreeze;
  state.scenarioLowLife = !!state.scenarioLowLife;
  state.scenarioEvade = !!state.scenarioEvade;
  if (!shopSave || !shopSave.ok) {
    // Nothing to sanitize for the save yet; the catalog character is still
    // previewable and the write action will stay disabled.
  }
  shopPerfectSanitize(state);
  return state;
}
function shopPerfectRefresh() {
  shopPerfectPersistDrafts();
  const snapshot = shopScrollSnapshot();
  shopRender();
  shopRestoreScroll(snapshot);
}
function shopPerfectSetSectionInner(id, content) {
  const node = document.getElementById(id);
  if (!node) return false;
  node.innerHTML = content;
  return true;
}
function shopPerfectUpdateSections(regions, gi) {
  const view = shopPerfectView();
  if (!view || !document.getElementById("perfectSummaryCard")) {
    shopPerfectRefresh();
    return;
  }
  const snapshot = shopScrollSnapshot();
  for (const region of regions) {
    if (region === "header") shopPerfectSetSectionInner("perfectHeaderCard", shopPerfectHeaderContent(view));
    else if (region === "role") shopPerfectSetSectionInner("perfectRoleCard", shopPerfectRoleContent(view));
    else if (region === "summary") shopPerfectSetSectionInner("perfectSummaryCard", shopPerfectSummaryContent(view));
    else if (region === "current") shopPerfectSetSectionInner("perfectCurrentCard", shopPerfectCurrentCompareContent(view));
    else if (region === "preset") shopPerfectSetSectionInner("perfectPresetCard", shopPerfectPresetCompareContent(view));
    else if (region === "optimizer") shopPerfectSetSectionInner("perfectOptimizeBarHost", shopPerfectOptimizeBarHtml(view.state));
    else if (region === "editorTop") shopPerfectSetSectionInner("perfectEditorTopActions", shopPerfectEditorTopActionsContent(view));
    else if (region === "editorPlan") shopPerfectSetSectionInner("perfectEditorPlan", shopPerfectEditorPlanContent(view));
    else if (region === "editorBottom") shopPerfectSetSectionInner("perfectEditorBottomActions", shopPerfectActionsHtml(view.calc));
    else if (region === "editorGear") shopPerfectSetSectionInner("perfectGearHost", shopPerfectEditorGearCardsContent(view));
    else if (region === "editorGearOne") {
      const node = document.getElementById("perfectGearCard-" + gi);
      if (node) {
        node.outerHTML = shopPerfectGearEditorHtml(gi, view.state, view.calc, view.levelByRune, view.triggerByRune);
      }
    }
  }
  shopRestoreScroll(snapshot);
}
function shopPerfectRefreshGear(gi) {
  shopPerfectPersistDrafts();
  const hadSearch = !!shopPerfectBaseSearch;
  shopPerfectBaseSearch = null;
  shopPerfectUpdateSections([
    "summary", "role", "current", "editorTop", "editorPlan", "editorBottom",
    hadSearch ? "editorGear" : "editorGearOne",
  ], gi);
}
function shopPerfectRefreshVisual(gi) {
  shopPerfectPersistDrafts();
  shopPerfectUpdateSections(["editorGearOne", "editorPlan"], gi);
}
function shopPerfectRefreshCharacter() {
  shopPerfectPersistDrafts();
  const hadSearch = !!shopPerfectBaseSearch;
  shopPerfectBaseSearch = null;
  const regions = ["header", "role", "summary", "current", "preset", "editorTop", "editorPlan", "editorBottom"];
  if (hadSearch) regions.push("editorGear");
  shopPerfectUpdateSections(regions);
}
function shopPerfectRefreshScenario() {
  shopPerfectPersistDrafts();
  const hadSearch = !!shopPerfectBaseSearch;
  shopPerfectBaseSearch = null;
  const regions = ["summary", "role", "current", "preset", "editorPlan"];
  if (hadSearch) regions.push("editorGear");
  shopPerfectUpdateSections(regions);
}
function shopPerfectRefreshWriteCharacter() {
  shopPerfectPersistDrafts();
  shopPerfectUpdateSections(["header", "summary", "editorTop", "editorPlan", "editorBottom"]);
}
function shopPerfectRenderRunePickerOverlay() {
  const host = document.getElementById("perfectPickerHost");
  if (!host) return false;
  host.innerHTML = shopPerfectRunePickerHtml();
  return true;
}
function shopPerfectDraftFromState(state) {
  return {
    mode: state.mode === "tool" ? "tool" : "rules",
    allowVariants: !!state.allowVariants,
    allowLegends: !!state.allowLegends,
    writeCharacter: !!state.writeCharacter,
    scenarioFreeze: !!state.scenarioFreeze,
    scenarioLowLife: !!state.scenarioLowLife,
    scenarioEvade: !!state.scenarioEvade,
    character: state.character,
    gear: shopPerfectClone(state.gear),
  };
}
function shopPerfectStateFromDraft(presetId, draft) {
  return {
    presetId,
    mode: draft.mode === "tool" ? "tool" : "rules",
    allowVariants: !!draft.allowVariants,
    allowLegends: !!draft.allowLegends,
    writeCharacter: !!draft.writeCharacter,
    scenarioFreeze: !!draft.scenarioFreeze,
    scenarioLowLife: !!draft.scenarioLowLife,
    scenarioEvade: !!draft.scenarioEvade,
    character: draft.character || shopPerfectInitialCharacter(),
    gear: shopPerfectClone(draft.gear),
  };
}
function shopPerfectPersistentKey() {
  return "forgeguide.perfect.drafts.v1";
}
function shopPerfectPersistDrafts() {
  if (typeof window === "undefined" || window.__forgeVerifyPerfect) return;
  if (!shopPerfectState) return;
  try {
    if (shopPerfectState.presetId) shopPerfectPresetDrafts[shopPerfectState.presetId] = shopPerfectDraftFromState(shopPerfectState);
    const catalog = shopPerfectCatalog();
    const payload = {
      version: (catalog && catalog.version) || "",
      currentPresetId: shopPerfectState.presetId,
      drafts: shopPerfectPresetDrafts,
    };
    localStorage.setItem(shopPerfectPersistentKey(), JSON.stringify(payload));
  } catch (_error) {
    // Private browsing / quota failure should never block editing.
  }
}
function shopPerfectLoadPersisted() {
  if (typeof window === "undefined" || window.__forgeVerifyPerfect) return false;
  try {
    const raw = localStorage.getItem(shopPerfectPersistentKey());
    if (!raw) return false;
    const payload = JSON.parse(raw);
    const catalog = shopPerfectCatalog();
    if (!payload || payload.version !== ((catalog && catalog.version) || "")) return false;
    if (payload.drafts && typeof payload.drafts === "object") {
      for (const [id, draft] of Object.entries(payload.drafts)) {
        if (shopPerfectPresetById(id) && draft && Array.isArray(draft.gear)) {
          shopPerfectPresetDrafts[id] = draft;
        }
      }
    }
    const current = payload.currentPresetId;
    const draft = current && shopPerfectPresetDrafts[current];
    if (!draft) return false;
    shopPerfectState = shopPerfectStateFromDraft(current, draft);
    const loadedPreset = shopPerfectPresetById(current);
    if (loadedPreset) {
      shopPerfectOptimizeGoal = loadedPreset.optimizeGoal || "dps";
      shopPerfectOptimizeScope = "all";
      shopPerfectLineUndo = null;
    }
    return true;
  } catch (_error) {
    return false;
  }
}
function shopPerfectSelectPreset(id) {
  const preset = shopPerfectPresetById(id);
  if (!preset) return;
  shopPerfectRunePicker = null;
  shopPerfectBaseSearch = null;
  const previous = shopPerfectState;
  if (previous && previous.presetId === preset.id) return;
  shopPerfectOptimizeGoal = preset.optimizeGoal || "dps";
  shopPerfectOptimizeScope = "all";
  shopPerfectLineUndo = null;
  if (previous && previous.presetId) {
    // Keep edits reusable when the player switches between presets.
    shopPerfectPresetDrafts[previous.presetId] = shopPerfectDraftFromState(previous);
  }
  const draft = shopPerfectPresetDrafts[preset.id];
  if (draft) {
    shopPerfectState = shopPerfectStateFromDraft(preset.id, draft);
    shopPerfectCarryWingInto(shopPerfectState, previous);
    shopPerfectSanitize(shopPerfectState);
    shopSetNotice("已恢复该模板上次编辑；可用「恢复预设模板」回到默认。");
    shopPerfectRefresh();
    return;
  }
  const nextState = {
    presetId: preset.id,
    mode: previous && previous.mode === "tool" ? "tool" : "rules",
    allowVariants: !!(previous && previous.allowVariants),
    allowLegends: !!(previous && previous.allowLegends),
    writeCharacter: !!(previous && previous.writeCharacter),
    scenarioFreeze: !!(previous && previous.scenarioFreeze),
    scenarioLowLife: !!(previous && previous.scenarioLowLife),
    scenarioEvade: !!(previous && previous.scenarioEvade),
    character: (previous && previous.character) || shopPerfectInitialCharacter(),
    gear: shopPerfectClone(preset.gear),
  };
  shopPerfectCarryWingInto(nextState, previous);
  shopPerfectState = nextState;
  shopPerfectRefresh();
}
function shopPerfectSetMode(mode) {
  if (!shopPerfectState) return;
  shopPerfectBaseSearch = null;
  shopPerfectState.mode = mode === "tool" ? "tool" : "rules";
  shopPerfectRefresh();
}
function shopPerfectSetAllow(field, checked) {
  if (!shopPerfectState || (field !== "allowVariants" && field !== "allowLegends")) return;
  shopPerfectBaseSearch = null;
  shopPerfectState[field] = !!checked;
  shopPerfectSanitize(shopPerfectState);
  shopPerfectRefresh();
}
function shopPerfectSetCharacter(id) {
  if (!shopPerfectState || !shopPerfectCharacter(id)) return;
  shopPerfectState.character = id;
  shopPerfectRefreshCharacter();
}
function shopPerfectSetWriteCharacter(checked) {
  if (!shopPerfectState) return;
  shopPerfectState.writeCharacter = !!checked;
  shopPerfectRefreshWriteCharacter();
}
function shopPerfectSetScenario(field, checked) {
  if (!shopPerfectState || !["scenarioFreeze", "scenarioLowLife", "scenarioEvade"].includes(field)) return;
  shopPerfectState[field] = !!checked;
  shopPerfectRefreshScenario();
}
function shopPerfectUseRecommended(id) {
  if (!shopPerfectState || !shopPerfectCharacter(id)) return;
  shopPerfectState.character = id;
  shopSetNotice("已切换预览角色。若勾选「同时写入角色」，生成时会一并切换；否则只参与本页预览。");
  shopPerfectRefreshCharacter();
}
function shopPerfectResetPreset() {
  if (!shopPerfectState) return;
  const preset = shopPerfectPresetById(shopPerfectState.presetId);
  if (!preset) return;
  shopPerfectOptimizeGoal = preset.optimizeGoal || "dps";
  shopPerfectOptimizeScope = "all";
  shopPerfectLineUndo = null;
  shopPerfectRunePicker = null;
  shopPerfectBaseSearch = null;
  const carriedWing = shopPerfectWingGear(shopPerfectState);
  shopPerfectState.mode = "rules";
  shopPerfectState.allowVariants = false;
  shopPerfectState.allowLegends = false;
  shopPerfectState.writeCharacter = false;
  shopPerfectState.gear = shopPerfectClone(preset.gear);
  if (carriedWing) shopPerfectState.gear.push(shopPerfectClone(carriedWing));
  delete shopPerfectPresetDrafts[preset.id];
  shopPerfectSanitize(shopPerfectState);
  shopSetNotice("已恢复预设模板。");
  shopPerfectRefresh();
}
function shopPerfectSetBase(gi, key) {
  const state = shopPerfectState;
  if (!state || !state.gear[gi]) return;
  const item = shopPerfectItem(key);
  if (!item || item.slot !== shopPerfectExpectedSlot(gi, state)) return;
  if (!shopPerfectBaseAllowed(item, state)) {
    shopSetNotice("该底材被当前底材开关排除。");
    return;
  }
  state.gear[gi].base = key;
  shopPerfectSanitizeLooks(state);
  shopPerfectSanitizeApexes(state);
  if (shopPerfectIsArtifact(state.gear[gi])) shopPerfectEnsureRuneSlots(state.gear[gi]);
  shopPerfectBaseSearch = null;
  shopPerfectRefresh();
}
function shopPerfectAddWing() {
  const state = shopPerfectEnsureState();
  if (!state || shopPerfectWingGear(state)) return;
  const current = shopPerfectCurrentWingGear();
  let wing = current;
  if (!wing) {
    const keys = Object.keys((shopPerfectCatalog() || {}).wings || {});
    if (!keys.length) return;
    wing = shopPerfectMakeWingGear(keys[0], "");
  }
  state.gear.push(wing);
  shopPerfectSanitize(state);
  shopSetNotice(current ? "已把当前装备的尾翼加入第 5 槽预览；可换底材/套装。" : "已添加第 5 槽尾翼；可换底材/套装。");
  shopPerfectRefresh();
}
function shopPerfectRemoveWing() {
  const state = shopPerfectState;
  if (!state) return;
  const before = state.gear.length;
  state.gear = state.gear.filter(gear => {
    const item = shopPerfectItem(gear && gear.base);
    return !(item && item.slot === "wings");
  });
  if (state.gear.length === before) return;
  shopPerfectBaseSearch = null;
  shopSetNotice("已从预览移除尾翼；生成时仍会保留当前已装备的尾翼。");
  shopPerfectRefresh();
}
function shopPerfectSetLook(gi, value) {
  const state = shopPerfectState;
  const gear = state && state.gear[gi];
  if (!gear) return;
  if (value) {
    const info = shopPerfectLookInfo(value);
    if (!info || info.host !== gear.base) return;
  }
  gear.look = value || "";
  shopPerfectRefreshVisual(gi);
}
function shopPerfectSetCustom(gi, value) {
  const state = shopPerfectState;
  const gear = state && state.gear[gi];
  if (!gear) return;
  const max = shopPerfectNum((shopPerfectSpire() || {}).nameMax, 24);
  gear.custom = String(value || "").slice(0, max);
  shopPerfectRefreshVisual(gi);
}
function shopPerfectSetApex(gi, id) {
  const state = shopPerfectState;
  if (!state || !state.gear[gi]) return;
  if (id && !shopPerfectApexAllowedForGear(id, gi, state)) {
    shopSetNotice("该 Apex 不适用于当前装备/武器。");
    return;
  }
  const apexMin = shopPerfectNum(shopPerfectSpire().apexMinEnhance, 10);
  if (id && shopPerfectNum(state.gear[gi].enhance, 0) < apexMin) {
    shopSetNotice("该 Apex 需要至少 +" + apexMin + " 强化；当前 +" + shopPerfectNum(state.gear[gi].enhance, 0) + "。");
    return;
  }
  state.gear[gi].apex = id || "";
  if (!id) state.gear[gi].crest10 = "";
  shopPerfectRefreshGear(gi);
}
function shopPerfectSetCrest10(gi, id) {
  const state = shopPerfectState;
  if (!state || !state.gear[gi]) return;
  if (id && !(shopPerfectCatalog().crests || {})[id]) return;
  if (id) {
    if (shopPerfectNum(state.gear[gi].enhance, 0) < shopPerfectCrest10Enhance()) {
      shopSetNotice("纹章十至少需要 +" + shopPerfectCrest10Enhance() + " 强化；请先把强化调到 +" + shopPerfectCrest10Enhance() + " 以上。");
      return;
    }
    if (!state.gear[gi].apex) {
      shopSetNotice("纹章十需要先设置一个 Apex。");
      return;
    }
  }
  state.gear[gi].crest10 = id || "";
  shopPerfectRefreshGear(gi);
}
function shopPerfectSetGearSet(gi, value) {
  const state = shopPerfectState;
  const gear = state && state.gear[gi];
  if (!gear) return;
  const item = shopPerfectItem(gear.base);
  const id = String(value || "");
  if (id && (!item || !shopPerfectSetAllowed(id, item.slot))) {
    shopSetNotice("该阵营套装不能用于当前部位。");
    return;
  }
  gear.set = id;
  shopPerfectRefreshGear(gi);
}
function shopPerfectSetLine(gi, li, id) {
  const state = shopPerfectState;
  if (!state || !state.gear[gi] || !state.gear[gi].lines[li]) return;
  const spec = shopPerfectAffix(id);
  const item = shopPerfectItem(state.gear[gi].base);
  if (!spec || !item) return;
  if (state.mode !== "tool") {
    if (Array.isArray(spec.slots) && spec.slots.length && !spec.slots.includes(item.slot)) return;
    if (spec.only && !shopPerfectOnlyAllowed(spec.only, shopPerfectWeaponItem(state))) return;
  }
  const line = state.gear[gi].lines[li];
  line.id = id;
  if (id === "sp_element" && !line.element) line.element = 1;
  shopPerfectRefreshGear(gi);
}
function shopPerfectSetRoll(gi, li, value) {
  const state = shopPerfectState;
  const line = state && state.gear[gi] && state.gear[gi].lines[li];
  if (!line) return;
  const minimum = shopRollMin();
  const maximum = shopRollMax();
  const number = Number(value);
  line.roll = Number.isFinite(number) ? Math.max(minimum, Math.min(maximum, number)) : maximum;
  shopPerfectRefreshGear(gi);
}
function shopPerfectSetElement(gi, li, value) {
  const state = shopPerfectState;
  const line = state && state.gear[gi] && state.gear[gi].lines[li];
  if (!line || line.id !== "sp_element") return;
  const count = (shopPerfectSpire().elements || []).length || 5;
  const number = Math.round(Number(value) || 1);
  line.element = Math.max(1, Math.min(count, number));
  shopPerfectRefreshGear(gi);
}
function shopPerfectSetRune(gi, ri, field, value) {
  const state = shopPerfectState;
  const rune = state && state.gear[gi] && state.gear[gi].runes[ri];
  if (!rune) return;
  if (field === "key") {
    if (!shopPerfectRuneBase(value)) return;
    rune.key = value;
  } else if (field === "crest") {
    rune.crest = value || "";
  } else if (field === "effect") {
    rune.effect = value || "";
    const any = String(shopPerfectSpire().anyCrestEffect || "any_crest");
    if (rune.effect === any) {
      if (!rune.effect_crest) {
        rune.effect_crest = (shopPerfectCatalog().crestOrder || [])[0] || "";
      }
    } else {
      rune.effect_crest = "";
    }
  } else if (field === "effect_crest") {
    rune.effect_crest = value || "";
  } else if (field === "grade") {
    const grade = Math.round(Number(value) || 0);
    rune.grade = Math.max(0, grade);
    const crestMin = shopPerfectNum(shopPerfectSpire().runeCrestMinGrade, 1);
    const legend = shopPerfectNum(shopPerfectSpire().legendRuneGrade, 2);
    if (rune.grade < crestMin) {
      rune.crest = "";
    }
    if (rune.grade < legend) {
      rune.effect = "";
      rune.effect_crest = "";
    }
  } else {
    return;
  }
  shopPerfectRefreshGear(gi);
}
function shopPerfectOwedLines(gear) {
  const item = shopPerfectItem(gear && gear.base);
  if (item && item.slot === "wings") return 0;
  const levels = shopPerfectSpire().lineLevels || [];
  return levels.filter(level => Number(gear.enhance || 0) >= Number(level)).length;
}
function shopPerfectOwedSockets(gear) {
  const item = shopPerfectItem(gear && gear.base);
  if (item && item.slot === "wings") return 0;
  if (shopPerfectIsArtifact(gear)) return shopPerfectNum(shopPerfectSpire().artifactSocketMax, 5);
  return shopPerfectNum(shopPerfectSpire().plainSocketMax, 3);
}
function shopPerfectEnsureRuneSlots(gear) {
  if (!gear) return;
  if (!Array.isArray(gear.runes)) gear.runes = [];
  const need = shopPerfectOwedSockets(gear);
  if (!gear.runes.length || !shopPerfectRuneBase(gear.runes[0] && gear.runes[0].key)) {
    const presets = shopPerfectPresetList();
    let template = null;
    for (const preset of presets) {
      for (const candidate of preset.gear || []) {
        const rune = (candidate.runes || []).find(r => r && shopPerfectRuneBase(r.key));
        if (rune) { template = rune; break; }
      }
      if (template) break;
    }
    template = template || {key: "fire", grade: 2, crest: "flame", effect: "level_up", effect_crest: ""};
    while (gear.runes.length < need) gear.runes.push(shopPerfectClone(template));
  } else {
    while (gear.runes.length < need) {
      const template = gear.runes.find(r => r && shopPerfectRuneBase(r.key)) || gear.runes[0];
      gear.runes.push(shopPerfectClone(template));
    }
  }
}
function shopPerfectEffectiveState(state) {
  if (!state) return state;
  return Object.assign({}, state, {
    gear: (state.gear || []).map(gear => Object.assign({}, gear, {
      lines: (gear.lines || []).slice(0, shopPerfectOwedLines(gear)),
      runes: (gear.runes || []).slice(0, shopPerfectOwedSockets(gear)),
    })),
  });
}
function shopPerfectSetGrade(gi, value) {
  const state = shopPerfectState;
  const gear = state && state.gear[gi];
  if (!gear) return;
  const max = (shopPerfectSpire().grades || []).length - 1;
  gear.grade = Math.max(0, Math.min(max, Math.round(Number(value) || 0)));
  const cap = shopPerfectEnhanceCap(gear);
  if (shopPerfectNum(gear.enhance, 0) > cap) gear.enhance = cap;
  if (gear.enhance < shopPerfectCrest10Enhance()) gear.crest10 = "";
  if (gear.enhance < shopPerfectNum(shopPerfectSpire().apexMinEnhance, 10)) gear.apex = "";
  shopPerfectRefreshGear(gi);
}
function shopPerfectSetEnhance(gi, value) {
  const state = shopPerfectState;
  const gear = state && state.gear[gi];
  if (!gear) return;
  const max = shopPerfectEnhanceCap(gear);
  gear.enhance = Math.max(0, Math.min(max, Math.round(Number(value) || 0)));
  if (gear.enhance < shopPerfectCrest10Enhance()) gear.crest10 = "";
  if (gear.enhance < shopPerfectNum(shopPerfectSpire().apexMinEnhance, 10)) gear.apex = "";
  shopPerfectRefreshGear(gi);
}

/* ---------- option builders ---------- */

function shopPerfectWeaponItem(state) {
  for (const gear of (state && state.gear) || []) {
    const item = shopPerfectItem(gear.base);
    if (item && item.slot === "weapon") return item;
  }
  return null;
}
function shopPerfectWeaponClassOf(item) {
  if (!item) return "";
  const classes = shopPerfectSpire().weaponClasses || {};
  if (classes[item.kind]) return classes[item.kind];
  return (shopPerfectSpire().rangedKinds || []).includes(item.kind) ? "ranged" : "melee";
}
function shopPerfectRuneFitsState(key, state) {
  const rune = shopPerfectRuneBase(key);
  if (!rune) return false;
  const fits = rune.fits || "all";
  if (fits === "all") return true;
  const weapon = shopPerfectWeaponItem(state);
  return fits === shopPerfectWeaponClassOf(weapon);
}
function shopPerfectBaseOptionsHtml(gi, state) {
  const slot = shopPerfectExpectedSlot(gi, state);
  const current = state.gear[gi].base;
  const rows = [];
  const basePool = slot === "wings"
    ? ((shopPerfectCatalog() || {}).wings || {})
    : ((shopPerfectCatalog() || {}).items || {});
  for (const [key, item] of Object.entries(basePool)) {
    if (!item || item.slot !== slot || !shopPerfectBaseAllowed(item, state)) continue;
    rows.push([key, item]);
  }
  if (slot === "weapon") {
    for (const [key, item] of Object.entries((shopPerfectCatalog() || {}).artifacts || {})) {
      if (!item || item.slot !== slot || !shopPerfectBaseAllowed(item, state)) continue;
      if (!rows.some(row => row[0] === key)) rows.push([key, item]);
    }
  }
  rows.sort((a, b) => String(a[1].n).localeCompare(String(b[1].n), "zh-CN"));
  const currentItem = shopPerfectItem(current);
  if (currentItem && !rows.some(row => row[0] === current)) rows.unshift([current, currentItem]);
  if (!rows.length) return '<option value="">（当前开关下没有可用底材）</option>';
  return rows.map(([key, item]) => {
    const marks = [];
    if (item.legend) marks.push("传说");
    if (item.material) marks.push("变体");
    if ((shopPerfectCatalog().artifacts || {})[key]) marks.push("神器");
    if (item.kindName) marks.push(item.kindName);
    const label = item.n + (marks.length ? " · " + marks.join(" / ") : "");
    return '<option value="' + shopAttr(key) + '"' + (key === current ? " selected" : "") + ">" + esc(label) + "</option>";
  }).join("");
}
function shopPerfectLookOptionsHtml(gi, state) {
  const gear = state.gear[gi];
  const baseKey = gear.base;
  const current = gear.look || "";
  const looks = shopPerfectCatalog().looks || {};
  const rows = Object.entries(looks).filter(([, info]) => info && info.host === baseKey);
  rows.sort((a, b) => String(a[1].n).localeCompare(String(b[1].n), "zh-CN"));
  let html = '<option value="">默认外观</option>';
  html += rows.map(([key, info]) => '<option value="' + shopAttr(key) + '"' +
    (key === current ? " selected" : "") + ">" + esc(info.n) + "</option>").join("");
  if (current && !rows.some(row => row[0] === current)) {
    const info = shopPerfectLookInfo(current);
    if (info) html += '<option value="' + shopAttr(current) + '" selected>' + esc(info.n) + '（不匹配）</option>';
  }
  return html;
}
function shopPerfectSetOptionsHtml(gi, state) {
  const gear = state.gear[gi];
  const item = shopPerfectItem(gear.base);
  const slot = item ? item.slot : shopPerfectExpectedSlot(gi, state);
  const current = gear.set || "";
  const sets = (shopPerfectCatalog() || {}).sets || {};
  let html = '<option value="">无</option>';
  html += Object.values(sets)
    .filter(info => info && (!Array.isArray(info.slots) || !info.slots.length || info.slots.includes(slot)))
    .map(info => '<option value="' + shopAttr(info.id) + '"' + (info.id === current ? " selected" : "") + '>' +
      esc(info.n || info.id) + "</option>").join("");
  if (current && !shopPerfectSetAllowed(current, slot)) {
    html += '<option value="' + shopAttr(current) + '" selected>' + esc(current) + "（当前）</option>";
  }
  return html;
}
function shopPerfectApexOptionsHtml(gi, state) {
  const current = state.gear[gi].apex || "";
  const rows = [];
  for (const [id, apex] of Object.entries((shopPerfectCatalog() || {}).apex || {})) {
    if (shopPerfectApexAllowedForGear(id, gi, state)) rows.push([id, apex]);
  }
  const currentApex = current ? shopPerfectApex(current) : null;
  if (currentApex && !rows.some(row => row[0] === current)) rows.unshift([current, currentApex]);
  let html = '<option value="">（无）</option>';
  html += rows.map(([id, apex]) => {
    const label = (apex.n || id) + " · " + (apex.text || "").replaceAll("{0}", String(apex.min));
    return '<option value="' + shopAttr(id) + '"' + (id === current ? " selected" : "") + ">" + esc(label) + "</option>";
  }).join("");
  return html;
}
function shopPerfectCrestOptionsHtml(current, includeEmpty) {
  const catalog = shopPerfectCatalog() || {};
  const order = catalog.crestOrder && catalog.crestOrder.length
    ? catalog.crestOrder
    : Object.keys(catalog.crests || {});
  let html = includeEmpty ? '<option value="">（无）</option>' : "";
  html += order.map(id => '<option value="' + shopAttr(id) + '"' + (id === current ? " selected" : "") + ">" +
    esc(shopPerfectCrestName(id)) + "</option>").join("");
  if (current && !order.includes(current)) {
    html += '<option value="' + shopAttr(current) + '" selected>' + esc(shopPerfectCrestName(current)) +
      "（当前）</option>";
  }
  return html;
}
function shopPerfectLineOptionsHtml(gi, li, state) {
  const gear = state.gear[gi];
  const item = shopPerfectItem(gear.base);
  const weaponItem = shopPerfectWeaponItem(state);
  const line = gear.lines[li] || {};
  const rows = [];
  for (const entry of (shopPerfectCatalog().affixes || [])) {
    const spec = shopPerfectAffix(entry.id);
    if (!spec) continue;
    if (state.mode !== "tool") {
      if (Array.isArray(spec.slots) && spec.slots.length && (!item || !spec.slots.includes(item.slot))) continue;
      if (spec.only && !shopPerfectOnlyAllowed(spec.only, weaponItem)) continue;
    }
    rows.push(spec);
  }
  if (line.id && !rows.some(row => row.id === line.id)) {
    const current = shopPerfectAffix(line.id);
    if (current) rows.unshift(current);
  }
  if (!rows.length) return '<option value="">（没有可用词条）</option>';
  return rows.map(spec => '<option value="' + shopAttr(spec.id) + '"' +
    (spec.id === line.id ? " selected" : "") + ">" + esc(spec.name || spec.id || line.id) + "</option>").join("");
}
function shopPerfectRuneDesc(key, grade) {
  if (typeof shopRuneBaseDesc === "function") return shopRuneBaseDesc(key, grade);
  let guide = null;
  if (typeof shopRuneIndex === "function") guide = shopRuneIndex()[key];
  else if (typeof data !== "undefined" && data && Array.isArray(data[0])) {
    guide = data[0].find(row => row && row.k === key) || null;
  }
  if (!guide) return "";
  let desc = String(guide.d || "");
  if (Array.isArray(guide.v) && guide.v.length) {
    const gi = Math.max(0, Math.min(Number(grade) || 0, guide.v.length - 1));
    if (guide.v[gi] !== undefined) desc = desc.replaceAll("{0}", String(guide.v[gi]));
  }
  const branchLabel = shopPerfectRuneBranchLabel(key);
  if (branchLabel && !desc.includes("符文分支：")) desc += (desc ? "\n" : "") + "符文分支：" + branchLabel;
  return desc;
}
function shopPerfectRuneBranchLabel(key) {
  const rune = shopPerfectRuneBase(key);
  const tag = (rune && rune.branch) ||
    (typeof shopRuneBranchTag === "function" ? shopRuneBranchTag(key) : "");
  if (!tag) return "";
  const name = (rune && rune.branchName) ||
    (typeof shopBranchName === "function" ? shopBranchName(tag) : tag);
  const crest = (rune && rune.branchCrest) ||
    (typeof shopBranchCrestId === "function" ? shopBranchCrestId(tag) : "");
  return name + (crest ? "（" + shopPerfectCrestName(crest) + " 4/6 件分支）" : "");
}
function shopPerfectRuneGradeName(grade) {
  if (typeof shopRuneGradeName === "function") return shopRuneGradeName(grade);
  const names = shopPerfectSpire().runeGrades || ["普通", "稀有", "传说"];
  const index = Math.max(0, Math.min(names.length - 1, Number(grade) || 0));
  return names[index] || "";
}
function shopPerfectRunePickerItemHtml(key, rune, on, grade) {
  const tags = [];
  const needs = Array.isArray(rune.needs) ? rune.needs : [];
  const provides = Array.isArray(rune.provides) ? rune.provides : [];
  const useGrade = grade === undefined
    ? shopPerfectNum(shopPerfectSpire().legendRuneGrade, 2)
    : grade;
  const desc = shopPerfectRuneDesc(key, useGrade);
  const crests = shopPerfectRuneCrestIds(rune).map(shopPerfectCrestName).filter(Boolean);
  const branchLabel = shopPerfectRuneBranchLabel(key);
  const meta = [
    rune.g || "",
    "品质 " + shopPerfectRuneGradeName(useGrade),
    branchLabel ? "分支 " + branchLabel : "",
    crests.length ? "纹章 " + crests.join("、") : "",
  ].filter(Boolean).join(" · ");
  if (needs.length) tags.push("需 " + needs.join("/"));
  if (provides.length) tags.push("供 " + provides.join("/"));
  return '<button type="button" class="perfectRunePickItem' + (on ? ' on' : '') +
    '" onclick="shopPerfectPickRune(\'' + shopAttr(key) + '\')">' +
    '<span class="perfectRunePickTitle"><b>' + esc(rune.n || key) + '</b><i>' + esc(key) + '</i></span>' +
    (meta ? '<small>' + esc(meta) + '</small>' : '') +
    (desc ? '<small class="perfectRuneDesc">' + esc(desc) + '</small>' : "") +
    (tags.length ? '<small>' + esc(tags.join(" · ")) + '</small>' : "") +
    '</button>';
}
function shopPerfectRuneGroups() {
  const catalog = shopPerfectCatalog() || {};
  const preferred = ["元素符文", "动作符文", "形态符文", "战旗符文", "时机符文", "武器符文", "异变符文", "倍率符文"];
  const seen = {};
  const found = [];
  for (const rune of Object.values(catalog.runes || {})) {
    const group = rune && rune.g;
    if (!group || seen[group]) continue;
    seen[group] = true;
    found.push(group);
  }
  return preferred.filter(group => seen[group])
    .concat(found.filter(group => !preferred.includes(group)));
}
function shopPerfectRuneCrestOrder() {
  const catalog = shopPerfectCatalog() || {};
  const order = [];
  for (const id of (Array.isArray(catalog.crestOrder) ? catalog.crestOrder : [])) {
    if (id && !order.includes(id)) order.push(id);
  }
  for (const id of Object.keys(catalog.crests || {})) {
    if (!order.includes(id)) order.push(id);
  }
  return order;
}
/* The catalog stores both crest ids (`crests`) and short crest names (`a`).
 * Normalise both against the catalog map so a missing field never throws. */
function shopPerfectRuneCrestIds(rune) {
  const out = [];
  if (!rune) return out;
  const catalog = shopPerfectCatalog() || {};
  const known = catalog.crests || {};
  const map = shopPerfectCrestMap();
  for (const name of (Array.isArray(rune.a) ? rune.a : [])) {
    if (!name) continue;
    const text = String(name);
    const id = map[text] || map[text.replace(/纹章$/, "")] || (known[text] ? text : "");
    if (id) out.push(id);
  }
  for (const id of (Array.isArray(rune.crests) ? rune.crests : [])) {
    if (typeof id === "string" && id) out.push(id);
  }
  return Array.from(new Set(out));
}
function shopPerfectRuneSearchText(key, rune) {
  if (!rune) return "";
  const crestNames = shopPerfectRuneCrestIds(rune).map(id => shopPerfectCrestName(id));
  return [rune.n, key, rune.g, rune.type,
    ...(Array.isArray(rune.a) ? rune.a : []),
    ...(Array.isArray(rune.crests) ? rune.crests : []),
    ...crestNames,
    ...(Array.isArray(rune.provides) ? rune.provides : []),
    ...(Array.isArray(rune.needs) ? rune.needs : [])]
    .join(" ").toLocaleLowerCase();
}
function shopPerfectRunePickerSanitize(picker) {
  if (!picker || typeof picker !== "object") return null;
  const groups = shopPerfectRuneGroups();
  const crests = shopPerfectRuneCrestOrder();
  picker.query = picker.query === undefined || picker.query === null ? "" : String(picker.query);
  picker.group = groups.includes(picker.group) ? picker.group : "";
  picker.crest = crests.includes(picker.crest) ? picker.crest : "";
  picker.sort = picker.sort === "name" ? "name" : "group";
  return picker;
}
function shopPerfectRunePickerMatch(key, rune, picker, query) {
  if (!rune || !picker) return false;
  if (picker.group && rune.g !== picker.group) return false;
  if (picker.crest && !shopPerfectRuneCrestIds(rune).includes(picker.crest)) return false;
  if (query && !shopPerfectRuneSearchText(key, rune).includes(query)) return false;
  return true;
}
function shopPerfectRunePickerList(query) {
  const picker = shopPerfectRunePickerSanitize(shopPerfectRunePicker);
  if (!picker || !shopPerfectState) return {html: "", count: 0};
  const catalog = shopPerfectCatalog() || {};
  const q = String(query === undefined ? (picker.query || "") : (query || "")).trim().toLocaleLowerCase();
  const rows = [];
  for (const [key, rune] of Object.entries(catalog.runes || {})) {
    if (!rune || !shopPerfectRuneFitsState(key, shopPerfectState)) continue;
    if (!shopPerfectRunePickerMatch(key, rune, picker, q)) continue;
    rows.push([key, rune]);
  }
  if (picker.sort === "name") {
    rows.sort((a, b) => String(a[1].n || a[0]).localeCompare(String(b[1].n || b[0]), "zh-CN") ||
      String(a[1].g || "").localeCompare(String(b[1].g || ""), "zh-CN"));
  } else {
    rows.sort((a, b) => String(a[1].g || "").localeCompare(String(b[1].g || ""), "zh-CN") ||
      String(a[1].n || a[0]).localeCompare(String(b[1].n || b[0]), "zh-CN"));
  }
  const gear = shopPerfectState.gear[picker.gi];
  const rune = gear && gear.runes ? gear.runes[picker.ri] : null;
  const selected = rune ? rune.key : "";
  const descGrade = rune && Number.isFinite(Number(rune.grade))
    ? Number(rune.grade)
    : shopPerfectNum(shopPerfectSpire().legendRuneGrade, 2);
  let html = "";
  let group = null;
  let count = 0;
  for (const [key, base] of rows) {
    if (picker.sort !== "name") {
      const groupName = base.g || "其他";
      if (groupName !== group) {
        html += '<div class="perfectPickerGroup">' + esc(groupName) + '</div>';
        group = groupName;
      }
    }
    html += shopPerfectRunePickerItemHtml(key, base, key === selected, descGrade);
    count++;
  }
  const selectedBase = shopPerfectRuneBase(selected);
  if (selectedBase && !rows.some(row => row[0] === selected) &&
      !shopPerfectRuneFitsState(selected, shopPerfectState) &&
      shopPerfectRunePickerMatch(selected, selectedBase, picker, q)) {
    html = '<div class="perfectPickerGroup">当前（不适用当前武器）</div>' +
      shopPerfectRunePickerItemHtml(selected, selectedBase, true, descGrade) + html;
    count++;
  }
  if (!count) html = '<div class="hint">没有匹配的适用符文。</div>';
  return {html, count};
}
function shopPerfectRunePickerToolsHtml() {
  const picker = shopPerfectRunePicker;
  if (!picker) return "";
  const groups = shopPerfectRuneGroups();
  const crests = shopPerfectRuneCrestOrder();
  const sorts = [["group", "分类"], ["name", "名称"]];
  return '<div class="bdRuneDrawerTools perfectRunePickerTools" id="perfectRunePickerTools">' +
    '<label class="perfectRunePickerField"><select id="perfectRunePickerGroup" aria-label="符文分类" onchange="shopPerfectRunePickerSet(\'group\',this.value)">' +
      '<option value="">全部分类</option>' +
      groups.map(g => '<option value="' + shopAttr(g) + '"' + (picker.group === g ? " selected" : "") + ">" + esc(g) + "</option>").join("") +
    "</select></label>" +
    '<label class="perfectRunePickerField"><select id="perfectRunePickerCrest" aria-label="纹章" onchange="shopPerfectRunePickerSet(\'crest\',this.value)">' +
      '<option value="">全部纹章</option>' +
      crests.map(id => '<option value="' + shopAttr(id) + '"' + (picker.crest === id ? " selected" : "") + ">" + esc(shopPerfectCrestName(id)) + "</option>").join("") +
    "</select></label>" +
    '<label class="perfectRunePickerField"><select id="perfectRunePickerSort" aria-label="排序" onchange="shopPerfectRunePickerSet(\'sort\',this.value)">' +
      sorts.map(([value, label]) => '<option value="' + value + '"' + (picker.sort === value ? " selected" : "") + ">" + esc(label) + "</option>").join("") +
    "</select></label>" +
    '<button type="button" id="perfectRunePickerReset" onclick="shopPerfectRunePickerReset()">重置筛选</button>' +
    "</div>";
}
function shopPerfectRunePickerHtml() {
  const picker = shopPerfectRunePickerSanitize(shopPerfectRunePicker);
  if (!picker || !shopPerfectState) return "";
  const gear = shopPerfectState.gear[picker.gi];
  const rune = gear && gear.runes ? gear.runes[picker.ri] : null;
  const base = rune ? shopPerfectRuneBase(rune.key) : null;
  const weapon = shopPerfectWeaponItem(shopPerfectState);
  const weaponClass = shopPerfectWeaponClassOf(weapon);
  const list = shopPerfectRunePickerList(picker.query);
  return '<div class="perfectPickerBackdrop" onclick="if(event.target===this)shopPerfectCloseRunePicker()">' +
    '<div class="perfectPicker" role="dialog" aria-modal="true" aria-label="选择符文" onkeydown="if(event.key===\'Escape\'){event.preventDefault();shopPerfectCloseRunePicker();}">' +
    '<div class="perfectPickerHead"><div><b>选择符文</b><div class="hint">孔 ' + (picker.ri + 1) +
      ' · 当前：' + esc(base ? base.n : "未选择") + (weaponClass ? ' · 武器类别 ' + esc(weaponClass) : "") +
      '</div></div><button type="button" onclick="shopPerfectCloseRunePicker()">关闭</button></div>' +
    '<input id="perfectRunePickerSearch" class="perfectPickerSearch" type="search" autocomplete="off" placeholder="搜索名称、类别、纹章、需求/提供…" value="' +
      shopAttr(picker.query || "") + '" oninput="shopPerfectRunePickerSearch(this.value)">' +
    shopPerfectRunePickerToolsHtml() +
    '<div class="hint" id="perfectRunePickerCount" style="padding:4px 14px 5px">共 ' + list.count + ' 个适用符文</div>' +
    '<div class="perfectPickerList" id="perfectRunePickerList">' + list.html + '</div></div></div>';
}
function shopPerfectOpenRunePicker(gi, ri) {
  if (!shopPerfectState || !shopPerfectState.gear[gi] || !shopPerfectState.gear[gi].runes[ri]) return;
  shopPerfectRunePicker = shopPerfectRunePickerSanitize({gi, ri, query: "", group: "", crest: "", sort: "group"});
  if (!shopPerfectRenderRunePickerOverlay()) {
    shopPerfectRefresh();
    return;
  }
  const input = document.getElementById("perfectRunePickerSearch");
  if (input) { input.focus(); input.select(); }
}
function shopPerfectCloseRunePicker() {
  if (!shopPerfectRunePicker) return;
  shopPerfectRunePicker = null;
  const host = document.getElementById("perfectPickerHost");
  if (host) host.innerHTML = "";
  else shopPerfectRefresh();
}
/* Only the list and its counter are replaced, so typing in the search box or
 * picking a filter never re-creates the focused search input. */
function shopPerfectRunePickerRefresh() {
  const picker = shopPerfectRunePicker;
  if (!picker) return {html: "", count: 0};
  const result = shopPerfectRunePickerList(picker.query);
  const list = document.getElementById("perfectRunePickerList");
  if (list) list.innerHTML = result.html;
  const count = document.getElementById("perfectRunePickerCount");
  if (count) count.textContent = "共 " + result.count + " 个适用符文";
  return result;
}
function shopPerfectRunePickerSyncControls() {
  const picker = shopPerfectRunePicker;
  if (!picker) return;
  const group = document.getElementById("perfectRunePickerGroup");
  if (group) group.value = picker.group || "";
  const crest = document.getElementById("perfectRunePickerCrest");
  if (crest) crest.value = picker.crest || "";
  const sort = document.getElementById("perfectRunePickerSort");
  if (sort) sort.value = picker.sort || "group";
}
function shopPerfectRunePickerSearch(value) {
  if (!shopPerfectRunePicker) return;
  shopPerfectRunePicker.query = value;
  shopPerfectRunePickerRefresh();
}
function shopPerfectRunePickerSet(field, value) {
  const picker = shopPerfectRunePicker;
  if (!picker) return;
  if (field === "group") picker.group = value || "";
  else if (field === "crest") picker.crest = value || "";
  else if (field === "sort") picker.sort = value === "name" ? "name" : "group";
  else if (field === "query") picker.query = value || "";
  else return;
  shopPerfectRunePickerSanitize(picker);
  shopPerfectRunePickerRefresh();
}
function shopPerfectRunePickerReset() {
  const picker = shopPerfectRunePicker;
  if (!picker) return;
  picker.group = "";
  picker.crest = "";
  picker.sort = "group";
  shopPerfectRunePickerSanitize(picker);
  shopPerfectRunePickerSyncControls();
  shopPerfectRunePickerRefresh();
}
function shopPerfectPickRune(key) {
  if (!shopPerfectRunePicker) return;
  const gi = shopPerfectRunePicker.gi;
  const ri = shopPerfectRunePicker.ri;
  shopPerfectRunePicker = null;
  const host = document.getElementById("perfectPickerHost");
  if (host) host.innerHTML = "";
  shopPerfectSetRune(gi, ri, "key", key);
}
function shopPerfectBaseSearchSignature(state) {
  const effective = shopPerfectEffectiveState(state);
  const catalog = shopPerfectCatalog();
  return JSON.stringify({
    version: (catalog && catalog.version) || "",
    mode: state.mode === "tool" ? "tool" : "rules",
    allowVariants: !!state.allowVariants,
    allowLegends: !!state.allowLegends,
    character: state.character,
    scenarioFreeze: !!state.scenarioFreeze,
    scenarioLowLife: !!state.scenarioLowLife,
    scenarioEvade: !!state.scenarioEvade,
    gear: (effective.gear || []).map(gear => ({
      base: gear.base, grade: gear.grade, enhance: gear.enhance, apex: gear.apex,
      crest10: gear.crest10, lines: gear.lines, runes: gear.runes,
    })),
  });
}
function shopPerfectBaseSearchRows(state, gi) {
  const effective = shopPerfectEffectiveState(state);
  const slot = shopPerfectExpectedSlot(gi, effective);
  const catalog = shopPerfectCatalog() || {};
  if (slot === "wings") return {rows: [], tested: 0, total: 0};
  const currentItem = shopPerfectItem(state.gear[gi].base);
  const currentClass = slot === "weapon" ? shopPerfectWeaponClassOf(currentItem) : "";
  const rows = [];
  let total = 0;
  const candidates = [];
  for (const [key, item] of Object.entries(catalog.items || {})) {
    if (!item || item.slot !== slot) continue;
    if (!shopPerfectBaseAllowed(item, state)) continue;
    if (slot === "weapon" && shopPerfectWeaponClassOf(item) !== currentClass) continue;
    candidates.push([key, item]);
  }
  if (slot === "weapon") {
    // Artifact weapons span all weapon kinds; include every allowed artifact
    // in "测算可换底材", not only the current kind.  Rune fits differences are
    // reported as normal warnings by shopPerfectCalc.
    for (const [key, item] of Object.entries(catalog.artifacts || {})) {
      if (!item || item.slot !== slot) continue;
      if (!shopPerfectBaseAllowed(item, state)) continue;
      if (!candidates.some(entry => entry[0] === key)) candidates.push([key, item]);
    }
  }
  for (const [key, item] of candidates) {
    total++;
    const candidate = JSON.parse(JSON.stringify(effective));
    candidate.gear[gi].base = key;
    // An artifact has five rune sockets, while the ordinary effective state
    // was sliced to three for a normal weapon (and vice-versa for an artifact
    // current weapon).  Fill/clamp before asking shopPerfectCalc for numbers.
    if (shopPerfectIsArtifact(candidate.gear[gi])) shopPerfectEnsureRuneSlots(candidate.gear[gi]);
    const result = shopPerfectCalc(candidate);
    if (result.errors.length) continue;
    rows.push({
      key, item, scenarioDps: result.stats.scenarioDps, dps: result.stats.dps,
      ehp: result.stats.ehp, combos: result.activeCombos.length,
    });
  }
  rows.sort((a, b) => b.scenarioDps - a.scenarioDps);
  const top = rows.slice(0, 8);
  const currentKey = state.gear[gi].base;
  if (!top.some(row => row.key === currentKey)) {
    const current = rows.find(row => row.key === currentKey);
    if (current) top.push(current);
  }
  return {rows: top, tested: rows.length, total};
}
function shopPerfectSearchBases(gi) {
  const state = shopPerfectEnsureState();
  if (!state || !state.gear[gi]) return;
  const result = shopPerfectBaseSearchRows(state, gi);
  shopPerfectBaseSearch = {
    gi, slot: shopPerfectExpectedSlot(gi, state), signature: shopPerfectBaseSearchSignature(state),
    rows: result.rows, tested: result.tested, total: result.total,
  };
  shopPerfectUpdateSections(["editorGear"]);
}
function shopPerfectBaseSearchHtml(gi, state, calc) {
  const search = shopPerfectBaseSearch;
  if (!search || search.gi !== gi) return "";
  const artifacts = (shopPerfectCatalog() || {}).artifacts || {};
  if (search.signature !== shopPerfectBaseSearchSignature(state)) {
    return '<div class="hint">底材选择或配装已变更，请重新测算。</div>';
  }
  if (!search.rows.length) {
    return '<div class="hint">当前限制下没有可计算的其他底材。</div>';
  }
  const currentStats = calc.stats;
  const currentKey = state.gear[gi].base;
  const body = search.rows.map(row => {
    const delta = shopPerfectDelta(row.scenarioDps, currentStats.scenarioDps);
    const current = row.key === currentKey;
    const stats = shopBaseStatsText(row.item);
    return '<tr' + (current ? ' class="on"' : '') + '><td title="' +
      shopAttr([row.item.kindName, row.item.trait, (typeof shopWeaponBookText === "function" ? shopWeaponBookText(row.item) : ""), row.item.legendText].filter(Boolean).join("\n")) + '">' +
      '<b>' + esc(row.item.n) + '</b><br><small>' + esc(row.item.kindName || "") + (row.item.legend ? " · 传说" : "") + (artifacts[row.key] ? " · 神器" : "") +
      (stats ? '<br>基础属性：' + esc(stats) : '') + '</small></td>' +
      '<td>' + shopPerfectFmt(row.scenarioDps, 0) + '</td>' +
      '<td>' + shopPerfectFmt(row.ehp, 0) + '</td>' +
      '<td>' + (delta || "-") + '</td>' +
      '<td>' + (current ? "当前" : '<button type="button" class="perfectSmallBtn" onclick="shopPerfectSetBase(' + gi + ',\'' + shopAttr(row.key) + '\')">换用</button>') + '</td></tr>';
  }).join("");
  return '<div class="hint">只比较' + esc(shopSlotName(search.slot)) + '底材的基础属性，保持当前词条、符文、Apex、角色与场景不变；' +
    search.tested + ' 个候选通过计算，显示前 8 个（含当前）。除已纳入的静态传说属性外，底材特性/传说效果未计入，请换用前对照特质文本；普通武器只比较同武器类别，神器底材全部纳入（跨类别时符文适配差异会作为 warning 显示）。</div>' +
    '<div class="perfectBaseSearch"><table class="perfectCompare"><thead><tr><th>底材</th><th>场景直伤</th><th>EHP</th><th>直伤变化</th><th></th></tr></thead><tbody>' +
    body + '</tbody></table></div>';
}
function shopPerfectEffectOptionsHtml(selected) {
  const fallback = {
    level_up: "符文等级 +1", echo_crest: "附加纹章再算一次",
    own_crest: "本身纹章再算一次", any_crest: "指定纹章（额外增加一个纹章）",
  };
  const effects = shopPerfectSpire().runeEffects || {};
  const keys = Object.keys(effects).length ? Object.keys(effects) : Object.keys(fallback);
  return (selected ? "" : '<option value="">（请选择）</option>') +
    keys.map(id => '<option value="' + shopAttr(id) + '"' + (id === selected ? " selected" : "") + ">" +
    esc(effects[id] || fallback[id] || id) + "</option>").join("");
}

/* ---------- spec, text and write ---------- */

function shopPerfectPlanText(providedState, providedCalc) {
  const state = providedState || shopPerfectEnsureState();
  if (!state) return "";
  const effective = shopPerfectEffectiveState(state);
  const calc = providedCalc || shopPerfectCalc(effective);
  const preset = shopPerfectPresetById(state.presetId);
  const character = shopPerfectCharacter(state.character);
  const currentCharacter = shopPerfectCharacter(shopPerfectCurrentCharacter());
  const lines = [];
  lines.push("完美配装 · " + (preset ? preset.name : state.presetId));
  lines.push("模式：" + (state.mode === "tool" ? "工具模式（测试用；放宽词条槽位/武器/唯一与 Apex 适用限制）" : "规则模式（高塔真实规则；普通词条可重复）"));
  lines.push("底材开关：变体 " + (state.allowVariants ? "开" : "关") + "；传说 " + (state.allowLegends ? "开" : "关"));
  lines.push("当前存档角色：" + (currentCharacter ? currentCharacter.n : "未知") +
    "；预览角色：" + (character ? character.n : "未知") +
    (state.writeCharacter ? "（写入时会同时切换角色）" : "（角色只作预览，不写入存档）"));
  if (state.scenarioFreeze || state.scenarioLowLife || state.scenarioEvade) {
    const activeScenarios = [];
    if (state.scenarioFreeze) activeScenarios.push("目标已冻结");
    if (state.scenarioLowLife) activeScenarios.push("生命低于 50%");
    if (state.scenarioEvade) activeScenarios.push("完美闪避刚触发");
    lines.push("场景假设：" + activeScenarios.join("、") + "（只影响场景直伤）");
  }
  for (const gear of effective.gear) {
    const item = shopPerfectItem(gear.base);
    lines.push("");
    lines.push("【" + (item ? shopSlotName(item.slot) : "装备") + "】" + (item ? item.n : gear.base) +
      "（" + shopGradeName(gear.grade) + " +" + gear.enhance + "）");
    if (item && item.slot === "wings") {
      const wingRuleText = shopPerfectWingRuleSummary();
      lines.push("  尾翼强化：+" + gear.enhance + "（上限 +" + shopPerfectEnhanceCap(gear) +
        "；不产生随机词条或符文孔，不计入本页通用增伤 / 生命）" +
        (wingRuleText ? "；" + wingRuleText : ""));
    }
    if (gear.apex) lines.push("  Apex：" + shopApexText(gear.apex));
    lines.push("  纹章十：" + (shopCrestName(gear.crest10) || "无") +
      "；外观：" + (gear.look && shopLook(gear.look) ? shopLook(gear.look).n : "默认") +
      "；名称：" + (gear.custom || "默认"));
    for (const line of gear.lines) {
      lines.push("  · " + shopLineText(line, gear) + "（roll " + line.roll + (line.id === "sp_element" ? "，元素 " + line.element : "") + "）");
    }
    for (const rune of gear.runes) {
      const base = shopPerfectRuneBase(rune.key);
      const extra = [
        "分支 " + (shopPerfectRuneBranchLabel(rune.key) || "无"),
        "额外 " + (shopCrestName(rune.crest) || "无"),
        "效果 " + ((shopPerfectSpire().runeEffects || {})[rune.effect] || rune.effect || "无"),
      ];
      if (rune.effect === String(shopPerfectSpire().anyCrestEffect || "any_crest")) {
        extra.push("指定 " + shopCrestName(rune.effect_crest));
      }
      lines.push("  · " + (base ? base.n : rune.key) + "（" + shopRuneGradeName(rune.grade) + "）：" + extra.join("，"));
    }
  }
  lines.push("");
  lines.push("直伤 DPS（不计条件）：" + shopPerfectFmt(calc.stats.dps, 0) +
    "；条件直伤 DPS（近/远 + 终结技理想）：" + shopPerfectFmt(calc.stats.conditionalDps, 0) +
    "；场景直伤 DPS（含已勾选冻结/低血/闪避）：" + shopPerfectFmt(calc.stats.scenarioDps, 0));
  lines.push("单发伤害 " + shopPerfectFmt(calc.stats.damage, 1) +
    "；攻速 " + shopPerfectFmt(calc.stats.attackSpeed, 2) +
    "；攻击间隔 " + shopPerfectFmt(calc.stats.interval, 3) + " 秒" +
    "；暴击率 " + shopPerfectFmt(calc.stats.critChance, 1) + "%" +
    "；暴击伤害 " + shopPerfectFmt(calc.stats.critDamage, 0) + "%");
  lines.push("生命 " + shopPerfectFmt(calc.stats.life, 0) +
    "；受击减伤 " + shopPerfectFmt(calc.stats.damageTaken, 0) + "%" +
    "；EHP " + shopPerfectFmt(calc.stats.ehp, 0) +
    "；元素倍率 " + shopPerfectFmt(calc.stats.elementPct, 0) + "%" +
    "；本命倍率 ×" + shopPerfectFmt(calc.stats.nativeScale, 2));
  lines.push("纹章计数满足的共鸣（" + calc.activeCombos.length + "；尚未校验全部战斗触发）：" +
    calc.activeCombos.map(combo => combo.n).join("、"));
  lines.push("纹章计数：" + Object.entries(calc.crestCounts).filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => shopCrestName(id).replace("纹章", "") + "×" + count).join(" · "));
  lines.push("当前生效的 4/6 件分支：" + (Object.entries(calc.branches || {}).length
    ? Object.entries(calc.branches).map(([id, branch]) =>
      shopPerfectCrestName(id) + "→" + branch.n + "（" + branch.text + "）").join("；")
    : "无"));
  const setEntries = Object.entries(calc.setCounts || {}).filter(([, count]) => count > 0);
  lines.push("套装件数：" + (setEntries.length
    ? setEntries.map(([id, count]) => ((shopPerfectCatalog().gearExtras.sets[id] || {}).n || id) + "×" + count).join(" · ")
    : "无") + "（已计入 2 件静态属性、晶窟 4 暴伤、牛角 2 生命、血月 4 低血场景攻速；其余触发效果未计）");
  const multiplierRows = (calc.runes || []).filter(row => row.base && row.base.type === "multiplier");
  lines.push("倍率符文（未计入 DPS/EHP，仅计入纹章）：" + (multiplierRows.length
    ? multiplierRows.map(row => row.base.n + "(Lv." + (row.level || 1) + ")").join("、")
    : "无"));
  if (calc.errors.length) lines.push("错误：" + calc.errors.join("；"));
  if (calc.warnings.length) lines.push("提示：" + calc.warnings.join("；"));
  lines.push("");
  const composition = shopPerfectWriteComposition(state);
  const writeProblem = shopPerfectCharacterWriteProblem(state);
  if (state.writeCharacter) {
    lines.push("写入包含" + composition + "，并会把当前角色切换为「" +
      (character ? character.n : state.character) + "」。旧装备与旧符文保留。" +
      (writeProblem ? "（当前角色写入问题：" + writeProblem + "）" : ""));
  } else {
    lines.push("写入只包含" + composition + "，不包含角色。旧装备与旧符文保留。");
  }
  return lines.join("\n");
}
function shopPerfectCopyText() {
  const text = shopPerfectPlanText();
  if (!text) return;
  const done = ok => shopSetNotice(ok ? "已复制完美配装文字方案。" : "复制失败，请在“文字版方案”中手动全选复制。");
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      const result = navigator.clipboard.writeText(text);
      if (result && typeof result.then === "function") result.then(() => done(true), () => {
        if (typeof shopBuildCopyFallback === "function") shopBuildCopyFallback(text, done);
        else done(false);
      });
      else {
        if (typeof shopBuildCopyFallback === "function") shopBuildCopyFallback(text, done);
        else done(false);
      }
      return;
    }
  } catch (_error) {
    // use the legacy selection path below
  }
  if (typeof shopBuildCopyFallback === "function") shopBuildCopyFallback(text, done);
  else done(false);
}

const SHOP_PERFECT_OPTIMIZE_DEFENSE = ["sp_life", "sp_life_pct", "sp_bulk", "sp_guard"];
function shopPerfectOptimizeProfile(goal) {
  const profiles = {
    dps: {label: "直伤优先", weights: {dps: 0.7, ehp: 0.3}},
    element: {label: "元素优先（代理）", weights: {element: 0.5, dps: 0.3, ehp: 0.2}},
    element_safe: {label: "元素兼顾生存", weights: {element: 0.45, dps: 0.2, ehp: 0.35}},
    balanced: {label: "均衡", weights: {dps: 0.5, ehp: 0.5}},
    ehp: {label: "生存优先", weights: {ehp: 0.7, dps: 0.3}},
  };
  if (goal === "custom") return {label: "自定义权重", weights: shopPerfectOptimizeCustomWeights};
  return profiles[goal] || profiles.dps;
}
function shopPerfectOptimizeWeightsText() {
  const weights = shopPerfectOptimizeProfile(shopPerfectOptimizeGoal).weights;
  return "当前目标权重：直伤 " + (weights.dps || 0) + " / 生存 " + (weights.ehp || 0) +
    " / 元素 " + (weights.element || 0) + "；";
}
function shopPerfectUpdateOptimizeWeightHint() {
  const node = document.getElementById("perfectOptimizeWeightHint");
  if (node) node.textContent = shopPerfectOptimizeWeightsText();
}
function shopPerfectSetOptimizeCustomWeight(key, value) {
  if (!["dps", "ehp", "element"].includes(key)) return;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return;
  shopPerfectOptimizeCustomWeights[key] = number;
  shopPerfectUpdateOptimizeWeightHint();
}
function shopPerfectOptimizeScore(stats, base, weights) {
  let score = 0;
  if (weights.dps) {
    score += weights.dps * Math.log(Math.max(1e-9, stats.scenarioDps) / Math.max(1e-9, base.scenarioDps));
  }
  if (weights.ehp) {
    score += weights.ehp * Math.log(Math.max(1e-9, stats.ehp) / Math.max(1e-9, base.ehp));
  }
  if (weights.element) {
    score += weights.element * Math.log(Math.max(1e-9, stats.elementPct + 100) / Math.max(1e-9, base.elementPct + 100));
  }
  return score;
}
function shopPerfectOptimizeLineAllowed(id, item, state, weaponItem, weaponOffense) {
  const spec = shopPerfectAffix(id);
  if (!spec) return false;
  if (spec.unique) return false;
  if (state.mode !== "tool") {
    if (Array.isArray(spec.slots) && spec.slots.length && !spec.slots.includes(item.slot)) return false;
    if (spec.only && !shopPerfectOnlyAllowed(spec.only, weaponItem)) return false;
  }
  if (weaponOffense && item.slot === "weapon" && SHOP_PERFECT_OPTIMIZE_DEFENSE.includes(id)) return false;
  return true;
}
function shopPerfectOptimizeLines(source, options) {
  options = options || {};
  const state = shopPerfectClone(source || shopPerfectState);
  if (!state || !Array.isArray(state.gear)) return null;
  const profile = shopPerfectOptimizeProfile(options.objective || "dps");
  const weights = options.weights || profile.weights;
  const weaponOffense = options.weaponOffenseOnly !== false;
  const targetIndex = Number.isInteger(options.gearIndex) ? options.gearIndex : null;
  const before = shopPerfectCalc(state).stats;
  const spire = shopPerfectSpire();
  const maxRoll = (Array.isArray(spire.roll) && Number(spire.roll[1])) || 1.2;
  let rollChanged = false;
  const targetIndexes = targetIndex === null
    ? state.gear.map((_, index) => index)
    : (state.gear[targetIndex] ? [targetIndex] : []);
  for (const gi of targetIndexes) {
    for (const line of state.gear[gi].lines || []) {
      if (!line) continue;
      if (shopPerfectNum(line.roll, 0) !== maxRoll) {
        line.roll = maxRoll;
        rollChanged = true;
      }
    }
  }
  const baseStats = shopPerfectCalc(state).stats;
  const weaponItem = shopPerfectWeaponItem(state);
  const catalog = shopPerfectCatalog() || {};
  const affixIds = (catalog.affixes || []).map(entry => entry.id);
  const candidatesByGear = {};
  for (const gi of targetIndexes) {
    const gear = state.gear[gi];
    const item = shopPerfectItem(gear.base);
    if (!item) continue;
    candidatesByGear[gi] = affixIds.filter(id => shopPerfectOptimizeLineAllowed(id, item, state, weaponItem, weaponOffense));
  }
  let changed = rollChanged;
  let passes = 0;
  const maxPasses = Math.max(1, Number(options.passes) || 3);
  for (; passes < maxPasses; passes++) {
    let passChanged = false;
    for (const gi of targetIndexes) {
      const gear = state.gear[gi];
      const item = shopPerfectItem(gear.base);
      const candidates = candidatesByGear[gi];
      if (!item || !candidates || !candidates.length) continue;
      const activeLines = Math.min((gear.lines || []).length, shopPerfectOwedLines(gear));
      for (let li = 0; li < activeLines; li++) {
        const line = gear.lines[li];
        if (!line || !line.id) continue;
        const spec = shopPerfectAffix(line.id);
        if (!spec || spec.unique) continue;
        const force = weaponOffense && item.slot === "weapon" && SHOP_PERFECT_OPTIMIZE_DEFENSE.includes(line.id);
        const currentId = line.id;
        let bestId = currentId;
        let bestScore = force ? -Infinity : shopPerfectOptimizeScore(shopPerfectCalc(state).stats, baseStats, weights);
        for (const id of candidates) {
          if (id === currentId) continue;
          line.id = id;
          const candidate = shopPerfectCalc(state);
          line.id = currentId;
          if (candidate.errors.length) continue;
          const value = shopPerfectOptimizeScore(candidate.stats, baseStats, weights);
          if (value > bestScore + 0.0001) {
            bestScore = value;
            bestId = id;
          }
        }
        if (bestId !== currentId) {
          line.id = bestId;
          changed = true;
          passChanged = true;
        }
      }
    }
    if (!passChanged) break;
  }
  const afterCalc = shopPerfectCalc(state);
  return {
    state, changed, passes, before, after: afterCalc.stats,
    objective: options.objective || "dps", weights, label: profile.label,
    targetIndex,
  };
}
function shopPerfectSetOptimizeGoal(value) {
  if (["dps", "element", "element_safe", "balanced", "ehp", "custom"].includes(value)) {
    shopPerfectOptimizeGoal = value;
    const details = document.querySelector(".perfectWeightDetails");
    if (details && value === "custom") details.open = true;
    shopPerfectUpdateOptimizeWeightHint();
  }
}
function shopPerfectSetOptimizeScope(value) {
  shopPerfectOptimizeScope = value === "all" ? "all" : String(value);
}
function shopPerfectSetOptimizeWeaponOffense(checked) {
  shopPerfectOptimizeWeaponOffense = !!checked;
}
function shopPerfectLineSnapshot(state, label) {
  return {
    presetId: state && state.presetId,
    label: label || "词条操作",
    kind: "lines",
    gears: ((state && state.gear) || []).map(gear => shopPerfectClone((gear && gear.lines) || [])),
  };
}
function shopPerfectGearSnapshot(state, label) {
  return {
    presetId: state && state.presetId,
    label: label || "配置操作",
    kind: "gear",
    gear: shopPerfectClone((state && state.gear) || []),
  };
}
function shopPerfectGearStateSignature(state) {
  return JSON.stringify((state && state.gear) || []);
}
function shopPerfectLineStateSignature(state) {
  return ((state && state.gear) || [])
    .map(gear => shopPerfectLineSignature((gear && gear.lines) || []))
    .join("||");
}
function shopPerfectCanUndoLines() {
  return !!(shopPerfectState && shopPerfectLineUndo &&
    shopPerfectLineUndo.presetId === shopPerfectState.presetId);
}
function shopPerfectUndoLines() {
  const state = shopPerfectEnsureState();
  if (!state || !shopPerfectCanUndoLines()) {
    shopSetNotice("没有可撤销的词条操作。");
    return;
  }
  const snapshot = shopPerfectLineUndo;
  const actualSignature = snapshot.kind === "gear"
    ? shopPerfectGearStateSignature(state)
    : shopPerfectLineStateSignature(state);
  if (actualSignature !== snapshot.after) {
    shopSetNotice("配置在此后又发生过修改，无法安全撤销上次操作。");
    return;
  }
  const candidate = shopPerfectClone(state);
  if (snapshot.kind === "gear") {
    candidate.gear = shopPerfectClone(snapshot.gear || []);
  } else {
    for (let gi = 0; gi < (candidate.gear || []).length; gi++) {
      candidate.gear[gi].lines = shopPerfectClone((snapshot.gears && snapshot.gears[gi]) || []);
    }
  }
  const calc = shopPerfectCalc(candidate);
  if (calc.errors.length && state.mode !== "tool") {
    shopSetNotice("无法撤销：当前底材/规则下旧配置无效。");
    return;
  }
  if (snapshot.kind === "gear") {
    state.gear = shopPerfectClone(snapshot.gear || []);
  } else {
    for (let gi = 0; gi < (state.gear || []).length; gi++) {
      state.gear[gi].lines = shopPerfectClone((snapshot.gears && snapshot.gears[gi]) || []);
    }
  }
  shopPerfectLineUndo = null;
  shopPerfectBaseSearch = null;
  shopPerfectPersistDrafts();
  shopPerfectUpdateSections(["header", "role", "summary", "current", "preset", "optimizer", "editorTop", "editorGear", "editorPlan", "editorBottom"]);
  shopSetNotice("已撤销上次词条操作（" + snapshot.label + "）。");
}
function shopPerfectOptimizeBarHtml(state) {
  const slots = shopPerfectSpire().slots || [];
  const scope = shopPerfectOptimizeScope;
  const scopeOptions = ['<option value="all"' + (scope === "all" ? " selected" : "") + '>全部四件</option>']
    .concat(slots.map((slot, index) => '<option value="' + index + '"' +
      (String(scope) === String(index) ? " selected" : "") + '>' +
      esc((shopPerfectSpire().slotNames || {})[slot] || slot) + '</option>'))
    .join("");
  const customOpen = shopPerfectOptimizeGoal === "custom" ? " open" : "";
  const undoDisabled = shopPerfectCanUndoLines() ? "" : " disabled";
  const custom = shopPerfectOptimizeCustomWeights;
  return '<div class="perfectOptimizeBar"><b>词条优化</b>' +
    '<label>目标 <select onchange="shopPerfectSetOptimizeGoal(this.value)">' +
      '<option value="dps"' + (shopPerfectOptimizeGoal === "dps" ? " selected" : "") + '>直伤优先</option>' +
      '<option value="element"' + (shopPerfectOptimizeGoal === "element" ? " selected" : "") + '>元素优先（代理）</option>' +
      '<option value="element_safe"' + (shopPerfectOptimizeGoal === "element_safe" ? " selected" : "") + '>元素兼顾生存</option>' +
      '<option value="balanced"' + (shopPerfectOptimizeGoal === "balanced" ? " selected" : "") + '>均衡</option>' +
      '<option value="ehp"' + (shopPerfectOptimizeGoal === "ehp" ? " selected" : "") + '>生存优先</option>' +
      '<option value="custom"' + (shopPerfectOptimizeGoal === "custom" ? " selected" : "") + '>自定义权重</option>' +
    '</select></label>' +
    '<label>范围 <select onchange="shopPerfectSetOptimizeScope(this.value)">' + scopeOptions + '</select></label>' +
    '<label><input type="checkbox"' + (shopPerfectOptimizeWeaponOffense ? " checked" : "") +
      ' onchange="shopPerfectSetOptimizeWeaponOffense(this.checked)">武器只用进攻词条</label>' +
    '<button type="button" onclick="shopPerfectRunOptimize()">优化词条</button>' +
    '<button type="button" class="perfectUseRecommended" title="只替换四件装备的词条；保留底材、符文、Apex、外观等。" onclick="shopPerfectApplyRecommendedLines()">使用最新推荐词条</button>' +
    '<button type="button" class="perfectUndoLines"' + undoDisabled + ' title="撤销最近一次词条优化、最新推荐词条套用或联合优化" onclick="shopPerfectUndoLines()">撤销上次操作</button>' +
    '<button type="button" class="perfectJointRun" title="对底材、符文、纹章、纹章十和词条做局部联合搜索；保留当前共鸣与触发源" onclick="shopPerfectRunJointOptimize()">联合优化</button>' +
    '<details class="perfectWeightDetails"' + customOpen + '><summary>自定义权重</summary>' +
      '<div class="perfectWeightDisplay">' +
        '<label>直伤 <input id="perfectOptimizeCustomDps" type="number" min="0" step="0.05" value="' + shopAttr(custom.dps) + '" onchange="shopPerfectSetOptimizeCustomWeight(\'dps\',this.value)"></label>' +
        '<label>生存 <input id="perfectOptimizeCustomEhp" type="number" min="0" step="0.05" value="' + shopAttr(custom.ehp) + '" onchange="shopPerfectSetOptimizeCustomWeight(\'ehp\',this.value)"></label>' +
        '<label>元素 <input id="perfectOptimizeCustomElement" type="number" min="0" step="0.05" value="' + shopAttr(custom.element) + '" onchange="shopPerfectSetOptimizeCustomWeight(\'element\',this.value)"></label>' +
      '</div><span class="hint">仅在目标选「自定义权重」时生效；数值按相对比例计算。</span></details>' +
    '<span class="hint">按当前角色/场景/模式计算；锁定武器元素和唯一词条；拉满 roll；不改底材/Apex/符文。' +
      '<span id="perfectOptimizeWeightHint">' + esc(shopPerfectOptimizeWeightsText()) + '</span>' +
      '元素为 elementPct 代理，底材特性与召唤总伤害未计。联合优化固定四件，对底材/符文/纹章/纹章十/词条做局部搜索，保留当前共鸣与触发源；底材限制同部位、武器同类型，符文基础限制同组/同类型/同分支且需求/提供不变（范围仅作用于词条优化）。除血誓之盔生命外，底材/传说特效与动作、元素、召唤总伤害仍未计。</span></div>';
}
function shopPerfectRunOptimize() {
  const state = shopPerfectEnsureState();
  if (!state) return;
  const profile = shopPerfectOptimizeProfile(shopPerfectOptimizeGoal);
  const scope = shopPerfectOptimizeScope;
  const gearIndex = scope === "all" ? null : Number(scope);
  const result = shopPerfectOptimizeLines(state, {
    objective: shopPerfectOptimizeGoal, weights: profile.weights,
    weaponOffenseOnly: shopPerfectOptimizeWeaponOffense, gearIndex,
  });
  if (!result) return;
  if (!result.changed) {
    shopSetNotice("当前目标下没有找到更优的词条变化。");
    return;
  }
  const beforeLines = shopPerfectLineSnapshot(shopPerfectState, "词条优化");
  shopPerfectState.gear = result.state.gear;
  beforeLines.after = shopPerfectLineStateSignature(shopPerfectState);
  shopPerfectLineUndo = beforeLines;
  shopPerfectBaseSearch = null;
  shopPerfectPersistDrafts();
  shopPerfectUpdateSections(["header", "role", "summary", "current", "preset", "optimizer", "editorTop", "editorGear", "editorPlan", "editorBottom"]);
  const scopeText = scope === "all" ? "全部装备" : ((shopPerfectSpire().slotNames || {})[(shopPerfectSpire().slots || [])[gearIndex]] || "当前装备");
  let text = "词条优化完成（" + profile.label + "，" + scopeText + "）：直伤 " +
    shopPerfectFmt(result.before.scenarioDps, 0) + " → " + shopPerfectFmt(result.after.scenarioDps, 0) +
    "；EHP " + shopPerfectFmt(result.before.ehp, 0) + " → " + shopPerfectFmt(result.after.ehp, 0);
  if (profile.weights.element) {
    text += "；元素 " + shopPerfectFmt(result.before.elementPct, 0) + "% → " + shopPerfectFmt(result.after.elementPct, 0) + "%";
  }
  shopSetNotice(text + "。");
}


function shopPerfectLineSignature(lines) {
  return (lines || []).map(line => {
    if (!line) return "";
    return [
      line.id || "",
      shopPerfectNum(line.roll, 0),
      line.id === "sp_element" ? (line.element || "") : "",
    ].join(":");
  }).join("|");
}
function shopPerfectRecommendedLinesDiffer(state) {
  if (!state) return false;
  const preset = shopPerfectPresetById(state.presetId);
  if (!preset) return false;
  const stateGear = state.gear || [];
  const presetGear = preset.gear || [];
  const count = Math.max(stateGear.length, presetGear.length);
  for (let gi = 0; gi < count; gi++) {
    const current = (stateGear[gi] && stateGear[gi].lines) || [];
    const recommended = (presetGear[gi] && presetGear[gi].lines) || [];
    if (shopPerfectLineSignature(current) !== shopPerfectLineSignature(recommended)) return true;
  }
  return false;
}
function shopPerfectApplyRecommendedLinesToState(state) {
  const preset = shopPerfectPresetById(state && state.presetId);
  if (!state || !preset) return {ok: false, changed: false, errors: ["找不到本流派预设。"]};
  const changed = shopPerfectRecommendedLinesDiffer(state);
  const candidate = shopPerfectClone(state);
  for (let gi = 0; gi < (candidate.gear || []).length; gi++) {
    const plan = preset.gear[gi];
    if (!plan) continue;
    candidate.gear[gi].lines = shopPerfectClone(plan.lines || []);
  }
  const calc = shopPerfectCalc(candidate);
  if (calc.errors.length && state.mode !== "tool") {
    return {ok: false, changed: false, errors: calc.errors};
  }
  if (changed) {
    for (let gi = 0; gi < (state.gear || []).length; gi++) {
      if (candidate.gear[gi]) state.gear[gi].lines = candidate.gear[gi].lines;
    }
  }
  return {ok: true, changed, errors: calc.errors};
}
function shopPerfectApplyRecommendedLines() {
  const state = shopPerfectEnsureState();
  if (!state) return;
  const beforeLines = shopPerfectLineSnapshot(state, "最新推荐词条");
  const result = shopPerfectApplyRecommendedLinesToState(state);
  if (!result.ok) {
    shopSetNotice("最新推荐词条与当前装备/规则不兼容：" + result.errors[0] + " 请改用「优化词条」按当前装备重算。");
    return;
  }
  if (!result.changed) {
    shopSetNotice("当前词条已与本流派最新推荐一致。");
    return;
  }
  beforeLines.after = shopPerfectLineStateSignature(state);
  shopPerfectLineUndo = beforeLines;
  shopPerfectBaseSearch = null;
  shopPerfectPersistDrafts();
  shopPerfectUpdateSections(["header", "role", "summary", "current", "preset", "optimizer", "editorTop", "editorGear", "editorPlan", "editorBottom"]);
  shopSetNotice("已使用本流派最新推荐词条；底材、符文、Apex 与外观保持不变" +
    (state.mode === "tool" ? "（工具模式未做规则校验）。" : "。"));
}


function shopPerfectJointSetKey(values) {
  return (values || []).slice().sort().join("|");
}
function shopPerfectJointProvidedTags(state) {
  const tags = new Set();
  const weaponTag = shopPerfectWeaponElementTag(state);
  if (weaponTag) tags.add(weaponTag);
  for (const gear of (state.gear || [])) {
    for (const rune of (gear && gear.runes) || []) {
      const base = shopPerfectRuneBase(rune.key);
      for (const tag of (base && base.provides) || []) tags.add(tag);
    }
  }
  return tags;
}
function shopPerfectJointComboKeys(calc) {
  const keys = new Set();
  for (const combo of (calc.activeCombos || [])) {
    if (combo && combo.k) keys.add(combo.k);
  }
  return keys;
}
function shopPerfectJointConstraints(state) {
  const calc = shopPerfectCalc(state);
  return {
    combos: shopPerfectJointComboKeys(calc),
    provided: shopPerfectJointProvidedTags(state),
    audit: (calc.triggerAudit || []).length,
  };
}
function shopPerfectJointConstraintsOk(state, calc, constraints) {
  if (!constraints) return true;
  const combos = shopPerfectJointComboKeys(calc);
  for (const key of constraints.combos) if (!combos.has(key)) return false;
  if ((calc.triggerAudit || []).length > constraints.audit) return false;
  const tags = shopPerfectJointProvidedTags(state);
  for (const tag of constraints.provided) if (!tags.has(tag)) return false;
  return true;
}
function shopPerfectJointEvaluate(state, baseStats, weights, constraints) {
  const calc = shopPerfectCalc(state);
  if (calc.errors.length) return {ok: false, calc};
  if (!shopPerfectJointConstraintsOk(state, calc, constraints)) return {ok: false, calc};
  return {ok: true, calc, score: shopPerfectOptimizeScore(calc.stats, baseStats, weights)};
}
function shopPerfectJointPickField(state, baseStats, weights, constraints, current, candidates, apply) {
  const baseline = shopPerfectJointEvaluate(state, baseStats, weights, constraints);
  if (!baseline.ok) return {changed: false, score: -Infinity};
  let best = current;
  let bestScore = baseline.score;
  for (const candidate of candidates) {
    if (candidate === current) continue;
    apply(candidate);
    const result = shopPerfectJointEvaluate(state, baseStats, weights, constraints);
    apply(current);
    if (result.ok && result.score > bestScore + 0.0001) {
      best = candidate;
      bestScore = result.score;
    }
  }
  if (best !== current) {
    apply(best);
    return {changed: true, score: bestScore};
  }
  return {changed: false, score: bestScore};
}
function shopPerfectJointOptimizeBases(state, baseStats, weights, constraints) {
  const catalog = shopPerfectCatalog() || {};
  const weaponItem = shopPerfectWeaponItem(state);
  const weaponKind = weaponItem ? (weaponItem.kind || "") : "";
  let changed = false;
  for (let gi = 0; gi < (state.gear || []).length; gi++) {
    const slot = shopPerfectExpectedSlot(gi, state);
    const baseline = shopPerfectJointEvaluate(state, baseStats, weights, constraints);
    if (!baseline.ok) continue;
    let bestKey = state.gear[gi].base;
    let bestScore = baseline.score;
    for (const [key, item] of Object.entries(catalog.items || {})) {
      if (key === bestKey || !item || item.slot !== slot) continue;
      if (!shopPerfectBaseAllowed(item, state)) continue;
      if (slot === "weapon" && (item.kind || "") !== weaponKind) continue;
      const candidate = shopPerfectClone(state);
      candidate.gear[gi].base = key;
      shopPerfectSanitizeLooks(candidate);
      shopPerfectSanitizeApexes(candidate);
      const result = shopPerfectJointEvaluate(candidate, baseStats, weights, constraints);
      if (!result.ok) continue;
      if (result.score > bestScore + 0.0001) {
        bestKey = key;
        bestScore = result.score;
      }
    }
    if (bestKey !== state.gear[gi].base) {
      state.gear[gi].base = bestKey;
      shopPerfectSanitizeLooks(state);
      shopPerfectSanitizeApexes(state);
      changed = true;
    }
  }
  return changed;
}
function shopPerfectJointRuneKeyCandidates(state, rune) {
  const current = shopPerfectRuneBase(rune.key);
  if (!current) return [];
  const catalog = shopPerfectCatalog() || {};
  const currentA = shopPerfectJointSetKey(current.a);
  const out = [];
  for (const [key, base] of Object.entries(catalog.runes || {})) {
    if (key === rune.key || !base) continue;
    if (shopPerfectJointSetKey(base.a) === currentA) continue;
    if ((base.g || "") !== (current.g || "")) continue;
    if ((base.type || "") !== (current.type || "")) continue;
    if ((base.branch || "") !== (current.branch || "")) continue;
    if (shopPerfectJointSetKey(base.provides) !== shopPerfectJointSetKey(current.provides)) continue;
    if (shopPerfectJointSetKey(base.needs) !== shopPerfectJointSetKey(current.needs)) continue;
    if (!shopPerfectRuneFitsState(key, state)) continue;
    out.push(key);
  }
  return out;
}
function shopPerfectJointOptimizeRuneEffect(state, gi, ri, baseStats, weights, constraints) {
  const gear = state.gear[gi];
  const rune = gear && gear.runes && gear.runes[ri];
  if (!rune) return false;
  const spire = shopPerfectSpire();
  const legend = shopPerfectNum(spire.legendRuneGrade, 2);
  if (shopPerfectNum(rune.grade, 0) < legend) return false;
  const effects = Object.keys(spire.runeEffects || {});
  if (!effects.length) return false;
  const anyName = String(spire.anyCrestEffect || "any_crest");
  const crests = shopPerfectCatalog().crestOrder || [];
  const baseline = shopPerfectJointEvaluate(state, baseStats, weights, constraints);
  if (!baseline.ok) return false;
  const oldEffect = rune.effect;
  const oldCrest = rune.effect_crest;
  let bestEffect = oldEffect;
  let bestCrest = oldCrest;
  let bestScore = baseline.score;
  for (const effect of effects) {
    if (effect === anyName) {
      for (const crest of crests) {
        rune.effect = effect;
        rune.effect_crest = crest;
        const result = shopPerfectJointEvaluate(state, baseStats, weights, constraints);
        if (result.ok && result.score > bestScore + 0.0001) {
          bestEffect = effect;
          bestCrest = crest;
          bestScore = result.score;
        }
      }
    } else {
      rune.effect = effect;
      rune.effect_crest = "";
      const result = shopPerfectJointEvaluate(state, baseStats, weights, constraints);
      if (result.ok && result.score > bestScore + 0.0001) {
        bestEffect = effect;
        bestCrest = "";
        bestScore = result.score;
      }
    }
  }
  rune.effect = oldEffect;
  rune.effect_crest = oldCrest;
  if (bestEffect !== oldEffect || bestCrest !== oldCrest) {
    rune.effect = bestEffect;
    rune.effect_crest = bestCrest;
    return true;
  }
  return false;
}
function shopPerfectJointOptimizeRuneFields(state, baseStats, weights, constraints) {
  let changed = false;
  const spire = shopPerfectSpire();
  const catalog = shopPerfectCatalog() || {};
  const crests = catalog.crestOrder || [];
  const crestMin = shopPerfectNum(spire.runeCrestMinGrade, 1);
  for (let gi = 0; gi < (state.gear || []).length; gi++) {
    const gear = state.gear[gi];
    for (let ri = 0; ri < ((gear && gear.runes) || []).length; ri++) {
      const rune = gear.runes[ri];
      const keys = shopPerfectJointRuneKeyCandidates(state, rune);
      if (keys.length) {
        const result = shopPerfectJointPickField(state, baseStats, weights, constraints, rune.key, keys,
          value => { rune.key = value; });
        if (result.changed) changed = true;
      }
      const grade = shopPerfectNum(rune.grade, 0);
      if (grade >= crestMin && crests.length) {
        const current = rune.crest || "";
        const result = shopPerfectJointPickField(state, baseStats, weights, constraints, current, crests,
          value => { rune.crest = value; });
        if (result.changed) changed = true;
      }
      if (grade >= shopPerfectNum(spire.legendRuneGrade, 2)) {
        if (shopPerfectJointOptimizeRuneEffect(state, gi, ri, baseStats, weights, constraints)) changed = true;
      }
    }
  }
  const crest10Min = shopPerfectNum(spire.crest10MinEnhance, shopPerfectNum(spire.maxEnhance, 10));
  for (let gi = 0; gi < (state.gear || []).length; gi++) {
    const gear = state.gear[gi];
    if (!gear || shopPerfectNum(gear.enhance, 0) < crest10Min || !crests.length) continue;
    const current = gear.crest10 || "";
    const result = shopPerfectJointPickField(state, baseStats, weights, constraints, current, crests,
      value => { gear.crest10 = value; });
    if (result.changed) changed = true;
  }
  return changed;
}
function shopPerfectJointOptimizeAffixes(state, options, weights) {
  const result = shopPerfectOptimizeLines(state, {
    objective: options.objective || "custom",
    weights,
    weaponOffenseOnly: options.weaponOffenseOnly,
    gearIndex: null,
    passes: 1,
  });
  if (!result || !result.changed) return false;
  state.gear = result.state.gear;
  return true;
}
function shopPerfectJointOptimize(source, options) {
  options = options || {};
  const state = shopPerfectClone(source || shopPerfectState);
  if (!state) return null;
  const initialCalc = shopPerfectCalc(state);
  if (initialCalc.errors.length) {
    return {state, changed: false, before: initialCalc.stats, after: initialCalc.stats, errors: initialCalc.errors};
  }
  const profile = shopPerfectOptimizeProfile(options.objective || "dps");
  const weights = options.weights || profile.weights;
  const baseStats = initialCalc.stats;
  let constraints = options.preserve === false ? null : shopPerfectJointConstraints(state);
  const passes = Math.max(1, Number(options.passes) || 2);
  let changed = false;
  for (let pass = 0; pass < passes; pass++) {
    let passChanged = false;
    if (options.includeBases !== false && shopPerfectJointOptimizeBases(state, baseStats, weights, constraints)) {
      passChanged = true;
    }
    if (options.includeRunes !== false && shopPerfectJointOptimizeRuneFields(state, baseStats, weights, constraints)) {
      passChanged = true;
    }
    if (options.includeAffixes !== false && shopPerfectJointOptimizeAffixes(state, options, weights)) {
      passChanged = true;
    }
    if (!passChanged) break;
    changed = true;
    if (constraints) constraints = shopPerfectJointConstraints(state);
  }
  const afterCalc = shopPerfectCalc(state);
  return {
    state, changed, before: initialCalc.stats, after: afterCalc.stats,
    weights, objective: options.objective || "dps", label: profile.label,
  };
}
function shopPerfectRunJointOptimize() {
  const state = shopPerfectEnsureState();
  if (!state) return;
  const profile = shopPerfectOptimizeProfile(shopPerfectOptimizeGoal);
  const beforeGear = shopPerfectGearSnapshot(state, "联合优化");
  const result = shopPerfectJointOptimize(state, {
    objective: shopPerfectOptimizeGoal,
    weights: profile.weights,
    weaponOffenseOnly: shopPerfectOptimizeWeaponOffense,
  });
  if (!result) return;
  if (result.errors && result.errors.length) {
    shopSetNotice("联合优化未执行：" + result.errors[0]);
    return;
  }
  if (!result.changed) {
    shopSetNotice("没有找到可改进的联合调整。");
    return;
  }
  shopPerfectState.gear = result.state.gear;
  beforeGear.after = shopPerfectGearStateSignature(shopPerfectState);
  shopPerfectLineUndo = beforeGear;
  shopPerfectBaseSearch = null;
  shopPerfectPersistDrafts();
  shopPerfectUpdateSections(["header", "role", "summary", "current", "preset", "optimizer", "editorTop", "editorGear", "editorPlan", "editorBottom"]);
  shopSetNotice("联合优化完成（" + profile.label + "）：直伤 " +
    shopPerfectFmt(result.before.scenarioDps, 0) + " → " + shopPerfectFmt(result.after.scenarioDps, 0) +
    "；EHP " + shopPerfectFmt(result.before.ehp, 0) + " → " + shopPerfectFmt(result.after.ehp, 0) +
    "。已保留当前已激活共鸣与符文触发源，可撤销。");
}

function shopPerfectSpec() {
  const state = shopPerfectState;
  if (!state || !shopSave || !shopSave.ok) return null;
  const effective = shopPerfectEffectiveState(state);
  const runes = [];
  const gear = [];
  for (const entry of effective.gear) {
    const item = shopPerfectItem(entry.base);
    const isWing = !!(item && item.slot === "wings");
    const sockets = [];
    if (!isWing) {
      for (const rune of entry.runes || []) {
        runes.push({
          key: rune.key, grade: Number.isFinite(Number(rune.grade)) ? Number(rune.grade) : 2, crest: rune.crest || "",
          effect: rune.effect || "", effect_crest: rune.effect_crest || "",
        });
        sockets.push({new: runes.length - 1});
      }
    }
    gear.push({
      base: entry.base, look: isWing ? "" : (entry.look || ""),
      grade: Number.isFinite(Number(entry.grade)) ? Number(entry.grade) : (isWing ? 3 : 4),
      enhance: Number.isFinite(Number(entry.enhance)) ? Number(entry.enhance) : (isWing ? 0 : 10),
      lines: isWing ? [] : (entry.lines || []).map(line => {
        const out = {id: line.id, roll: Number(line.roll)};
        if (line.id === "sp_element") out.element = Number(line.element) || 1;
        return out;
      }),
      apex: isWing ? "" : (entry.apex || ""),
      crest10: isWing ? "" : (entry.crest10 || ""), set: entry.set || "",
      sockets, forging: 0, custom: entry.custom || "",
    });
  }
  const spec = {
    baseSha256: shopSave.sha256, baseMtimeNs: shopSave.mtimeNs, savePath: shopSave.savePath,
    gear, runes, equip: true,
  };
  if (state.writeCharacter) spec.character = state.character;
  return spec;
}
function shopPerfectWriteComposition(state) {
  const gear = (state && state.gear) || [];
  let main = 0, wing = 0, runes = 0;
  for (const item of gear) {
    const info = shopPerfectItem(item && item.base);
    if (info && info.slot === "wings") wing += 1;
    else if (info) main += 1;
    runes += ((item && item.runes) || []).length;
  }
  return main + " 件主装备" + (wing ? " + " + wing + " 件尾翼" : "") + "与 " + runes + " 枚符文";
}
function shopPerfectCommit() {
  const state = shopPerfectEnsureState();
  if (!state) return;
  const problem = shopPerfectCharacterWriteProblem(state);
  if (problem) {
    shopSetNotice("无法写入角色：" + problem + "。请先解锁或取消「同时写入角色」。");
    return;
  }
  const calc = shopPerfectCalc(shopPerfectEffectiveState(state));
  if (calc.errors.length) {
    shopSetNotice("当前配装还有 " + calc.errors.length + " 个规则错误，请先修复。");
    return;
  }
  const spec = shopPerfectSpec();
  if (!spec) {
    shopSetNotice("存档尚未读取完成，暂时无法写入。");
    return;
  }
  shopRequestApply(spec);
}

/* ---------- rendering ---------- */

function shopPerfectCurrentLoadoutState(state) {
  if (!shopSave || !shopSave.ok) return null;
  const spire = shopSave.spire || {};
  const byUid = {};
  for (const gear of spire.gear || []) if (gear && gear.uid !== undefined) byUid[gear.uid] = gear;
  const runesByUid = {};
  for (const rune of spire.runes || []) if (rune && rune.uid !== undefined) runesByUid[rune.uid] = rune;
  const slots = (shopPerfectSpire().slots || []).concat(["wings"]);
  const gearList = [];
  for (const slot of slots) {
    const uid = spire.loadout ? spire.loadout[slot] : null;
    const source = uid !== null && uid !== undefined ? byUid[uid] : null;
    if (!source) {
      if (slot === "wings") continue;
      return null;
    }
    const runes = [];
    for (const runeUid of source.sockets || []) {
      const rune = runesByUid[runeUid];
      if (!rune) continue;
      runes.push({
        key: rune.key, grade: rune.grade, crest: rune.crest || "",
        effect: rune.effect || "", effect_crest: rune.effect_crest || "",
      });
    }
    const apex = source.apex && typeof source.apex === "object" ? (source.apex.id || "") : (source.apex || "");
    gearList.push({
      base: source.base, grade: source.grade, enhance: source.enhance, apex,
      crest10: source.crest10 || "", set: source.set || "",
      lines: (source.lines || []).map(line => {
        const lineOut = {id: line.id, roll: Number(line.roll)};
        if (line.id === "sp_element") lineOut.element = Number(line.element) || 1;
        return lineOut;
      }),
      runes,
    });
  }
  return {
    mode: "tool", allowVariants: true, allowLegends: true, writeCharacter: false,
    character: shopPerfectCurrentCharacter(),
    scenarioFreeze: !!(state && state.scenarioFreeze),
    scenarioLowLife: !!(state && state.scenarioLowLife),
    scenarioEvade: !!(state && state.scenarioEvade),
    gear: gearList,
  };
}
function shopPerfectDelta(value, base) {
  const number = Number(value);
  const denominator = Number(base);
  if (!Number.isFinite(number) || !Number.isFinite(denominator) || denominator <= 0) return "";
  const delta = (number / denominator - 1) * 100;
  return (delta >= 0 ? "+" : "") + shopPerfectFmt(delta, 1) + "%";
}
function shopPerfectComparisonHtml(currentCalc, previewCalc, currentState, state) {
  if (!currentCalc) return '<div class="hint">当前存档没有可读取的四件套配装。</div>';
  const currentStats = currentCalc.stats;
  const previewStats = previewCalc.stats;
  const currentCharacter = shopPerfectCharacter(currentState.character);
  const previewCharacter = shopPerfectCharacter(state.character);
  const rows = [];
  const add = (label, current, preview, note) => {
    rows.push('<tr><td>' + esc(label) + '</td><td>' + current + '</td><td>' + preview +
      (note ? '<div class="hint">' + esc(note) + '</div>' : "") + '</td></tr>');
  };
  add("角色", esc(currentCharacter ? currentCharacter.n : currentState.character),
    esc(previewCharacter ? previewCharacter.n : state.character),
    currentState.character !== state.character ? "角色不同；本方案是否写入角色取决于「同时写入角色」" : "角色相同");
  add("直伤 DPS", shopPerfectFmt(currentStats.dps, 0),
    shopPerfectFmt(previewStats.dps, 0) + "（" + shopPerfectDelta(previewStats.dps, currentStats.dps) + "）");
  add("条件直伤 DPS", shopPerfectFmt(currentStats.conditionalDps, 0),
    shopPerfectFmt(previewStats.conditionalDps, 0) + "（" + shopPerfectDelta(previewStats.conditionalDps, currentStats.conditionalDps) + "）");
  add("场景直伤 DPS", shopPerfectFmt(currentStats.scenarioDps, 0),
    shopPerfectFmt(previewStats.scenarioDps, 0) + "（" + shopPerfectDelta(previewStats.scenarioDps, currentStats.scenarioDps) + "）",
    "按已勾选的冻结/低血/闪避场景");
  add("EHP", shopPerfectFmt(currentStats.ehp, 0),
    shopPerfectFmt(previewStats.ehp, 0) + "（" + shopPerfectDelta(previewStats.ehp, currentStats.ehp) + "）");
  add("生命", shopPerfectFmt(currentStats.life, 0), shopPerfectFmt(previewStats.life, 0));
  add("受击减伤", shopPerfectFmt(currentStats.damageTaken, 0) + "%",
    shopPerfectFmt(previewStats.damageTaken, 0) + "%");
  add("暴击率 / 暴伤", shopPerfectFmt(currentStats.critChance, 1) + "% / " + shopPerfectFmt(currentStats.critDamage, 0) + "%",
    shopPerfectFmt(previewStats.critChance, 1) + "% / " + shopPerfectFmt(previewStats.critDamage, 0) + "%");
  add("纹章计数满足的共鸣", String((currentCalc.activeCombos || []).length), String((previewCalc.activeCombos || []).length));
  const currentError = (currentCalc.errors || []).length
    ? '<div class="hint danger">当前配装计算提示：' + esc(currentCalc.errors.slice(0, 2).join("；")) + '</div>'
    : "";
  return '<div class="hint">当前存档按实际配装与当前角色计算；本方案按预览角色和已勾选的场景计算。直伤口径不含元素/反应/技能/召唤物总伤害。</div>' +
    '<table class="perfectCompare"><thead><tr><th>指标</th><th>当前存档</th><th>本方案</th></tr></thead><tbody>' +
    rows.join("") + '</tbody></table>' + currentError;
}

function shopPerfectSaveLoaded() {
  return !!(shopSave && shopSave.ok);
}
function shopPerfectCharacterOptionsHtml(state) {
  const catalog = shopPerfectCatalog();
  if (!catalog || !catalog.characters) return "";
  const order = shopPerfectCharacterOrder();
  const saveLoaded = shopPerfectSaveLoaded();
  const unlocked = shopPerfectUnlocked();
  const currentSave = shopPerfectCurrentCharacter();
  const selected = state.character;
  const main = [];
  const extras = [];
  for (const id of order) {
    const character = catalog.characters[id];
    if (!character) continue;
    if (character.official || id === selected || id === currentSave || (saveLoaded && unlocked[id])) main.push(id);
    else extras.push(id);
  }
  const rows = main.concat(extras);
  if (selected && !rows.includes(selected) && catalog.characters[selected]) rows.push(selected);
  return rows.map(id => {
    const character = shopPerfectCharacter(id);
    if (!character) return "";
    const marks = [];
    if (saveLoaded && !unlocked[id]) marks.push("未解锁");
    if (id === currentSave) marks.push("当前主档");
    const label = character.n + (marks.length ? "（" + marks.join("，") + "）" : "");
    return '<option value="' + shopAttr(id) + '"' + (id === selected ? " selected" : "") + ">" + esc(label) + "</option>";
  }).join("");
}
function shopPerfectRecommendedHtml(state, preset, currentCalc) {
  const saveLoaded = shopPerfectSaveLoaded();
  const unlocked = shopPerfectUnlocked();
  const currentSave = shopPerfectCurrentCharacter();
  const selected = state.character;
  const recs = (preset && preset.recommended) || [];
  if (!recs.length) return "";
  const effective = shopPerfectEffectiveState(state);
  const baseStats = currentCalc && currentCalc.stats ? currentCalc.stats : shopPerfectCalc(effective).stats;
  const pct = (value, base) => {
    const number = Number(value);
    const denominator = Number(base);
    if (!Number.isFinite(number) || !Number.isFinite(denominator) || denominator <= 0) return "";
    const delta = (number / denominator - 1) * 100;
    return (delta >= 0 ? "+" : "") + shopPerfectFmt(delta, 1) + "%";
  };
  return recs.map(rec => {
    const character = shopPerfectCharacter(rec.id);
    if (!character) return "";
    const locked = saveLoaded && !unlocked[rec.id];
    const weapon = shopPerfectWeaponItem(state);
    const nativeMatched = !!(character.weapon && weapon && character.weapon === weapon.kind);
    const flags = [];
    if (selected === rec.id) flags.push("当前预览");
    if (currentSave === rec.id) flags.push("当前存档");
    if (locked) flags.push("未解锁");
    if (character.weapon) flags.push(nativeMatched ? "本命匹配" : "本命未匹配");
    const details = [character.passiveText, character.crestText, character.nativeText].filter(Boolean).join(" · ");
    let statLine = "";
    try {
      const result = shopPerfectCalc(Object.assign({}, effective, {character: rec.id}));
      const stats = result.stats;
      const deltaDps = pct(stats.scenarioDps, baseStats.scenarioDps);
      const deltaEhp = pct(stats.ehp, baseStats.ehp);
      statLine = '<div class="hint">' +
        (selected === rec.id ? "当前预览：" : "该角色预览：") +
        "场景直伤 " + shopPerfectFmt(stats.scenarioDps, 0) + (deltaDps ? "（" + deltaDps + "）" : "") +
        " / EHP " + shopPerfectFmt(stats.ehp, 0) + (deltaEhp ? "（" + deltaEhp + "）" : "") +
        "</div>";
    } catch (_error) {
      statLine = "";
    }
    return '<div class="perfectRec' + (selected === rec.id ? " on" : "") + '">' +
      '<div class="perfectRecHead"><b>' + esc(character.n) + '</b>' +
      (flags.length ? '<span>' + flags.map(flag => '<i class="pill">' + esc(flag) + '</i>').join("") + '</span>' : "") +
      '</div>' +
      '<div class="hint">' + esc(rec.reason) + '</div>' +
      (details ? '<div class="hint">' + esc(details) + '</div>' : "") +
      statLine +
      '<button type="button" class="perfectSmallBtn" onclick="shopPerfectUseRecommended(\'' + shopAttr(character.id) + '\')"' +
      (selected === rec.id ? " disabled" : "") + '>' + (selected === rec.id ? "当前预览" : "用此角色预览") + '</button>' +
      '</div>';
  }).join("");
}
function shopPerfectSurvivalSummary(state) {
  const effective = shopPerfectEffectiveState(state);
  const tags = {};
  for (const gear of effective.gear || []) {
    for (const rune of gear.runes || []) {
      const base = shopPerfectRuneBase(rune.key);
      for (const tag of (base && base.provides) || []) {
        if (tag === "shield" || tag === "heal" || tag === "spare_life") {
          tags[tag] = (tags[tag] || 0) + 1;
        }
      }
    }
  }
  const character = shopPerfectCharacter(state.character);
  const passive = (character && character.passive) || {};
  const parts = [];
  if (tags.shield) parts.push("护盾来源 ×" + tags.shield);
  if (tags.heal) parts.push("回复来源 ×" + tags.heal);
  if (tags.spare_life) parts.push("余命来源 ×" + tags.spare_life);
  if (shopPerfectNum(passive.dodges, 0)) parts.push("角色额外闪避 +" + shopPerfectNum(passive.dodges, 0));
  if (shopPerfectNum(passive.evade_haste, 0)) {
    parts.push("闪避后攻速 +" + shopPerfectNum(passive.evade_haste, 0) + "%（" +
      shopPerfectNum(passive.evade_time, 0) + " 秒）");
  }
  if (!parts.length) return "";
  return '<div class="hint" data-tip-title="生存资源" data-tip="这里只列出护盾/回复/余命来源和角色生存被动，未并入 EHP。当前 EHP 仍只按最大生命和受击减伤计算；护盾、回复、吸血、余命和闪避需要实战/模拟。" >' +
    "生存资源（未并入 EHP）：" + esc(parts.join("；")) + '</div>';
}

function shopPerfectPresetFitRows(state) {
  const rows = [];
  for (const preset of shopPerfectPresetList()) {
    try {
      const presetState = {
        presetId: preset.id, mode: "rules", allowVariants: false, allowLegends: false,
        writeCharacter: false, character: state.character,
        scenarioFreeze: !!state.scenarioFreeze, scenarioLowLife: !!state.scenarioLowLife,
        scenarioEvade: !!state.scenarioEvade, gear: shopPerfectClone(preset.gear),
      };
      const result = shopPerfectCalc(presetState);
      if (result.errors.length) continue;
      rows.push({
        preset, scenarioDps: result.stats.scenarioDps, ehp: result.stats.ehp,
        combos: result.activeCombos.length,
      });
    } catch (_error) {
      // Skip a preset that cannot be evaluated with this catalog.
    }
  }
  rows.sort((a, b) => b.scenarioDps - a.scenarioDps);
  const currentCharacter = shopPerfectCharacter(state.character);
  const body = rows.map(row => {
    const active = row.preset.id === state.presetId;
    return '<tr' + (active ? ' class="on"' : '') + '>' +
      '<td><b>' + esc(row.preset.name) + '</b><br><small>' + esc(row.preset.tag) + '</small></td>' +
      '<td>' + shopPerfectFmt(row.scenarioDps, 0) + '</td>' +
      '<td>' + shopPerfectFmt(row.ehp, 0) + '</td>' +
      '<td>' + row.combos + '</td>' +
      '<td>' + (active ? '当前' : '<button type="button" class="perfectSmallBtn" onclick="shopPerfectSelectPreset(\'' + shopAttr(row.preset.id) + '\')">选择</button>') + '</td></tr>';
  }).join("");
  return '<div class="hint">按当前预览角色「' + esc(currentCharacter ? currentCharacter.n : state.character) +
    '」和已勾选场景测算 ' + shopPerfectPresetList().length + ' 个种子预设的默认配装（规则模式，不套用编辑草稿），按场景直伤排序；选择流派时会恢复该流派的本机草稿。排序只看直伤，不含「终焉之刻」的虚蚀核爆或「魂仓镰刀」的收割弧伤，不能拿它判定该流派强弱。</div>' +
    '<table class="perfectCompare"><thead><tr><th>预设</th><th>场景直伤</th><th>EHP</th><th>共鸣数</th><th></th></tr></thead><tbody>' +
    body + '</tbody></table>';
}

function shopPerfectCharacterFitRows(state, currentCalc) {
  const effective = shopPerfectEffectiveState(state);
  const saveLoaded = shopPerfectSaveLoaded();
  const unlocked = shopPerfectUnlocked();
  const rows = [];
  for (const id of shopPerfectCharacterOrder()) {
    const character = shopPerfectCharacter(id);
    if (!character) continue;
    if (!character.official && !(saveLoaded && unlocked[id]) && id !== state.character) continue;
    try {
      const result = shopPerfectCalc(Object.assign({}, effective, {character: id}));
      rows.push({
        id, character, locked: saveLoaded && !unlocked[id],
        scenarioDps: result.stats.scenarioDps, dps: result.stats.dps, ehp: result.stats.ehp,
        native: result.stats.nativeScale > 1.001, combos: result.activeCombos.length,
      });
    } catch (_error) {
      // Ignore a character that cannot be calculated for this catalog/build.
    }
  }
  rows.sort((a, b) => b.scenarioDps - a.scenarioDps);
  return rows;
}
function shopPerfectSetCharacterFitVisible(show) {
  shopPerfectShowCharacterFit = !!show;
  shopPerfectPersistDrafts();
  shopPerfectUpdateSections(["role"]);
}
function shopPerfectCharacterFitHtml(state, currentCalc) {
  if (!shopPerfectShowCharacterFit) {
    return '<div class="hint"><button type="button" class="perfectSmallBtn perfectFitToggle" onclick="shopPerfectSetCharacterFitVisible(true)">计算全部角色适配</button> ' +
      '全部角色排序按需计算；未展开时不会在每次编辑后重算这些角色。</div>';
  }
  const rows = shopPerfectCharacterFitRows(state, currentCalc);
  if (!rows.length) return "";
  const current = shopPerfectCharacter(state.character);
  const items = [];
  for (const row of rows) {
    const active = row.id === state.character;
    const flags = [];
    if (row.locked) flags.push("未解锁");
    if (row.native) flags.push("本命");
    if (active) flags.push("当前");
    items.push('<tr' + (active ? ' class="on"' : '') + '>' +
      '<td><b>' + esc(row.character.n) + '</b>' + (flags.length ? ' <small>' + esc(flags.join(" · ")) + '</small>' : "") + '</td>' +
      '<td>' + shopPerfectFmt(row.scenarioDps, 0) + '</td>' +
      '<td>' + shopPerfectFmt(row.ehp, 0) + '</td>' +
      '<td>' + row.combos + '</td>' +
      '<td>' + (active ? '当前预览' : '<button type="button" class="perfectSmallBtn" onclick="shopPerfectSetCharacter(\'' + shopAttr(row.id) + '\')">预览</button>') + '</td>' +
      '</tr>');
  }
  return '<div class="perfectAllChars"><div class="perfectAllCharsHead"><b>全部角色适配（按场景直伤排序；当前 ' + esc(current ? current.n : "") + '）</b>' +
    '<button type="button" class="perfectSmallBtn" onclick="shopPerfectSetCharacterFitVisible(false)">收起</button></div>' +
    '<div class="hint">场景直伤含当前勾选的冻结/低血/闪避场景；EHP 仅按最大生命与受击减伤，不含护盾/回复/余命。锁定的角色仍可预览，但不能写入。展开时每次编辑会重算全部角色。</div>' +
    '<table class="perfectCompare"><thead><tr><th>角色</th><th>场景直伤</th><th>EHP</th><th>共鸣数</th><th></th></tr></thead><tbody>' +
    items.join("") + '</tbody></table></div>';
}

function shopPerfectStatHtml(label, value, sub, tipTitle, tipBody) {
  const attrs = tipTitle || tipBody
    ? ' data-tip-title="' + shopAttr(tipTitle || label) + '" data-tip="' + shopAttr(tipBody || "") + '"'
    : "";
  return '<div class="perfectStat"' + attrs + '><small>' + esc(label) + '</small><b>' + value + '</b>' +
    (sub ? '<span>' + esc(sub) + '</span>' : "") + '</div>';
}
function shopPerfectStatsHtml(calc, state) {
  const stats = calc.stats;
  const cards = [];
  cards.push(shopPerfectStatHtml(
    "理论直伤 DPS", shopPerfectFmt(stats.dps, 0),
    "不计近远/终结技/技能/元素",
    "理论直伤 DPS",
    "基于武器底材 × 伤害加成 × 攻速 × 暴击期望。不计近远/终结技等条件词条，也不含元素、反应、技能、召唤物和长按招式。攻击间隔按 1 / max(0.1, 攻速) 计算。"
  ));
  cards.push(shopPerfectStatHtml(
    "条件直伤 DPS", shopPerfectFmt(stats.conditionalDps, 0),
    "近/远 + 终结技理想",
    "条件直伤 DPS",
    "在理论直伤基础上，按近战贴脸/远程远距命中，并把每第 3 击当作终结技的平均收益。仍然不含元素、反应、技能、召唤物和长按招式。"
  ));
  cards.push(shopPerfectStatHtml(
    "场景直伤 DPS", shopPerfectFmt(stats.scenarioDps, 0),
    "含已勾选的冻结/低血/闪避场景",
    "场景直伤 DPS",
    "在条件直伤基础上叠加已勾选场景：目标冻结且冰封处决生效时暴击伤害 ×2；生命低于 50% 时应用角色低血增伤；完美闪避刚触发时应用角色闪避后攻速。仍不含元素、反应、技能、召唤物和长按招式；角色没有对应被动时勾选无效。"
  ));
  cards.push(shopPerfectStatHtml(
    "单发伤害", shopPerfectFmt(stats.damage, 1),
    "未计暴击与条件",
    "单发伤害",
    "武器底材伤害 × 伤害加成 × Apex 狂怒乘区 × 角色本命倍率。"
  ));
  cards.push(shopPerfectStatHtml(
    "攻击速度 / 间隔", shopPerfectFmt(stats.attackSpeed, 2) + " / " + shopPerfectFmt(stats.interval, 3) + " 秒",
    "间隔 = 1 / max(0.1, 攻速)",
    "攻击速度",
    "底材攻速 × 攻速词条 × Apex 迅捷 × 迅捷 2 件套。当前公式没有高攻速封顶；实机若另有上限会以实机为准。"
  ));
  cards.push(shopPerfectStatHtml(
    "暴击率 / 暴击伤害", shopPerfectFmt(stats.critChance, 1) + "% / " + shopPerfectFmt(stats.critDamage, 0) + "%",
    "超过 100% 的暴击率无效",
    "暴击",
    "暴击率含角色被动、装备底材、词条、Apex 与暴虐 2 件套；暴击伤害含暴虐 4 件套与 Apex。"
  ));
  cards.push(shopPerfectStatHtml(
    "生命 / EHP", shopPerfectFmt(stats.life, 0) + " / " + shopPerfectFmt(stats.ehp, 0),
    "EHP = 生命 / (1 + 受击增减伤%)",
    "生命与 EHP",
    "生命含底材、强化、词条、Apex、角色生命倍率和百分比词条；EHP 按当前受击增减伤计算。"
  ));
  cards.push(shopPerfectStatHtml(
    "受击减伤 / 元素倍率", shopPerfectFmt(stats.damageTaken, 0) + "% / " + shopPerfectFmt(stats.elementPct, 0) + "%",
    "减伤下限 -" + shopPerfectFmt(shopPerfectNum(shopPerfectSpire().maxDamageReduction, 40), 0) + "%",
    "受击减伤与元素倍率",
    "受击减伤含装备底材、词条、近战减伤、角色被动和 Apex。元素倍率只放大元素、反应与相关符文效果，不放大普通直伤；元素总 DPS 不能用本页公式替代实机。"
  ));
  cards.push(shopPerfectStatHtml(
    "本命倍率 / 穿透", "×" + shopPerfectFmt(stats.nativeScale, 2) + " / " + shopPerfectFmt(stats.pierce, 0),
    stats.nativeScale > 1.001 ? "本命武器匹配" : "本命武器未匹配",
    "角色本命与穿透",
    "角色本命武器匹配时，全部伤害 ×1.1；穿透来自底材、角色被动和词条，不并入直伤公式。"
  ));
  return '<div class="perfectStats">' + cards.join("") + '</div>';
}
function shopPerfectRuneLevelSummary(calc) {
  const levels = {};
  for (const row of calc.runes) {
    const level = row.level || 1;
    if (!levels[level]) levels[level] = [];
    levels[level].push(row.base.n);
  }
  const keys = Object.keys(levels).map(Number).sort((a, b) => a - b);
  const parts = keys.map(level => "Lv." + level + " ×" + levels[level].length);
  const tips = keys.map(level => "Lv." + level + "：" + levels[level].join("、")).join("\n");
  const actions = calc.runes.filter(row => row.base.type === "action").length;
  const elements = calc.runes.filter(row => row.base.type === "element").length;
  return '<div class="hint" data-tip-title="符文等级汇总" data-tip="' + shopAttr(tips) + '">' +
    "符文等级：" + esc(parts.join(" · ")) + "；动作符文 ×" + actions + "，元素符文 ×" + elements + "</div>";
}

function shopPerfectWingEditorHtml(gi, state) {
  const gear = state.gear[gi] || {};
  const item = shopPerfectItem(gear.base) || {};
  const crests = (item.crests || []).map(shopPerfectCrestName).filter(Boolean);
  const lines = [item.trait, item.legendText].filter(Boolean).join("；");
  const stats = shopBaseStatsText(item);
  const enhanceCap = shopPerfectEnhanceCap(gear);
  const curEnhance = Math.max(0, Math.min(enhanceCap, Math.round(shopPerfectNum(gear.enhance, 0))));
  const ruleText = shopPerfectWingRuleSummary();
  return '<div class="perfectGear" id="perfectGearCard-' + gi + '">' +
    '<div class="perfectGearHead"><div class="perfectGearTitle"><b>尾翼 · 第 5 槽</b><span>' + esc(item.n || gear.base) + '</span></div>' +
    '<div class="perfectGearBadges"><i class="pill">' + esc(shopGradeName(3)) + ' +' + esc(curEnhance) + '</i><i class="pill">0 孔</i><i class="pill">不参与词条 / Apex</i></div></div>' +
    '<div class="hint">尾翼为史诗品质、0 孔，可强化 +0..+' + esc(enhanceCap) + '；强化不产生随机词条，也不计入本页通用增伤或生命。' +
      (ruleText ? '强化收益：' + esc(ruleText) + '。' : '') +
      '自带纹章会计入纹章 / 共鸣计数。尾翼底材与传说特效暂不进入 DPS，仍以游戏内表现与实测为准。</div>' +
    (stats ? '<div class="hint">基础属性：' + esc(stats) + '</div>' : '') +
    '<div class="perfectFormGrid">' +
      '<div class="perfectField"><span>尾翼底材</span><button type="button" class="perfectRunePick" onclick="shopBaseDrawerOpen(\'perfectBase\',' + gi + ')">' +
        esc(item.n || gear.base) + '<span class="hint">' + esc(shopBaseDrawerBadgeText(item)) + ' · 从抽屉选择…</span></button></div>' +
      '<div class="perfectField"><span>强化</span><button type="button" class="perfectRunePick" onclick="shopOptionDrawerOpen(\'perfectEnhance\',' + gi + ')">+' + esc(curEnhance) +
        '<span class="hint">上限 +' + esc(enhanceCap) + ' · 从抽屉选择…</span></button></div>' +
      '<div class="perfectField"><span>阵营套装</span><button type="button" class="perfectRunePick" onclick="shopOptionDrawerOpen(\'perfectSet\',' + gi + ')">' +
        esc(gear.set ? ((shopPerfectSetInfo(gear.set) || {}).n || gear.set) : '无') + '<span class="hint">' + esc(gear.set || '未设置') + ' · 查看套装效果…</span></button></div>' +
    '</div>' +
    (crests.length ? '<div class="hint">自带纹章：' + esc(crests.join("、")) + '</div>' : '') +
    (lines ? '<div class="hint">' + esc(lines) + '</div>' : '') +
    '<div class="shopActions"><button type="button" onclick="shopPerfectRemoveWing()">不纳入尾翼（生成时保留当前尾翼）</button></div>' +
    '</div>';
}

function shopPerfectGearEditorHtml(gi, state, calc, levelByRune, triggerByRune) {
  const gear = state.gear[gi];
  const item = shopPerfectItem(gear.base);
  if (item && item.slot === "wings") return shopPerfectWingEditorHtml(gi, state);
  const slot = item ? item.slot : shopPerfectExpectedSlot(gi, state);
  const owedLines = shopPerfectOwedLines(gear);
  const owedSockets = shopPerfectOwedSockets(gear);
  const badges = [];
  badges.push('<i class="pill">' + esc(shopGradeName(gear.grade)) + " +" + esc(gear.enhance) + '</i>');
  if (gear.apex) badges.push('<i class="pill">' + esc(shopApexText(gear.apex)) + '</i>');
  if (gear.crest10) badges.push('<i class="pill">' + esc(shopCrestName(gear.crest10)) + '</i>');
  let html = '<div class="perfectGear" id="perfectGearCard-' + gi + '">';
  html += '<div class="perfectGearHead"><div class="perfectGearTitle"><b>' + esc(shopSlotName(slot)) + '</b>' +
    '<span>' + esc(item ? item.n : gear.base) + '</span></div><div class="perfectGearBadges">' + badges.join("") + '</div></div>';
  html += '<div class="perfectBaseSearchBar"><button type="button" class="perfectSmallBtn" onclick="shopPerfectSearchBases(' + gi + ')">测算可换底材</button>' +
    '<span class="hint">只按基础属性与当前词条/符文；底材特性未计入（静态传说生命除外），武器只比同类别</span></div>' +
    shopPerfectBaseSearchHtml(gi, state, calc);
  html += '<div class="perfectFormGrid">';
  html += '<div class="perfectField"><span>底材</span><button type="button" class="perfectRunePick" onclick="shopBaseDrawerOpen(\'perfectBase\',' + gi + ')">' +
    esc(item ? item.n : gear.base) + '<span class="hint">' + esc(shopBaseDrawerBadgeText(item || {})) + ' · 从抽屉选择…</span></button></div>';
  html += '<label class="perfectField"><span>外观</span><select onchange="shopPerfectSetLook(' + gi + ',this.value)">' +
    shopPerfectLookOptionsHtml(gi, state) + '</select></label>';
  html += '<label class="perfectField"><span>自定义名称</span><input type="text" maxlength="' +
    shopPerfectNum((shopPerfectSpire() || {}).nameMax, 24) + '" value="' + shopAttr(gear.custom || "") +
    '" onchange="shopPerfectSetCustom(' + gi + ',this.value)"></label>';
  const gradeNames = (shopPerfectSpire().grades || []);
  html += '<label class="perfectField"><span>品质</span><select onchange="shopPerfectSetGrade(' + gi + ',this.value)">' +
    gradeNames.map(entry => '<option value="' + shopAttr(entry.id) + '"' + (Number(gear.grade) === Number(entry.id) ? " selected" : "") + '>' + esc(entry.n) + '</option>').join("") +
    '</select></label>';
  const enhanceMax = shopPerfectEnhanceCap(gear);
  const curEnhance = Number(gear.enhance);
  html += '<div class="perfectField"><span>强化</span><button type="button" class="perfectRunePick" onclick="shopOptionDrawerOpen(\'perfectEnhance\',' + gi + ')">+' + esc(Number.isFinite(curEnhance) ? curEnhance : 0) +
    '<span class="hint">上限 +' + esc(enhanceMax) + ' · 从抽屉选择…</span></button></div>';
  html += '<div class="perfectField"><span>阵营套装</span><button type="button" class="perfectRunePick" onclick="shopOptionDrawerOpen(\'perfectSet\',' + gi + ')">' +
    esc(gear.set ? ((shopPerfectSetInfo(gear.set) || {}).n || gear.set) : '无') + '<span class="hint">' + esc(gear.set || '未设置') + ' · 查看套装效果…</span></button></div>';
  html += '<label class="perfectField"><span>Apex</span><select onchange="shopPerfectSetApex(' + gi + ',this.value)">' +
    shopPerfectApexOptionsHtml(gi, state) + '</select></label>';
  html += '<div class="perfectField"><span>纹章十</span><button type="button" class="perfectRunePick" onclick="shopOptionDrawerOpen(\'perfectCrest10\',' + gi + ')">' +
    esc(gear.crest10 ? shopCrestName(gear.crest10) : '（无）') + '<span class="hint">' + esc(gear.crest10 || '未选择') + ' · 从抽屉选择…</span></button></div>';
  html += '</div>';
  if (item) {
    const stats = shopBaseStatsText(item);
    if (stats) html += '<div class="hint">基础属性：' + esc(stats) + '</div>';
    const hint = [item.trait, (typeof shopWeaponBookText === "function" ? shopWeaponBookText(item) : ""), item.legendText].filter(Boolean).join("；");
    if (hint) html += '<div class="hint">' + esc(hint) + '</div>';
  }
  html += '<div class="perfectField"><span>词条（生效 ' + owedLines + ' / 共 6 条）</span>';
  for (let li = 0; li < 6; li++) {
    const line = (gear.lines && gear.lines[li]) || {id: "", roll: 1.2};
    const activeLine = li < owedLines;
    const isElement = line.id === "sp_element";
    let elementSelect = '<span></span>';
    if (isElement) {
      const names = (typeof shopElementNames === "function" ? shopElementNames() : SHOP_ELEMENTS) || [];
      elementSelect = '<select onchange="shopPerfectSetElement(' + gi + ',' + li + ',this.value)">' +
        names.map((name, index) => '<option value="' + (index + 1) + '"' + (Number(line.element) === index + 1 ? " selected" : "") + '>' +
          esc(name) + '</option>').join("") + '</select>';
    }
    html += '<div class="perfectLineRow' + (activeLine ? "" : " inactive") + '">' +
      '<select onchange="shopPerfectSetLine(' + gi + ',' + li + ',this.value)">' + shopPerfectLineOptionsHtml(gi, li, state) + '</select>' +
      '<input type="number" min="' + shopRollMin() + '" max="' + shopRollMax() + '" step="0.01" value="' +
        esc(line.roll !== undefined ? line.roll : 1.2) + '" onchange="shopPerfectSetRoll(' + gi + ',' + li + ',this.value)" aria-label="roll">' +
      elementSelect +
      '<span class="perfectLineText">' + (activeLine ? "" : "未生效（+" + (shopPerfectSpire().lineLevels || [])[li] + " 解锁） · ") +
        esc(line.id ? shopLineText(line, gear) : "（空词条）") + '</span>' +
      '</div>';
  }
  html += '</div>';
  html += '<div class="perfectRuneHeader"><span>符文</span><span class="hint">当前生效 ' + owedSockets + ' 孔</span></div>';
  html += '<div class="perfectRuneGrid">';
  for (let ri = 0; ri < (gear.runes || []).length; ri++) {
    const rune = gear.runes[ri];
    const base = shopPerfectRuneBase(rune.key);
    const branchLabel = shopPerfectRuneBranchLabel(rune.key);
    const level = levelByRune.get(rune);
    const activeRune = ri < owedSockets;
    const any = String(shopPerfectSpire().anyCrestEffect || "any_crest");
    const grade = Number(rune.grade) || 0;
    const crestMin = shopPerfectNum(shopPerfectSpire().runeCrestMinGrade, 1);
    const legend = shopPerfectNum(shopPerfectSpire().legendRuneGrade, 2);
    const hasCrest = grade >= crestMin;
    const hasEffect = grade >= legend;
    const gradeNames = (shopPerfectSpire().runeGrades || []);
    html += '<div class="perfectRuneBlock' + (activeRune ? "" : " inactive") + '">' +
      '<div class="perfectRuneHead"><span><b>孔 ' + (ri + 1) + '</b>' + (base ? " " + esc(base.n) : "") +
      (activeRune ? "" : " · 未启用") + '</span>' +
      '<span class="pill">' + esc(shopRuneGradeName(rune.grade)) + (level ? " · Lv." + level : "") + '</span></div>' +
      '<label class="perfectField"><span>品质</span><select onchange="shopPerfectSetRune(' + gi + ',' + ri + ',\'grade\',this.value)">' +
        gradeNames.map((name, index) => '<option value="' + index + '"' + (Number(rune.grade) === index ? " selected" : "") + '>' + esc(name) + '</option>').join("") +
        '</select></label>' +
      '<div class="perfectField"><span>基础符文</span><button type="button" class="perfectRunePick" onclick="shopPerfectOpenRunePicker(' + gi + ',' + ri + ')">' +
        esc(base ? base.n : "选择符文") + '<span class="hint">更换…</span></button></div>' +
      '<div class="perfectRuneFields">' +
      (hasCrest
        ? '<div class="perfectField"><span>额外纹章</span><button type="button" class="perfectRunePick perfectRunePickStacked" onclick="shopOptionDrawerOpen(\'perfectRuneCrest\',' + gi + ',' + ri + ')">' +
          '<span class="perfectRunePickValue">' + esc(rune.crest ? shopCrestName(rune.crest) : '（无）') + '</span>' +
          '<span class="hint">' + esc(rune.crest || '未选择') + ' · 从抽屉选择…</span></button></div>'
        : '<div class="hint">该品质没有额外纹章</div>') +
      (hasEffect
        ? '<label class="perfectField"><span>效果</span><select onchange="shopPerfectSetRune(' + gi + ',' + ri + ',\'effect\',this.value)">' +
          shopPerfectEffectOptionsHtml(rune.effect) + '</select></label>'
        : '<div class="hint">该品质没有传说效果</div>') +
      '</div>' +
      (hasEffect && rune.effect === any
        ? '<div class="perfectField"><span>指定纹章</span><button type="button" class="perfectRunePick perfectRunePickStacked" onclick="shopOptionDrawerOpen(\'perfectRuneEffectCrest\',' + gi + ',' + ri + ')">' +
          '<span class="perfectRunePickValue">' + esc(rune.effect_crest ? shopCrestName(rune.effect_crest) : '（无）') + '</span>' +
          '<span class="hint">' + esc(rune.effect_crest || '未选择') + ' · 从抽屉选择…</span></button></div>'
        : "") +
      (base && base.a && base.a.length
        ? '<div class="hint">本体纹章：' + esc(base.a.join("、")) + (base.fits && base.fits !== "all" ? "；限制：" + esc(base.fits) : "") + '</div>'
        : "") +
      (branchLabel ? '<div class="hint">符文分支：' + esc(branchLabel) + '</div>' : "") +
      (() => {
        if (!base) return "";
        const trigger = triggerByRune && triggerByRune.get(rune);
        const parts = [];
        const needs = base.needs || [];
        const provides = base.provides || [];
        const on = base.on || [];
        if (needs.length) {
          parts.push("需要 " + needs.join("、") +
            (activeRune ? (trigger ? "（缺 <span class=\"danger\">" + esc(trigger.missing.join("、")) + "</span>）" : "（已满足）") : "（当前未生效）"));
        }
        if (provides.length) parts.push("提供 " + provides.join("、"));
        if (on.length) parts.push("触发 " + on.join("、"));
        return parts.length ? '<div class="hint">' + parts.join("；") + '</div>' : "";
      })() +
      '</div>';
  }
  html += '</div></div>';
  return html;
}

function shopPerfectActionsHtml(calc) {
  const state = shopPerfectState || {};
  const blockedReason = (typeof shopWriteBlockReason === "function" ? shopWriteBlockReason() : "") || "";
  const characterProblem = shopPerfectCharacterWriteProblem(state);
  const disabled = !shopPerfectSaveLoaded() || blockedReason || calc.errors.length || characterProblem ||
    (typeof shopBusy !== "undefined" && shopBusy);
  let note = "";
  if (calc.errors.length) note = "还有 " + calc.errors.length + " 个规则错误，修复后才能写入。";
  else if (characterProblem) note = "无法写入角色：" + characterProblem + "。";
  else if (blockedReason) note = "无法写入：" + blockedReason + "。";
  else if (!shopPerfectSaveLoaded()) note = "存档尚未读取完成。";
  else if (state.writeCharacter) {
    note = "旧装备与旧符文保留；将新增" + shopPerfectWriteComposition(state) + "，并把当前角色切换为 " +
      ((shopPerfectCharacter(state.character) || {}).n || state.character) + "。";
  } else {
    note = "旧装备与旧符文保留；将新增" + shopPerfectWriteComposition(state) + "并替换当前四件主装备。角色不写入。";
  }
  const label = state.writeCharacter ? "生成到存档（装备+符文+角色）" : "生成到存档（装备+符文）";
  return '<div class="shopActions">' +
    '<button type="button" onclick="shopPerfectResetPreset()">恢复预设模板</button>' +
    '<button type="button" onclick="shopPerfectCopyText()">复制文字方案</button>' +
    '<button type="button" class="primary"' + (disabled ? " disabled" : "") + ' onclick="shopPerfectCommit()">' + esc(label) + '</button>' +
    '</div><div class="hint">' + esc(note) + '</div>';
}

function shopPerfectCurrentView(state) {
  const catalog = shopPerfectCatalog();
  const save = shopSave || {};
  const key = [
    (catalog && catalog.version) || "",
    save.sha256 || "", save.mtimeNs || "", save.size || "",
    shopPerfectCurrentCharacter(),
    state.scenarioFreeze ? 1 : 0, state.scenarioLowLife ? 1 : 0, state.scenarioEvade ? 1 : 0,
  ].join("|");
  if (shopPerfectCurrentViewCache && shopPerfectCurrentViewCache.key === key) return shopPerfectCurrentViewCache;
  const currentState = shopPerfectCurrentLoadoutState(state);
  const currentCalc = currentState ? shopPerfectCalc(currentState) : null;
  shopPerfectCurrentViewCache = {key, state: currentState, calc: currentCalc};
  return shopPerfectCurrentViewCache;
}

function shopPerfectView() {
  const catalog = shopPerfectCatalog();
  if (!shopCatalog || !catalog) return null;
  if (!catalog.characters || !catalog.spire || !catalog.spire.lineDamage ||
      !catalog.spire.qualityScale || !catalog.spire.weaponClasses) return null;
  const state = shopPerfectEnsureState();
  if (!state) return null;
  shopPerfectSanitize(state);
  const effective = shopPerfectEffectiveState(state);
  const calc = shopPerfectCalc(effective);
  const preset = shopPerfectPresetById(state.presetId);
  if (!preset) return null;
  const current = shopPerfectCurrentView(state);
  const saveLoaded = shopPerfectSaveLoaded();
  const currentCharacter = shopPerfectCharacter(shopPerfectCurrentCharacter());
  const selectedCharacter = calc.character;
  const levelByRune = new Map();
  for (const row of calc.runes || []) levelByRune.set(row.rune, row.level);
  const triggerByRune = new Map();
  for (const entry of calc.triggerAudit || []) triggerByRune.set(entry.rune, entry);
  const writeBlocked = typeof shopWriteBlocked === "function" ? shopWriteBlocked() : false;
  const stateText = typeof shopStateText === "function" ? shopStateText() : (saveLoaded ? "存档已读取" : "读取存档…");
  const saveWarning = !saveLoaded
    ? '<div class="hint">存档尚未读取完成；可以先浏览预设，读取后再写入。</div>'
    : (shopSave.error ? '<div class="hint danger">存档读取失败：' + esc(shopSave.error) + '</div>' : "");
  const selectedName = selectedCharacter ? selectedCharacter.n : state.character;
  const currentName = currentCharacter ? currentCharacter.n : shopPerfectCurrentCharacter();
  const characterWriteProblem = shopPerfectCharacterWriteProblem(state);
  const roleWriteNote = state.writeCharacter
    ? (characterWriteProblem
      ? '<div class="hint danger">角色写入会被阻止：' + esc(characterWriteProblem) + '</div>'
      : '<div class="hint">写入时会同时把角色切换为「' + esc(selectedName) + '」。</div>')
    : '<div class="hint">角色默认只用于预览；如要一起切换，请勾选「同时写入角色」（必须已解锁）。</div>';
  const presetRows = shopPerfectPresetList().map(item => {
    const on = item.id === preset.id;
    return '<button type="button" class="perfectPreset' + (on ? " on" : "") + '"' + (on ? ' aria-pressed="true"' : ' aria-pressed="false"') +
      ' onclick="shopPerfectSelectPreset(\'' + shopAttr(item.id) + '\')"><b>' + esc(item.name) + '</b>' +
      '<small>' + esc(item.tag) + '</small>' +
      '<small>推荐：' + esc((item.recommended || []).map(rec => (shopPerfectCharacter(rec.id) || {}).n).filter(Boolean).join("、")) + '</small></button>';
  }).join("");
  const ruleVersion = shopPerfectRuleVersion();
  const modeNote = state.mode === "tool"
    ? '<div class="hint">工具模式（测试/复现）：放宽词条槽位/武器限制、武器元素唯一限制与 Apex 适用限制；普通词条在规则模式下也允许重复。强化上限、纹章十 +10/Apex、阵营套装与符文孔数仍按 ' + esc(ruleVersion) + ' 规则检查；写入后能否被游戏接受需实机确认。</div>'
    : '<div class="hint">规则模式：按高塔 ' + esc(ruleVersion) + ' 规则校验。普通词条可以重复；只有带唯一标记的武器元素词条每件限一条；普通装备强化上限按品质为 +10/+10/+15/+20/+30，传说装备与神器上限 +999（+10 以上仍按 ' + esc(ruleVersion) + ' 成长公式计算）；尾翼为史诗档 +20；Apex 需至少 +10；纹章十需至少 +10 且先有 Apex（+10 以上可保留）；阵营套装可用于头盔/护甲/靴子/尾翼；符文孔不随强化变化，普通装备 3 孔、神器武器 5 孔；尾翼强化不产生随机词条。第 5 槽尾翼可选加入预览（史诗品质、0 孔，可强化 +0..+20）；不加入时生成仍保留当前尾翼，但不计入本页计数。</div>';
  return {
    catalog, state, effective, calc, preset, currentState: current.state, currentCalc: current.calc,
    saveLoaded, currentCharacter, selectedCharacter, levelByRune, triggerByRune,
    writeBlocked, stateText, saveWarning, selectedName, currentCharacterName: currentName,
    currentName, characterWriteProblem, roleWriteNote, presetRows, modeNote,
  };
}

function shopPerfectScenarioToolbarHtml(state) {
  return '<div class="perfectToolbar">' +
    '<label><input type="checkbox"' + (state.scenarioFreeze ? " checked" : "") +
      ' onchange="shopPerfectSetScenario(\'scenarioFreeze\',this.checked)">目标已冻结</label>' +
    '<label><input type="checkbox"' + (state.scenarioLowLife ? " checked" : "") +
      ' onchange="shopPerfectSetScenario(\'scenarioLowLife\',this.checked)">生命低于 50%</label>' +
    '<label><input type="checkbox"' + (state.scenarioEvade ? " checked" : "") +
      ' onchange="shopPerfectSetScenario(\'scenarioEvade\',this.checked)">完美闪避刚触发</label>' +
    '</div><div class="hint">场景开关只影响“场景直伤”卡片，不改变装备/符文或写入内容；角色缺少对应被动时会提示勾选无效。</div>';
}

function shopPerfectHeaderContent(view) {
  const state = view.state;
  const preset = view.preset;
  const runeStats = shopPerfectRuneCatalogStats();
  return '<h2>完美配装 · 模板搭配 <span class="pill">' + esc(preset.name) + '</span> <span class="pill">' + esc(preset.tag) + '</span></h2>' +
    '<div class="hint">' + esc(preset.desc) + '</div>' +
    '<div class="hint">下方 ' + shopPerfectPresetList().length + ' 个预设作为默认模板：选一个模板，改底材/品质/强化/套装/词条/符文后即可写入，主要用于方便搭配装备；计算与对比只作参考。各模板的编辑会自动保存为本机草稿；若想回到原模板，点「恢复预设模板」。第 5 槽尾翼可选加入预览，默认带入当前已装备的尾翼（保留其强化等级，可在编辑区调整 0..20）；尾翼自带 2 个纹章会参与计数。' +
      (shopPerfectRecommendedLinesDiffer(state) ? ' 当前词条/roll 与本流派最新推荐不同，可在编辑区点「使用最新推荐词条」只替换装备词条。' : '') + '</div>' +
    '<div class="hint" id="perfectMultiplierNote">注意：' + shopPerfectPresetList().length + ' 个预设中「终焉之刻」和「魂仓镰刀」使用倍率符文（终焉：14 枚虚蚀/侵蚀分支；魂仓：4 魂仓 + 4 血税 + 死神 + 收割冠 + 加倍收割，共 11 枚倍率符文 + 3 枚学派符文）；其余 8 个仍是旧的非倍率组合。符文选择器可选完整 ' + esc(runeStats.total) + ' 条（含 ' + esc(runeStats.multiplier) + ' 条倍率符文、' + esc(runeStats.multiplierEffects) + ' 种不同效果，各有触发条件），但上方 DPS / 场景计算没有把倍率符文效果纳入；两个专属流派的倍率伤害只看下方专用估算，需在游戏内实测。</div>' +
    '<div class="perfectPresetRow">' + view.presetRows + '</div>' +
    '<div class="perfectToolbar">' +
      '<label><input type="checkbox"' + (state.mode === "rules" ? " checked" : "") + ' onchange="shopPerfectSetMode(this.checked?\'rules\':\'tool\')">规则模式</label>' +
      '<label><input type="checkbox"' + (state.allowVariants ? " checked" : "") + ' onchange="shopPerfectSetAllow(\'allowVariants\',this.checked)">允许材质变体底材</label>' +
      '<label><input type="checkbox"' + (state.allowLegends ? " checked" : "") + ' onchange="shopPerfectSetAllow(\'allowLegends\',this.checked)">允许传说底材</label>' +
      '<label>预览角色 <select onchange="shopPerfectSetCharacter(this.value)">' + shopPerfectCharacterOptionsHtml(state) + '</select></label>' +
      '<label><input type="checkbox"' + (state.writeCharacter ? " checked" : "") + ' onchange="shopPerfectSetWriteCharacter(this.checked)">同时写入角色（需已解锁）</label>' +
    '</div>' + view.modeNote +
    view.roleWriteNote +
    '<div class="hint">当前存档角色：<b>' + esc(view.currentName) + '</b>；预览角色：<b>' + esc(view.selectedName) + '</b>。</div>' +
    view.saveWarning +
    '<div class="hint">' + esc(view.stateText) + '</div>';
}

function shopPerfectRoleContent(view) {
  const state = view.state;
  const selectedCharacter = view.selectedCharacter;
  return '<h2>角色建议 <span class="hint">按当前流派的核心机制推荐；可先预览，勾选「同时写入角色」后可随装备一起切换</span></h2>' +
    '<div class="perfectRecs">' + shopPerfectRecommendedHtml(state, view.preset, view.calc) + '</div>' +
    shopPerfectCharacterFitHtml(state, view.calc) +
    (selectedCharacter ? '<div class="hint">当前预览：' + esc(selectedCharacter.n) + '；' +
      esc(selectedCharacter.passiveText || "无被动") + '；' + esc(selectedCharacter.crestText || "无自带纹章") +
      (selectedCharacter.nativeText ? '；' + esc(selectedCharacter.nativeText) : "") + '</div>' : "");
}

const SHOP_PERFECT_DIRECT_ACTION_RELEASE = {
  weapon: "finisher",
  head: "kill",
  body: "hurt",
  boots: "dash",
};

function shopPerfectTrainingDummyActionCounts(state) {
  const release = SHOP_PERFECT_DIRECT_ACTION_RELEASE;
  let active = 0;
  let inactive = 0;
  for (let gi = 0; gi < ((state && state.gear) || []).length; gi++) {
    const gear = state.gear[gi];
    const slot = shopPerfectExpectedSlot(gi, state);
    const event = release[slot] || "";
    for (const rune of (gear && gear.runes) || []) {
      const base = shopPerfectRuneBase(rune.key);
      if (!base || base.type !== "action") continue;
      if (event === "finisher") active++;
      else inactive++;
    }
  }
  return {active, inactive};
}

function shopPerfectTrainingDummyAttackTimeline(state, calc) {
  const weapon = shopPerfectWeaponItem(state) || {};
  const kind = weapon.kind || "";
  const weaponClass = ((shopPerfectSpire().weaponClasses || {})[kind]) || "";
  const ranged = weaponClass === "ranged";
  const baseSpeed = Math.max(0.1, shopPerfectNum(weapon.baseStats && weapon.baseStats.attack_speed, 1));
  const attackSpeed = Math.max(0.1, shopPerfectNum(calc && calc.stats && calc.stats.attackSpeed, 1));
  const rate = Math.min(5, Math.max(0.1, attackSpeed / baseSpeed));
  const motion = Math.min(rate, 2.5);
  const wait = 1 / (baseSpeed * motion);
  const spacing = 1 / (baseSpeed * rate);
  const hasteHits = rate >= 2 ? Math.min(5, Math.max(2, Math.floor(rate + 1e-4))) : 1;
  const baseInterval = 1 / baseSpeed;
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const profile = step => {
    let duration;
    let hitsAt;
    let releaseAt;
    if (kind === "staff") {
      duration = step === 2
        ? clamp(baseInterval * 0.8, 0.2, 0.3) / motion
        : clamp(baseInterval * 0.5, 0.12, 0.22) / motion;
      hitsAt = step === 1 ? [0, 0] : [0];
      releaseAt = 0;
    } else if (kind === "wrench") {
      duration = step === 2
        ? clamp(baseInterval * 1.0, 0.5, 0.6) / motion
        : clamp(baseInterval * 0.62, 0.28, 0.44) / motion;
      hitsAt = [step === 0 ? 0.40 : step === 1 ? 0.42 : 0.46];
      releaseAt = 0.46;
    } else if (kind === "basketball") {
      const light = clamp(baseInterval * 0.45, 0.2, 0.3) / motion;
      duration = step === 2 ? light * 1.15 : light;
      hitsAt = [0.36];
      releaseAt = 0.36;
    } else if (kind === "cannon") {
      duration = step === 2
        ? clamp(baseInterval * 1.1, 0.42, 0.52) / motion
        : clamp(baseInterval * 0.55, 0.2, 0.34) / motion;
      hitsAt = [step === 2 ? 0.22 : 0.14];
      releaseAt = 0.22;
    } else if (kind === "scythe") {
      duration = step === 2
        ? clamp(baseInterval * 1.0, 0.58, 0.7) / motion
        : clamp(baseInterval * (step === 0 ? 0.84 : 0.8), 0.36, 0.8) / motion;
      hitsAt = step === 2 ? [0.38, 0.72] : [step === 0 ? 0.42 : 0.40];
      releaseAt = 0.72;
    } else if (kind === "shieldaxe") {
      duration = step === 2
        ? clamp(baseInterval * 0.8, 0.4, 0.5) / motion
        : clamp(baseInterval * 0.6, 0.26, 0.42) / motion;
      hitsAt = [step === 2 ? 0.46 : step === 0 ? 0.32 : 0.36];
      releaseAt = 0.46;
    } else {
      duration = wait;
      hitsAt = [0];
      releaseAt = 0;
    }
    return {duration, hitsAt, releaseAt};
  };
  const hitTimes = [];
  const finisherTimes = [];
  const mainSwingTimes = [];
  let time = 0;
  let step = 0;
  let swings = 0;
  while (time < 60 - 1e-9 && swings < 100000) {
    swings++;
    mainSwingTimes.push(time);
    const current = profile(step);
    for (const offset of current.hitsAt) {
      const hitAt = time + offset * current.duration;
      if (hitAt <= 60 + 1e-9) hitTimes.push(hitAt);
    }
    if (step === 2) {
      const releaseAt = time + current.releaseAt * current.duration;
      if (releaseAt <= 60 + 1e-9) finisherTimes.push(releaseAt);
    }
    if (hasteHits >= 2) {
      if (ranged) {
        for (let k = 1; k < hasteHits; k++) {
          const hitAt = time + spacing * k;
          if (hitAt <= 60 + 1e-9) hitTimes.push(hitAt);
        }
      } else {
        const firstHit = current.hitsAt.length ? Math.min(...current.hitsAt) * current.duration : 0;
        for (let k = 1; k < hasteHits; k++) {
          const hitAt = time + firstHit + spacing * k;
          if (hitAt <= 60 + 1e-9) hitTimes.push(hitAt);
        }
      }
    }
    let gap = Math.max(wait, current.duration);
    if (ranged && hasteHits >= 2) gap = Math.max(gap, hasteHits * spacing);
    time += gap;
    step = (step + 1) % 3;
  }
  hitTimes.sort((a, b) => a - b);
  finisherTimes.sort((a, b) => a - b);
  return {
    hitTimes, finisherTimes, mainSwingTimes, swings, attackSpeed, baseSpeed, rate, motion, wait, spacing,
    hasteHits, weaponClass: ranged ? "ranged" : "melee", kind,
    supported: ["staff", "wrench", "basketball", "cannon", "scythe", "shieldaxe"].includes(kind),
  };
}

function shopPerfectTrainingDummyActionTriggerRows(state, calc) {
  const spire = shopPerfectSpire();
  const release = SHOP_PERFECT_DIRECT_ACTION_RELEASE;
  const baseCooldown = shopPerfectNum((spire.actionBaseCooldown || {}).weapon, 0.35);
  const attackTimeline = shopPerfectTrainingDummyAttackTimeline(state, calc);
  const finisherTimes = attackTimeline.finisherTimes;
  const rows = [];
  const levels = new Map();
  for (const levelRow of shopPerfectRuneLevels(state)) levels.set(levelRow.rune, levelRow.level);
  for (let gi = 0; gi < ((state && state.gear) || []).length; gi++) {
    const gear = state.gear[gi];
    const slot = shopPerfectExpectedSlot(gi, state);
    if (release[slot] !== "finisher") continue;
    for (const rune of (gear && gear.runes) || []) {
      const base = shopPerfectRuneBase(rune.key);
      if (!base || base.type !== "action") continue;
      let last = -Infinity;
      let triggers = 0;
      const times = [];
      for (const t of finisherTimes) {
        if (t - last >= baseCooldown - 0.0001) {
          triggers++;
          last = t;
          times.push(t);
        }
      }
      rows.push({
        gi, slot, key: rune.key, name: base.n || rune.key, triggers,
        cooldown: baseCooldown, times, level: levels.get(rune) || 1,
      });
    }
  }
  return rows;
}

const SHOP_PERFECT_ACTION_DAMAGE_HANDLERS = {
  sword_wave: {
    label: "sword_wave",
    note: "120% 武器伤害，单目标，动作暴击期望",
    damage: stats => 1.2 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1),
  },
  shield: {
    label: "shield",
    note: "护盾不造成伤害",
    damage: () => 0,
  },
  nova: {
    label: "nova",
    note: "80% 武器伤害，动作暴击期望，单目标",
    damage: stats => 0.8 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1),
  },
  ice_spikes: {
    label: "ice_spikes",
    note: "按符文等级当前 96/128/160% 武器伤害，动作暴击期望，单目标",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return percent / 100 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  fireball: {
    label: "fireball",
    note: "按符文等级 1/2/3 颗追踪弹，每颗 60% 武器伤害，动作暴击期望；未计火焰附加",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const count = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return count * 0.6 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  meteor: {
    label: "meteor",
    note: "武器伤害 + 80/140/220，延迟 1 秒，动作暴击期望；未计火焰附加",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const extra = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return (shopPerfectNum(stats.damage, 0) + extra) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  comet: {
    label: "comet",
    note: "按符文等级当前 400/560/720% 武器伤害，延迟 1.1 秒，动作暴击期望；未计冰霜附加",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return percent / 100 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  weak_orb: {
    label: "weak_orb",
    note: "60% 武器伤害追踪弹，动作暴击期望；未计虚弱",
    damage: stats => 0.6 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1),
  },
  hex_bolt: {
    label: "hex_bolt",
    note: "60% 武器伤害追踪弹，动作暴击期望；未计诅咒层数",
    damage: stats => 0.6 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1),
  },
  slow_bolt: {
    label: "slow_bolt",
    note: "80% 武器伤害追踪弹，动作暴击期望；未计减速",
    damage: stats => 0.8 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1),
  },
  reaction_primer: {
    label: "reaction_primer",
    note: "按符文等级 100/140/180% 武器伤害追踪弹，动作暴击期望；未计元素附加",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return percent / 100 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  bomb_chain: {
    label: "bomb_chain",
    note: "按符文等级 100/150/200% 武器伤害，1 秒引信；小炸弹 0.8 秒后造成 40%，最多 4 颗初爆/6 颗小炸弹；不暴击",
    simulate: (row, calc) => ({damage: shopPerfectTrainingDummyBombChainDamage(row, calc)}),
  },
  prism_lance: {
    label: "prism_lance",
    note: "按符文等级 150/200/260% 武器伤害，动作暴击期望；未计满热度 1.5 倍",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return percent / 100 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  repulsor: {
    label: "repulsor",
    note: "按符文等级 160/224/288% 武器伤害，动作暴击期望；单目标一次，未计撞墙二次",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return percent / 100 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  rush_burst: {
    label: "rush_burst",
    note: "按符文等级 200/300/400% 武器伤害，动作暴击期望；按基础倍率 1",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return percent / 100 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  earthfall: {
    label: "earthfall",
    note: "按符文等级 300/440/600% 武器伤害，延迟 0.45 秒，动作暴击期望；未计倒地",
    delay: () => 0.45,
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return percent / 100 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  last_ditch: {
    label: "last_ditch",
    note: "按符文等级 100/150/200% 武器伤害，满血时按基础值，动作暴击期望",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return percent / 100 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  red_eruption: {
    label: "red_eruption",
    note: "按符文等级 80/120/160% 武器伤害，0 怒意按基础值，动作暴击期望；未计火焰附加",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return percent / 100 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  wave_rain: {
    label: "wave_rain",
    note: "按符文等级 4/6/8 道剑气，每道 55% 武器伤害，动作暴击期望",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const count = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return count * 0.55 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  summon: {
    label: "summon",
    note: "按符文等级 1/2/3 只灵体，每只 40% 武器伤害，动作暴击期望；未计存活时间/元素",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const count = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return count * 0.4 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  coin_shot: {
    label: "coin_shot",
    note: "按符文等级 1/2/3 枚金币弹，每枚 90% 武器伤害，动作暴击期望；未计金币加成",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const count = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return count * 0.9 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  time_bomb: {
    label: "time_bomb",
    note: "按符文等级 120/180/240% 武器伤害，3 秒引信，最多 3 颗，动作暴击期望；未计减速加伤",
    simulate: (row, calc) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      const perHit = percent / 100 * shopPerfectNum(calc.stats.damage, 0) * shopPerfectNum(calc.stats.critFactor, 1);
      return {damage: shopPerfectTrainingDummyDelayedCapDamage(row, calc, 3, 3, perHit)};
    },
  },
  gravity_field: {
    label: "gravity_field",
    note: "按符文等级 160/224/288% 武器伤害，延迟 1.2/1.4/1.6 秒，最多 4 个场，动作暴击期望",
    simulate: (row, calc) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const level = Math.max(1, Math.min(3, shopPerfectNum(row.level, 1)));
      const percent = shopPerfectNum(values[level - 1], 0);
      const perHit = percent / 100 * shopPerfectNum(calc.stats.damage, 0) * shopPerfectNum(calc.stats.critFactor, 1);
      const delay = [1.2, 1.4, 1.6][level - 1];
      return {damage: shopPerfectTrainingDummyDelayedCapDamage(row, calc, delay, 4, perHit)};
    },
  },
  black_hole: {
    label: "black_hole",
    note: "按符文等级 1/1.5/2 秒后坍缩，伤害系数 HOLE_IMPLODE 1.5/2.0/2.6，最多 6 个，动作暴击期望",
    simulate: (row, calc) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const level = Math.max(1, Math.min(3, shopPerfectNum(row.level, 1)));
      const delay = shopPerfectNum(values[level - 1], 1);
      const coefficient = [1.5, 2.0, 2.6][level - 1];
      const perHit = coefficient * shopPerfectNum(calc.stats.damage, 0) * shopPerfectNum(calc.stats.critFactor, 1);
      return {damage: shopPerfectTrainingDummyDelayedCapDamage(row, calc, delay, 6, perHit)};
    },
  },
  steam_vent: {
    label: "steam_vent",
    note: "每次 4 个脉冲，每脉冲 0.6/0.8/1.0 武器伤害（Balance），动作暴击期望；最多 4 个，未计水/火脉冲元素",
    simulate: (row, calc) => {
      const level = Math.max(1, Math.min(3, shopPerfectNum(row.level, 1)));
      const perPulse = [0.6, 0.8, 1.0][level - 1] * shopPerfectNum(calc.stats.damage, 0) *
        shopPerfectNum(calc.stats.critFactor, 1);
      return {damage: shopPerfectTrainingDummyCappedPulses(row, {cap: 4, duration: 4, offsets: [0, 1, 2, 3], perPulse})};
    },
  },
  heavy_aftershock: {
    label: "heavy_aftershock",
    note: "每次 6 个 0.5 秒脉冲，每脉冲 0.4/0.6/0.8 武器伤害，动作暴击期望；最多 4 个",
    simulate: (row, calc) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      const perPulse = percent / 100 * shopPerfectNum(calc.stats.damage, 0) * shopPerfectNum(calc.stats.critFactor, 1);
      return {damage: shopPerfectTrainingDummyCappedPulses(row, {cap: 4, duration: 3, offsets: [0, 0.5, 1, 1.5, 2, 2.5], perPulse})};
    },
  },
  trap_drop: {
    label: "trap_drop",
    note: "按符文等级 100/140/180% 武器伤害，假设目标在陷阱范围内立即触发，动作暴击期望；未计陷阱上限/12 秒存活",
    damage: (stats, row) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
      return percent / 100 * shopPerfectNum(stats.damage, 0) * shopPerfectNum(stats.critFactor, 1);
    },
  },
  windchaser: {
    label: "windchaser",
    note: "每道 70% 武器伤害，波数按攻速比与 Balance wave_per_speed 12 计算，动作暴击期望；未计临时攻速",
    simulate: (row, calc, state) => {
      const weapon = shopPerfectWeaponItem(state);
      const baseSpeed = Math.max(0.1, shopPerfectNum(weapon && weapon.baseStats && weapon.baseStats.attack_speed, 1));
      const motion = Math.min(2.5, Math.max(1, shopPerfectNum(calc.stats.attackSpeed, 1) / baseSpeed));
      const extra = Math.min(3, Math.max(0, Math.floor(((motion - 1) * 100) / 12)));
      const waves = 1 + extra;
      const perWave = 0.7 * shopPerfectNum(calc.stats.damage, 0) * shopPerfectNum(calc.stats.critFactor, 1);
      return {damage: waves * perWave * row.triggers, waves};
    },
  },
  poison_cloud: {
    label: "poison_cloud",
    note: "每 0.45 秒场地直伤 3.0×nativeScale×动作暴击；按 3/4/5 秒持续，未计场地元素与目标几何",
    simulate: (row, calc) => ({damage: shopPerfectTrainingDummyZoneDirectDamage(row, calc)}),
  },
  fire_path: {
    label: "fire_path",
    note: "每 0.45 秒场地直伤 3.0×nativeScale×动作暴击；按 2/3/4 秒持续，未计场地元素与目标几何",
    simulate: (row, calc) => ({damage: shopPerfectTrainingDummyZoneDirectDamage(row, calc)}),
  },
  deploy_turret: {
    label: "deploy_turret",
    note: "炮台最多 2 座，0.6 秒开火，40% 武器伤害；未计机关联动/纹章",
    summon: (row, calc) => {
      const base = shopPerfectRuneBase(row.key);
      const values = (base && base.values) || [];
      const life = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 5);
      const fireGap = 0.6;
      const shotDamage = 0.4 * shopPerfectNum(calc && calc.stats && calc.stats.damage, 0);
      const active = [];
      let shots = 0;
      for (const t of row.times || []) {
        for (let i = active.length - 1; i >= 0; i--) {
          if (active[i] <= t + 1e-9) active.splice(i, 1);
        }
        if (active.length >= 2) continue;
        const until = Math.min(60, t + life);
        active.push(until);
        for (let shot = t + fireGap; shot < until - 1e-9; shot += fireGap) shots++;
      }
      return {damage: shots * shotDamage, shots};
    },
  },
};

function shopPerfectTrainingDummyZoneDirectDamage(row, calc) {
  const base = shopPerfectRuneBase(row.key);
  const values = (base && base.values) || [];
  const duration = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
  const tickInterval = 0.45;
  let ticks = 0;
  for (const trigger of row.times || []) {
    for (let offset = tickInterval; offset <= duration + 1e-9; offset += tickInterval) {
      if (trigger + offset <= 60 + 1e-9) ticks++;
    }
  }
  return ticks * 3.0 * shopPerfectNum(calc.stats.nativeScale, 1) * shopPerfectNum(calc.stats.critFactor, 1);
}

function shopPerfectTrainingDummyCappedPulses(row, opts) {
  const activeEnds = [];
  let total = 0;
  for (const t of row.times || []) {
    for (let i = activeEnds.length - 1; i >= 0; i--) {
      if (activeEnds[i] <= t + 1e-9) activeEnds.splice(i, 1);
    }
    if (activeEnds.length >= opts.cap) continue;
    activeEnds.push(t + opts.duration);
    for (const offset of opts.offsets) {
      if (t + offset <= 60 + 1e-9) total += opts.perPulse;
    }
  }
  return total;
}

function shopPerfectTrainingDummyDelayedCapDamage(row, calc, delay, cap, perHit) {
  const active = [];
  let total = 0;
  for (const t of row.times || []) {
    for (let i = active.length - 1; i >= 0; i--) {
      if (active[i] <= t + 1e-9) active.splice(i, 1);
    }
    if (active.length >= cap) continue;
    const hitAt = t + delay;
    active.push(hitAt);
    if (hitAt <= 60 + 1e-9) total += perHit;
  }
  return total;
}

function shopPerfectTrainingDummySimulation(state, calc) {
  const rows = shopPerfectTrainingDummyActionTriggerRows(state, calc);
  const supported = [];
  const unsupported = [];
  let actionDamage = 0;
  for (const row of rows) {
    const handler = SHOP_PERFECT_ACTION_DAMAGE_HANDLERS[row.key];
    if (!handler) {
      unsupported.push(row);
      continue;
    }
    let damage;
    if (handler.simulate) {
      damage = handler.simulate(row, calc, state).damage;
    } else if (handler.summon) {
      damage = handler.summon(row, calc).damage;
    } else {
      const triggerCount = handler.delay && row.times
        ? row.times.filter(time => time + handler.delay(row) <= 60 + 1e-9).length
        : row.triggers;
      damage = handler.damage(calc.stats, row) * triggerCount;
    }
    actionDamage += damage;
    supported.push(Object.assign({}, row, {damage, note: handler.note}));
  }
  const directDps = shopPerfectNum(calc.stats.conditionalDps, 0);
  const actionDps = actionDamage / 60;
  return {
    rows, supported, unsupported, actionDamage, actionDps, directDps,
    totalDps: directDps + actionDps,
    coveredActionCount: supported.length,
    unsupportedActionCount: unsupported.length,
  };
}

function shopPerfectTrainingDummyEmberTrail(hitTimes) {
  const settings = (shopPerfectSpire().baseTraits || {}).ember_trail || {};
  const life = Math.max(0.1, shopPerfectNum(settings.time, 2));
  const tickInterval = 0.45;
  const windows = [];
  let active = null;
  for (const hitTime of hitTimes || []) {
    if (!active || hitTime > active.end + 1e-9) {
      active = {start: hitTime, end: hitTime + life};
      windows.push(active);
    } else if (hitTime + life > active.end) {
      active.end = hitTime + life;
    }
  }
  const ticks = [];
  for (const window of windows) {
    for (let tick = window.start + tickInterval; tick <= window.end - 1e-9; tick += tickInterval) {
      if (tick <= 60 + 1e-9) ticks.push(tick);
    }
  }
  ticks.sort((a, b) => a - b);
  return {windows, ticks};
}

function shopPerfectTrainingDummyElementSimulation(state, calc) {
  const flameCrest = shopPerfectNum(calc.crestCounts && calc.crestCounts.flame, 0);
  const venomCrest = shopPerfectNum(calc.crestCounts && calc.crestCounts.venom, 0);
  const frostCrest = shopPerfectNum(calc.crestCounts && calc.crestCounts.frost, 0);
  const reactionCrest = shopPerfectNum(calc.crestCounts && calc.crestCounts.reaction, 0);
  const reactionBranch = calc.branches && calc.branches.reaction && calc.branches.reaction.tag;
  const reactionScale = 1 +
    (reactionCrest >= 2 ? 0.2 : 0) +
    (reactionCrest >= 4 && reactionBranch === "volatile" ? 0.3 : 0);
  const allRows = shopPerfectRuneLevels(state);
  const reacting = ["fire", "poison", "frost", "thunder", "water", "bleed"];
  const caps = {fire: 0, poison: 0, bleed: 0, water: 0, frost: 0, thunder: 0};
  const makeSource = (key, level, count) => {
    const base = shopPerfectRuneBase(key) || {};
    const values = base.values || [];
    const index = Math.max(0, Math.min(values.length - 1, Math.round(shopPerfectNum(level, 1)) - 1));
    const value = shopPerfectNum(values[index], 0);
    const cap = key === "poison" && venomCrest >= 2 ? value + 10 : value;
    return {key, value, cap, count};
  };
  const sources = [];
  let dualInfo = null;
  let flameInfo = null;
  let weaponFireLevel = 1;
  for (const row of allRows) {
    if (!row.base || !row.rune) continue;
    const gi = ((state && state.gear) || []).indexOf(row.gear);
    const slot = gi >= 0 ? shopPerfectExpectedSlot(gi, state) : "";
    if (row.rune.key === "dual_phase" && !dualInfo) {
      const level = Math.max(1, Math.min(3, Math.round(shopPerfectNum(row.level, 1))));
      dualInfo = {gate: [0.6, 0.5, 0.4][level - 1]};
    }
    if (row.rune.key === "flame_sear" && !flameInfo) {
      const level = Math.max(1, Math.min(3, Math.round(shopPerfectNum(row.level, 1))));
      const base = shopPerfectRuneBase("flame_sear") || {};
      const values = base.values || [];
      flameInfo = {count: Math.max(1, shopPerfectNum(values[level - 1], 1))};
    }
    if (row.base.type !== "element" || slot !== "weapon" || !reacting.includes(row.rune.key)) continue;
    const key = row.rune.key;
    const level = shopPerfectNum(row.level, 1);
    const source = makeSource(key, level, key === "poison" ? 2 : 1);
    sources.push(source);
    caps[key] = Math.max(caps[key], key === "poison" ? source.cap : source.value);
    if (key === "fire") weaponFireLevel = Math.max(weaponFireLevel, level);
  }
  const wornReacting = [];
  const bySlot = {weapon: [], head: [], body: [], boots: []};
  for (const row of allRows) {
    if (!row.base || !row.rune || row.base.type !== "element" || !reacting.includes(row.rune.key)) continue;
    const gi = ((state && state.gear) || []).indexOf(row.gear);
    const slot = gi >= 0 ? shopPerfectExpectedSlot(gi, state) : "";
    if (bySlot[slot] && !bySlot[slot].includes(row.rune.key)) bySlot[slot].push(row.rune.key);
  }
  for (const slot of ["weapon", "head", "body", "boots"]) {
    for (const key of bySlot[slot] || []) if (!wornReacting.includes(key)) wornReacting.push(key);
  }
  const pair = wornReacting.slice(0, 2);
  for (const fill of ["fire", "frost"]) if (pair.length < 2 && !pair.includes(fill)) pair.push(fill);
  const hasEmberTrail = ((state && state.gear) || []).some(gear => String(gear.base || "").startsWith("brand_blade"));
  if (!sources.length && !dualInfo && !flameInfo && !hasEmberTrail) {
    return {fireDps: 0, poisonDps: 0, bleedDps: 0, combustDps: 0, reactionDps: 0, totalDps: 0, caps};
  }
  const attackTimeline = shopPerfectTrainingDummyAttackTimeline(state, calc);
  const character = shopPerfectCharacter(state.character) || {};
  const burnScale = shopPerfectNum(character.passive && character.passive.burn_damage, 1);
  const reactionCooldown = shopPerfectNum(shopPerfectSpire().reactionCooldown, 0.35);
  const fireDuration = 3 + (flameCrest >= 2 ? 2 : 0);
  const poisonDuration = 5;
  const bleedDuration = 4;
  const frostDuration = 3;
  const weaponGear = ((state && state.gear) || []).find(gear => {
    const item = shopPerfectItem(gear.base);
    return item && item.slot === "weapon";
  });
  const weaponKey = weaponGear ? weaponGear.base : "";
  const weaponItem = weaponGear ? shopPerfectItem(weaponGear.base) : null;
  const weaponBase = weaponItem
    ? shopPerfectNum(weaponItem.baseStats && weaponItem.baseStats.damage, 0) *
      shopPerfectNum((shopPerfectSpire().lineDamage || {})[weaponItem.kind], 1)
    : 0;
  const stateDamage = calc.stats.nativeScale
    ? shopPerfectNum(calc.stats.damage, 0) / shopPerfectNum(calc.stats.nativeScale, 1)
    : shopPerfectNum(calc.stats.damage, 0);
  const dotGrowth = weaponBase > 0 ? Math.max(1, stateDamage / weaponBase) : 1;
  const keepsPoison = weaponKey === "serpent_fang" ||
    (venomCrest >= 6 && calc.branches && calc.branches.venom && calc.branches.venom.tag === "toxin");
  const hitTimes = attackTimeline.hitTimes;
  const ember = hasEmberTrail ? shopPerfectTrainingDummyEmberTrail(hitTimes) : {windows: [], ticks: []};
  const groundFireTimes = ember.ticks;
  const tickTimes = [];
  for (let tick = 1; tick <= 120; tick++) tickTimes.push(tick * 0.5);
  let fireStacks = 0;
  let poisonStacks = 0;
  let bleedStacks = 0;
  let frostStacks = 0;
  let lastFire = -Infinity;
  let lastPoison = -Infinity;
  let lastBleed = -Infinity;
  let lastFrost = -Infinity;
  let wetUntil = -Infinity;
  let shockedUntil = -Infinity;
  let frozenUntil = -Infinity;
  let corrodedUntil = -Infinity;
  let boilingUntil = -Infinity;
  const lastReaction = {};
  let phaseIndex = 0;
  let phaseFree = -Infinity;
  let lastSear = -Infinity;
  let fireDamage = 0;
  let poisonDamage = 0;
  let bleedDamage = 0;
  let combustDamage = 0;
  let reactionDamage = 0;
  const expireStacks = time => {
    if (fireStacks > 0 && time - lastFire >= fireDuration - 1e-9) fireStacks = 0;
    if (poisonStacks > 0 && time - lastPoison >= poisonDuration - 1e-9) poisonStacks = 0;
    if (bleedStacks > 0 && time - lastBleed >= bleedDuration - 1e-9) bleedStacks = 0;
    if (frostStacks > 0 && time - lastFrost >= frostDuration - 1e-9) frostStacks = 0;
  };
  const react = (addedKey, time) => {
    const ready = key => time - (lastReaction[key] === undefined ? -Infinity : lastReaction[key]) >= reactionCooldown - 1e-9;
    const corroded = corrodedUntil > time ? 1.3 : 1;
    const hit = base => {
      reactionDamage += base * reactionScale * corroded;
    };
    if (ready("combust") && (addedKey === "fire" || addedKey === "poison") &&
        fireStacks > 0 && poisonStacks > 0) {
      combustDamage += (14 + poisonStacks * 6) * reactionScale * corroded;
      if (!keepsPoison) poisonStacks = 0;
      lastReaction.combust = time;
    }
    if (ready("shatter") &&
        ((addedKey === "thunder" && frozenUntil > time) ||
         (addedKey === "frost" && shockedUntil > time && frozenUntil > time))) {
      hit(shopPerfectNum(calc.stats.damage, 0) * 3.0);
      frozenUntil = -Infinity;
      lastReaction.shatter = time;
    }
    if (ready("conduct") &&
        ((addedKey === "thunder" && wetUntil > time) ||
         (addedKey === "water" && shockedUntil > time))) {
      hit(shopPerfectNum(calc.stats.damage, 0) * 0.8);
      shockedUntil = time + 2.0;
      lastReaction.conduct = time;
    }
    if (ready("quickfreeze") && addedKey === "frost" && wetUntil > time) {
      wetUntil = -Infinity;
      frozenUntil = Math.max(frozenUntil, time + 1.5);
      lastReaction.quickfreeze = time;
    }
    if (ready("melt") &&
        ((addedKey === "fire" && frostStacks > 0) ||
         (addedKey === "frost" && fireStacks > 0))) {
      hit(shopPerfectNum(calc.stats.damage, 0));
      frostStacks = 0;
      lastReaction.melt = time;
    }
    if (ready("steam") &&
        ((addedKey === "fire" && wetUntil > time) ||
         (addedKey === "water" && fireStacks > 0))) {
      wetUntil = -Infinity;
      fireStacks = 0;
      lastReaction.steam = time;
    }
    if (ready("corrode") &&
        ((addedKey === "thunder" && poisonStacks > 0) ||
         (addedKey === "poison" && shockedUntil > time))) {
      corrodedUntil = time + 4.0;
      lastReaction.corrode = time;
    }
    if (ready("boil") &&
        ((addedKey === "fire" && bleedStacks > 0) ||
         (addedKey === "bleed" && fireStacks > 0))) {
      boilingUntil = time + 4.0;
      lastReaction.boil = time;
    }
  };
  const applySource = (source, time) => {
    const key = source.key;
    const count = source.count === undefined ? (key === "poison" ? 2 : 1) : source.count;
    if (key === "fire") {
      fireStacks = Math.min(source.cap, fireStacks + count);
      lastFire = time;
    } else if (key === "poison") {
      poisonStacks = Math.min(source.cap, poisonStacks + count);
      lastPoison = time;
    } else if (key === "bleed") {
      bleedStacks = Math.min(source.cap, bleedStacks + count);
      lastBleed = time;
    } else if (key === "water") {
      wetUntil = Math.max(wetUntil, time + source.value);
    } else if (key === "frost") {
      frostStacks += 1;
      lastFrost = time;
      if (frostStacks >= 5) {
        frostStacks = 0;
        frozenUntil = time + source.value + (frostCrest >= 2 ? 1.0 : 0);
      }
    } else if (key === "thunder") {
      shockedUntil = time + 2.0;
    }
    react(key, time);
  };
  let hi = 0;
  let ti = 0;
  let gi = 0;
  while (hi < hitTimes.length || ti < tickTimes.length || gi < groundFireTimes.length) {
    const hitTime = hi < hitTimes.length ? hitTimes[hi] : Infinity;
    const tickTime = ti < tickTimes.length ? tickTimes[ti] : Infinity;
    const groundTime = gi < groundFireTimes.length ? groundFireTimes[gi] : Infinity;
    if (hitTime <= tickTime + 1e-9 && hitTime <= groundTime + 1e-9) {
      expireStacks(hitTime);
      if (dualInfo && hitTime >= phaseFree - 1e-9) {
        const elementKey = pair[phaseIndex % 2];
        applySource(makeSource(elementKey, 1, elementKey === "poison" ? 2 : 1), hitTime);
        phaseIndex++;
        phaseFree = hitTime + dualInfo.gate;
      }
      if (flameInfo) {
        const hot = fireStacks >= 4;
        applySource(makeSource("fire", weaponFireLevel, flameInfo.count), hitTime);
        if (hot && hitTime - lastSear >= 1.0 - 1e-9) {
          applySource(makeSource("bleed", 1, 1), hitTime);
          lastSear = hitTime;
        }
      }
      for (const source of sources) applySource(source, hitTime);
      hi++;
    } else if (groundTime <= tickTime + 1e-9) {
      expireStacks(groundTime);
      applySource(makeSource("fire", 1, 1), groundTime);
      gi++;
    } else {
      expireStacks(tickTime);
      if (fireStacks > 0) {
        fireDamage += Math.floor(fireStacks * 4 * 0.5 * burnScale * (flameCrest >= 2 ? dotGrowth : 1));
      }
      if (poisonStacks > 0) {
        poisonDamage += Math.floor(poisonStacks * 2 * 0.5 * (venomCrest >= 2 ? dotGrowth : 1));
      }
      if (bleedStacks > 0) {
        bleedDamage += Math.floor(bleedStacks * 3.0 * 0.5 * (boilingUntil > tickTime ? 2 : 1) * 0.25);
      }
      ti++;
    }
  }
  return {
    fireDps: fireDamage / 60,
    poisonDps: poisonDamage / 60,
    bleedDps: bleedDamage / 60,
    combustDps: combustDamage / 60,
    reactionDps: reactionDamage / 60,
    totalDps: (fireDamage + poisonDamage + bleedDamage + combustDamage + reactionDamage) / 60,
    caps,
  };
}

function shopPerfectTrainingDummyBombChainDamage(row, calc) {
  const base = shopPerfectRuneBase(row.key);
  const values = (base && base.values) || [];
  const percent = shopPerfectNum(values[Math.max(0, Math.min(values.length - 1, shopPerfectNum(row.level, 1) - 1))], 0);
  const initial = percent / 100 * shopPerfectNum(calc.stats.damage, 0);
  let events = (row.times || []).map(time => ({time, type: "trigger"}));
  let activeInitial = 0;
  let activeMini = 0;
  let damage = 0;
  while (events.length) {
    events.sort((a, b) => a.time - b.time);
    const event = events.shift();
    if (event.time > 60 + 0.0001) break;
    if (event.type === "trigger") {
      if (activeInitial < 4) {
        activeInitial++;
        events.push({time: event.time + 1.0, type: "initial"});
      }
    } else if (event.type === "initial") {
      activeInitial = Math.max(0, activeInitial - 1);
      damage += initial;
      if (activeMini < 6) {
        activeMini++;
        events.push({time: event.time + 0.8, type: "mini"});
      }
    } else {
      activeMini = Math.max(0, activeMini - 1);
      damage += initial * 0.4;
    }
  }
  return damage;
}

function shopPerfectTrainingDummyExpectedChanceSuccesses(times, chance, gate, delay) {
  const lastSuccess = new Array(times.length).fill(0);
  let noSuccess = 1;
  let total = 0;
  for (let i = 0; i < times.length; i++) {
    let eligible = noSuccess;
    for (let j = 0; j < i; j++) {
      if (times[i] - times[j] >= gate - 1e-9) eligible += lastSuccess[j];
    }
    const success = eligible * chance;
    noSuccess *= 1 - chance;
    for (let j = 0; j < i; j++) {
      if (times[i] - times[j] >= gate - 1e-9) lastSuccess[j] *= 1 - chance;
    }
    lastSuccess[i] = success;
    if (times[i] + delay <= 60 + 1e-9) total += success;
  }
  return total;
}

function shopPerfectTrainingDummyLegendSimulation(state, calc) {
  const rows = [];
  let damage = 0;
  const timeline = shopPerfectTrainingDummyAttackTimeline(state, calc);
  const swingTimes = timeline.mainSwingTimes;
  for (let gi = 0; gi < ((state && state.gear) || []).length; gi++) {
    const gear = state.gear[gi];
    const item = (shopCatalog.items || {})[gear.base] || {};
    if (!item.legend) continue;
    const slot = shopPerfectExpectedSlot(gi, state);
    if (slot === "weapon" && gear.base === "tide_blade") {
      const value = swingTimes.length * 0.5 * shopPerfectNum(calc.stats.damage, 0);
      rows.push({
        key: "tide_blade",
        name: item.n || "tide_blade",
        damage: value,
        note: "每刀甩出水浪，50% 武器伤害，不暴击；未计打湿/水洼",
      });
      damage += value;
    }
    if (slot === "weapon" && gear.base === "bellfounder_hammer") {
      let landed = 0;
      for (let index = 3; index < swingTimes.length; index += 4) {
        if (swingTimes[index] + 1.1 <= 60 + 1e-9) landed++;
      }
      const value = landed * 1.5 * shopPerfectNum(calc.stats.damage, 0) * shopPerfectNum(calc.stats.critFactor, 1);
      rows.push({
        key: "bellfounder_hammer",
        name: item.n || "bellfounder_hammer",
        damage: value,
        note: "每第 4 次挥击在锤前落陨星，150% 武器伤害，按动作暴击期望；假设目标在落点，未计彗星元素/标记",
      });
      damage += value;
    }
    if (gear.base === "singularity_plate") {
      const holes = shopPerfectTrainingDummyExpectedChanceSuccesses(timeline.hitTimes, 0.15, 0.4, 1.0);
      const value = holes * 0.5 * shopPerfectNum(calc.stats.damage, 0) * shopPerfectNum(calc.stats.critFactor, 1);
      rows.push({
        key: "singularity_plate",
        name: item.n || "singularity_plate",
        damage: value,
        note: "每次武器命中 15% 开洞，0.4 秒冷却，1 秒后 50% 武器伤害，动作暴击期望；未计黑洞武器元素/拉拽",
      });
      damage += value;
    }
    if (slot === "weapon" && gear.base === "ferry_bell") {
      const value = 10 * 0.5 * shopPerfectNum(calc.stats.damage, 0);
      rows.push({
        key: "ferry_bell",
        name: item.n || "ferry_bell",
        damage: value,
        note: "每 6 秒震铃，50% 武器伤害，不暴击；假设目标在 130 内，按 60 秒内 10 次（首帧约 t=0，边界 10–11 次）",
      });
      damage += value;
    }
  }
  return {rows, damage, totalDps: damage / 60};
}

function shopPerfectTrainingDummyTraitSimulation(state, calc) {
  const rows = [];
  let damage = 0;
  const weaponGear = ((state && state.gear) || []).find(gear => {
    const item = shopPerfectItem(gear.base);
    return item && item.slot === "weapon";
  });
  if (weaponGear && String(weaponGear.base || "").startsWith("brand_blade")) {
    const item = shopPerfectItem(weaponGear.base) || {};
    const timeline = shopPerfectTrainingDummyAttackTimeline(state, calc);
    const ember = shopPerfectTrainingDummyEmberTrail(timeline.hitTimes);
    const molten = (calc.activeCombos || []).some(combo => combo && combo.k === "molten_ground");
    const perTick = 3.0 * shopPerfectNum(calc.stats.nativeScale, 1) * (molten ? 1.6 : 1);
    const value = ember.ticks.length * perTick;
    rows.push({
      key: "ember_trail",
      name: item.n || "brand_blade",
      damage: value,
      note: "火地每 0.45 秒直伤 3.0×nativeScale×fire_ground_scale，不暴击；未计其他动作倍率",
    });
    damage += value;
  }
  if (weaponGear && String(weaponGear.base || "").startsWith("throwing_knife")) {
    const item = shopPerfectItem(weaponGear.base) || {};
    const timeline = shopPerfectTrainingDummyAttackTimeline(state, calc);
    let triggers = 0;
    for (let index = 2; index < timeline.mainSwingTimes.length; index += 3) {
      if (timeline.mainSwingTimes[index] <= 60 + 1e-9) triggers++;
    }
    const value = triggers * 2 * shopPerfectNum(calc.stats.damage, 0) * shopPerfectNum(calc.stats.critFactor, 1);
    rows.push({
      key: "throw",
      name: item.n || "throwing_knife",
      damage: value,
      note: "每第 3 次挥击掷出回旋飞刀，最多往返 2 次×100% 武器伤害，按命中暴击期望；假设目标在直线上，未计飞刀武器元素和边界飞行时间",
    });
    damage += value;
  }
  return {rows, damage, totalDps: damage / 60};
}

function shopPerfectMultiplierCoverageHtml(calc) {
  const rows = ((calc && calc.runes) || []).filter(row => row.base && row.base.type === "multiplier");
  if (!rows.length) {
    return '<div class="hint" id="perfectMultiplierUsedNote">当前配装没有倍率符文；' + shopPerfectPresetList().length + ' 个默认模板中「终焉之刻」和「魂仓镰刀」含倍率符文（可在符文选择器手动加入 ' +
      shopPerfectRuneCatalogStats().multiplier + ' 条）。</div>';
  }
  const names = rows.slice(0, 8).map(row => row.base.n + "（Lv." + (row.level || 1) + "）").join("、");
  return '<div class="hint" id="perfectMultiplierUsedNote">当前配装含 <b>' + rows.length + '</b> 枚倍率符文：' + esc(names) +
    (rows.length > 8 ? " 等" : "") + '。本页 DPS / EHP 未计它们的数值倍率与触发条件（只计纹章），需以游戏内实测为准。</div>';
}

function shopPerfectTerminalHourHtml(calc) {
  const est = shopPerfectTerminalHour(calc);
  if (!est) return "";
  const fmt = (value, digits) => shopPerfectFmt(value, digits === undefined ? 1 : digits);
  const attackFrequency = est.hitsPerAttack > 0 ? est.hitsPerSec / est.hitsPerAttack : 0;
  let html = '<div id="perfectTerminalHourNote" style="margin-top:12px;padding:12px 14px;border:1px solid #8c7438;border-radius:10px">' +
    '<h3>终焉之刻 · 虚蚀核爆估算（不计入上方 DPS）</h3>' +
    '<div class="hint">按当前配装的符文等级、Apex 增幅、虚蚀上限与 HasteTempo / HasteChain 实际命中速率估算；这是「终焉之刻」的专属口径，不是完整配装 DPS。</div>' +
    '<ul>' +
    '<li><b>叠层：</b>' + fmt(est.touch, 0) + ' 枚虚空之触（Lv.2，每次命中 +' + fmt(est.touch, 0) + ' 层）→ 上限 <b>' + fmt(est.cap, 0) + '</b> 层，每 <b>' + fmt(est.hitsToFull, 0) + '</b> 次命中触发一次核爆。</li>' +
    '<li><b>命中：</b>' + esc(est.weaponName || "当前武器") + '（基础 ' + fmt(est.baseSpeed, 2) + ' 攻速，面板 ' + fmt(est.attackSpeed, 2) + '，HasteTempo rate ' + fmt(est.rate, 3) + ' / motion ' + fmt(est.motion, 2) + '）主挥击约 <b>' + fmt(est.hitsPerAttack, 2) + '</b> 段 × ' + fmt(attackFrequency, 2) + ' 次/秒 = <b>' + fmt(est.hitsPerSec, 2) + '</b> 命中/秒 → 约 <b>' + fmt(est.explosionsPerSec, 2) + '</b> 次核爆/秒。</li>' +
    '<li><b>核爆：</b>当前终焉之刻合计 <b>' + fmt(est.end, 0) + '%</b> 最大生命/次（已计本命 ×' + fmt(est.nativeScale, 2) + '：' + fmt(est.normalPct, 1) + '%）；首领/小首领 ×0.1 = <b>' + fmt(est.bossPct, 2) + '%</b>。</li>' +
    '<li><b>裸估算：</b>普通目标约 <b>' + fmt(est.normalPctPerSec, 0) + '%</b> 最大生命/秒；首领约 <b>' + fmt(est.bossPctPerSec, 0) + '%</b> 最大生命/秒。</li>' +
    '</ul>';
  if (est.weakened) {
    html += '<div class="hint">条件增伤参考：枯萎 4 的瘟疫（虚弱目标）+15% 生效时约 ' + fmt(est.boostedPct, 1) + '%/次、' + fmt(est.boostedPctPerSec, 0) + '%/秒；上述裸估算没有乘这部分。血契 2 的“高血 +15%”只在带 blood_rage/strong_blood 装备特性时成立，本模板不计。</div>';
  }
  html += '<div class="hint">未计：每次核爆同时附带的 100% 武器伤害、普通直伤、迅捷 6·鼓点的叠攻速、侵蚀裂隙额外叠层、血月 3 叠层 / 低血 4 件，以及命中丢失。攻速超过 5×基础攻速会撞 HasteTempo CAP；模板用 12 条 sp_speed 到换影匕首约 25 命中/秒。命中数按 HasteChain 的 cut 预算/主挥击模型近似（近战主挥击周期取 wait；若实战回城/贴身丢失需以游戏内为准）。</div></div>';
  return html;
}

function shopPerfectHarvestGranaryHtml(calc) {
  const est = shopPerfectHarvestSoulGranary(calc);
  if (!est) return "";
  const fmt = (value, digits) => shopPerfectFmt(value, digits === undefined ? 1 : digits);
  const branch = est.hunt ? "猎首" : (est.branch === "swarm" ? "群收" : (est.branch || "未定"));
  return '<div id="perfectHarvestGranaryNote" style="margin-top:12px;padding:12px 14px;border:1px solid #8c7438;border-radius:10px">' +
    '<h3>魂仓镰刀 · 收割层数估算（不计入上方 DPS）</h3>' +
    '<div class="hint">按当前配装的符文等级、Apex 增幅、收割纹章分支与层数估算；这是「魂仓镰刀」的专属口径，不是完整配装 DPS。</div>' +
    '<ul>' +
    '<li><b>' + (est.huntSix ? '6 猎首' : (est.hunt ? '4 猎首' : branch + ' ' + fmt(est.harvestLevel, 0))) + '：</b>' +
      (est.hunt ? '精英、小首领和首领的层数翻倍；' : '') +
      (est.huntSix ? '有 2 层时终结技/满蓄力重击出大镰，每杀一只再叠 2 层。' : '') +
      '当前分支：<b>' + esc(branch) + '</b>。</li>' +
    '<li><b>魂仓：</b>当前合计 <b>' + fmt(est.granary, 1) + '%/层</b> 镰刀弧伤害，直接乘原始收割层数；' +
      '镰刀弧基础 <b>' + fmt(est.arcBasePct, 0) + '%</b> 武器伤害（横扫镰刀 + 死神），所以 <b>L 层时为 ' +
      fmt(est.arcBasePct, 0) + '% + ' + fmt(est.granary, 1) + '% × L</b>。' +
      '到 <b>' + fmt(est.layerCap, 0) + ' 层</b>时弧伤 ' + fmt(est.arcPctAtCap, 0) + '%，乘全局增伤 ' + fmt(est.damageScaleAtCap, 2) +
      ' = <b>' + fmt(est.effectivePctAtCap, 0) + '% 武器伤害</b>（约 ' + fmt(est.effectivePctAtCap / 100, 1) + ' 倍）。</li>' +
    '<li><b>超过 200 层：</b>全局 damage_scale 只按前 ' + fmt(est.layerCap, 0) + ' 层封顶（当前 ' + fmt(est.damageScaleAtCap, 2) + ' 倍），' +
      '但魂仓用的是原始 layers，仍会继续涨；1000 层时镰刀弧约 <b>' + fmt(est.effectivePctAt1000, 0) + '% 武器伤害</b>（约 ' +
      fmt(est.effectivePctAt1000 / 100, 1) + ' 倍）。层数本身没有存储上限。</li>' +
    '<li><b>叠层参考：</b>按已点「强敌战利」且本模板锁猎首估算，一只词缀精英约 <b>' + fmt(est.eliteLayersWithTalent, 1) +
      ' 层</b>（3 天赋 + ' + (est.bossTrophy > 0 ? '3 首领战利 + ' : '') + fmt(est.soulReap, 0) + ' 噬魂刃，翻倍后再加加倍收割），首领约 <b>' +
      fmt(est.bossLayersWithTalent, 1) + ' 层</b>；6 猎首大镰每杀一只再叠 <b>' + fmt(est.bigScythePerKill, 0) + '</b> 层。</li>' +
    '</ul>' +
    '<div class="hint">未计：暴击、易伤、血税每挨一下掉 3 层的损失、攻速/命中丢失、大镰本体伤害和武器动作。带血税时尽量别挨打；收割层数与血税掉层请以游戏内为准。</div></div>';
}

function shopPerfectSetSummaryHtml(calc) {
  const counts = (calc && calc.setCounts) || {};
  const extras = ((shopPerfectCatalog() || {}).gearExtras || {}).sets || {};
  const entries = Object.entries(counts).filter(([, count]) => count > 0);
  let body = "";
  if (!entries.length) {
    body = '<div class="hint">当前四件主装备与可选尾翼没有阵营套装部件（set）。</div>';
  } else {
    body = entries.map(([id, count]) => {
      const info = extras[id] || {};
      const tiers = info.tiers || {};
      const rows = [2, 3, 4].map(tier => {
        const data = tiers[String(tier)];
        if (!data) return "";
        const on = count >= tier;
        return '<li class="' + (on ? "on" : "off") + '">' + tier + ' 件 ' + (on ? "✓ " : "差 " + (tier - count) + " 件 ") +
          esc(data.text || "") + '</li>';
      }).join("");
      return '<div class="bdSetCard' + (count > 0 ? " active" : "") + '"><div class="bdSlotHead"><strong>' + esc(info.n || id) +
        '</strong><small>' + count + ' / 4 件</small></div><ul class="bdTierList">' + rows + '</ul></div>';
    }).join("");
  }
  return '<div class="shopCard" id="perfectSetSummary"><h3>套装件数与已计入收益</h3>' + body +
    '<div class="hint">数值已计入：2 件静态属性（血月 伤害 +8%、晶窟 暴击率 +6%）、晶窟 4 件暴击伤害 +40、牛角 2 件生命 +12%、血月 4 件在“生命低于 50%”场景下攻速 +30%（按低血场景近似）。影骑 2 件移速 +8% 只记录在 setBonus.move_speed，未用于 DPS / EHP。其余 3/4 件触发型效果未计入。</div></div>';
}

function shopPerfectSummaryContent(view) {
  const state = view.state;
  const calc = view.calc;
  const catalog = view.catalog;
  return '<h2>直伤 · 生存 · 共鸣预览</h2>' +
    shopPerfectScenarioToolbarHtml(state) +
    shopPerfectStatsHtml(calc, state) +
    shopPerfectMultiplierCoverageHtml(calc) +
    shopPerfectTerminalHourHtml(calc) +
    shopPerfectHarvestGranaryHtml(calc) +
    shopPerfectSetSummaryHtml(calc) +
    (() => {
      const dummy = shopPerfectTrainingDummyActionCounts(state);
      const rows = shopPerfectTrainingDummyActionTriggerRows(state, calc);
      let text = '训练桩动作释放（按游戏实际路径）：武器槽 ' + dummy.active +
        ' 个动作符文会在终结技释放；头部/身体/靴子 ' + dummy.inactive +
        ' 个动作符文直触需要击杀/受伤/闪避（本场景不触发）。';
      if (rows.length) {
        text += ' 60 秒潜在触发（按游戏主挥击/终结技时间线，已计攻速动势上限、HasteChain 副击与各武器终结技释放偏移；未覆盖武器回退为简化时间线，仍有武器槽 ' + rows[0].cooldown +
          ' 秒基础冷却估算，未计冷却修正与触发条件）：' +
          rows.map(row => esc(row.name) + ' ×' + row.triggers).join('、') + '。';
      } else {
        text += ' 武器槽没有动作符文，60 秒内没有可进入触发流程的动作。';
      }
      text += ' 支援/时机符文通过命中、暴击等事件额外释放动作的路径仍未计。';
      const sim = shopPerfectTrainingDummySimulation(state, calc);
      const element = shopPerfectTrainingDummyElementSimulation(state, calc);
      if (sim.supported.length) {
        text += ' 已覆盖动作伤害（部分）：' + sim.supported.map(row => esc(row.name) + '（' + row.note + '）').join('、') +
          '；动作 DPS ' + shopPerfectFmt(sim.actionDps, 1) + '，直伤+已覆盖动作 ' + shopPerfectFmt(sim.totalDps, 1) + '。';
      }
      if (sim.unsupported.length) {
        text += ' 未覆盖的武器槽动作：' + sim.unsupported.map(row => esc(row.name)).join('、') +
          '（共 ' + sim.unsupported.length + ' 个）；这些动作、元素/反应、召唤和特性仍未计入。';
      } else if (!sim.supported.length) {
        text += ' 当前没有已覆盖的武器槽动作伤害，动作/元素/反应/召唤/特性仍未计入。';
      }
      if (element.totalDps > 0) {
        text += ' 已覆盖元素伤害（部分）：火焰 DPS ' + shopPerfectFmt(element.fireDps, 1) +
          '、剧毒 DPS ' + shopPerfectFmt(element.poisonDps, 1) +
          '、流血 DPS ' + shopPerfectFmt(element.bleedDps, 1) +
          '、combust 反应 DPS ' + shopPerfectFmt(element.combustDps, 1) +
          '、其他反应 DPS ' + shopPerfectFmt(element.reactionDps, 1) +
          '；直伤+已覆盖动作+已覆盖元素 ' + shopPerfectFmt(sim.directDps + sim.actionDps + element.totalDps, 1) +
          '。按武器槽火焰/剧毒/流血/水/冰霜/雷霆符文、0.5 秒 DoT 周期和 8 个基础反应估算；毒层每次 +2，毒纹章≥2 时毒层上限 +10；已计武器元素逐次应用上限与层数到期、combust 毒层消耗（serpent_fang 或毒纹章 6 层 toxin 分支保留）、反应纹章倍率 S、dot_growth，以及武器元素符文、双相刃与烈焰穿刺触发的 combust/shatter/conduct/quickfreeze/melt/steam/corrode/boil 与 wet/shocked/frozen/frost 状态。未计反应系数 B、水洼、动作附加元素、场地元素、投射物飞行/弹丸数与未覆盖武器类型的命中时间线。';
      }
      const trait = shopPerfectTrainingDummyTraitSimulation(state, calc);
      if (trait.rows.length) {
        text += ' 已覆盖底材特性（部分）：' + trait.rows.map(row => esc(row.name) + '（' + row.note + '）').join('、') +
          '；底材特性 DPS ' + shopPerfectFmt(trait.totalDps, 1) + '。';
      }
      const legend = shopPerfectTrainingDummyLegendSimulation(state, calc);
      if (legend.rows.length) {
        text += ' 已覆盖传说特效（部分）：' + legend.rows.map(row => esc(row.name) + '（' + row.note + '）').join('、') +
          '；传说 DPS ' + shopPerfectFmt(legend.totalDps, 1) + '。';
      }
      const actionTotal = Object.values((shopCatalog && shopCatalog.runes) || {}).filter(rune => rune.type === "action").length;
      text += ' 训练桩模型覆盖（部分）：动作 ' + Object.keys(SHOP_PERFECT_ACTION_DAMAGE_HANDLERS).length + '/' + actionTotal +
        '，元素基础 DoT 3 类 + 8 个基础反应（武器元素符文/双相刃/烈焰穿刺路径），召唤 1 种，底材特性 2 种（ember_trail 火地、throw 回旋飞刀），传说 5 种（血誓之盔生命、tide_blade 水浪、bellfounder_hammer 陨星、singularity_plate 黑洞、ferry_bell 震铃）；其余未计。';
      return '<details class="perfectCoverage"><summary>训练桩覆盖与估算说明（点击展开）</summary>' +
        '<div class="perfectUnmodeledBody">' +
          '<div class="hint">直伤 DPS 已计入角色本命和被动，未计入条件词条（第二张卡片另算近/远与终结技）。元素、反应、技能、召唤物和长按招式总伤害需实机/模拟；元素倍率不放大普通直伤。</div>' +
          '<div class="hint">' + text + '</div>' +
        '</div></details>';
    })() +
    '<div class="hint">本页数值用于配装相对比较；训练桩覆盖与未计入项见下方收起面板。</div>' +
    '<details class="perfectUnmodeled"><summary>未计入的伤害与结算（点击展开）</summary>' +
      '<div class="perfectUnmodeledBody">' +
        '<div class="hint">以下项目尚未计入上方 DPS 或仅部分计入；当前数值是部分估算，不能当作实机总伤害。</div>' +
        '<ul>' +
          '<li><b>动作符文</b>：仍有动作只有直伤或未实现，例如 ice_seed、shards、shotgun_volley、hail、fire_wall、magma_floor、orbiting_knives、ring_release、thundercloud、soul_burst、marked_round 等；它们依赖冻结、扇形几何、标记、灵体、领域或额外条件。</li>' +
          '<li><b>动作附加元素</b>：动作自身施加的元素不进入元素结算，如 fireball 的火焰、meteor 的 2 层火焰、ice_spikes 的冰霜与冻结、steam_vent 的水与火、poison_cloud/fire_path 的场地元素、red_eruption 的火焰；动作与场地元素的逐次应用上限也未接入。</li>' +
          '<li><b>支援与额外释放</b>：full_combo、full_release、crit_echo 的命中或暴击额外释放，chain_echo、apex_echo、action_twice，动作冷却修正与 quickcast 尚未计入；头部、身体、靴子的直接动作仍需击杀、受伤或闪避。</li>' +
          '<li><b>标记</b>：陨星、火墙、引力坍缩、冰刺、gravedigger/surveyor 等施加的标记与自动爆裂未计入。</li>' +
          '<li><b>元素细节</b>：反应系数 B、水洼的潮湿与熄火、molten_ground 对火 DoT 的额外放大、目标是否处于火区、冻结阈值与专精效果等未全部计入；投射物飞行时间、火炮散弹与篮球弹丸、法杖套件回声，以及非六类武器的命中时间线仍是近似。</li>' +
          '<li><b>底材特性与传说</b>：glaive 距离倍率、sweep_knife 对中毒目标的强制暴击、ember_cleaver 火墙、storm_lash、plumb_staff、echo_staff、mirror_dagger、shatter_sabre、star_rain、gravedigger/surveyor 等未实现；已覆盖的 tide_blade、bellfounder_hammer、singularity_plate 仍未计其元素与标记细节。</li>' +
          '<li><b>召唤与战斗事件</b>：召唤物与灵体的持续存在和交互、技能、蓄力、闪避、击杀、受伤事件、多个目标、敌人防御、抗性、执行线、护盾、回复、余命，以及 THIRD_CRIT、SHADOW_CHAIN 等武器 trait 未计入。</li>' +
        '</ul>' +
        '<div class="hint">当前已覆盖的主干：直伤与 EHP；部分动作直伤（按游戏主挥击时间线与终结技释放偏移）；武器元素 DoT、wet/shocked/frozen 状态与 8 个基础反应；双相刃、烈焰穿刺、ember_trail 火地；throw 回旋飞刀；5 种传说直伤与静态效果。详细已覆盖项见上方文字。</div>' +
      '</div>' +
    '</details>' +
    (calc.errors.length
      ? '<div class="buildCapWarn"><div class="hint danger">规则错误（' + calc.errors.length + '）</div>' +
        calc.errors.map(error => '<div class="hint danger">' + esc(error) + '</div>').join("") + '</div>'
      : "") +
    (calc.warnings.length
      ? '<div class="buildCapWarn"><div class="hint">提示（' + calc.warnings.length + '）</div>' +
        calc.warnings.map(warning => '<div class="hint">' + esc(warning) + '</div>').join("") + '</div>'
      : "") +
    '<div class="hint" style="margin-top:10px">纹章计数满足的共鸣（' + calc.activeCombos.length + '）</div>' +
    '<div class="hint">组合共鸣目前按纹章件数判断；目标状态、动作/元素触发仍需实战。符文 needs 的启发式审计见下方提示与符文卡片，未计底材特效和角色特效。</div>' +
    (calc.activeCombos.length
      ? '<div class="perfectPills">' + calc.activeCombos.map(combo =>
        '<span class="pill" data-tip-title="' + shopAttr(combo.n) + '" data-tip="' + shopAttr("纹章计数条件：" + combo.c + "\n效果：" + combo.d + "\n触发源仍需实战验证") + '">' +
        esc(combo.n) + '</span>').join("") + '</div>'
      : '<div class="hint">当前没有激活的共鸣。</div>') +
    '<div class="hint" style="margin-top:10px">纹章计数（含角色自带）</div>' +
    '<div class="perfectPills">' + Object.entries(calc.crestCounts).filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1] || (catalog.crestOrder || []).indexOf(a[0]) - (catalog.crestOrder || []).indexOf(b[0]))
      .map(([id, count]) => '<span class="pill' + (count > 6 ? ' danger' : '') + '">' +
        esc(shopPerfectCrestName(id).replace("纹章", "")) + ' ×' + count + (count > 6 ? "（溢出）" : "") + '</span>').join("") + '</div>' +
    (Object.keys(calc.branches).length
      ? '<div class="hint" style="margin-top:8px">当前生效的 4/6 件分支（按已佩戴符文的分支计数）</div>' +
        Object.entries(calc.branches).map(([id, branch]) => '<div class="hint">' + esc(shopPerfectCrestName(id)) + ' · ' +
          esc(branch.n) + '：' + esc(branch.text) + '</div>').join("")
      : "") +
    shopPerfectRuneLevelSummary(calc) +
    shopPerfectSurvivalSummary(state) +
    shopPerfectActionsHtml(calc);
}

function shopPerfectCurrentCompareContent(view) {
  return '<h2>当前存档对比</h2>' +
    shopPerfectComparisonHtml(view.currentCalc, view.calc, view.currentState || {character: shopPerfectCurrentCharacter()}, view.state);
}

function shopPerfectPresetCompareContent(view) {
  return '<h2>流派对比</h2>' + shopPerfectPresetFitRows(view.state);
}

function shopPerfectEditorTopActionsContent(view) {
  const state = view.state;
  const calc = view.calc;
  return '<div class="shopActions" style="margin:8px 0 4px">' +
    '<button type="button" class="primary"' + (view.writeBlocked || calc.errors.length || !view.saveLoaded || view.characterWriteProblem ? " disabled" : "") + ' onclick="shopPerfectCommit()">' + (state.writeCharacter ? "生成到存档（装备+符文+角色）" : "生成到存档（装备+符文）") + '</button>' +
    '<button type="button" onclick="shopPerfectResetPreset()">恢复预设模板</button>' +
    '<button type="button" onclick="shopPerfectCopyText()">复制文字方案</button>' +
    '</div>';
}

function shopPerfectEditorPlanContent(view) {
  const planText = shopPerfectPlanText(view.state, view.calc);
  return '<details class="perfectPlan"><summary>文字版方案（可复制）</summary>' +
    '<textarea id="shopPerfectPlanTextArea" readonly spellcheck="false" onclick="this.select()">' + esc(planText) + '</textarea></details>';
}

function shopPerfectEditorGearCardsContent(view) {
  let html = "";
  for (let gi = 0; gi < view.state.gear.length; gi++) {
    html += shopPerfectGearEditorHtml(gi, view.state, view.calc, view.levelByRune, view.triggerByRune);
  }
  if (!shopPerfectWingGear(view.state)) {
    const currentWing = shopPerfectCurrentWingGear();
    html += '<div class="perfectGear" id="perfectWingAdd">' +
      '<div class="perfectGearHead"><div class="perfectGearTitle"><b>尾翼 · 第 5 槽</b><span>当前未纳入预览</span></div></div>' +
      '<div class="hint">' + esc(shopPerfectRuleVersion()) + ' 的第 5 槽尾翼自带 2 个纹章，并计入套装 2/3/4 件，可强化 +0..+20 且不产生随机词条。生成装备时即使预览不带尾翼，也会保留当前已装备的尾翼及其强化等级；把它加入预览后，纹章/共鸣/套装计数才会算入。</div>' +
      '<div class="shopActions"><button type="button" onclick="shopPerfectAddWing()">' + (currentWing ? '加入当前尾翼' : '添加尾翼（第 5 槽）') + '</button></div>' +
      '</div>';
  }
  return html;
}

function shopPerfectEditorContent(view) {
  const ruleVersion = shopPerfectRuleVersion();
  return '<h2>编辑配装</h2>' +
    '<div class="hint">本页默认模板为传说品质 +10、3 个普通符文孔（' + esc(ruleVersion) + ' 孔位不再随强化等级赠送）；品质、强化（按 ' + esc(ruleVersion) + ' 品质上限；传说装备与神器无上限）、阵营套装、外观、自定义名称与符文品质均可调。武器底材可选 23 把神器，选神器时自动补到 5 个符文孔（用当前符文模板填充，可自行更换）；切回普通武器时只写入前 3 个孔。纹章十在至少 +10 且有 Apex 时可选；+10 以上继续强化会保留（降到 +10 以下会清）；降低强化后，超出当前词条上限的行会保留但标记为未生效，且不会写入存档。第 5 槽尾翼可在本页加入预览（可保留当前尾翼、换任意尾翼底材/套装或移除）；尾翼为史诗品质、0 孔，可强化 +0..+20，强化不产生随机词条。底材与词条选项会随「规则模式」与底材开关变化。</div>' +
    '<div id="perfectOptimizeBarHost">' + shopPerfectOptimizeBarHtml(view.state) + '</div>' +
    '<div id="perfectEditorTopActions">' + shopPerfectEditorTopActionsContent(view) + '</div>' +
    '<div id="perfectGearHost">' + shopPerfectEditorGearCardsContent(view) + '</div>' +
    '<div id="perfectEditorPlan">' + shopPerfectEditorPlanContent(view) + '</div>' +
    '<div id="perfectEditorBottomActions">' + shopPerfectActionsHtml(view.calc) + '</div>';
}

function shopPerfectRender() {
  const body = el("shopBody");
  if (!body) return;
  const catalog = shopPerfectCatalog();
  if (!shopCatalog || !catalog) {
    body.innerHTML = '<div class="shopCard"><h2>完美配装</h2><p class="empty">正在读取工坊目录…</p></div>';
    return;
  }
  if (!catalog.characters || !catalog.spire || !catalog.spire.lineDamage || !catalog.spire.qualityScale || !catalog.spire.weaponClasses) {
    body.innerHTML = '<div class="shopCard"><h2>完美配装</h2><p class="empty">当前工坊目录不包含完整配装数据。</p>' +
      '<p class="hint">请先同步游戏数据；本页需要底材属性、词条倍率、武器类别与角色数据。</p>' +
      '<div class="shopActions"><button type="button" class="primary" onclick="shopRefresh()">刷新游戏数据</button></div></div>';
    return;
  }
  const state = shopPerfectEnsureState();
  if (!state) {
    body.innerHTML = '<div class="shopCard"><h2>完美配装</h2><p class="empty">没有可用的流派预设。</p></div>';
    return;
  }
  const view = shopPerfectView();
  if (!view) {
    body.innerHTML = '<div class="shopCard"><h2>完美配装</h2><p class="empty">当前配置无法渲染。</p></div>';
    return;
  }
  const html =
    '<div class="shopCard" id="perfectHeaderCard">' + shopPerfectHeaderContent(view) + '</div>' +
    '<div class="shopCard" id="perfectRoleCard">' + shopPerfectRoleContent(view) + '</div>' +
    '<div class="shopCard" id="perfectSummaryCard">' + shopPerfectSummaryContent(view) + '</div>' +
    '<div class="shopCard" id="perfectCurrentCard">' + shopPerfectCurrentCompareContent(view) + '</div>' +
    '<div class="shopCard" id="perfectPresetCard">' + shopPerfectPresetCompareContent(view) + '</div>' +
    '<div class="shopCard" id="perfectEditorCard">' + shopPerfectEditorContent(view) + '</div>' +
    '<div id="perfectPickerHost">' + shopPerfectRunePickerHtml() + '</div>';
  body.innerHTML = html;
}

function shopRenderPerfect() {
  shopPerfectRender();
}
