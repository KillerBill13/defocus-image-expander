import { $, message } from './dom.js';
import { archive } from './zip.js';

export const sizeOf=b=>b<1048576?Math.max(1,Math.round(b/1024))+' KB':(b/1048576).toFixed(2)+' MB';

export function outputName(file,g,names){
  const source=Array.from(file.name.replace(/\.[^.]+$/,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')).slice(0,90).join('');
  const tag=g.mode==='blur'?'blur':(g.mode==='fill'?'fill_':'defocus_')+g.p+'x'+g.q;
  const base=source+'_'+tag;
  let name=base+'.png';
  for(let j=2;names.has(name.toLowerCase());j++)name=base+'-'+j+'.png';
  names.add(name.toLowerCase());
  return name;
}
function download(url,name){
  const a=document.createElement('a');
  a.download=name;a.href=url;document.body.append(a);a.click();a.remove();
}
export function save(list){
  if(list.length===1)return download(list[0].url,list[0].name);
  if(!list.length)return;
  try{
    const link=URL.createObjectURL(archive(list));
    download(link,'defocus-'+list.length+'.zip');
    setTimeout(()=>URL.revokeObjectURL(link),60000);
  }catch(e){message(e.message,true);}
}

async function walk(e,files){
  if(e.isFile)files.push(await new Promise((ok,no)=>e.file(ok,no)));
  else if(e.isDirectory){
    const reader=e.createReader();
    for(;;){
      const batch=await new Promise((ok,no)=>reader.readEntries(ok,no));
      if(!batch.length)break;
      for(const child of batch)await walk(child,files);
    }
  }
}
export function inputs(add,busy){
  function include(list,folder){
    if(busy())return;
    const files=Array.from(list).filter(f=>/\.(png|jpe?g|webp|jfif)$/i.test(f.name)&&
      !(folder&&/_(?:(?:defocus|fill)_\d+x\d+|blur)(?:-\d+)?\.png$/i.test(f.name)));
    if(!files.length)return message('没有找到可添加的 PNG、JPEG 或 WebP 图片',true);
    add(files);
  }
  $('pick').onclick=()=>$('fileInput').click();
  $('folder').onclick=()=>$('folderInput').click();
  for(const id of ['fileInput','folderInput'])$(id).onchange=e=>{
    include(e.target.files,id==='folderInput');e.target.value='';
  };
  let depth=0;
  window.addEventListener('dragenter',e=>{e.preventDefault();if(++depth>0&&!busy())$('veil').hidden=false;});
  window.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect=busy()?'none':'copy';});
  window.addEventListener('dragleave',()=>{if(--depth<=0){depth=0;$('veil').hidden=true;}});
  window.addEventListener('drop',async e=>{
    e.preventDefault();depth=0;$('veil').hidden=true;if(busy())return;
    const dt=e.dataTransfer,entries=Array.from(dt.items||[]).map(i=>i.webkitGetAsEntry?.()).filter(Boolean);
    const backup=Array.from(dt.files);
    try{
      if(entries.length){
        const files=[];for(const ent of entries)await walk(ent,files);
        include(files,entries.every(e=>e.isDirectory));
      }else include(backup,false);
    }catch{if(backup.length)include(backup,false);else message('无法读取文件夹，请点“选择文件夹”',true);}
  });
}
