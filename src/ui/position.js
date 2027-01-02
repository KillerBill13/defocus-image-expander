import { $ } from './dom.js';
import { axisBounds, axisFraction, axisOffset } from '../geometry.js';

// 控件记住相对于各侧可移动距离的比例。每幅图单独吸附到可达的整数坐标。
export function positionControl(change){
  const pad=$('pad'),field=pad.querySelector('.field-grid'),point=$('point');
  const axes=['x','y'];
  const input={x:$('offsetX'),y:$('offsetY')};
  const value={x:0,y:0},gap={x:0,y:0};
  let pointer=null;
  const offset=k=>axisOffset(value[k],gap[k]);
  function paint(editing){
    for(const k of axes){
      const el=input[k],{min,max}=axisBounds(gap[k]);
      el.min=min;el.max=max;el.disabled=!gap[k];
      const d=offset(k);
      if(editing!==el)el.value=d;
      point.style[k==='x'?'left':'top']=(50+50*axisFraction(d,gap[k]))+'%';
    }
    pad.disabled=!gap.x&&!gap.y;
    pad.classList.toggle('lock-x',!gap.x);
    pad.classList.toggle('lock-y',!gap.y);
    pad.setAttribute('aria-description','水平 '+offset('x')+' 像素，垂直 '+offset('y')+' 像素');
    $('center').disabled=!value.x&&!value.y;
  }
  function set(x,y,editing){
    const dirty=value.x!==x||value.y!==y;
    value.x=x;value.y=y;
    paint(editing);
    if(dirty)change();
  }
  function move(k,px,editing){
    const v=axisFraction(px,gap[k]);
    set(k==='x'?v:value.x,k==='y'?v:value.y,editing);
  }
  for(const k of axes){
    const el=input[k];
    el.oninput=()=>{
      if(Number.isFinite(el.valueAsNumber))move(k,el.valueAsNumber,el);
    };
    el.onblur=()=>paint();
    el.onkeydown=e=>{if(e.key==='Enter')el.blur();};
  }
  function seek(e){
    if(pointer!==e.pointerId)return;
    const r=field.getBoundingClientRect();
    const read=(k,t)=>{
      if(!gap[k])return value[k];
      const raw=2*t-1;
      const snap=Math.abs(raw)<.055?0:Math.abs(raw)>.96?Math.sign(raw):raw;
      return axisFraction(axisOffset(snap,gap[k]),gap[k]);
    };
    set(read('x',(e.clientX-r.left)/r.width),read('y',(e.clientY-r.top)/r.height));
  }
  pad.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||pad.matches(':disabled'))return;
    pointer=e.pointerId;
    pad.setPointerCapture(pointer);
    seek(e);
  };
  pad.onpointermove=seek;
  pad.onpointerup=e=>{seek(e);pointer=null;};
  pad.onlostpointercapture=pad.onpointercancel=()=>{pointer=null;};
  pad.onkeydown=e=>{
    const direction={ArrowLeft:['x',-1],ArrowRight:['x',1],ArrowUp:['y',-1],ArrowDown:['y',1]}[e.key];
    if(direction){
      e.preventDefault();
      const [k,step]=direction;
      if(gap[k])move(k,offset(k)+step*(e.shiftKey?10:1));
    }else if(e.key==='Home'){e.preventDefault();set(0,0);}
  };
  pad.onclick=e=>{if(!e.detail&&!e.pointerType)set(0,0);};
  $('center').onclick=()=>set(0,0);
  return {
    read:()=>({...value}),
    reset(){value.x=value.y=0;paint();},
    layout(g){
      gap.x=g?g.W-g.w:0;gap.y=g?g.H-g.h:0;
      paint(document.activeElement);
    }
  };
}
