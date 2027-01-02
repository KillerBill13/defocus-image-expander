import { $ } from './dom.js';
import { gcd, geometry } from '../geometry.js';
import { positionControl } from './position.js';

export function settings(change){
  const position=positionControl(change);
  const presets=Array.from(document.querySelectorAll('[data-size]'));
  const colors=Array.from(document.querySelectorAll('[name="fill"]'));
  const pairs=['size','frac','soft'];
  const mode=()=>$('blurOnly').checked?'blur':$('simple').checked?'fill':'expand';
  const selected=()=>colors.find(el=>el.checked).value;
  const hex=()=>$('hex').value.replace(/^#?/,'#');

  function read(){
    const fill=selected()==='custom'?hex():selected();
    return {...position.read(),mode:mode(),rw:+$('rw').value,rh:+$('rh').value,
      size:+$('size').value,exact:$('exact').value==='exact',fill,
      frac:+$('frac').value/100,soft:+$('soft').value,
      approx:$('approx').checked,tagSRGB:$('tagSRGB').checked,
      dither:$('dither').checked,high:$('high').checked,memory:+$('memory').value};
  }
  function valid(){
    return ['rw','rh','sizeValue','fracValue','softValue','hex'].every(id=>!$(id).willValidate||$(id).validity.valid);
  }
  function sync(){
    const full=mode()==='blur',simple=mode()==='fill';
    $('canvasGroup').disabled=$('positionGroup').disabled=full;
    $('blurGroup').disabled=$('approx').disabled=simple;
    $('dither').disabled=simple||$('high').checked;
    $('fillGroup').hidden=$('fillGroup').disabled=!simple;
    $('customFill').hidden=$('hex').disabled=selected()!=='custom';
    $('swatch').style.backgroundColor=$('color').value;
    const w=+$('rw').value,h=+$('rh').value;
    const ok=w>0&&h>0&&Number.isInteger(w)&&Number.isInteger(h);
    const k=ok?gcd(w,h):1;
    $('ratio').textContent=ok?w/k+' : '+h/k:'';
    for(const b of presets){
      const [a,d]=b.dataset.size.split(',').map(Number);
      b.setAttribute('aria-pressed',String(ok&&a*h===d*w));
    }
  }
  function layout(w,h){
    let g;
    if(w&&h&&mode()!=='blur'){
      try{g=geometry(w,h,read());}catch{/* 由预览显示尺寸错误。 */}
    }
    position.layout(g);
  }
  function update(){sync();change();}
  function setPair(id,n){
    $(id).value=n;
    $(id+'Value').value=Number($(id).value);
  }
  for(const id of pairs){
    const slider=$(id),num=$(id+'Value');
    slider.oninput=()=>{setPair(id,slider.value);update();};
    num.oninput=()=>{
      if(num.validity.valid)slider.value=num.value;
      update();
    };
    num.onblur=()=>{
      if(!num.validity.valid){
        setPair(id,Number.isFinite(num.valueAsNumber)?num.value:slider.value);
        update();
      }
    };
    num.onkeydown=e=>{if(e.key==='Enter')num.blur();};
  }
  for(const id of ['rw','rh','high','dither','approx','tagSRGB','memory','exact'])$(id).oninput=update;
  for(const b of colors)b.oninput=update;
  $('color').oninput=()=>{$('hex').value=$('color').value.toUpperCase();update();};
  $('hex').oninput=()=>{
    if($('hex').validity.valid)$('color').value=hex();
    update();
  };
  $('hex').onblur=()=>{
    const invalid=!$('hex').validity.valid;
    $('hex').value=$('color').value.toUpperCase();
    if(invalid)update();
  };
  for(const [a,b] of [['simple','blurOnly'],['blurOnly','simple']]){
    $(a).oninput=()=>{if($(a).checked)$(b).checked=false;update();};
  }
  function ratio(w,h){$('rw').value=w;$('rh').value=h;update();}
  for(const b of presets)b.onclick=()=>ratio(...b.dataset.size.split(','));
  $('flip').onclick=()=>ratio($('rh').value,$('rw').value);
  function reset(){
    $('blurOnly').checked=$('simple').checked=$('approx').checked=false;
    $('tagSRGB').checked=TAG_SRGB;$('dither').checked=DITHER;
    $('memory').value=MEMORY_MIB;$('high').checked=OUTPUT_16BIT;
    $('exact').value=EXACT_RATIO?'exact':'one';
    colors[0].checked=true;
    $('color').value=$('color').defaultValue;$('hex').value=$('hex').defaultValue;
    setPair('frac',100*BLUR_RADIUS);setPair('soft',SOFTNESS);setPair('size',ORIGINAL_PERCENT);
    position.reset();
    ratio(REFERENCE_WIDTH,REFERENCE_HEIGHT);
  }
  return {read,valid,layout,reset};
}
