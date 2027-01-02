// Real browser integration test. The build itself has no npm dependencies.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { image, png } from '../test/fixtures.js';
import { readPNG } from '../src/png/decode.js';

const { chromium }=createRequire(import.meta.url)('playwright-core');
const browser=await chromium.launch(process.env.CHROME_PATH
  ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
try{
  const page=await browser.newPage({acceptDownloads:true,offline:true});
  const errors=[];
  let workers=0;
  page.on('worker',()=>workers++);
  const el=id=>page.locator('#'+id);
  const click=id=>el(id).click();
  const value=id=>el(id).inputValue();
  const checked=id=>el(id).isChecked();
  const disabled=id=>el(id).isDisabled();
  const preview=async dims=>{
    await page.waitForFunction(d=>document.querySelector('#stage').getAttribute('aria-busy')==='false'
      &&document.querySelector('#outDim').textContent===d,dims);
    assert(await el('previewError').isHidden());
  };
  async function download(){
    await click('start');
    await el('saveAll').waitFor({state:'visible'});
    const promise=page.waitForEvent('download');
    await click('saveAll');
    const file=await promise;
    return readFile(await file.path());
  }
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(18000);
  await page.goto(new URL('../dist/defocus.html',import.meta.url).href);
  await preview('2000 × 1125');
  const im=image(31,25);
  const file={name:'样本.png',mimeType:'image/png',buffer:Buffer.from(png(im))};
  await el('fileInput').setInputFiles(file);
  await preview('48 × 27');
  await click('background');
  await preview('31 × 25');
  assert(!await checked('blurOnly'));
  assert.equal(await el('art').evaluate(c=>c.width),31);
  await page.locator('#output summary').click();
  await el('high').check();
  const out=readPNG(await download());
  assert.deepEqual([out.w,out.h,out.max],[48,27,65535]);
  assert.equal(out.data[4*(48+9)],257);
  await click('background');
  await preview('31 × 25');
  assert(await el('saveAll').isVisible());

  await click('reset');
  await click('blurOnly');
  await preview('31 × 25');
  for(const id of ['rw','rh','size','pad','exact','flip','result'])assert(await disabled(id),id);
  assert(!await disabled('soft'));
  const blur=readPNG(await download());
  assert.deepEqual([blur.w,blur.h],[31,25]);
  assert.notDeepEqual(blur.data,im.data);

  await click('simple');
  await preview('48 × 27');
  assert(!await checked('blurOnly'));
  for(const id of ['soft','frac','fracValue','background','dither'])assert(await disabled(id),id);
  await page.locator('[name=fill][value=custom]').check();
  await el('hex').fill('#123abc');
  await el('sizeValue').fill('50');
  await preview('96 × 54');
  const pad=el('pad');
  const beforeMove=workers;
  await pad.click({position:{x:90,y:8}});
  assert.equal(await value('offsetX'),'33');
  assert.equal(await value('offsetY'),'-14');
  await pad.press('ArrowLeft');
  assert.equal(await value('offsetX'),'32');
  await pad.press('Shift+ArrowDown');
  assert.equal(await value('offsetY'),'-4');
  await el('offsetX').fill('-10000');
  await el('offsetX').blur();
  assert.equal(await value('offsetX'),'-32');
  await click('center');
  assert.equal(await value('offsetY'),'0');
  await el('offsetX').fill('5');
  await preview('96 × 54');
  assert.equal(workers,beforeMove,'平移应复用已完成的背景');
  const pixel=await el('art').evaluate(canvas=>Array.from(canvas.getContext('2d').getImageData(38,14,1,1).data));
  assert.deepEqual(pixel,Array.from(im.data.slice(4,8)));
  const fill=readPNG(await download());
  assert.deepEqual([fill.w,fill.h],[96,54]);
  assert.deepEqual([...fill.data.slice(0,4)],[18,58,188,255]);
  for(let y=0;y<im.h;y++){
    const i=4*((14+y)*fill.w+37);
    assert.deepEqual(fill.data.slice(i,i+4*im.w),im.data.slice(4*y*im.w,4*(y+1)*im.w));
  }

  await click('reset');
  await click('clear');
  await el('fileInput').setInputFiles([file,{...file,name:'样本二.png'}]);
  await el('fracValue').fill('0.1');
  await el('softValue').fill('0');
  assert.equal(await value('frac'),'0.1');
  assert.equal(await value('soft'),'0');
  await click('flip');
  const zip=await download();
  assert.equal(zip.readUInt32LE(0),0x04034b50);
  assert.equal(zip.readUInt16LE(zip.length-12),2);
  for(const width of [390,320]){
    await page.setViewportSize({width,height:840});
    await click('simple');
    await preview(width===390?'36 × 64':'48 × 27');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    await click('reset');
  }
  await click('clear');
  await page.setViewportSize({width:390,height:844});
  await page.locator('#rw').fill('0');
  await click('blurOnly');
  await preview('900 × 1125');
  assert(await disabled('rw'));
  await click('reset');
  await preview('2000 × 1125');
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
