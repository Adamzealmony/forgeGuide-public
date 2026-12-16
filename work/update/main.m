#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <Carbon/Carbon.h>
@interface Guide:NSObject<NSApplicationDelegate,WKScriptMessageHandler,WKNavigationDelegate>
@property(strong) NSStatusItem *item;
@property(strong) NSWindow *win;
@property(strong) WKWebView *web;
@property BOOL testing,syncing,shopTesting,writeTesting;
@property int verifyTries;
@property(copy) NSString *stamp;
@property(copy) NSString *catalogPath;
@end
static OSStatus shortcut(EventHandlerCallRef ref,EventRef ev,void *context){
 [(__bridge Guide*)context performSelector:@selector(toggle:) withObject:nil];return noErr;
}
@implementation Guide
-(void)applicationWillTerminate:(NSNotification*)n{
 if(self.catalogPath)[NSFileManager.defaultManager removeItemAtPath:self.catalogPath error:nil];
}
-(void)refresh{
 NSString *save=[NSString stringWithContentsOfFile:[@"~/Library/Application Support/Godot/app_userdata/GEARSMITH/legacy.cfg" stringByExpandingTildeInPath] encoding:NSUTF8StringEncoding error:nil];
 NSString *payload=@"null";
 if(save){
 NSRegularExpression *re=[NSRegularExpression regularExpressionWithPattern:@"(?m)^combos=(\\{(?:[^{}]|\\{[^{}]*\\})*\\})" options:0 error:nil];
 NSTextCheckingResult *match=[re firstMatchInString:save options:0 range:NSMakeRange(0,save.length)];
 if(match){
 NSString *body=[save substringWithRange:[match rangeAtIndex:1]];
 id records=[NSJSONSerialization JSONObjectWithData:[body dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
 if([records isKindOfClass:NSDictionary.class])payload=[[NSString alloc]initWithData:[NSJSONSerialization dataWithJSONObject:records options:0 error:nil] encoding:NSUTF8StringEncoding];
 }}
 [self.web evaluateJavaScript:[NSString stringWithFormat:@"refreshCombos(%@)",payload] completionHandler:nil];
}
-(void)syncGuide {
 if(self.syncing||!self.web||self.web.loading)return;
 NSString *path=[@"~/Library/Application Support/Steam/steamapps/common/GEARSMITH/GEARSMITH.app/Contents/Resources/GEARSMITH.pck" stringByExpandingTildeInPath];
 NSDictionary *attrs=[NSFileManager.defaultManager attributesOfItemAtPath:path error:nil];
 NSString *stamp=[NSString stringWithFormat:@"%@-%@",attrs[NSFileModificationDate],attrs[NSFileSize]];
 if([stamp isEqual:self.stamp])return;
 self.syncing=YES;
 [self.web evaluateJavaScript:@"syncNote('检查游戏版本…');setShopExternalWriteBlock('正在检查游戏数据…')" completionHandler:nil];
 dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
   NSTask *task=[NSTask new];task.launchPath=@"/usr/bin/python3";
   task.arguments=@[@"-B",@"-E",@"-s",[NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:@"sync/sync.py"]];
   NSPipe *p=[NSPipe pipe];task.standardOutput=p;task.standardError=[NSFileHandle fileHandleWithNullDevice];
    NSString *json=nil;
    NSData *catalogData=nil;
    BOOL catalogSupplied=NO;
    if([task launchAndReturnError:nil]){
     NSData *bytes=[p.fileHandleForReading readDataToEndOfFile];[task waitUntilExit];
     if(task.terminationStatus==0&&bytes.length>0){
      id payload=[NSJSONSerialization JSONObjectWithData:bytes options:0 error:nil];
      if(payload){
       json=[[NSString alloc]initWithData:bytes encoding:NSUTF8StringEncoding];
       id catalog=payload[@"catalog"];
       if(catalog){catalogSupplied=YES;catalogData=[NSJSONSerialization dataWithJSONObject:catalog options:0 error:nil];}
      }
     }
    }
    dispatch_async(dispatch_get_main_queue(),^{
      BOOL catalogFileReady=NO;
      if(catalogData)catalogFileReady=[catalogData writeToFile:self.catalogPath atomically:YES];
      else [NSFileManager.defaultManager removeItemAtPath:self.catalogPath error:nil];
      NSString *code=json?[NSString stringWithFormat:@"applySyncPayload(%@)",json]:@"syncNote('同步失败 · 沿用已有资料');setShopExternalWriteBlock('游戏资料同步失败，写入已禁用')";
     [self.web evaluateJavaScript:code completionHandler:^(id r,NSError *error){
      self.syncing=NO;
      if(json&&!error){
       self.stamp=stamp;[self refresh];
       if(catalogSupplied&&!catalogFileReady)[self.web evaluateJavaScript:@"setShopExternalWriteBlock('无法保存临时工坊目录，写入已禁用')" completionHandler:nil];
      }
      else [self.web evaluateJavaScript:@"syncNote('同步失败 · 沿用已有资料');setShopExternalWriteBlock('游戏资料同步失败，写入已禁用')" completionHandler:nil];
     if(self.testing){if(!self.stamp){NSLog(@"Sync failed %@",error);exit(1);}if(self.writeTesting)[self verifyWrite:self.web];else if(self.shopTesting)[self verifyShop:self.web];else [self verifyGuide:self.web];}
    }];
   });
 });
}

