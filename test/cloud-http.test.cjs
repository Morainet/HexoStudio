const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const {createCloudHandler}=require('../server/cloud.cjs');
const {cloudConfig,codec,versionedStore}=require('../server/cloud-store.cjs');
const {RemoteRepository}=require('../server/remote-repository.cjs');

test('cloud HTTP enforces bootstrap, authentication, CSRF and disabled local commands across instances',async t=>{
  const config={origin:'https://studio.example',secret:'ab'.repeat(32),setupKey:'bootstrap-'.repeat(5)};
  const cipher=codec(config.secret);let record={revision:0,payload:cipher.seal({})};
  const store=versionedStore(fn=>fn({async read(){return {...record};},async cas(version,payload){if(version!==record.revision)return false;record={revision:version+1,payload};return true;}}),cipher);
  let downloads=0;
  const repository=connection=>{
    const paths=new RemoteRepository(connection);paths.connection.branch||='main';
    return {connection:paths.connection,path:name=>paths.path(name),relative:name=>paths.relative(name),
      async snapshot(){return {entries:[{path:'_config.yml',size:24},{path:'source/_posts/a.md',id:'v1'}]};},
      async read(_,name){
        if(name==='_config.yml')return {buffer:Buffer.from('title: Cloud\ntheme: test')};
        downloads++;
        return {buffer:Buffer.from('Article'),modified:'v1'};
      }};
  };
  let updateChecks=0;
  const checkUpdates=async()=>{updateChecks++;return {currentVersion:'0.8.0',status:'no-release'};};
  const a=createCloudHandler({config,store,repository,checkUpdates}),b=createCloudHandler({config,store,repository,checkUpdates});let counter=0;
  const server=http.createServer((req,res)=>(counter++%2?a:b)(req,res,()=>{res.writeHead(200);res.end('static');}));
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base=`http://127.0.0.1:${server.address().port}`;
  let cookie='',csrf='';
  const call=(route,method='GET',data,headers={})=>fetch(base+route,{method,headers:{Origin:config.origin,Cookie:cookie,'X-CSRF-Token':csrf,'Content-Type':'application/json',...headers},body:data===undefined?undefined:JSON.stringify(data)});
  assert.equal((await call('/')).status,200);
  assert.equal((await call('/api/health')).status,200);
  assert.equal((await call('/api/status')).status,401);
  assert.equal((await call('/api/content-lists')).status,401);
  assert.equal((await call('/api/configs')).status,401);
  assert.equal((await call('/api/updates')).status,401);
  assert.equal((await call('/api/version')).status,401);
  assert.deepEqual(await (await call('/api/auth/status')).json(),{cloud:true,configured:false,authenticated:false,username:null,csrf:null});
  assert.equal(updateChecks,0);
  const originalBrand=await (await call('/api/branding')).json();
  assert.equal(originalBrand.branding.name,'HexoStudio');
  assert.equal((await call('/api/branding','PUT',{branding:{name:'Attacker'},revision:originalBrand.revision})).status,401);
  const input={username:'admin',password:'long-secure-password',setupKey:config.setupKey};
  assert.equal((await call('/api/auth/setup','POST',input,{Origin:'https://evil.example'})).status,403);
  assert.equal((await call('/api/auth/setup','POST',{...input,setupKey:'wrong'})).status,403);
  const setup=await call('/api/auth/setup','POST',input);assert.equal(setup.status,200);
  cookie=setup.headers.get('set-cookie').split(';')[0];csrf=(await setup.json()).csrf;
  assert.equal((await (await call('/api/auth/status')).json()).authenticated,true);
  assert.deepEqual(await (await call('/api/updates')).json(),{currentVersion:'0.8.0',status:'no-release'});
  assert.equal(updateChecks,1);
  assert.equal((await call('/api/branding','PUT',{branding:{name:'Acme'},revision:originalBrand.revision},{'X-CSRF-Token':''})).status,403);
  const brandSave=await call('/api/branding','PUT',{branding:{name:'Acme',releaseRepository:''},revision:originalBrand.revision});
  assert.equal(brandSave.status,200);
  const savedBrand=await brandSave.json();
  const publicBrand=await (await call('/api/branding','GET',undefined,{Cookie:''})).json();
  assert.deepEqual(publicBrand,savedBrand);
  assert.deepEqual(Object.keys(publicBrand).sort(),['branding','revision']);
  assert.equal(publicBrand.branding.name,'Acme');
  assert.equal((await call('/api/branding','PUT',{branding:{name:'Old'},revision:originalBrand.revision})).status,409);
  assert.equal((await call('/api/branding','PUT',{branding:{secret:'bad'},revision:savedBrand.revision})).status,400);
  assert.equal((await call('/api/branding','DELETE',{revision:savedBrand.revision})).status,200);
  assert.equal((await (await call('/api/branding')).json()).branding.name,'HexoStudio');
  const build = await call('/api/version');
  assert.equal(build.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await build.json(), require('../server/build-info.cjs').buildInfo());
  assert.equal((await call('/api/auth/setup','POST',input)).status,409);
  assert.equal((await call('/api/remote/connect','POST',{}, {'X-CSRF-Token':''})).status,403);
  const connect=await call('/api/remote/connect','POST',{provider:'github',repository:'owner/blog',token:'very-private-token'});assert.equal(connect.status,200);
  const status=await (await call('/api/status')).json();assert.equal(status.mode,'cloud');assert.equal(status.site.title,'Cloud');
  assert.equal(JSON.stringify(status).includes('very-private-token'),false);
  assert.equal(status.connection.branch,'main');
  const lists=async()=>await (await call('/api/content-lists')).json();
  const initial=await lists();
  assert.equal(initial.posts[0].excerpt,'Article');
  assert.deepEqual(await lists(),initial);
  assert.deepEqual(await lists(),initial);
  assert.equal(downloads,2); // Two independent function instances, one download each.
  assert.equal((await call('/api/remote/connect','POST',{provider:'github',repository:'owner/other',token:'other-token'})).status,200);
  assert.deepEqual(await lists(),initial);
  assert.equal(downloads,3);
  const files=await (await call('/api/configs')).json();
  assert.deepEqual(files,{files:[{scope:'site',path:'_config.yml',bytes:24,kind:'site'}]});
  assert.equal((await call('/api/project','POST',{root:'/tmp'})).status,400);
  assert.equal((await call('/api/command','POST',{command:'generate'})).status,409);
  assert.equal((await call('/api/auth/storage','GET')).status,409);
  assert.equal((await call('/api/auth/logout','POST',{})).status,200);
  assert.equal((await call('/api/status')).status,401);
});

