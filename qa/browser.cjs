// Run with Playwright and Microsoft Edge. Only isolated browser contexts are used.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const os = require('node:os');
const { mkdtempSync, rmSync } = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

async function run(browser, url, width) {
  const local = url.startsWith('file:');
  const ctx = await browser.newContext({offline:local, viewport:{width,height:850},hasTouch:width<500});
  const errors = [];
  const passed = id => console.log(local?'file':'http',width,id);
  ctx.on('request', r => {
    if (new URL(r.url()).origin !== new URL(url).origin || (r.method() !== 'GET' && !new URL(r.url()).pathname.startsWith('/api/'))) errors.push(r.url());
  });
  ctx.on('response', r => { if(r.status()>=400) errors.push(r.url()); });
  let p;
  if (!local) {
    const registered = await ctx.request.post(new URL('/api/register', url).href, {
      headers: { 'X-Fridge-Request': '1' },
      data: { username: 'browser_' + width, password: 'test-account-42' },
    });
    assert.equal(registered.status(), 201);
  }
  const synced = () => p.waitForFunction(expected =>
    document.querySelector('#sync-status').textContent === expected, local ? '已保存到此浏览器' : '已同步');
  const unlock = async () => {
    if (!local) return;
    await p.locator('#account-panel').waitFor();
    assert.equal(await p.locator('#fridge-app').isVisible(), false);
    await p.fill('#login-username', 'offline_test');
    await p.fill('#login-password', 'offline-test-2026');
    await p.click('#login-submit');
  };
  const open = async () => {
    p = await ctx.newPage();
    p.setDefaultTimeout(4500);
    p.on('pageerror', e=>errors.push(e.message));
    await p.goto(url);
    await unlock();
    await p.waitForSelector('#recipe-recommendations li');
  };
  const click = s=>p.locator(s).click();
  const text = s=>p.locator(s).innerText();
  const confirm = async (s,yes=true)=>{
    p.once('dialog',d=>yes?d.accept():d.dismiss());
    await click(s);
  };
  const add = async (name,n,date,unit)=>{
    await p.fill('#ingredient', name);
    await p.locator('#ingredient').blur();
    assert.equal(await p.inputValue('#unit'),unit);
    await p.fill('#quantity',String(n));
    await p.fill('#expiry-date',date);
    await click('#save-ingredient');
  };
  const fit = async ()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  await open();
  assert.ok(await p.locator('.hero-illustration img').evaluate(img=>img.naturalWidth>0));
  assert.equal(await p.locator('#unit option').count(),6);
  assert.equal(await p.locator('#recipe-recommendations li').count(),10);
  await fit();
  passed('B01');
  const pick = s => width < 500 ? p.tap(s) : click(s);
  const options = p.locator('#ingredient-menu [role=option]');
  await pick('#ingredient-toggle');
  await options.first().waitFor({state:'visible'});
  assert.equal(await options.count(),12);
  await pick('#ingredient-menu [role=option]:has-text("牛奶")');
  assert.equal(await p.inputValue('#ingredient'),'牛奶');
  assert.equal(await p.inputValue('#unit'),'ml');
  await pick('#ingredient');
  assert.equal(await options.count(),12);
  await p.fill('#ingredient','鸡');
  assert.deepEqual(await options.allTextContents(),['鸡蛋','鸡胸肉']);
  for (const key of ['ArrowDown','ArrowDown','Enter']) await p.press('#ingredient',key);
  assert.equal(await p.inputValue('#ingredient'),'鸡胸肉');
  assert.equal(await p.inputValue('#unit'),'g');
  await p.fill('#ingredient','紫甘蓝');
  assert.equal(await p.isVisible('#ingredient-menu'),false);
  assert.equal(await p.inputValue('#ingredient'),'紫甘蓝');
  await pick('#ingredient-toggle');
  await p.press('#ingredient','Escape');
  assert.equal(await p.isVisible('#ingredient-menu'),false);
  passed('B13');
  await click('#open-legal');
  assert.match(await text('#legal-dialog'),/AI 生成/);
  await click('#close-legal');
  assert.equal(await p.isVisible('#legal-dialog'),false);
  passed('B02');
  const future='2099-01-01';
  await add('牛奶',-1,future,'ml');
  assert.equal(await text('#count-total'),'0');
  await add('鸡蛋',4,future,'pcs');
  await add('番茄',1,future,'pcs');
  await add('牛奶',200,'2020-01-01','ml');
  assert.equal(await text('#count-total'),'3');
  assert.equal(await text('.status-expired'),'已过期');
  assert.match(await text('#inventory-list li:first-child'),/牛奶/);
  passed('B03');
  const before = await text('#inventory-list');
  await synced();
  await p.close();
  await open();
  assert.equal(await text('#inventory-list'),before);
  const egg = '#inventory-list li:has-text("鸡蛋")';
  await click(egg+' .edit-button');
  for(const [key,value] of Object.entries({ingredient:'鸡蛋',unit:'pcs',quantity:'4','expiry-date':future}))
    assert.equal(await p.inputValue('#'+key),value);
  await click('#cancel-edit');
  passed('B04');
  await click('#recipe-recommendations li:has-text("番茄炒蛋") .pill-button');
  await p.check('[value="recipe-b"]');
  const t0 = performance.now();
  await click('#generate-list');
  assert.match(await text('#stock-results'),/需要 6，可用 4，缺 2/);
  assert.equal(await text('#shopping-list'),'鸡蛋：2 个');
  console.log('Generate + verify (ms)',Math.round(performance.now()-t0));
  passed('B05');
  await click(egg+' .edit-button');
  await p.fill('#quantity','6');
  await click('#save-ingredient');
  assert.match(await text('#stock-results'),/需要 6，可用 6，缺 0/);
  assert.match(await text('#shopping-warning'),/重新生成/);
  await click('#generate-list');
  assert.equal(await text('#shopping-list'),'');
  assert.match(await text('#feature-status'),/已重新计算/);
  assert.equal(await text('#shopping-warning'),'');
  passed('B06');
  await confirm(egg+' .secondary-button',false);
  assert.equal(await text('#count-total'),'3');
  await confirm(egg+' .secondary-button');
  await p.waitForSelector(egg,{state:'detached'});
  assert.match(await text('#stock-results'),/可用 0，缺 6/);
  await click('#generate-list');
  await click('#toggle-all-shopping');
  await p.fill('#purchase-expiry',future);
  await click('#add-purchased');
  assert.match(await text('#stock-results'),/可用 6，缺 0/);
  await confirm('#cook-meal');
  assert.match(await text('#stock-results'),/可用 0，缺 6/);
  passed('B07');
  await click('#open-custom-recipe');
  await p.fill('#custom-recipe-name','测试汤');
  await p.fill('.recipe-ingredient-row input[name=ingredient]','测试豆');
  await p.fill('.recipe-ingredient-row input[name=quantity]','3');
  await click('#custom-recipe-form button[type=submit]');
  await p.check('input[value^=custom-]');
  await click('#generate-list');
  assert.match(await text('#stock-results'),/测试豆/);
  await confirm('#recipe-recommendations .delete-button');
  assert.equal(await text('#stock-results'),'');
  assert.equal(await p.locator('input[value^=custom-]').count(),0);
  assert.match(await text('#shopping-warning'),/重新生成/);
  await fit();
  passed('B08');
  await confirm('#load-demo');
  assert.equal(await text('#count-expiring'),'2');
  await p.fill('#threshold-days','0');
  await click('#threshold-form button');
  assert.equal(await text('#count-expiring'),'1');
  assert.equal(await text('#count-expired'),'1');
  await p.check('#ready-only');
  await p.waitForSelector('#recipe-recommendations .missing',{state:'detached'});
  assert.ok(await p.locator('#recipe-recommendations .ready').count());
  passed('B09');
  await p.check('[value=recipe-c]');
  await click('#generate-list');
  await p.evaluate(()=>localStorage.setItem('unrelated','keep'));
  await confirm('#clear-data',false);
  assert.equal(await text('#count-total'),'6');
  await confirm('#clear-data');
  await synced();
  const browserStorage = await p.evaluate(()=>({...localStorage}));
  assert.equal(browserStorage.unrelated,'keep');
  if (local) assert.equal(typeof browserStorage['smartFridge.offlineVault.v1'], 'string');
  assert.deepEqual(Object.keys(browserStorage).filter(k => k !== 'smartFridge.offlineVault.v1'), ['unrelated']);
  await synced();
  await p.reload();
  await unlock();
  await p.waitForSelector('#recipe-recommendations li');
  assert.equal(await text('#count-total'),'0');
  assert.equal(await p.inputValue('#threshold-days'),'3');
  assert.deepEqual(errors,[]);
  passed('B10');
  await click('#check-stock');
  assert.match(await text('#feature-status'),/至少选择/);
  await add('鸡蛋',3,future,'pcs');
  await click(egg+' .edit-button');
  await p.selectOption('#unit','g');
  await click('#save-ingredient');
  await p.check('[value=recipe-b]');
  await click('#generate-list');
  assert.match(await text('#stock-results'),/人工核对单位/);
  assert.equal(await text('#shopping-list'),'');
  passed('B11');
  await p.fill('#threshold-days','31');
  await click('#threshold-form button');
  await synced();
  await p.reload();
  await unlock();
  await p.waitForSelector('#recipe-recommendations li');
  assert.equal(await p.inputValue('#threshold-days'),'3');
  assert.deepEqual(errors,[]);
  passed('B12');
  await ctx.close();
}

(async()=>{
  const b=await chromium.launch(process.env.BROWSER_PATH
    ? {executablePath:process.env.BROWSER_PATH}
    : {channel:'msedge'});
  const dataDir=mkdtempSync(path.join(os.tmpdir(),'fridge-browser-'));
  console.log(b.version(),os.release(),os.cpus()[0].model,process.version);
  const server=spawn(process.execPath,['server.js'],{cwd:root,env:{...process.env,PORT:'19893',FRIDGE_DATA_DIR:dataDir}});
  try {
    await new Promise((resolve,reject)=>{
      server.stdout.once('data',resolve);
      server.once('exit',()=>reject(new Error('Server failed to start. Check port 19893.')));
    });
    for(const url of [pathToFileURL(path.join(root,'index.html')).href,'http://127.0.0.1:19893/'])
      for(const width of [1366,390]) await run(b,url,width);
  } finally {
    const exited = new Promise(resolve => {
      if (server.exitCode !== null || server.signalCode !== null) resolve();
      else server.once('exit', resolve);
    });
    server.kill();
    await exited;
    await b.close();
    rmSync(dataDir, { recursive:true, force:true });
  }
})().catch(e=>{console.error(e);process.exitCode=1});