-(void)present{
 if(!self.testing)[self syncGuide];
 [self refresh];
 [NSApp activateIgnoringOtherApps:YES];[self.win makeKeyAndOrderFront:nil];
 [self.web evaluateJavaScript:@"q.focus();q.select();true" completionHandler:nil];
}
-(void)toggle:(id)sender{if(self.win.keyWindow&&self.win.visible)[self.win orderOut:nil];else [self present];}
-(BOOL)applicationShouldHandleReopen:(NSApplication*)app hasVisibleWindows:(BOOL)visible{[self present];return YES;}
-(void)pin:(NSMenuItem*)m{m.state=!m.state;self.win.level=m.state?NSFloatingWindowLevel:NSNormalWindowLevel;[NSUserDefaults.standardUserDefaults setBool:m.state forKey:@"pin"];}

-(void)runSaveArgs:(NSArray*)args input:(NSData*)input completion:(void(^)(NSString*))completion{
 dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{
  NSTask *task=[NSTask new];task.launchPath=@"/usr/bin/python3";
  NSMutableArray *argv=[NSMutableArray arrayWithObjects:@"-B",[[NSBundle mainBundle].resourcePath stringByAppendingPathComponent:@"sync/save_engine.py"],nil];
  [argv addObjectsFromArray:args];
  if(self.catalogPath&&[NSFileManager.defaultManager fileExistsAtPath:self.catalogPath])[argv addObjectsFromArray:@[@"--catalog",self.catalogPath]];
  task.arguments=argv;
  NSPipe *out=[NSPipe pipe];task.standardOutput=out;task.standardError=[NSFileHandle fileHandleWithNullDevice];
  NSPipe *in=nil;
  if(input){in=[NSPipe pipe];task.standardInput=in;}else task.standardInput=[NSFileHandle fileHandleWithNullDevice];
  NSString *text=nil;
  if([task launchAndReturnError:nil]){
   if(input){[[in fileHandleForWriting] writeData:input];[[in fileHandleForWriting] closeFile];}
   NSData *bytes=[out.fileHandleForReading readDataToEndOfFile];[task waitUntilExit];
   if(bytes.length)text=[[NSString alloc]initWithData:bytes encoding:NSUTF8StringEncoding];
  }
  if(!text){
   NSData *e=[NSJSONSerialization dataWithJSONObject:@{@"ok":@NO,@"error":@"无法读取存档服务"} options:0 error:nil];
   text=[[NSString alloc]initWithData:e encoding:NSUTF8StringEncoding];
  }
  dispatch_async(dispatch_get_main_queue(),^{completion(text);});
 });
}
-(void)handleSaveMessage:(NSDictionary*)body{
 NSString *action=body[@"action"];
 if(![action isKindOfClass:NSString.class])return;
  if([action isEqualToString:@"catalog"]){
   NSData *d=self.catalogPath?[NSData dataWithContentsOfFile:self.catalogPath]:nil;
   if(!d.length)d=[NSData dataWithContentsOfFile:[[[NSBundle mainBundle] resourcePath] stringByAppendingPathComponent:@"sync/spire_catalog.json"]];
  NSString *json=d.length?[[NSString alloc]initWithData:d encoding:NSUTF8StringEncoding]:@"null";
  [self.web evaluateJavaScript:[NSString stringWithFormat:@"installWorkshopCatalog(%@)",json] completionHandler:nil];
 }else if([action isEqualToString:@"read"]){
  [self runSaveArgs:@[@"--read"] input:nil completion:^(NSString *json){[self.web evaluateJavaScript:[NSString stringWithFormat:@"refreshSave(%@)",json] completionHandler:nil];}];
 }else if([action isEqualToString:@"apply"]){
  id spec=body[@"spec"];
  if(![NSJSONSerialization isValidJSONObject:spec]){
   [self.web evaluateJavaScript:@"refreshSave({ok:false,error:\"写入内容无效\"})" completionHandler:nil];
   return;
  }
  NSData *d=[NSJSONSerialization dataWithJSONObject:spec options:0 error:nil];
  [self runSaveArgs:@[@"--apply"] input:d completion:^(NSString *json){[self.web evaluateJavaScript:[NSString stringWithFormat:@"refreshSave(%@)",json] completionHandler:nil];}];
 }else if([action isEqualToString:@"restore"]){
  NSString *name=body[@"name"];
  if(![name isKindOfClass:NSString.class])name=@"";
  [self runSaveArgs:@[@"--restore",name] input:nil completion:^(NSString *json){[self.web evaluateJavaScript:[NSString stringWithFormat:@"refreshSave(%@)",json] completionHandler:nil];}];
 }else if([action isEqualToString:@"backup"]){
  [self runSaveArgs:@[@"--backup"] input:nil completion:^(NSString *json){[self.web evaluateJavaScript:[NSString stringWithFormat:@"refreshBackup(%@)",json] completionHandler:nil];}];
 }
}

