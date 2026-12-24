function syncNote(text){document.querySelector('header span').textContent=text}
let shopExternalWriteBlock='正在检查游戏数据…'
function setShopExternalWriteBlock(reason){
 shopExternalWriteBlock=reason||''
 if(typeof shopOverlayOpen!=='undefined'&&shopOverlayOpen&&typeof shopRender==='function')shopRender()
}
function installData(payload){
 const oldKey=active?.k,oldFilter=filter.value,oldTag=crest.value,sel=document.body.classList.contains('detail')
 const groups=payload.groups
 if(groups.length!==5||groups.some(g=>!g.length))throw Error('Invalid guide')
 groups.forEach((g,i)=>{
 const prev=new Map(data[i].map(o=>[o.k,o]))
 for(const o of g){
 const prior=prev.get(o.k)
 if(prior?.n===o.n)o.vol=prior.vol
 if(i===3&&prior){o.g=prior.g;o.record=prior.record}
 // The live PCK sync payload only carries the five original groups and
 // predates the generated base-stat text; keep the embedded stat label
 // (and other display-only columns) when the same item is refreshed.
 if(prior&&prior.statsText&&!o.statsText)o.statsText=prior.statsText
 if(prior&&prior.weaponBook&&!o.weaponBook)o.weaponBook=prior.weaponBook
 if(prior&&prior.branchName&&!o.branchName){o.branch=prior.branch;o.branchName=prior.branchName;o.branchCrest=prior.branchCrest}
 o.tab=i;o.idx=norm([o.n,o.k,o.vol,o.g,o.d,o.c,o.extra,o.type,o.trait,o.statsText,o.branch,o.branchName,...o.a].join('|'))
 }
 })
 data.splice(0,5,...groups)
 gameVersion=payload.version
 document.querySelector('header small').textContent='装备大师 '+gameVersion
 nav();filter.value=oldFilter;crest.value=oldTag
 if(filter.selectedIndex<0)filter.selectedIndex=0
 if(crest.selectedIndex<0)crest.selectedIndex=0
 render(oldKey);if(!sel)document.body.classList.remove('detail')
 return true
}
function applySyncPayload(payload){
 const catalog=payload&&payload.catalog
 installData(payload)
 if(catalog){
  setShopExternalWriteBlock('')
  installWorkshopCatalog(catalog)
  syncNote('已同步本机游戏')
  if(typeof shopOverlayOpen!=='undefined'&&shopOverlayOpen&&typeof shopRequestRead==='function')shopRequestRead()
 }else{
  setShopExternalWriteBlock('工坊目录未更新，写入已禁用')
  syncNote('手册已更新，工坊目录未更新')
 }
 return !!catalog
}