test('Web Request adapter serves static HEAD, enforces body limits and fails closed without deployment secrets',async()=>{
  const previous=process.env.HEXOSTUDIO_MODE;
  const secret=process.env.HEXOSTUDIO_SECRET;
  process.env.HEXOSTUDIO_MODE='cloud';delete process.env.HEXOSTUDIO_SECRET;
  try {
    const {fetchHandler}=require('../server/fetch-handler.cjs');
    assert.equal((await fetchHandler(new Request('https://studio.example/api/auth/status'))).status,503);
    process.env.HEXOSTUDIO_MODE='local';
    const html=await fetchHandler(new Request('https://studio.example/'));
    assert.equal(html.status,200);assert.match(await html.text(),/HexoStudio/);
    assert.match(html.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    const head=await fetchHandler(new Request('https://studio.example/',{method:'HEAD'}));
    assert.equal(head.status,200);assert.equal(await head.text(),'');
    const oversized=await fetchHandler(new Request('https://studio.example/api/preview',{method:'POST',body:'x'.repeat(4_300_001)}));
    assert.equal(oversized.status,413);
  }finally{
    if(previous===undefined)delete process.env.HEXOSTUDIO_MODE;else process.env.HEXOSTUDIO_MODE=previous;
    if(secret===undefined)delete process.env.HEXOSTUDIO_SECRET;else process.env.HEXOSTUDIO_SECRET=secret;
  }
});


test('multiple production origins can log in while foreign origins and missing CSRF remain blocked',async t=>{
  const config=cloudConfig({HEXOSTUDIO_SECRET:'ab'.repeat(32),HEXOSTUDIO_SETUP_KEY:'bootstrap-'.repeat(5),HEXOSTUDIO_DATABASE_URL:'postgresql://db.example/studio',HEXOSTUDIO_ORIGIN:'https://studio.example,https://alias.example'});
  let state={};
  const store={async read(){return structuredClone(state);},async update(action){return action(state);}};
  const handler=createCloudHandler({config,store});
  const server=http.createServer((req,res)=>handler(req,res,()=>res.end()));
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base=`http://127.0.0.1:${server.address().port}`;
  const call=(route,origin,input={},headers={})=>fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json',...(origin===undefined?{}:{Origin:origin}),...headers},body:JSON.stringify(input)});
  const input={username:'admin',password:'secure-test-password',setupKey:config.setupKey};
  assert.equal((await call('/api/auth/setup',config.origins[1],input)).status,200);
  for(const origin of config.origins){
    const login=await call('/api/auth/login',origin,input);
    assert.equal(login.status,200);
    const cookie=login.headers.get('set-cookie');
    assert.match(cookie,/HttpOnly; SameSite=Strict/);
    assert.match(cookie,/; Secure/);
    assert.doesNotMatch(cookie,/Domain=/i);
    const headers={Cookie:cookie.split(';')[0]};
    const csrf=(await login.json()).csrf;
    assert.equal((await call('/api/auth/logout',origin,{},headers)).status,403);
    for(const foreign of [undefined,'null','https://evil.example','https://sub.alias.example','https://alias.example.evil.example','http://alias.example','https://alias.example:444','https://studio.example,https://alias.example']) {
      assert.equal((await call('/api/auth/login',foreign,input)).status,403);
      assert.equal((await call('/api/auth/logout',foreign,{},{...headers,'X-CSRF-Token':csrf})).status,403);
    }
    assert.equal((await call('/api/auth/logout',origin,{},{...headers,'X-CSRF-Token':csrf})).status,200);
  }
});

test('AI settings and generation require login, trusted origin and CSRF, without exposing keys',async t=>{
  const config={origin:'https://studio.example',secret:'ab'.repeat(32),setupKey:'bootstrap-'.repeat(5)};
  const data={}; const store={async read(){return structuredClone(data);},async update(action){return action(data);}};
  let requests=0;
  const handler=createCloudHandler({config,store,aiTransport:async(config,messages)=>{requests++;assert.equal(config.apiKey,'test-ai-key');return {content:'# Generated draft',truncated:false};}});
  const server=http.createServer((req,res)=>handler(req,res,()=>res.end()));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base=`http://127.0.0.1:${server.address().port}`;let cookie='',csrf='';
  const call=(route,method='GET',body,headers={})=>fetch(base+route,{method,headers:{Origin:config.origin,Cookie:cookie,'X-CSRF-Token':csrf,'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)});
  assert.equal((await call('/api/ai/settings')).status,401);
  assert.equal((await call('/api/ai/generate','POST',{})).status,401);
  const setup=await call('/api/auth/setup','POST',{username:'admin',password:'test-password',setupKey:config.setupKey});
  cookie=setup.headers.get('set-cookie').split(';')[0];csrf=(await setup.json()).csrf;
  const initial=await (await call('/api/ai/settings')).json();
  const settings={...initial,baseUrl:'https://provider.example/v1',model:'writer-model',apiKey:'test-ai-key'};
  assert.equal((await call('/api/ai/settings','PUT',settings,{'X-CSRF-Token':''})).status,403);
  assert.equal((await call('/api/ai/settings','PUT',settings,{Origin:'https://evil.example'})).status,403);
  const response=await call('/api/ai/settings','PUT',settings);assert.equal(response.status,200);
  const saved=await response.json();assert.equal(saved.hasKey,true);assert.equal(JSON.stringify(saved).includes('test-ai-key'),false);
  const fields={content:'---\ntitle: Test\n---\nBody',changes:[{key:'cover',type:'text',value:'/images/cover.jpg'}]};
  assert.equal((await call('/api/article-fields','POST',fields,{'X-CSRF-Token':''})).status,403);
  assert.equal((await call('/api/article-fields','POST',fields,{Origin:'https://evil.example'})).status,403);
  const fieldsResponse=await call('/api/article-fields','POST',fields);assert.equal(fieldsResponse.status,200);
  assert.match((await fieldsResponse.json()).content,/cover: \/images\/cover.jpg/);
  const input={revision:saved.revision,action:'article',prompt:'Write about testing',text:'',language:'en'};
  assert.equal((await call('/api/ai/generate','POST',input,{'X-CSRF-Token':''})).status,403);
  assert.equal((await call('/api/ai/generate','POST',input,{Origin:'https://evil.example'})).status,403);
  const result=await call('/api/ai/generate','POST',input);assert.equal(result.status,200);
  assert.equal((await result.json()).content,'# Generated draft');assert.equal(requests,1);
  assert.equal(JSON.stringify(await (await call('/api/branding')).json()).includes('test-ai-key'),false);
  assert.equal((await call('/api/ai/settings','DELETE',{revision:saved.revision})).status,200);
  assert.equal((await call('/api/ai/generate','POST',input)).status,409);
});
