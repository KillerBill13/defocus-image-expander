import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const read=file=>readFileSync(file,'utf8').replace(/\r\n/g,'\n');

// 工程只使用相对路径的命名导入与声明式命名导出。按依赖顺序链接到闭包，
// 每个模块单独作用域。遇到不支持的语法由构建报错，产物不需要 eval 或动态 import。
function bundle(entry){
  const finished=new Map(),visiting=new Set(),blocks=[];
  function visit(file){
    if(finished.has(file))return finished.get(file);
    if(visiting.has(file))throw Error('循环依赖 '+file);
    if(!/^(src|vendor)\/[a-zA-Z0-9._/-]+\.js$/.test(file))throw Error('不支持的模块路径 '+file);
    visiting.add(file);
    const names=[];
    const content=read(file).replace(/^import\s*\{([^}\n]+)\}\s*from\s*['"](\..+?)['"];[ \t]*$/gm,(_,keys,rel)=>{
      const dep=visit(posix.normalize(posix.join(posix.dirname(file),rel)));
      for(const key of keys.split(',').map(x=>x.trim()).filter(Boolean)){
        if(!dep.names.includes(key))throw Error(file+' 引用不存在的导出 '+key);
      }
      return 'const {'+keys+'}='+dep.id+';';
    }).replace(/^export ((?:async )?function|class|const) ([A-Za-z_$][\w$]*)/gm,(_,decl,name)=>{
      names.push(name);return decl+' '+name;
    });
    visiting.delete(file);
    const id='__unit'+blocks.length;
    blocks.push('// '+file+'\nconst '+id+'=(()=>{\n'+content+'\nreturn {'+names.join(',')+'};\n})();');
    finished.set(file,{id,names});return {id,names};
  }
  visit(entry);
  const body="(()=>{\n'use strict';\n"+blocks.join('\n')+'\n})();';
  new Script(body,{filename:entry});
  if(/<\/script/i.test(body))throw Error('内嵌模块出现 script 闭合标签');
  return body;
}
const cms=process.argv.includes('--cms');
let bridge='';
if(cms){
  bridge='/*\n'+read('.cache/lcms.txt').replaceAll('*/','* /')+'\n*/\n'+read('.cache/lcms.js')+
    '\nglobalThis.defocusLittleCMS=makeLittleCMS;\n';
  if(/<\/script/i.test(bridge))throw Error('Little CMS 模块不能安全嵌入');
  new Script(bridge);
}
const parts={CONFIG:read('src/config.js'),STYLE:read('src/ui/app.css'),
  WORKER:bridge+bundle('src/worker.js'),UI:bundle('src/ui/app.js')};
let html=read('src/index.html');
for(const [name,content] of Object.entries(parts)){
  const key='/*'+name+'*/';
  if(html.split(key).length!==2)throw Error('模板插槽必须唯一 '+name);
  html=html.replace(key,()=>content);
}
if(cms)html=html.replace("script-src 'unsafe-inline' blob:","script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:");
if(/<script\b[^>]*\bsrc\s*=|<link\b[^>]*\bhref\s*=|@import\s/i.test(html))throw Error('产物引用了外部资源');
mkdirSync('dist',{recursive:true});
writeFileSync('dist/defocus.html',html);
console.log('dist/defocus.html · '+Buffer.byteLength(html)+' bytes'+(cms?' · Little CMS':''));
