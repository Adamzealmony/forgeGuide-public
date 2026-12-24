const fs=require("fs"),m=fs.readFileSync(process.argv[2])
let i=m.readUInt32LE(32),count=m.readUInt32LE(i);i+=4
for(let j=0;j<count;j++){
let n=m.readUInt32LE(i);i+=4;let s=m.subarray(i,i+n).toString().replaceAll('\0','');i+=n;let a=m.readUInt32LE(i)+112,b=m.readUInt32LE(i+8);i+=36
if(!/^(i18n\/strings.zh.translation|project.binary|scripts\/(data|meta)\/(crest_catalog|gem_catalog|hidden_weapons|item_catalog|weapon_lines|meta_progress|forge_build|character_passives|weapon_book)\.gdc|scripts\/hero\/characters\/characters\.gdc|scripts\/spire\/(spire_affixes|spire_bases|spire_gear|spire_runes|spire_molds|spire_sets|spire_stones)\.gdc|scripts\/combat\/gem_engine\.gdc|scripts\/data\/balance\.gdc)$/.test(s))continue
if(a+b>m.length||b>5000000)throw Error('invalid size')
let d=m.subarray(a,a+b)
if(s.endsWith('.gdc'))d=m.readUInt32LE(a+8)?require('zlib').zstdDecompressSync(m.subarray(a+12,a+b),{maxOutputLength:24000000}):m.subarray(a+12,a+b)
fs.writeFileSync(s.split('/').pop(),d)}
