import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4179', '--strictPort'], { stdio: 'ignore' });
let browser;
try {
  for (let n=0;n<50;n++) { try { if ((await fetch('http://127.0.0.1:4179')).ok) break; } catch {} await new Promise(resolve=>setTimeout(resolve,100)); }
  browser = await chromium.launch(); const context = await browser.newContext();
  const admin='10000000-0000-0000-0000-000000000001', worker='10000000-0000-0000-0000-000000000002';
  const fields=['A','B'].map((name,i)=>({id:`20000000-0000-0000-0000-${String(i+1).padStart(12,'0')}`,name:`Campo ${name}`,active:true,cycle:1,closed:false,tasks:[{id:`30000000-0000-0000-0000-${String(i+1).padStart(12,'0')}`,name:'Riego',active:true}],current_task:null}));
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const reports=Array.from({length:275},(_,i)=>({id:`40000000-0000-0000-0000-${String(i+1).padStart(12,'0')}`,kind:'work',worker_id:worker,worker_name:'Persona',rut:'123456785',field_id:fields[i%2].id,field_name:fields[i%2].name,task_name:'Riego',cycle:1,work_day:today,notes:`Registro ${i+1}`,photo_path:`${worker}/${i+1}.jpg`,created_at:new Date(Date.now()-i*60000).toISOString()}));
  reports.push({...reports[0],id:'40000000-0000-0000-0000-000000000999',work_day:'2000-01-01',notes:'Fuera del período'});
  reports.push({...reports[0],id:'40000000-0000-0000-0000-000000000998',kind:'cycle_closed',worker_id:null,worker_name:'Administrador',work_day:null,photo_path:'',task_name:'Fin de ciclo',notes:'Cierre recuperado',recovered:true,created_at:new Date(Date.now()+1000).toISOString()});
  reports.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||(a.id<b.id?1:-1));
  const profiles=[{id:admin,role:'admin'},{id:worker,role:'worker'}];
  const people=[{id:admin,user_id:admin,rut:'6000000K',name:'Admin',phone:'123',active:true},{id:worker,user_id:worker,rut:'123456785',name:'Persona',phone:'456',active:true}];
  const user={id:admin,aud:'authenticated',role:'authenticated',email:'admin@example.test',app_metadata:{provider:'email'},user_metadata:{},created_at:new Date().toISOString()};
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const token=`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:admin,role:'authenticated',aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600})}.mock`;
  const queries=[]; let signatures=0,summaries=0;
  const jpg=await sharp({create:{width:40,height:30,channels:3,background:'#80dba2'}}).jpeg().toBuffer();
  await context.route('**/*',async route=>{
    const request=route.request(),url=new URL(request.url()); if(!url.hostname.endsWith('.supabase.co')) return route.continue();
    const headers={'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Expose-Headers':'Content-Range'};
    const reply=(data,extra={})=>route.fulfill({status:200,headers:{...headers,...extra},body:JSON.stringify(data)});
    if(request.method()==='OPTIONS') return reply({});
    if(url.pathname==='/functions/v1/login-with-rut') return reply({access_token:token,refresh_token:'mock-refresh'});
    if(url.pathname==='/auth/v1/user') return reply(user);
    if(url.pathname==='/rest/v1/profiles') return request.headers().accept?.includes('vnd.pgrst.object')?reply(profiles[0]):reply(profiles);
    if(url.pathname==='/rest/v1/workers') return reply(people);
    if(url.pathname==='/rest/v1/fields') return reply(fields);
    if(url.pathname==='/rest/v1/rpc/dashboard_summary') {
      summaries++; return reply({fields,workers:1,today_count:275,recent:reports.slice(0,5),last_by_field:fields.map(f=>reports.find(r=>r.field_id===f.id&&r.cycle===f.cycle))});
    }
    if(url.pathname==='/rest/v1/reports') {
      const q=url.searchParams,limit=Number(q.get('limit')),offset=Number(q.get('offset')||0),scope=q.get('or')||'';
      assert.ok(limit>0&&limit<=250,'No debe descargarse el historial sin límite');
      assert.equal(q.get('order'),'created_at.desc,id.desc');
      const start=scope.match(/work_day\.gte\.(\d{4}-\d{2}-\d{2})/)?.[1],end=scope.match(/work_day\.lte\.(\d{4}-\d{2}-\d{2})/)?.[1];
      assert.ok(start&&end); const field=q.get('field_id')?.replace(/^eq\./,''),person=q.get('worker_id')?.replace(/^eq\./,'');
      const cursorDate=scope.match(/created_at\.lt\.([^,)]+)/)?.[1],cursorId=scope.match(/id\.lt\.([\da-f-]{36})/)?.[1];
      const matching=reports.filter(r=>((r.work_day>=start&&r.work_day<=end)||(r.kind==='cycle_closed'&&r.work_day==null))&&(!field||r.field_id===field)&&(!person||r.worker_id===person)&&(!cursorDate||Date.parse(r.created_at)<Date.parse(cursorDate)||(r.created_at===cursorDate&&r.id<cursorId)));
      const rows=matching.slice(offset,offset+limit); queries.push({limit,offset,field,person,cursorDate,rows:rows.length});
      return reply(rows,{'Content-Range':`${offset}-${Math.max(offset,offset+rows.length-1)}/${matching.length}`});
    }
    if(url.pathname.startsWith('/storage/v1/object/sign/photos/')) {
      if(request.method()==='POST'){signatures++;return reply({signedURL:`${url.pathname.replace('/storage/v1','')}?token=mock`});}
      return route.fulfill({status:200,headers:{'Content-Type':'image/jpeg','Access-Control-Allow-Origin':'*'},body:jpg});
    }
    throw new Error(`Solicitud inesperada: ${url.pathname}`);
  });
  const page=await context.newPage(),errors=[]; page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:4179'); await page.locator('input[name=identity]').fill('6.000.000-K'); await page.locator('input[name=password]').fill('Password123!'); await page.getByRole('button',{name:'Ingresar',exact:false}).click();
  await page.getByRole('heading',{name:'Tu campo, al día',exact:true}).waitFor();
  assert.equal(summaries,1);assert.equal(queries.length,0);assert.equal(signatures,0);
  await page.getByRole('link',{name:'Reportes',exact:false}).click();
  await page.locator('#report-results[aria-busy="false"]').waitFor();
  assert.equal(await page.locator('#report-results tbody tr').count(),25);assert.equal(queries.at(-1).limit,25);assert.equal(signatures,0);
  await page.getByRole('button',{name:'Siguiente',exact:false}).click();await page.locator('#report-results[aria-busy="false"]').waitFor();assert.equal(queries.at(-1).offset,25);
  await page.getByRole('button',{name:'Ver foto',exact:true}).first().click();await page.waitForFunction(()=>document.querySelector('.full-photo')?.naturalWidth>0);assert.equal(signatures,1);
  await page.locator('#close-photo').click();await page.getByRole('button',{name:'Ver foto',exact:true}).first().click();await page.waitForFunction(()=>document.querySelector('.full-photo')?.naturalWidth>0);assert.equal(signatures,1);await page.locator('#close-photo').click();
  await page.locator('#filter-field').selectOption(fields[0].id);await page.locator('#report-results[aria-busy="false"]').waitFor();assert.equal(queries.at(-1).field,fields[0].id);assert.equal(queries.at(-1).offset,0);
  await page.locator('#filter-worker').selectOption(worker);await page.locator('#report-results[aria-busy="false"]').waitFor();assert.equal(queries.at(-1).person,worker);
  await page.locator('#filter-field').selectOption('');await page.locator('#report-results[aria-busy="false"]').waitFor();await page.locator('#filter-worker').selectOption('');await page.locator('#report-results[aria-busy="false"]').waitFor();
  const beforePrint=queries.length;
  await page.evaluate(()=>{window.print=()=>{window.printRequested=true;window.dispatchEvent(new Event('beforeprint'));};});
  await page.getByRole('button',{name:'Imprimir / PDF',exact:true}).click();await page.waitForFunction(()=>window.printRequested===true);
  assert.equal(await page.locator('#print-report tbody tr').count(),276);assert.equal(signatures,1);
  const printQueries=queries.slice(beforePrint);assert.equal(printQueries.length,2);assert.equal(printQueries[0].limit,250);assert.ok(printQueries[1].cursorDate);assert.equal(printQueries[1].rows,26);
  await page.emulateMedia({media:'print'});assert.equal(await page.locator('.layout').isVisible(),false);assert.equal(await page.locator('#print-report').isVisible(),true);
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));await page.emulateMedia({media:'screen'});assert.equal(await page.locator('#print-report').count(),0);assert.deepEqual(errors,[]);
  console.log('OK: resumen en 1 RPC, cero URLs automáticas, páginas de25, filtros servidor, URL firmada cacheada y 276 registros impresos en2 lotes. API simulada.');
}finally{await browser?.close();server.kill();}
