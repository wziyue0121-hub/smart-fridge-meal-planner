// node qa/performance.cjs <output.json> -- isolated offline Edge profiles only
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const os=require('node:os'), fs=require('node:fs'), path=require('node:path');
const url=pathToFileURL(path.resolve(__dirname,'../index.html')).href;
const limits={load:2000,add:500,edit:500,delete:500,expiry:500,search:500,filter:500,recommend:1000,stock:1000,list:1000,restore:1000};
async function actions([n,m,k]) {
  const $=s=>document.querySelector(s), count=s=>document.querySelectorAll(s).length;
  const frame=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
  const times={};
  const measure=async(key,fn,ok)=>{
    const start=performance.now();
    fn(); await frame(); times[key]=performance.now()-start;
    if(!ok()) throw Error(key+' '+$('#stock-results').innerText+' '+$('#inventory-message').innerText);
  };
  const change=(s,v,e='change')=>{ $(s).value=v; $(s).dispatchEvent(new Event(e,{bubbles:true})); };
  const click=s=>$(s).click();
  const rows=()=>count('#inventory-list li');
  const recs=()=>count('#recipe-recommendations li');
  const added='#inventory-list li:last-child';
  $('#ingredient').value='testfood'; $('#unit').value='pcs'; $('#quantity').value=4;
  $('#expiry-date').value='2099-12-31';
  await measure('add',()=>click('#save-ingredient'),()=>rows()===n+1 && $(added).innerText.includes('testfood'));
  click(added+' .edit-button'); await frame(); $('#quantity').value=7;
  await measure('edit',()=>click('#save-ingredient'),()=>$(added).innerText.includes('7 个'));
  await measure('delete',()=>click(added+' .secondary-button'),()=>rows()===n);
  $('#threshold-days').value=0;
  await measure('expiry',()=>click('#threshold-form button'),()=>$('#count-expiring').textContent==='0');
  await measure('search',()=>change('#inventory-search','鸡蛋','input'),()=>rows()===2);
  change('#inventory-search','','input'); await frame();
  await measure('filter',()=>change('#inventory-filter','expired'),()=>rows()===1);
  change('#inventory-filter','all'); await frame();
  $('#ready-only').click(); await frame();
  if(recs()===m) throw Error('ready filter');
  await measure('recommend',()=>click('#ready-only'),()=>recs()===m);
  for(let i=0;i<k;i++) $('input[value="custom-'+i+'"]').checked=true;
  $('#recipe-choices').dispatchEvent(new Event('change')); await frame();
  const need=k*3, missing=need-4;
  await measure('stock',()=>click('#check-stock'),()=>$('#stock-results').innerText.includes('需要 '+need+'，可用 4，缺 '+missing));
  await measure('list',()=>click('#generate-list'),()=>$('#shopping-list').innerText.trim()==='鸡蛋：'+missing+' 个');
  return times;
}
(async()=>{
  const b=await chromium.launch(process.env.BROWSER_PATH
    ? {executablePath:process.env.BROWSER_PATH}
    : {channel:'msedge'});
  const {unlockVault,vaultKey}=await import('../offline-vault.js');
  const output={edge:b.version(),node:process.version,cpu:os.cpus()[0].model,limits,groups:[]};
  const errors=[];
  try {
    for(const [n,m,k] of [[200,50,10],[500,100,30]]){
      const samples=[],group={n,m,k,samples};output.groups.push(group);
      for(let i=0;i<30;i++){
        const ctx=await b.newContext({offline:true,viewport:{width:1366,height:850}});
        const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);
        const date=tomorrow.toLocaleDateString('sv-SE');
        const records=Array.from({length:n},(_,j)=>({id:String(j),ingredientId:j<2?'egg':'tomato',unit:'pcs',quantity:j===0?4:1,expiryDate:j===1?'2020-01-01':date}));
        const recipes=Array.from({length:m-10},(_,j)=>({id:'custom-'+j,name:'样例'+j,ingredients:[{ingredientId:'egg',unit:'pcs',quantity:3},{ingredientId:'tomato',unit:'pcs',quantity:1}]}));
        async function open(seed){
          const p=await ctx.newPage();
          p.on('pageerror',e=>errors.push(e.message));
          p.on('crash',()=>errors.push('crash'));
          p.on('dialog',d=>d.accept());
          await p.goto(url);
          await p.waitForSelector('#account-panel');
          if (seed) {
            await p.evaluate(([r,c])=>{
              localStorage.setItem('smart-fridge.inventory',JSON.stringify(r));
              localStorage.setItem('smartFridge.customRecipes',JSON.stringify(c));
            },seed);
          }
          await p.fill('#login-username','perf_test');
          await p.fill('#login-password','perf-password-2026');
          const start=performance.now();
          await p.click('#login-submit');
          await p.waitForSelector('#recipe-recommendations li');
          await p.evaluate(async()=>{
            await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r())));
            if(!document.querySelector('.hero-illustration img').naturalWidth || !document.querySelector('#recipe-recommendations li'))throw Error('load');
          });
          return [p,performance.now()-start];
        }
        const [blank,load]=await open([records,recipes]);
        await blank.close();
        const [p,restore]=await open();
        const values=await p.evaluate(actions,[n,m,k]);
        await p.waitForFunction(()=>document.querySelector('#sync-status').textContent==='已保存到此浏览器');
        const saved=await p.evaluate(key=>localStorage.getItem(key),vaultKey);
        const {state}=await unlockVault(saved,'perf_test','perf-password-2026');
        const data=new Map(state);
        const actual=[JSON.parse(data.get('smart-fridge.inventory')),JSON.parse(data.get('smartFridge.customRecipes'))];
        if(JSON.stringify(actual)!==JSON.stringify([records,recipes])||errors.length)throw Error('integrity '+errors);
        samples.push({load,restore,...values});await ctx.close();
      }
      group.p95=Object.fromEntries(Object.keys(limits).map(key=>[key,samples.map(s=>s[key]).sort((a,b)=>a-b)[28]]));
      console.log(n,group.p95);
    }
    fs.writeFileSync(process.argv[2],JSON.stringify(output,null,2));
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
