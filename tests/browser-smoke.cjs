'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require(process.env.NUTRA_PLAYWRIGHT||'playwright');
const {createApp}=require('../server.cjs');
const {requestHandler}=require('./helpers/request.cjs');

async function main(){
  const dir=fs.mkdtempSync(path.join(__dirname,'temp-browser-'));
  const origin='http://127.0.0.1:4173';
  const invitation='browser-test-invitation-at-least-32-characters';
  const server=createApp({origin,dataDir:dir,allowedEmails:['test@example.com'],registrationCode:invitation},
    {verifyCaptcha:async()=>true});
  const request=requestHandler(server,origin);
  let browser;
  try{
    const auth=await request('/api/auth/register',{method:'POST',body:{name:'Prueba',email:'test@example.com',password:'una frase larga de prueba',invitation,captcha:'test'}});
    assert.equal(auth.status,200);
    const cookie=auth.headers.get('set-cookie').split(';')[0];
    browser=await chromium.launch({headless:true});
    const context=await browser.newContext({viewport:{width:390,height:844}});
    await context.addCookies([{name:'nutra_local',value:cookie.split('=')[1],url:origin}]);
    const errors=[],failures=[];
    let nextFailure=null,holdSave=null,catalogFailure=null;
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror',error=>errors.push(error.message));
    page.on('dialog',dialog=>dialog.accept());
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/foods.json'&&catalogFailure)return route.fulfill(catalogFailure);
      if(req.method()==='PUT'&&holdSave){const hold=holdSave;holdSave=null;await hold}
      if(url.pathname==='/api/state'&&req.method()==='PUT'&&nextFailure){
        const failure=nextFailure;nextFailure=null;
        return route.fulfill(failure);
      }
      const body=req.postData()?JSON.parse(req.postData()):undefined;
      const result=await request(url.pathname+url.search,{method:req.method(),body,headers:await req.allHeaders()});
      if(result.status>=400)failures.push({path:url.pathname,status:result.status,data:result.data});
      await route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:typeof result.data==='string'?result.data:JSON.stringify(result.data)});
    });
    for(const failure of [
      {status:500,contentType:'application/json',body:'{"error":"Error interno"}'},
      {status:200,contentType:'application/json',body:'{"error":"Respuesta incorrecta"}'},
      {status:200,contentType:'text/html',body:'<html>Pagina incorrecta</html>'}
    ]){
      catalogFailure=failure;
      await page.goto(origin);
      await page.getByRole('heading',{name:'No pudimos cargar Nutra',exact:true}).waitFor();
      assert.equal(await page.locator('[data-action="add"]').count(),0);
      assert((await page.locator('[role="alert"]').innerText()).includes('alimentos y recetas'));
    }
    catalogFailure=null;
    await page.getByRole('button',{name:'Reintentar',exact:true}).click();
    await page.locator('[data-action="add"]').first().click();
    await page.locator('#search').fill('arroz blanco');
    await page.locator('[data-action="choose"][data-id="f2"]').click();
    await page.locator('#portion-amount').fill('0.5');
    await page.locator('#portion-unit').selectOption('g');
    assert.equal(await page.locator('#portion-amount').inputValue(),'79');
    await page.getByRole('button',{name:'Guardar comida',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#modal').open);
    assert.equal(await page.locator('[data-action="edit"]').count(),1);
    await page.locator('[data-action="edit"]').click();
    await page.locator('#portion-amount').fill('120');
    await page.getByRole('button',{name:'Guardar comida',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#modal').open);
    await page.reload();
    await page.locator('[data-action="edit"]').click();
    assert.equal(await page.locator('#portion-amount').inputValue(),'120');
    await page.locator('[data-action="close"]').click();
    for(const name of ['Plan','Recetas','Progreso','Ajustes','Diario']){
      await page.locator('[data-page="'+name+'"]').click();
      assert.equal(await page.locator('nav button.active').innerText(),await page.locator('[data-page="'+name+'"]').innerText());
    }
    await page.locator('[data-page="Recetas"]').click();
    await page.locator('[data-recipe="arroz-con-pollo"]').click();
    await page.getByRole('button',{name:'Elegir cantidad',exact:true}).click();
    await page.getByRole('button',{name:'Guardar comida',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#modal').open);
    await page.locator('[data-page="Plan"]').click();
    await page.locator('[data-action="generate"]').click();
    await page.waitForFunction(()=>!busy&&version>=4);
    await page.locator('[data-action="shopping"]').click();
    assert((await page.locator('[data-check]').count())>0);
    await page.locator('[data-check]').first().check();
    await page.waitForFunction(()=>!busy&&state.checks.length===1);
    await page.locator('[data-action="close"]').click();
    await page.locator('[data-page="Progreso"]').click();
    await page.locator('[data-action="weight"]').click();
    await page.locator('input[name="weight"]').fill('76.5');
    await page.getByRole('button',{name:'Guardar peso',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#modal').open);
    await page.locator('[data-page="Ajustes"]').click();
    await page.locator('input[name="name"]').fill('Prueba editada');
    await page.getByRole('button',{name:'Guardar objetivos',exact:true}).click();
    await page.waitForFunction(()=>!busy&&state.profile.name==='Prueba editada');
    await page.locator('[data-page="Diario"]').click();
    await page.locator('[data-action="water-custom"]').click();
    await page.locator('input[name="ml"]').fill('330');
    await page.getByRole('button',{name:'Agregar agua',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#modal').open);
    // A response arriving after closing a form must not close the next dialog.
    await page.locator('[data-action="edit"]').first().click();
    await page.locator('#portion-amount').fill('150');
    let release;
    holdSave=new Promise(resolve=>{release=resolve});
    await page.getByRole('button',{name:'Guardar comida',exact:true}).click();
    await page.waitForFunction(()=>busy);
    await page.locator('[data-action="close"]').click();
    await page.locator('[data-action="water-custom"]').click();
    release();
    await page.waitForFunction(()=>!busy);
    assert(await page.locator('#water-custom').isVisible());
    await page.locator('[data-action="close"]').click();
    // Hosting sometimes returns HTML rather than API JSON. Keep a usable form.
    await page.locator('[data-action="edit"]').first().click();
    nextFailure={status:503,contentType:'text/html',body:'<html>Unavailable</html>'};
    await page.getByRole('button',{name:'Guardar comida',exact:true}).click();
    await page.waitForFunction(()=>!busy&&document.querySelector('#toast').textContent.includes('servidor'));
    assert(await page.locator('#portion').isVisible());
    assert(await page.getByRole('button',{name:'Guardar comida',exact:true}).isEnabled());
    await page.getByRole('button',{name:'Guardar comida',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#modal').open);
    await page.reload();
    await page.locator('[data-action="edit"]').first().click();
    assert.equal(await page.locator('#portion-amount').inputValue(),'150');
    await page.locator('[data-action="close"]').click();
    await page.locator('[data-action="add"]').first().click();
    await page.locator('[data-action="custom"]').click();
    for(const [key,value] of Object.entries({name:'Alimento de prueba',k:'100',p:'5',c:'10',f:'3'}))await page.locator('#custom [name="'+key+'"]').fill(value);
    await page.getByRole('button',{name:'Crear y elegir porción',exact:true}).click();
    await page.getByRole('button',{name:'Guardar comida',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('#modal').open);
    for(const width of [325,390,768]){
      await page.setViewportSize({width,height:844});
      for(const tab of ['Diario','Plan','Recetas','Progreso','Ajustes']){
        await page.locator('[data-page="'+tab+'"]').click();
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Desbordamiento en '+tab+' a '+width+' px');
      }
    }
    await page.locator('[data-action="logout"]').click();
    await page.locator('#auth-form').waitFor();
    assert.deepEqual(errors,[]);
    assert.deepEqual(failures,[]);
    console.log('Chrome: diario, porciones, recetas, plan, compras, peso, ajustes, agua, alimento personalizado, recarga, errores de servidor, guardado simultáneo y cierre de sesión correctos.');
  }finally{
    if(browser)await browser.close();
    server.emit('close');
    assert(dir.startsWith(path.join(__dirname,'temp-browser-')));
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
