// Browser integration test. The build itself has no npm dependencies.
import { createRequire } from 'node:module';
const { chromium }=createRequire(import.meta.url)('playwright-core');
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { image, png } from '../test/fixtures.js';
import { readPNG } from '../src/png/decode.js';

const browser=await chromium.launch(process.env.CHROME_PATH
  ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
try{
  const page=await browser.newPage({acceptDownloads:true,offline:true});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(45000);
  await page.goto(new URL('../dist/defocus.html',import.meta.url).href);
  await page.waitForFunction(()=>document.querySelector('#outDim').textContent==='2000 × 1125');
  const file={name:'样本.png',mimeType:'image/png',buffer:Buffer.from(png(image(31,25)))};
  await page.locator('#fileInput').setInputFiles(file);
  await page.locator('#high').check();
  await page.locator('#start').click();
  await page.locator('#saveAll').waitFor({state:'visible'});
  const dl=page.waitForEvent('download');
  await page.locator('#saveAll').click();
  const out=readPNG(await readFile(await (await dl).path()));
  assert.deepEqual([out.w,out.h,out.max],[48,27,65535]);
  await page.locator('#clear').click();
  await page.locator('#fileInput').setInputFiles([file,{...file,name:'样本二.png'}]);
  await page.locator('#flip').click();
  await page.locator('#start').click();
  await page.locator('#saveAll').waitFor({state:'visible'});
  const batch=page.waitForEvent('download');
  await page.locator('#saveAll').click();
  const zip=await readFile(await (await batch).path());
  assert.equal(zip.readUInt32LE(0),0x04034b50);
  assert.equal(zip.readUInt16LE(zip.length-12),2);
  await page.setViewportSize({width:390,height:840});
  await page.locator('#details > summary').click();
  await page.locator('#controls summary').click();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
