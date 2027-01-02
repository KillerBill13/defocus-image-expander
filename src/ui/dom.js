export const $=id=>document.getElementById(id);
export const dimensionsText=(w,h)=>w+' × '+h;
const workerURL=URL.createObjectURL(new Blob([$('worker').textContent],{type:'text/javascript'}));
export const makeWorker=()=>new Worker(workerURL);

export function message(text='',error=false){
  const el=$('message');
  el.hidden=!text;
  el.textContent=text;
  el.classList.toggle('danger',error);
}
