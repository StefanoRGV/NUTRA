'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');

test('La entrada de Vercel responde y registra la configuración ausente',()=>{
  const result=spawnSync(process.execPath,['--input-type=module','-e',`
    import handler from './api/index.mjs';
    const response={writeHead(status,headers){this.status=status;this.headers=headers},
      end(body){console.log(JSON.stringify({status:this.status,headers:this.headers,body:JSON.parse(body)}))}};
    await handler({url:'/',method:'GET'},response);
  `],{cwd:path.join(__dirname,'..'),env:{...process.env,DATABASE_URL:''},encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const response=JSON.parse(result.stdout);
  assert.equal(response.status,503);
  assert.equal(response.headers['Cache-Control'],'no-store');
  assert.match(response.body.error,/configurada/);
  assert.match(result.stderr,/Falta DATABASE_URL/);
});
