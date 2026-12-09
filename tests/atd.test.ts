import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { withBusiness } from '../lib/business-context.ts';
import { atdConnect,atdRefresh,atdStatus,atdDisconnect,atdJob } from '../lib/atd-connection.ts';
import { db as serviceDb } from '../lib/db.ts';
const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
const token='A'.repeat(43),tenant='acceptance-atd-tenant',remote=randomUUID(),prefix=`ATD acceptance ${Date.now()}`;
const stamp=new Date().toISOString();
const fixture={tenantId:tenant,businessId:remote,clients:[{id:'intake-1',firstName:'Acceptance',lastName:'Client',email:'not-copied@example.com',status:'SUBMITTED',updatedAt:stamp,ssn:'NEVER_IMPORT_THIS',returnProfiles:[{id:'return-1',taxYear:2026,status:'IN_PREPARATION',updatedAt:stamp,bankAccount:'NEVER_IMPORT_THIS'}]}],templates:[{document:{private:'NEVER_IMPORT_THIS'}}],operations:{version:1,totals:{clients:6,onboarding:2,onboardingComplete:1,applications:3},clientMetrics:{inProgress:4,registeredClients:9},clients:[{id:'client-membership-1',name:'Acceptance Client',status:'ACTIVE',createdAt:stamp,updatedAt:stamp}],onboarding:[{id:'onboarding-1',name:'Acceptance Tax Doctor',status:'In progress',createdAt:stamp,updatedAt:stamp,steps:[{label:'Account',complete:true},{label:'ICA agreement',complete:false}]}],applications:[{id:'application-1',name:'Acceptance Applicant',status:'SUBMITTED',createdAt:stamp,updatedAt:stamp,steps:[{label:'Kickoff completed',complete:false}]}]}};
const bodies:unknown[]=[];const businessIds:string[]=[];
test('ATD scoped CEO connection uses the existing bridge contract without copying private tax data',async t=>{
 let mode:'ok'|'unchanged'|'denied'|'wrong-scope'|'bad-schema'|'offline'|'redirect'='ok',requests=0,seenTag='';
 const server=createServer(async(req,res)=>{assert.equal(req.method,'GET');assert.equal(req.url,'/api/integrations/bizcore?conditional=1');assert.equal(req.headers.authorization,`Bearer ${token}`);assert.equal(req.headers['x-bizcore-business'],remote);seenTag=String(req.headers['if-none-match']??'');requests++;
  if(mode==='denied'){res.writeHead(401);res.end('Private error text is not forwarded');return;}
  if(mode==='redirect'){res.writeHead(302,{Location:'http://127.0.0.1:1/do-not-forward-token'});res.end();return;}
  if(mode==='offline'){res.writeHead(503);res.end('Provider-only error details');return;}
  if(mode==='unchanged'){res.writeHead(304,{ETag:'"atd-v1"'});res.end();return;}
  res.writeHead(200,{'Content-Type':'application/json',ETag:'"atd-v1"'});res.end(JSON.stringify(mode==='wrong-scope'?{...fixture,tenantId:'wrong-tenant'}:mode==='bad-schema'?{...fixture,operations:{...fixture.operations,totals:{clients:-1}}}:fixture));
 });
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));const port=(server.address() as {port:number}).port;
 const names=['TAXCORE_ORIGIN','ATD_BUSINESS_ID','ATD_TENANT_ID','ATD_REMOTE_BUSINESS_ID','ATD_ENCRYPTION_KEY','ATD_SYNC_JOB_SECRET'] as const;const previous=Object.fromEntries(names.map(n=>[n,process.env[n]]));
 process.env.TAXCORE_ORIGIN=`http://127.0.0.1:${port}`;process.env.ATD_ENCRYPTION_KEY=Buffer.alloc(32,7).toString('base64');process.env.ATD_TENANT_ID=tenant;process.env.ATD_REMOTE_BUSINESS_ID=remote;process.env.ATD_SYNC_JOB_SECRET='acceptance-job-secret-with-at-least-32-characters';delete process.env.ATD_BUSINESS_ID;
 try{
  const owner=await db.user.findUniqueOrThrow({where:{email:'executive@bizcore.local'}}),member=await db.user.findUniqueOrThrow({where:{email:'member@bizcore.local'}});
  const a=await db.business.create({data:{ownerId:owner.id,name:`${prefix} A`,industry:'Acceptance only'}}),b=await db.business.create({data:{ownerId:owner.id,name:`${prefix} B`,industry:'Acceptance only'}});businessIds.push(a.id,b.id);
  await db.businessMembership.create({data:{businessId:a.id,userId:member.id,role:'TEAM_MEMBER',center:'Technology'}});
  const run=<T>(fn:Parameters<typeof withBusiness<T>>[2],which=a.id,user=owner)=>withBusiness(user,which,fn);
  const age=()=>db.atdConnection.update({where:{businessId:a.id},data:{lastCheckedAt:new Date(Date.now()-60000)}});
  await t.test('unconnected owner sees unavailable data rather than sample counts',async()=>{const s=await run(u=>atdStatus(u));assert.equal(s.connection,null);assert.equal(s.data,null);assert.equal(requests,0);});
  await t.test('staff cannot view, connect, refresh, or disconnect the CEO connection',async()=>{for(const fn of [(u:typeof member)=>atdStatus(u),(u:typeof member)=>atdConnect(u,{tenantId:tenant,remoteBusinessId:remote,token}),(u:typeof member)=>atdRefresh(u),(u:typeof member)=>atdDisconnect(u)])await assert.rejects(()=>run(fn,a.id,member),(e:unknown)=>(e as {status:number}).status===403);});
  await t.test('CUID workspace explicitly maps to the previous ATD business UUID',async()=>{assert.notEqual(a.id,remote);const s=await run(u=>atdConnect(u,{tenantId:tenant,remoteBusinessId:remote,token}));assert.equal(s.connection?.state,'Connected');assert.equal(s.connection?.remoteBusinessId,remote);assert.equal(s.businessId,a.id);assert.equal(s.data?.totals.clients,6);assert.equal(s.data?.clientMetrics.registeredClients,9);});
  await t.test('token is encrypted and private fields are not persisted or returned',async()=>{const c=await db.atdConnection.findUniqueOrThrow({where:{businessId:a.id}});assert.ok(c.sealedToken&&!c.sealedToken.includes(token));assert.ok(!JSON.stringify(c.data).includes('NEVER_IMPORT_THIS'));assert.ok(!JSON.stringify(c.data).includes('not-copied@example.com'));const s=await run(u=>atdStatus(u));assert.ok(!JSON.stringify(s).includes(token));assert.ok(!JSON.stringify(s).includes('sealedToken'));assert.equal(s.data?.onboarding[0].steps?.[1].complete,false);});
  await t.test('another business cannot see or reuse the source connection',async()=>{assert.equal((await run(u=>atdStatus(u),b.id)).data,null);await assert.rejects(()=>run(u=>atdConnect(u,{tenantId:tenant,remoteBusinessId:remote,token}),b.id),(e:unknown)=>(e as {status:number}).status===409);});
  await t.test('conditional refresh handles unchanged data and throttles repeated requests',async()=>{await age();mode='unchanged';const s=await run(u=>atdRefresh(u));assert.equal(seenTag,'"atd-v1"');assert.equal(s.data?.totals.clients,6);const before=requests;await run(u=>atdRefresh(u));assert.equal(requests,before);});
  await t.test('upstream scope mismatch or malformed aggregates do not overwrite verified data',async()=>{for(const next of ['wrong-scope','bad-schema'] as const){mode=next;await age();await assert.rejects(()=>run(u=>atdRefresh(u)),(e:unknown)=>(e as {status:number}).status===502);assert.equal((await run(u=>atdStatus(u))).data?.totals.clients,6);}});
  await t.test('service failures keep the last successful snapshot with an explicit error',async()=>{mode='offline';await age();await assert.rejects(()=>run(u=>atdRefresh(u)),(e:unknown)=>(e as {status:number}).status===502);const s=await run(u=>atdStatus(u));assert.equal(s.connection?.state,'Refresh failed');assert.equal(s.data?.totals.clients,6);assert.ok(!s.connection?.lastError.includes('Provider-only'));});
  await t.test('redirect responses cannot forward the scoped token',async()=>{mode='redirect';await age();await assert.rejects(()=>run(u=>atdRefresh(u)),(e:unknown)=>(e as {status:number}).status===502);});
  await t.test('a revoked ATD grant purges cached operational details',async()=>{mode='denied';await age();await assert.rejects(()=>run(u=>atdRefresh(u)),(e:unknown)=>(e as {status:number}).status===401);const s=await run(u=>atdStatus(u));assert.equal(s.connection?.state,'Access denied');assert.equal(s.data,null);});
  await t.test('a restored grant can reconnect and an authenticated job refreshes only its selected business',async()=>{mode='ok';await run(u=>atdConnect(u,{tenantId:tenant,remoteBusinessId:remote,token}));await age();const job=(secret:string)=>new Request('http://127.0.0.1/api/jobs',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${secret}`},body:JSON.stringify({businessId:a.id})});await assert.rejects(()=>atdJob(job('wrong')),(e:unknown)=>(e as {status:number}).status===401);const result=await atdJob(job(process.env.ATD_SYNC_JOB_SECRET!));assert.equal(result.businessId,a.id);assert.equal(result.state,'Connected');assert.ok(!JSON.stringify(result).includes('Acceptance Client'));});
  await t.test('source pin changes hide cached data instead of reusing a different workspace',async()=>{process.env.ATD_BUSINESS_ID=b.id;const s=await run(u=>atdStatus(u));assert.equal(s.data,null);assert.equal(s.configuration.allowed,false);delete process.env.ATD_BUSINESS_ID;});
  await t.test('disconnect removes encrypted credentials and cached records',async()=>{const s=await run(u=>atdDisconnect(u));assert.equal(s.connection,null);assert.equal(s.data,null);assert.equal(await db.atdConnection.count({where:{businessId:a.id}}),0);});
 }finally{
  for(const n of names){if(previous[n]===undefined)delete process.env[n];else process.env[n]=previous[n];}
  await db.atdConnection.deleteMany({where:{businessId:{in:businessIds}}});await db.audit.deleteMany({where:{businessId:{in:businessIds}}});await db.business.deleteMany({where:{id:{in:businessIds}}});await db.$disconnect();await serviceDb.$disconnect();await new Promise<void>(resolve=>server.close(()=>resolve()));
 }
});