-(void)userContentController:(WKUserContentController*)c didReceiveScriptMessage:(WKScriptMessage*)msg{
 if([msg.name isEqualToString:@"hide"]){[self.win orderOut:nil];return;}
 if([msg.name isEqualToString:@"save"]&&[msg.body isKindOfClass:NSDictionary.class]){[self handleSaveMessage:msg.body];}
}
-(void)applicationDidFinishLaunching:(NSNotification*)n{
 self.shopTesting=[NSProcessInfo.processInfo.arguments containsObject:@"--verify-shop"];
 self.writeTesting=[NSProcessInfo.processInfo.arguments containsObject:@"--verify-write"];
 self.testing=self.shopTesting||self.writeTesting||[NSProcessInfo.processInfo.arguments containsObject:@"--verify"];
 self.catalogPath=[NSTemporaryDirectory() stringByAppendingPathComponent:[NSString stringWithFormat:@"forgeguide-catalog-%d.json",NSProcessInfo.processInfo.processIdentifier]];
 NSMenu *main=[NSMenu new];NSMenu *edit=[NSMenu new];[main addItemWithTitle:@"编辑" action:nil keyEquivalent:@""].submenu=edit;
 for(NSArray *cmd in @[@[@"复制",@"copy:",@"c"],@[@"粘贴",@"paste:",@"v"],@[@"全选",@"selectAll:",@"a"],@[@"剪切",@"cut:",@"x"],@[@"关闭窗口",@"performClose:",@"w"],@[@"退出",@"terminate:",@"q"]])[edit addItemWithTitle:cmd[0] action:NSSelectorFromString(cmd[1]) keyEquivalent:cmd[2]];
 NSApp.mainMenu=main;
 NSWindow *w=[[NSWindow alloc]initWithContentRect:NSMakeRect(0,0,850,620) styleMask:NSWindowStyleMaskTitled|NSWindowStyleMaskClosable|NSWindowStyleMaskResizable|NSWindowStyleMaskMiniaturizable backing:NSBackingStoreBuffered defer:NO];
 self.win=w;w.title=@"锻炉手册 · GEARSMITH";w.releasedWhenClosed=NO;w.contentMinSize=NSMakeSize(380,400);w.appearance=[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];w.collectionBehavior=NSWindowCollectionBehaviorCanJoinAllSpaces|NSWindowCollectionBehaviorFullScreenAuxiliary;
 [w center];if(!self.testing)[w setFrameAutosaveName:@"GuideWindow"];
 WKWebViewConfiguration *config=[WKWebViewConfiguration new];[config.userContentController addScriptMessageHandler:self name:@"hide"];[config.userContentController addScriptMessageHandler:self name:@"save"];
 self.web=[[WKWebView alloc]initWithFrame:w.contentView.bounds configuration:config];self.web.navigationDelegate=self;w.contentView=self.web;
 NSURL *u=[NSBundle.mainBundle URLForResource:@"ForgeGuide" withExtension:@"html"];[self.web loadFileURL:u allowingReadAccessToURL:u];
 if(self.testing)return;
 self.item=[NSStatusBar.systemStatusBar statusItemWithLength:NSVariableStatusItemLength];self.item.button.title=@"锻炉";
 NSMenu *menu=[NSMenu new];self.item.menu=menu;
 EventHotKeyRef hk;EventHotKeyID ident={'FGui',1};EventTypeSpec type={kEventClassKeyboard,kEventHotKeyPressed};
 InstallApplicationEventHandler(shortcut,1,&type,(__bridge void*)self,NULL);
 OSStatus result=RegisterEventHotKey(kVK_ANSI_G,cmdKey|optionKey,ident,GetApplicationEventTarget(),0,&hk);
 [menu addItemWithTitle:result?@"打开手册（快捷键占用）":@"显示或隐藏手册    ⌥⌘G" action:@selector(toggle:) keyEquivalent:@""].target=self;
 NSMenuItem *pin=[menu addItemWithTitle:@"窗口置顶" action:@selector(pin:) keyEquivalent:@""];pin.target=self;
 if([NSUserDefaults.standardUserDefaults boolForKey:@"pin"])[self pin:pin];
 [menu addItem:NSMenuItem.separatorItem];[menu addItemWithTitle:@"退出锻炉手册" action:@selector(terminate:) keyEquivalent:@"q"];
 NSLog(@"Guide shortcut result %d",(int)result);[self present];
}
-(void)webView:(WKWebView*)view didFinishNavigation:(WKNavigation*)nav{
 if(!self.testing){[self present];return;}
 [self syncGuide];
}
-(void)verifyShop:(WKWebView*)view{
 NSString *test=@"(()=>{if(typeof shopCatalog==='undefined'||!shopCatalog||typeof shopSave==='undefined'||!shopSave||!shopSave.ok)return 'wait';if(!document.getElementById('shopBtn')||!document.getElementById('shop')||!document.getElementById('shopBackup')||typeof shopRequestBackup!=='function')return 'missing';if(window.__buildPollTest){const t=window.__buildPollTest;if(t.stage==='delay'){if(Date.now()-t.start<1500)return 'wait';shopSwitch('build');shopBuildMode='combo';shopBuildComboFilter='毒';shopRender();const p=document.getElementById('shopBuildComboSearch');if(!p)return 'poll-input';p.value='雷';shopBuildComboWatch();t.stage='poll';t.start=Date.now();t.initial=p.value;return 'wait';}const input=document.getElementById('shopBuildComboSearch');if(!input)return 'poll-missing';const rows=document.querySelectorAll('#shopBuildComboList .buildComboItem').length;if(shopBuildComboFilter==='雷'&&rows>0&&rows<(data[3]||[]).length){shopBuildComboWatchStop();delete window.__buildPollTest;shopBuildComboFilter='';shopCloseShop();return 'ok '+shopSave.spire.gear.length+'/'+shopSave.spire.runes.length+' '+shopCatalog.version;}if(Date.now()-t.start>2500){shopBuildComboWatchStop();return 'poll-timeout';}return 'wait';}const __floor=Number(shopSave.spire.best_floor)||0;shopSave.spire.best_floor=199;shopUpdateEntry();const __lockBtn=document.getElementById('shopBtn'),__lockHint=document.getElementById('shopLockHint');if(!__lockBtn||!__lockBtn.disabled||!__lockHint||__lockHint.hidden||!/200/.test(__lockHint.textContent)||!/199/.test(__lockHint.textContent))return 'workshop-lock-under';shopOpenShop();if(!document.getElementById('shop').hidden)return 'workshop-lock-open';shopSave.spire.best_floor=200;shopUpdateEntry();if(__lockBtn.disabled||!__lockHint.hidden)return 'workshop-lock-at';shopSave.spire.best_floor=__floor;shopUpdateEntry();shopOpenShop();if(document.getElementById('shop').hidden)return 'not-open';shopSwitch('warehouse');if(!/武器|头盔|护甲|靴子/.test(document.getElementById('shopBody').innerText))return 'warehouse';const __wList=document.querySelector('.shopList');if(!__wList)return 'warehouse-list';__wList.scrollTop=120;const __wPos=__wList.scrollTop;if(!__wPos)return 'warehouse-scroll-range';const __wUid=shopSave.spire.gear[Math.min(5,shopSave.spire.gear.length-1)].uid;shopSelectGear(__wUid);const __wAfter=document.querySelector('.shopList');if(!__wAfter||__wAfter.scrollTop!==__wPos)return 'warehouse-scroll';shopSwitch('create');if(!/装备工坊/.test(document.getElementById('shopBody').innerText))return 'create';const __en=shopCreate.enhance;shopCreate.enhance=0;shopRender();if(document.querySelectorAll('#shopBody .lineRow').length||document.querySelectorAll('#shopBody .shopSocketRow').length||document.getElementById('shopCreateApexRow')||document.getElementById('shopCreateCrest10Row'))return 'link-create-0';shopCreate.enhance=shopMaxEnhance();shopRender();const __enCounts=shopCountsForEnhance(shopCreate.enhance);if(document.querySelectorAll('#shopBody .lineRow').length!==__enCounts.lines||document.querySelectorAll('#shopBody .shopSocketRow').length!==__enCounts.sockets||!document.getElementById('shopCreateApexRow')||!document.getElementById('shopCreateCrest10Row'))return 'link-create-max';shopCreate.enhance=__en;shopRender();const __ruleOrig=JSON.parse(JSON.stringify(shopCreate));const __ruleMelee=Object.keys(shopCatalog.items).find(k=>{const it=shopCatalog.items[k];return it.slot==='weapon'&&!it.material&&!shopCatalog.spire.rangedKinds.includes(it.kind);});const __ruleRanged=Object.keys(shopCatalog.items).find(k=>{const it=shopCatalog.items[k];return it.slot==='weapon'&&!it.material&&shopCatalog.spire.rangedKinds.includes(it.kind);});const __ruleHead=Object.keys(shopCatalog.items).find(k=>{const it=shopCatalog.items[k];return it.slot==='head'&&!it.material;});if(!__ruleMelee||!__ruleRanged||!__ruleHead)return 'rule-bases';shopCreate.enhance=shopMaxEnhance();shopCreatePreview=null;shopCreate.slot='weapon';shopCreate.base=__ruleMelee;shopCreate.apex='';shopRender();if(Array.from(document.querySelector('#shopBody .lineRow select').options).some(o=>o.value==='sp_far'))return 'rule-melee-ranged';shopCreateLine(0,'sp_far');if(shopCreate.lines[0].id==='sp_far')return 'rule-force-line';shopCreate.base=__ruleRanged;shopRender();if(!Array.from(document.querySelector('#shopBody .lineRow select').options).some(o=>o.value==='sp_far'))return 'rule-ranged-missing';shopCreate.slot='head';shopCreate.base=__ruleHead;shopRender();const __ruleArmorOpts=Array.from(document.querySelector('#shopBody .lineRow select').options);if(__ruleArmorOpts.some(o=>o.value==='sp_element'))return 'rule-armor-element';if(Array.from(document.querySelector('#shopCreateApexRow select').options).some(o=>o.value==='apex_volley'))return 'rule-apex-armor';if(!__ruleArmorOpts.some(o=>o.value==='sp_far'))return 'rule-armor-ranged';const __ruleLoadout=shopSave.spire.loadout.weapon;shopSave.spire.loadout.weapon=0;shopRender();if(!Array.from(document.querySelector('#shopBody .lineRow select').options).some(o=>o.value==='sp_far'))return 'rule-armor-no-weapon';if(!/护甲不校验当前武器类型/.test(document.getElementById('shopBody').innerText))return 'rule-armor-hint';shopSave.spire.loadout.weapon=__ruleLoadout;shopRender();shopCreate.slot='weapon';shopCreate.base=__ruleRanged;shopRender();shopCreate.lines[0].id='sp_element';shopCreate.lines[1].id='sp_element';shopRender();if(shopCreate.lines.filter(l=>l.id==='sp_element').length!==1)return 'rule-unique';const __ruleRows=document.querySelectorAll('#shopBody .lineRow select');if(Array.from(__ruleRows[1].options).some(o=>o.value==='sp_element'))return 'rule-unique-option';shopCreate.base=__ruleMelee;shopCreate.apex='apex_volley';shopRender();if(shopCreate.apex==='apex_volley')return 'rule-apex-melee';if(Array.from(document.querySelector('#shopCreateApexRow select').options).some(o=>o.value==='apex_volley'))return 'rule-apex-option';shopCreate.base=__ruleRanged;shopCreate.apex='';shopRender();if(!Array.from(document.querySelector('#shopCreateApexRow select').options).some(o=>o.value==='apex_volley'))return 'rule-apex-ranged';shopCreate=JSON.parse(JSON.stringify(__ruleOrig));shopCreatePreview=null;shopRender();shopSwitch('runes');shopRunePreviewBuild();if(!shopRunePreview||shopRunePreview.runes.length!==1)return 'rune-workshop';shopRunePreview=null;const __rGrade=shopRune.grade,__rEffect=shopRune.effect,__rEffectCrest=shopRune.effect_crest;shopRune.grade=shopLegendRuneGrade();shopRune.effect=Object.keys(shopCatalog.spire.runeEffects).find(k=>k!==shopAnyCrestEffect());shopRune.effect_crest='';shopRender();if(document.getElementById('shopRuneEffectCrestRow'))return 'link-rune-effect';shopRune.effect=shopAnyCrestEffect();shopRender();if(!document.getElementById('shopRuneEffectCrestRow'))return 'link-rune-any';shopRune.grade=shopRuneCrestMinGrade();shopRender();if(document.getElementById('shopRuneEffectRow')||document.getElementById('shopRuneEffectCrestRow'))return 'link-rune-grade';shopRune.grade=__rGrade;shopRune.effect=__rEffect;shopRune.effect_crest=__rEffectCrest;shopRender();shopSwitch('build');shopBuildMode='combo';if(!shopBuildCombos.length)shopBuildCombos=[data[3][0].k];shopBuildCrestTargets={};shopBuildRecommendBases=false;shopRender();shopBuildPreviewBuild();if(!shopBuildPreview||shopBuildPreview.spec.gear.length!==4)return 'no-plan';if(!shopBuildPreview.runes||shopBuildPreview.runes.length!==12)return 'runes';if(!shopBuildPreview.spec.runes||shopBuildPreview.spec.runes.length!==12)return 'new-runes';if(shopBuildPreview.spec.gear.some(g=>!g.sockets||g.sockets.length!==3))return 'sockets';const counts={};for(const id of shopBuildPreview.crest10)counts[id]=(counts[id]||0)+1;for(const r of shopBuildPreview.runes)for(const id of shopRuneCrests(r))counts[id]=(counts[id]||0)+1;if((shopBuildPreview.combos||[]).some(c=>!shopComboActive(c,counts)))return 'combo-not-met';const __bPlanText=shopBuildPlanText(shopBuildPreview);if(!/【ForgeGuide 一键流派】/.test(__bPlanText)||!/目标共鸣/.test(__bPlanText)||!/推荐符文/.test(__bPlanText)||!/结果纹章/.test(__bPlanText))return 'build-plan-text';const __bPlanArea=document.getElementById('shopBuildPlanTextArea');if(!__bPlanArea||__bPlanArea.value!==__bPlanText)return 'build-plan-textarea';if(!Array.from(document.querySelectorAll('#shopBuildPreview button')).some(b=>/shopBuildCopyText/.test(b.getAttribute('onclick')||'')))return 'build-copy-button';const __oldExec=document.execCommand;let __execCmd='';document.execCommand=cmd=>{__execCmd=cmd;return true;};let __copyOk=false;shopBuildCopyFallback('复制测试',ok=>{__copyOk=ok;});document.execCommand=__oldExec;if(!__copyOk||__execCmd!=='copy')return 'build-copy-fallback';if(!document.getElementById('shopBuildComboSearch')||!document.getElementById('shopBuildTargetCard')||!document.getElementById('shopBuildSuggestions')||!document.querySelectorAll('.buildCrestItem').length)return 'build-filter-ui';const __bCrestSel=document.querySelector('.buildCrestItem select');if(!__bCrestSel||getComputedStyle(__bCrestSel).maxWidth!=='none')return 'build-crest-select-width';const __bComboCheck=document.querySelector('.buildComboItem input');if(!__bComboCheck||getComputedStyle(__bComboCheck).flexGrow!=='0')return 'build-combo-checkbox';const __bScrollList=document.querySelector('.buildComboList');if(!__bScrollList)return 'build-scroll-list';__bScrollList.scrollTop=150;const __bScrollPos=__bScrollList.scrollTop;if(!__bScrollPos)return 'build-scroll-range';const __bScrollCombo=(data[3]||[]).find(o=>!shopBuildCombos.includes(o.k));if(!__bScrollCombo)return 'build-scroll-combo';shopBuildToggleCombo(__bScrollCombo.k,true);const __bScrollAfter=document.querySelector('.buildComboList');if(!__bScrollAfter||__bScrollAfter.scrollTop!==__bScrollPos)return 'build-scroll';shopBuildToggleCombo(__bScrollCombo.k,false);shopBuildComboFilter='';shopRender();const __bSearchNode=document.getElementById('shopBuildComboSearch');if(!__bSearchNode||!/shopBuildComboWatch/.test(__bSearchNode.getAttribute('onfocus')||''))return 'build-search-watch';shopBuildComboSearchInput({isComposing:true},{value:'冰霜'});if(shopBuildComboFilter!=='冰霜')return 'build-search-ime';if(document.getElementById('shopBuildComboSearch')!==__bSearchNode)return 'build-search-rerender';if(!document.querySelectorAll('#shopBuildComboList .buildComboItem').length||document.querySelectorAll('#shopBuildComboList .buildComboItem').length>=(data[3]||[]).length)return 'build-search-rows';shopBuildComboFilter='';shopRender();shopBuildComboCompositionEnd({value:'冰露',isConnected:false});if(shopBuildComboFilter!=='冰露')return 'build-search-compositionend';shopBuildComboFilter='';shopRender();shopBuildCombos=[];shopBuildCrestTargets={};shopRender();const __bNearCombo=shopBuildSuggestions({venom:4,flame:1});if(!__bNearCombo.combos.some(s=>s.combo.k===data[3][0].k))return 'build-near-combo';const __bNearBond=shopBuildSuggestions({venom:3});if(!__bNearBond.bonds.some(s=>s.id==='venom'&&s.next===4))return 'build-near-bond';const __bOld={combos:shopBuildCombos.slice(),crests:JSON.parse(JSON.stringify(shopBuildCrestTargets)),recommend:shopBuildRecommendBases,preview:shopBuildPreview};shopBuildCombos=[data[3][0].k,data[3][1].k];shopBuildCrestTargets={};shopBuildRecommendBases=false;shopBuildPreview=null;shopRender();shopBuildPreviewBuild();if(!shopBuildPreview)return 'build-multi-plan';const __bMulti=shopBuildCounts(shopBuildPreview);if(!(shopBuildPreview.combos||[]).every(c=>shopComboActive(c,__bMulti)))return 'build-multi-combo';if(!Object.entries(shopBuildPreview.target||{}).every(([id,n])=>(__bMulti[id]||0)>=n))return 'build-multi-target';const __bCrestId=(Object.keys(shopBuildPreview.target||{})[0]||'');if(!__bCrestId)return 'build-target-empty';shopBuildCombos=[data[3][0].k];shopBuildCrestTargets={};shopBuildCrestTargets[__bCrestId]=6;shopRender();shopBuildPreviewBuild();if(!shopBuildPreview)return 'build-crest-plan';const __bCrest=shopBuildCounts(shopBuildPreview);if((__bCrest[__bCrestId]||0)<6)return 'build-crest-target';if(!(shopBuildPreview.combos||[]).every(c=>shopComboActive(c,__bCrest)))return 'build-crest-combo';shopBuildCrestTargets={};shopBuildCombos=[data[3][0].k];shopBuildRecommendBases=true;shopRender();shopBuildPreviewBuild();if(!shopBuildPreview||!shopBuildPreview.baseRecommended)return 'build-rec-plan';const __bRec=shopBuildCounts(shopBuildPreview);if(!(shopBuildPreview.combos||[]).every(c=>shopComboActive(c,__bRec)))return 'build-rec-combo';const __runeOld={req:JSON.parse(JSON.stringify(shopBuildRuneReq)),picker:shopBuildRunePickerSlot,filter:shopBuildRunePickerFilter,group:shopBuildRunePickerGroup,combos:shopBuildCombos.slice(),crests:JSON.parse(JSON.stringify(shopBuildCrestTargets)),recommend:shopBuildRecommendBases,preview:shopBuildPreview};shopBuildRuneReq={};shopBuildRunePickerSlot='';shopBuildRunePickerFilter='';shopBuildRunePickerGroup='';shopBuildCombos=[data[3][0].k];shopBuildCrestTargets={};shopBuildRecommendBases=false;shopBuildPreview=null;shopRender();shopBuildAddRuneReq('weapon','fire');shopBuildAddRuneReq('weapon','fire');shopBuildAddRuneReq('weapon','fire');shopBuildAddRuneReq('weapon','fire');if((shopBuildRuneReq.weapon||[]).length!==3)return 'build-rune-max';shopBuildClearRuneReq();if((shopBuildRuneReq.weapon||[]).length)return 'build-rune-clear';shopBuildAddRuneReq('weapon','fire');shopBuildAddRuneReq('head','poison');if(document.querySelectorAll('.buildRuneChip').length!==2||document.querySelectorAll('.buildRuneGear').length!==4)return 'build-rune-ui';shopBuildSetRunePicker('weapon');if(!document.getElementById('shopBuildRunePicker')||!document.getElementById('shopBuildRunePickerSearch')||!document.getElementById('shopBuildRuneGroup')||!document.querySelectorAll('#shopBuildRuneList .buildRuneOption').length)return 'build-rune-picker';if(!Array.from(document.querySelectorAll('#shopBuildRuneList .buildRuneOption')).some(row=>/本体/.test(row.innerText)))return 'build-rune-row';shopBuildRunePickerSearch('烈焰');if(!document.querySelectorAll('#shopBuildRuneList .buildRuneOption').length)return 'build-rune-search';shopBuildRunePickerSearch('');shopBuildRunePickerGroupChange('元素符文');const __runeGroupRows=document.querySelectorAll('#shopBuildRuneList .buildRuneOption');if(!__runeGroupRows.length||Array.from(__runeGroupRows).some(row=>!/元素符文/.test(row.innerText)))return 'build-rune-group';shopBuildRunePickerGroupChange('');shopBuildSetRunePicker('weapon');shopBuildPreviewBuild();if(!shopBuildPreview)return 'build-rune-plan';const __runePlan=shopBuildPreview;if(!(__runePlan.runeRequired&&(__runePlan.runeRequired.weapon||[]).includes('fire')&&(__runePlan.runeRequired.head||[]).includes('poison')))return 'build-rune-required';if(!__runePlan.runes.slice(0,3).some(r=>r.key==='fire')||!__runePlan.runes.slice(3,6).some(r=>r.key==='poison'))return 'build-rune-placed';const __runeCounts=shopBuildCounts(__runePlan);if(!(__runePlan.combos||[]).every(c=>shopComboActive(c,__runeCounts)))return 'build-rune-combo';if(!Object.entries(__runePlan.target||{}).every(([id,n])=>(__runeCounts[id]||0)>=n))return 'build-rune-target';if(!/必须基础符文/.test(shopBuildPlanText(__runePlan)))return 'build-rune-text';shopBuildRecommendBases=true;shopBuildPreview=null;shopRender();shopBuildPreviewBuild();if(!shopBuildPreview||!shopBuildPreview.runes.slice(0,3).some(r=>r.key==='fire')||!shopBuildPreview.runes.slice(3,6).some(r=>r.key==='poison'))return 'build-rune-recommend';const __runeRecCounts=shopBuildCounts(shopBuildPreview);if(!(shopBuildPreview.combos||[]).every(c=>shopComboActive(c,__runeRecCounts))||!Object.entries(shopBuildPreview.target||{}).every(([id,n])=>(__runeRecCounts[id]||0)>=n))return 'build-rune-recommend-target';shopBuildRuneReq=__runeOld.req;shopBuildRunePickerSlot=__runeOld.picker;shopBuildRunePickerFilter=__runeOld.filter;shopBuildRunePickerGroup=__runeOld.group;shopBuildCombos=__runeOld.combos;shopBuildCrestTargets=__runeOld.crests;shopBuildRecommendBases=__runeOld.recommend;shopBuildPreview=__runeOld.preview;shopRender();shopBuildCombos=[];shopBuildCrestTargets={};shopBuildRecommendBases=false;shopBuildPreview=null;shopRender();shopBuildAutoCombo(data[3][0].k);if(!shopBuildCombos.includes(data[3][0].k)||!shopBuildPreview)return 'build-auto-combo';shopBuildAutoBond('venom',2);if(shopBuildCrestTargets.venom!==2)return 'build-auto-bond';const __bMode=shopBuildMode;shopBuildMode='upgrade';shopBuildPreview=null;shopBuildPreviewBuild();if(!shopBuildPreview)return 'build-upgrade-plan';const __bUpText=shopBuildPlanText(shopBuildPreview);if(!/升级当前配装/.test(__bUpText)||!/克隆当前符文/.test(__bUpText))return 'build-upgrade-text';shopBuildMode=__bMode;shopBuildPreview=null;shopBuildCombos=__bOld.combos;shopBuildCrestTargets=__bOld.crests;shopBuildRecommendBases=__bOld.recommend;shopBuildPreview=__bOld.preview;shopBuildComboFilter='';shopRender();shopSwitch('save');if(!/余烬/.test(document.getElementById('shopBody').innerText))return 'save';const __g=shopSave.gameRunning;shopSave.gameRunning=false;if(shopWriteBlockReason())return 'gate-open';setShopExternalWriteBlock('测试阻断');if(!shopWriteBlocked()||!/测试阻断/.test(shopWriteBlockReason()))return 'gate-block';setShopExternalWriteBlock('');const __ws=shopSave.writeSupported,__wr=shopSave.writeBlockedReason,__wm=shopSave.writeMode,__wn=shopSave.writeNotice;shopSave.writeSupported=false;shopSave.writeBlockedReason='测试版本';if(!/测试版本/.test(shopWriteBlockReason()))return 'gate-version';shopSave.writeSupported=true;shopSave.writeBlockedReason='';shopSave.writeMode='compatible';shopSave.writeNotice='兼容测试';if(!/兼容测试/.test(shopWriteNotice())||shopWriteBlockReason()||!/兼容模式/.test(shopStateText()))return 'gate-compatible';shopSave.writeSupported=__ws;shopSave.writeBlockedReason=__wr;shopSave.writeMode=__wm;shopSave.writeNotice=__wn;shopSave.gameRunning=__g;shopBuildComboWatchStop();window.__buildPollTest={stage:'delay',start:Date.now()};return 'wait';})()";
 [view evaluateJavaScript:test completionHandler:^(id r,NSError *e){
  if(e){NSLog(@"Shop verification error %@",e);exit(1);}
  if([r isEqualToString:@"wait"]){if(++self.verifyTries>100){NSLog(@"Shop verification timeout");exit(1);}dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(150*NSEC_PER_MSEC)),dispatch_get_main_queue(),^{[self verifyShop:view];});return;}
  NSString *text=[r isKindOfClass:NSString.class]?r:@"";
  NSLog(@"Shop verification %@",text);
  exit([text hasPrefix:@"ok"]?0:1);
 }];
}
-(void)verifyWrite:(WKWebView*)view{
 NSString *test=@"(()=>{if(typeof shopSave==='undefined'||!shopSave)return 'wait';if(shopSave.ok===false)return 'error '+(shopSave.error||'unknown');if(!shopSave.ok)return 'wait';if(!shopSave.savePath.startsWith('/tmp/'))return 'unsafe '+shopSave.savePath;if(shopSave.gameRunning)return 'game-running';if(typeof window.__shopBackupCount==='undefined'){window.__shopBackupCount=(shopSave.backups||[]).length;const b=document.getElementById('shopBackup');if(!b)return 'backup-button';b.click();return 'wait';}if(typeof window.__shopBackupDone==='undefined'){if((shopSave.backups||[]).length<=window.__shopBackupCount)return 'wait';const n=document.getElementById('shopNotice')?document.getElementById('shopNotice').textContent:'';if(!/已备份当前存档/.test(n))return 'backup-notice';window.__shopBackupDone=true;}if(typeof window.__shopWriteBefore==='undefined'){window.__shopWriteBefore=shopSave.spire.gear_count;shopBuildMode='combo';shopBuildPreviewBuild();if(!shopBuildPreview)return 'no-plan '+(document.getElementById('shopNotice')?document.getElementById('shopNotice').textContent:'');shopBuildCommit();return 'wait';}if(shopSave.backup&&shopSave.spire.gear_count>window.__shopWriteBefore)return 'ok '+shopSave.spire.gear_count+'/'+shopSave.spire.runes.length+' '+shopSave.backup;return 'wait';})()";
 [view evaluateJavaScript:test completionHandler:^(id r,NSError *e){
  if(e){NSLog(@"Shop write verification error %@",e);exit(1);}
  if([r isEqualToString:@"wait"]){if(++self.verifyTries>200){NSLog(@"Shop write verification timeout");exit(1);}dispatch_after(dispatch_time(DISPATCH_TIME_NOW,(int64_t)(200*NSEC_PER_MSEC)),dispatch_get_main_queue(),^{[self verifyWrite:view];});return;}
  NSString *text=[r isKindOfClass:NSString.class]?r:@"";
  NSLog(@"Shop write verification %@",text);
  exit([text hasPrefix:@"ok"]?0:1);
 }];
}
-(void)verifyGuide:(WKWebView*)view{
 NSString *test=@"(()=>{let log=[];const ok=b=>{if(!b)throw Error(info.innerText)};log.push(gameVersion);ok(document.querySelector('header span').textContent.includes('已同步'));ok(tab===3&&rows.length===85&&source.startsWith('本次'));filter.value='已探索';crest.value='烈焰';render();ok(rows.length>0&&active.g==='已探索'&&active.a.includes('烈焰'));ok(info.innerText.includes('已探索'));related(0);ok(rows.length>0);back();ok(crest.value==='烈焰'&&active.g==='已探索'&&active.a.includes('烈焰'));log.push(active.n);change(0);ok(rows.length===1248);q.value='寒冰';render();ok(active.k==='frost');level=2;show();ok(info.innerText.includes('冻结 2 秒'));log.push(active.n);change(1);ok(rows.length===131);q.value='新月弓';render();ok(info.innerText.includes('不计入'));log.push(active.n);jump(2,'bow');ok(active.ids.length===4&&info.innerText.includes('苍穹弓'));log.push(active.n);back();ok(active.k==='crescent_bow');change(2);ok(rows.length===24);q.value='keyboard';render();ok(active.c.includes('8 局'));log.push(active.n);change(0);for(let i=0;i<5;i++){tab=i;for(let o of data[i]){active=o;show();ok(!info.textContent.includes('undefined')&&!info.textContent.includes('{0}'))}}change(4);ok(rows.length===46);q.value='烈焰';render();ok(active.k==='flame');ok(info.innerText.includes('燃烧持续 +2 秒'));log.push(active.n);q.value='';render();const __imeRows=rows,__imeActive=active;if(!fgImeComposing({isComposing:true})||!fgImeComposing({keyCode:229})||fgImeComposing({}))throw Error('IME helper failed');const __imeEv=new Event('input',{bubbles:true});__imeEv.isComposing=true;q.dispatchEvent(__imeEv);if(rows!==__imeRows||active!==__imeActive)throw Error('composing input triggered guide render');q.dispatchEvent(new Event('compositionend',{bubbles:true}));if(rows===__imeRows)throw Error('compositionend did not refresh guide');return log.join(' ');})()";
 [view evaluateJavaScript:test completionHandler:^(id r,NSError *e){NSLog(@"Verification %@ %@",r,e);exit((e||!r)?1:0);}];
}
@end
int main(){@autoreleasepool{NSApplication *app=NSApplication.sharedApplication;Guide *delegate=[Guide new];app.delegate=delegate;[app run];return 0;}}
