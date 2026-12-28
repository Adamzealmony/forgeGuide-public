/* ---------- preset library ---------- */

function shopPerfectPresetList() {
  if (shopPerfectPresetCache) return shopPerfectPresetCache;
  const L = (id, element) => Object.assign({id, roll: 1.2}, id === "sp_element" ? {element: element || 1} : {});
  const R = (key, crest, effect) => ({key, grade: 2, crest, effect: effect || "level_up", effect_crest: ""});
  const G = (base, lines, apex, crest10, runes) => ({
    base, grade: 4, enhance: 10, apex, crest10,
    lines: lines.map(line => typeof line === "string" ? L(line) : line),
    runes,
  });
  const elementCore = ["sp_element_dmg", "sp_speed", "sp_damage", "sp_life", "sp_life_pct"];
  const elementLines = [
    [L("sp_element", 4), ...elementCore],
    [...elementCore, "sp_guard"],
    [...elementCore, "sp_keen"],
    [...elementCore, "sp_keen"],
  ];
  const perfectCore = ["sp_keen", "sp_crit_dmg", "sp_close", "sp_speed"];
  const swiftCore = ["sp_keen", "sp_crit_dmg", "sp_far", "sp_speed"];
  const ironCore = ["sp_life", "sp_life_pct", "sp_damage", "sp_speed", "sp_keen"];
  const presets = [
    {
      id: "ice_execution",
      name: "冰封处决",
      tag: "暴击 · 冻结 · 近战",
      desc: "3×浸染 + 暴虐 6/迅捷 6；寒冰武器保证冻结，直伤主要吃暴击、终结技与冰封处决。",
      recommended: [
        {id: "bladegirl", reason: "暴击率 +6%、血契 +1；本配装按 99% 暴击调平，正好利用这 6%。"},
        {id: "assassin", reason: "短刀本命 +10%、闪避 +1；若把武器换成短刀可吃到本命加成。"},
        {id: "fandancer", reason: "迅捷 +1、冲刺冷却 -20%；现配装迅捷已满 6，适合作为机动位备选。"},
      ],
      gear: [
        G("ratchet_wrench", [...perfectCore, L("sp_element", 2), "sp_finisher"], "apex_crit", "swift", [
          R("saturate", "swift", "own_crest"), R("saturate", "swift", "own_crest"), R("bleed", "brutal", "own_crest"),
        ]),
        G("horned_helm", [...perfectCore, "sp_finisher", "sp_damage"], "apex_fury", "echo", [
          R("saturate", "blood", "own_crest"), R("crit_chain", "gravity"), R("weak_side", "gravity"),
        ]),
        G("plate_armor", [...perfectCore, "sp_finisher", "sp_damage"], "apex_fury", "echo", [
          R("frenzy_relay", "reaction"), R("sword_wave", "reaction"), R("echo", "gravity"),
        ]),
        G("hobnail_boots", [...perfectCore, "sp_finisher", "sp_guard"], "apex_swift", "reaction", [
          R("mirror", "gravity"), R("comet", "echo"), R("ice_spikes", "echo"),
        ]),
      ],
    },
    {
      id: "element_reaction",
      name: "元素反应 · 多共鸣",
      tag: "法术 · 反应 · 12 共鸣",
      desc: "元素反应版本：保留 12 枚法术/反应符文与 12 个共鸣；词条按元素兼顾生存权重优化。",
      recommended: [
        {id: "mage", reason: "本命法杖 +10%、雷霆 +1、穿透 +1；配装使用木杖。"},
        {id: "bladegirl", reason: "暴击 +6%、血契 +1；想提高直伤时的备选。"},
      ],
      gear: [
        G("oak_staff", elementLines[0], "apex_crit", "reaction", [
          R("water", "echo"), R("frenzy_relay", "echo"), R("dual_phase", "echo"),
        ]),
        G("kettle_helm", elementLines[1], "apex_echo", "echo", [
          R("saturate", "swift", "own_crest"), R("spread", "swift"), R("fire_path", "venom"),
        ]),
        G("plate_armor", elementLines[2], "apex_fury", "echo", [
          R("time_field", "venom"), R("venom_oath", "flame"), R("flame_sear", "blood"),
        ]),
        G("plate_greaves", elementLines[3], "apex_fury", "echo", [
          R("toxic_flame", "blood"), R("steam_vent", "gravity"), R("slow_zone", "gravity"),
        ]),
      ],
    },
    {
      id: "swift_direct",
      name: "迅捷直伤",
      tag: "远程 · 攻速 · 暴击直伤",
      desc: "3×浸染 + 暴虐 6/迅捷 6；比赛用球远程直伤，主打暴击与终结技，EHP 中等。",
      recommended: [
        {id: "bladegirl", reason: "暴击 +6%、血契 +1；配装按 99% 暴击调平。"},
        {id: "fandancer", reason: "迅捷 +1、冲刺冷却 -20%；本配装迅捷已满 6，主要收益是闪避节奏。"},
      ],
      gear: [
        G("match_ball", [...swiftCore, "sp_finisher", "sp_damage"], "apex_crit", "swift", [
          R("saturate", "swift", "own_crest"), R("saturate", "swift", "own_crest"), R("bleed", "brutal", "own_crest"),
        ]),
        G("kettle_helm", [...swiftCore, "sp_finisher", "sp_damage"], "apex_fury", "echo", [
          R("saturate", "blood", "own_crest"), R("fourth_shot", "gravity"), R("far_shot", "gravity"),
        ]),
        G("plate_armor", [...swiftCore, "sp_finisher", "sp_damage"], "apex_fury", "echo", [
          R("frenzy_relay", "reaction"), R("sword_wave", "reaction"), R("echo", "gravity"),
        ]),
        G("plate_greaves", [...swiftCore, "sp_finisher", "sp_guard"], "apex_swift", "reaction", [
          R("mirror", "gravity"), R("comet", "echo"), R("ice_spikes", "echo"),
        ]),
      ],
    },
    {
      id: "fire_poison",
      name: "焚毒清场",
      tag: "手炮 · 火毒 · 清场",
      desc: "3×浸染 + 火/毒/水 + 蒸汽/毒火/火径；攻城手炮清场，元素与反应总伤害需实战测算；词条按元素兼顾生存权重优化。",
      recommended: [
        {id: "grenadier", reason: "本命手炮 +10%、烈焰 +1、穿透 +1；配装使用攻城手炮。烈焰纹章在 3×浸染下会溢出。"},
        {id: "bladegirl", reason: "暴击 +6%、血契 +1；提升直伤。"},
      ],
      gear: [
        G("siege_cannon", [L("sp_element", 1), ...elementCore], "apex_crit", "swift", [
          R("saturate", "swift", "own_crest"), R("fire", "gravity"), R("poison", "gravity"),
        ]),
        G("kettle_helm", [...elementCore, "sp_guard"], "apex_echo", "swift", [
          R("saturate", "swift", "own_crest"), R("steam_vent", "brutal"), R("toxic_flame", "brutal"),
        ]),
        G("plate_armor", [...elementCore, "sp_keen"], "apex_fury", "echo", [
          R("saturate", "gravity", "own_crest"), R("fire_path", "echo"), R("fireball", "brutal"),
        ]),
        G("plate_greaves", [...elementCore, "sp_keen"], "apex_fury", "echo", [
          R("water", "echo"), R("poison_cloud", "reaction"), R("flame_sear", "brutal"),
        ]),
      ],
    },
    {
      id: "soul_contraption",
      name: "亡魂 · 机关召唤",
      tag: "召唤 · 印记 · 亡魂",
      desc: "3×浸染 + 2×落点印记 + 灵魂；亡魂 6/印记 6/分身 6/光束 6。机关炮台可把亡魂符文换成机关基础符文；词条按元素兼顾生存权重优化。",
      recommended: [
        {id: "crowskull", reason: "本命巨镰 +10%、亡魂 +1、低血伤害 +15%；配装使用死神巨镰，亡魂会溢出。"},
        {id: "bladegirl", reason: "暴击 +6%、血契 +1；提高直伤。"},
        {id: "harlequin", reason: "印记 +1、闪避 +1；适合机关/印记触发流，需解锁。"},
      ],
      gear: [
        G("reaper_scythe", [L("sp_element", 5), ...elementCore], "apex_crit", "echo", [
          R("saturate", "swift", "own_crest"), R("brandfall", "swift", "own_crest"), R("call_spirit", "beam"),
        ]),
        G("horned_helm", [...elementCore, "sp_guard"], "apex_echo", "echo", [
          R("saturate", "swift", "own_crest"), R("brandfall", "swift", "own_crest"), R("summon", "mark"),
        ]),
        G("plate_armor", [...elementCore, "sp_keen"], "apex_fury", "echo", [
          R("saturate", "swift", "own_crest"), R("soul", "swift"), R("soul_burst", "clone"),
        ]),
        G("hobnail_boots", [...elementCore, "sp_keen"], "apex_fury", "echo", [
          R("soul_knight", "clone"), R("bone_guard", "beam"), R("soul_bell", "beam"),
        ]),
      ],
    },
    {
      id: "contraption_turret",
      name: "机关 · 炮台阵",
      tag: "机关 · 炮台 · 陷阱",
      desc: "3×浸染 + 3×机关自带纹章；炮台/陷阱提供机关 6，头部回声放大动作符文。没有角色自带机关纹章，按直伤选马尾刀手。",
      recommended: [
        {id: "bladegirl", reason: "暴击率 +6%、血契 +1；本配装按 99% 暴击调平。没有角色带机关纹章。"},
        {id: "fandancer", reason: "迅捷 +1、冲刺冷却 -20%；本配装迅捷已满 6，额外迅捷会溢出。"},
      ],
      gear: [
        G("ratchet_wrench", [...perfectCore, L("sp_element", 2), "sp_finisher"], "apex_crit", "echo", [
          R("saturate", "brutal", "own_crest"), R("deploy_turret", "swift", "own_crest"), R("field_turret", "swift"),
        ]),
        G("horned_helm", [...perfectCore, "sp_finisher", "sp_damage"], "apex_echo", "echo", [
          R("saturate", "brutal", "own_crest"), R("trap_drop", "swift", "own_crest"), R("all_fire", "swift"),
        ]),
        G("plate_armor", [...perfectCore, "sp_finisher", "sp_damage"], "apex_fury", "echo", [
          R("saturate", "brutal", "own_crest"), R("contraption_chain_spring", "swift", "own_crest"), R("trap_drop", "swift"),
        ]),
        G("hobnail_boots", [...perfectCore, "sp_finisher", "sp_guard"], "apex_swift", "echo", [
          R("field_turret", "brutal"), R("pocket_turret", "echo"), R("contraption_overclock", "echo"),
        ]),
      ],
    },
    {
      id: "iron_blood",
      name: "铁血生存",
      tag: "盾斧 · 减伤 · 不朽",
      desc: "3×浸染 + 3×护盾 + 2×流血 + 4×不朽；壁垒盾斧 + 大桶盔骑士，减伤按 -40% 调平，适合站桩。",
      recommended: [
        {id: "greathelm", reason: "本命盾斧 +10%、受伤 -5%、蓄力 +1；减伤正好与本配装调平。"},
        {id: "bladegirl", reason: "暴击 +6%、血契 +1；换她时受击减伤只有 -35%，需要补一条守卫。"},
      ],
      gear: [
        G("bastion_shieldaxe", [L("sp_element", 5), ...ironCore], "apex_crit", "gravity", [
          R("saturate", "swift", "own_crest"), R("shield", "swift", "own_crest"), R("bleed", "echo", "own_crest"),
        ]),
        G("kettle_helm", [...ironCore, "sp_crit_dmg"], "apex_echo", "gravity", [
          R("saturate", "swift", "own_crest"), R("shield", "swift", "own_crest"), R("shield", "swift", "own_crest"),
        ]),
        G("plate_armor", [...ironCore, "sp_crit_dmg"], "apex_vigor", "gravity", [
          R("saturate", "swift", "own_crest"), R("bleed", "echo", "own_crest"), R("undying_heart", "echo"),
        ]),
        G("plate_greaves", [...ironCore, "sp_crit_dmg"], "apex_vigor", "gravity", [
          R("undying_ash", "echo"), R("undying_blood_well", "undying"), R("undying_grit", "undying"),
        ]),
      ],
    },
    {
      id: "extreme_engine",
      name: "极限 · 纹章引擎",
      tag: "极限 · 五系 6 · 多纹章",
      desc: "3×浸染 + 3×落点印记 + 3×水流 + 3×流血，全部自带纹章；基础效果多需动作触发，是极限纹章展示，不追求每个触发源都落地。",
      recommended: [
        {id: "bladegirl", reason: "暴击 +6%、血契 +1；配装按 99% 暴击调平。"},
        {id: "fandancer", reason: "迅捷 +1、冲刺冷却 -20%；现配装迅捷已满 6。"},
      ],
      gear: [
        G("ratchet_wrench", [...perfectCore, L("sp_element", 2), "sp_finisher"], "apex_crit", "swift", [
          R("saturate", "swift", "own_crest"), R("brandfall", "swift", "own_crest"), R("bleed", "echo", "own_crest"),
        ]),
        G("horned_helm", [...perfectCore, "sp_finisher", "sp_damage"], "apex_fury", "swift", [
          R("saturate", "swift", "own_crest"), R("brandfall", "gravity", "own_crest"), R("bleed", "echo", "own_crest"),
        ]),
        G("plate_armor", [...perfectCore, "sp_finisher", "sp_damage"], "apex_fury", "gravity", [
          R("saturate", "swift", "own_crest"), R("brandfall", "gravity", "own_crest"), R("bleed", "echo", "own_crest"),
        ]),
        G("hobnail_boots", [...perfectCore, "sp_finisher", "sp_guard"], "apex_echo", "gravity", [
          R("water", "echo", "own_crest"), R("water", "echo", "own_crest"), R("water", "echo", "own_crest"),
        ]),
      ],
    },
    {
      id: "terminal_hour",
      name: "终焉之刻",
      tag: "虚蚀 · 核爆 · 高塔",
      desc: "8×虚空之触 + 6×增幅终焉之刻；每次叠满 15 层即引爆。换影匕首有 5 孔，6 枚增幅终焉之刻全在武器/护甲放大槽：每枚 45% 最大生命，合计 270%/次；8 枚虚空之触每命中 +8 层 → 2 命中一次核爆。头/靴迅捷 Apex 提供 70% 攻速，12 条 sp_speed 到 HasteTempo 攻速上限 5×5=25 命中/秒（HasteChain 折算；comboHits 只是 UI 元数据，不是实战段数）。14 枚符文全是虚空/侵蚀分支；迅捷 6 → 鼓点、枯萎 6 → 瘟疫提供额外交互；剩 9 条生命 + 3 条生命% 撑高塔生存。",
      recommended: [
        {id: "assassin", reason: "本命短刀伤害 +10%（作用于终焉核爆），闪避 +1；蒙面刺客是换影匕首首选。"},
        {id: "bladegirl", reason: "暴击率 +6%、血契 +1；只提高武器直伤，不提高最大生命核爆。"},
        {id: "fandancer", reason: "自带迅捷 +1（本配装已 6 件，会溢出）与冲刺冷却 -20%；不提供本命加成。"},
      ],
      gear: [
        G("umbral_dagger", ["sp_speed", "sp_speed", "sp_life", "sp_life", "sp_life", "sp_life_pct"], "apex_amplify", "wither", [
          R("corrode_touch", "swift", "level_up"), R("corrode_touch", "wither", "level_up"), R("corrode_end", "swift", "level_up"), R("corrode_end", "assassin", "level_up"), R("corrode_end", "wither", "level_up"),
        ]),
        Object.assign(G("kettle_helm", ["sp_speed", "sp_speed", "sp_speed", "sp_life", "sp_life", "sp_life_pct"], "apex_swift", "brutal", [
          R("corrode_touch", "swift", "level_up"), R("corrode_touch", "wither", "level_up"), R("corrode_touch", "ward", "level_up"),
        ]), {set: "bloodmoon"}),
        Object.assign(G("mirror_cuirass", ["sp_speed", "sp_speed", "sp_speed", "sp_life", "sp_life", "sp_life_pct"], "apex_amplify", "gravity", [
          R("corrode_end", "swift", "level_up"), R("corrode_end", "wither", "level_up"), R("corrode_end", "brutal", "level_up"),
        ]), {set: "bloodmoon"}),
        Object.assign(G("plate_greaves", ["sp_speed", "sp_speed", "sp_speed", "sp_speed", "sp_life", "sp_life"], "apex_swift", "ward", [
          R("corrode_touch", "swift", "level_up"), R("corrode_touch", "gravity", "level_up"), R("corrode_touch", "wither", "level_up"),
        ]), {set: "bloodmoon"}),
        {base: "bloodmoon_wings", grade: 3, enhance: 0, apex: "", crest10: "", set: "bloodmoon", look: "", custom: "", lines: [], runes: []},
      ],
    },
    {
      id: "harvest_soulgranary",
      name: "魂仓镰刀",
      tag: "收割 · 镰刀弧 · 高塔",
      desc: "1.3.1 收割/魂仓流派：4×魂仓 + 1×横扫镰刀 + 1×死神 → 7 猎首/6 群收仍锁猎首。4 猎首让词缀精英给的层数翻倍，6 猎首大镰清屏；四魂仓每层 +18% 镰刀弧（只有全局 damage_scale 按 200 层封顶）。四血税让前 200 层全伤 +4.95%/层、封顶 10.9×；收割冠给高层的攻速。主武器用音爆长鞭（soundbreaker，5 孔神器，不用换弹），词条按当前存档：4 攻速 + 2 攻击距离；同套 14 符不变，单发武器伤害 128.0，比双膛怒吼 137.1 少约 6.6%，但镰刀弧只看武器伤害、不逐发耗弹。四件全用 apex_amplify。",
      recommended: [
        {id: "bladegirl", reason: "暴击率 +6%、血契 +1；本模板用 4 暴虐、6 血契，正好利用她的暴击和血契。"},
        {id: "hammerman", reason: "受到伤害 -5%；血税挨一次打会掉 3 层，无本命需求时更稳。"},
        {id: "assassin", reason: "闪避次数 +1、自带刺客纹章；需要更多容错时可选。"},
      ],
      gear: [
        G("soundbreaker", ["sp_speed", "sp_speed", "sp_speed", "sp_speed", "sp_reach", "sp_reach"], "apex_amplify", "brutal", [
          R("soul_granary", "swift", "level_up"), R("soul_granary", "swift", "level_up"), R("soul_granary", "swift", "level_up"), R("soul_granary", "swift", "level_up"), R("reaper", "swift", "level_up"),
        ]),
        Object.assign(G("kettle_helm", ["sp_speed", "sp_speed", "sp_speed", "sp_life", "sp_life", "sp_life_pct"], "apex_amplify", "blood", [
          R("scythe_sweep", "wither", "level_up"), R("reap_crown", "wither", "level_up"), R("quick_harvest", "wither", "level_up"),
        ]), {set: "bloodmoon"}),
        Object.assign(G("mirror_cuirass", ["sp_speed", "sp_speed", "sp_speed", "sp_life", "sp_life", "sp_life_pct"], "apex_amplify", "blood", [
          R("boss_trophy", "wither", "level_up"), R("soul_reap", "brutal", "level_up"), R("blood_tithe", "brutal", "level_up"),
        ]), {set: "bloodmoon"}),
        Object.assign(G("plate_greaves", ["sp_speed", "sp_speed", "sp_life", "sp_life", "sp_life", "sp_life_pct"], "apex_amplify", "blood", [
          R("blood_tithe", "brutal", "level_up"), R("blood_tithe", "blood", "level_up"), R("blood_tithe", "ward", "level_up"),
        ]), {set: "bloodmoon"}),
        {base: "bloodmoon_wings", grade: 3, enhance: 0, apex: "", crest10: "", set: "bloodmoon", look: "", custom: "", lines: [], runes: []},
      ],
    },
  ];

  // Affix optimizer output: legal duplicates, sp_element preserved, weapon
  // optimization excludes defensive affixes by default. The old G() line
  // arrays above are kept as readable seeds; these override them at load.
  const optimizedLineIds = {
    "ice_execution": [
      ["sp_keen", "sp_close", "sp_close", "sp_close", {id:"sp_element", element:2}, "sp_finisher"],
      ["sp_keen", "sp_life", "sp_close", "sp_speed", "sp_finisher", "sp_finisher"],
      ["sp_keen", "sp_close", "sp_close", "sp_speed", "sp_finisher", "sp_speed"],
      ["sp_keen", "sp_finisher", "sp_close", "sp_speed", "sp_finisher", "sp_guard"],
    ],
    "element_reaction": [
      [{id:"sp_element", element:4}, "sp_element_dmg", "sp_element_dmg", "sp_element_dmg", "sp_element_dmg", "sp_keen"],
      ["sp_life", "sp_life", "sp_life", "sp_life_pct", "sp_life", "sp_element_dmg"],
      ["sp_element_dmg", "sp_life_pct", "sp_far", "sp_element_dmg", "sp_element_dmg", "sp_keen"],
      ["sp_element_dmg", "sp_element_dmg", "sp_guard", "sp_life", "sp_far", "sp_keen"],
    ],
    "swift_direct": [
      ["sp_keen", "sp_far", "sp_far", "sp_far", "sp_finisher", "sp_finisher"],
      ["sp_keen", "sp_life", "sp_far", "sp_speed", "sp_finisher", "sp_far"],
      ["sp_keen", "sp_speed", "sp_far", "sp_speed", "sp_finisher", "sp_finisher"],
      ["sp_keen", "sp_far", "sp_far", "sp_speed", "sp_finisher", "sp_guard"],
    ],
    "fire_poison": [
      [{id:"sp_element", element:1}, "sp_element_dmg", "sp_element_dmg", "sp_element_dmg", "sp_element_dmg", "sp_element_dmg"],
      ["sp_life", "sp_life", "sp_life", "sp_life_pct", "sp_life", "sp_life_pct"],
      ["sp_keen", "sp_far", "sp_element_dmg", "sp_element_dmg", "sp_element_dmg", "sp_keen"],
      ["sp_element_dmg", "sp_guard", "sp_far", "sp_life", "sp_element_dmg", "sp_keen"],
    ],
    "soul_contraption": [
      [{id:"sp_element", element:5}, "sp_element_dmg", "sp_element_dmg", "sp_element_dmg", "sp_element_dmg", "sp_keen"],
      ["sp_life", "sp_life", "sp_life", "sp_life_pct", "sp_life", "sp_element_dmg"],
      ["sp_element_dmg", "sp_life_pct", "sp_close", "sp_element_dmg", "sp_element_dmg", "sp_keen"],
      ["sp_element_dmg", "sp_element_dmg", "sp_guard", "sp_life", "sp_close", "sp_keen"],
    ],
    "contraption_turret": [
      ["sp_keen", "sp_close", "sp_close", "sp_close", {id:"sp_element", element:2}, "sp_finisher"],
      ["sp_keen", "sp_life", "sp_close", "sp_speed", "sp_finisher", "sp_finisher"],
      ["sp_keen", "sp_close", "sp_close", "sp_speed", "sp_finisher", "sp_speed"],
      ["sp_keen", "sp_finisher", "sp_close", "sp_speed", "sp_finisher", "sp_guard"],
    ],
    "iron_blood": [
      [{id:"sp_element", element:5}, "sp_close", "sp_close", "sp_finisher", "sp_close", "sp_keen"],
      ["sp_life", "sp_life", "sp_life", "sp_life", "sp_life", "sp_life"],
      ["sp_life", "sp_life", "sp_keen", "sp_life_pct", "sp_keen", "sp_life"],
      ["sp_life", "sp_life_pct", "sp_life_pct", "sp_life", "sp_keen", "sp_life_pct"],
    ],
    "extreme_engine": [
      ["sp_keen", "sp_close", "sp_close", "sp_close", {id:"sp_element", element:2}, "sp_finisher"],
      ["sp_keen", "sp_life", "sp_close", "sp_speed", "sp_finisher", "sp_finisher"],
      ["sp_keen", "sp_close", "sp_close", "sp_speed", "sp_finisher", "sp_speed"],
      ["sp_keen", "sp_finisher", "sp_close", "sp_speed", "sp_finisher", "sp_guard"],
    ],
    "terminal_hour": [
      ["sp_speed", "sp_speed", "sp_life", "sp_life", "sp_life", "sp_life_pct"],
      ["sp_speed", "sp_speed", "sp_speed", "sp_life", "sp_life", "sp_life_pct"],
      ["sp_speed", "sp_speed", "sp_speed", "sp_life", "sp_life", "sp_life_pct"],
      ["sp_speed", "sp_speed", "sp_speed", "sp_speed", "sp_life", "sp_life"],
    ],
  };
  const presetOptimizeGoals = {
    "ice_execution": "dps",
    "element_reaction": "element_safe",
    "swift_direct": "dps",
    "fire_poison": "element_safe",
    "soul_contraption": "element_safe",
    "contraption_turret": "dps",
    "iron_blood": "ehp",
    "extreme_engine": "dps",
    "terminal_hour": "dps",
    "harvest_soulgranary": "dps",
  };

  for (const preset of presets) {
    if (presetOptimizeGoals[preset.id]) preset.optimizeGoal = presetOptimizeGoals[preset.id];
    const plan = optimizedLineIds[preset.id];
    if (!plan) continue;
    preset.gear.forEach((gear, index) => {
      if (!plan[index]) return;
      gear.lines = plan[index].map(line => typeof line === "string"
        ? L(line)
        : Object.assign({roll: 1.2}, line));
    });
  }

  shopPerfectPresetCache = presets;
  return presets;
}

function shopPerfectPresetById(id) {
  const presets = shopPerfectPresetList();
  return presets.find(preset => preset.id === id) || presets[0] || null;
}
