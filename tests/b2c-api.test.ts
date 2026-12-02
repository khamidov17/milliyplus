import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID, randomInt } from 'node:crypto';
import { once } from 'node:events';
// Explicit opt-in: this creates only synthetic learner fixtures and cleans them.
// Live integration test: needs a real Supabase project. Skip cleanly (exit 0)
// unless explicitly enabled AND configured, so `npm test` passes offline.
// Run with `npm run test:live`.
if (process.env.RUN_B2C_LIVE_TESTS !== '1' || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.SUPABASE_JWT_SECRET) {
  console.log('SKIP: live B2C API test (set RUN_B2C_LIVE_TESTS=1 and the Supabase env vars; see `npm run test:live`).');
  process.exit(0);
}
process.env.NODE_ENV='production'; process.env.PRODUCT_MODE='b2c'; process.env.RATE_LIMIT_BACKEND='database'; process.env.VERCEL='1';
process.env.TELEGRAM_BOT_TOKEN=''; process.env.GEMINI_API_KEY=''; process.env.OPENAI_API_KEY='';
const { createApp } = await import('../src/server/app');
const { supabaseAdmin: db } = await import('../src/server/lib/supabase');
const { mintAccessToken } = await import('../src/server/auth/tokens');
const server=createApp().listen(0,'127.0.0.1'); await once(server,'listening');
const address=server.address(); if (!address || typeof address==='string') throw new Error('No test address');
const base=`http://127.0.0.1:${address.port}`;
const uid=randomUUID(), foreign=randomUUID(); const telegramId=-randomInt(100000000,2000000000); const code=String(randomInt(0,1000000)).padStart(6,'0');
let token=''; let cookie=''; let checks=0;
async function request(path:string,method='GET',body?:unknown,status=200,auth=token) {
 const r=await fetch(base+'/api'+path,{method,headers:{...(auth?{Authorization:`Bearer ${auth}`} : {}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...(cookie?{cookie}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
 const data=await r.json(); assert.equal(r.status,status,`${method} ${path}: ${JSON.stringify(data)}`); checks++;
 return {data,r};
}
async function requireDb(result:any) { if(result.error) throw new Error(result.error.message); return result.data; }
try {
 await requireDb(await db.from('profiles').insert([{id:uid,telegram_id:telegramId,name:'B2C API QA temporary'},{id:foreign,telegram_id:telegramId-1,name:'B2C isolation QA temporary'}]));
 await requireDb(await db.from('telegram_login_codes').insert({code,telegram_id:telegramId,chat_id:telegramId,expires_at:new Date(Date.now()+120000).toISOString()}));
 await request('/ready'); await request('/subjects'); await request('/public/live'); await request('/profile','GET',undefined,401);
 const login=await request('/auth/telegram/code','POST',{code}); token=login.data.accessToken; assert.ok(token);
 cookie=login.r.headers.get('set-cookie')!.split(';')[0];
 await request('/auth/telegram/code','POST',{code},401);
 await request('/subject-onboarding/complete','POST',{subjects:['mathematics','english']});
 await request('/subject-onboarding/status'); await request('/avatar-onboarding/complete','POST',{gender:'male',avatarEmoji:'📚'});
 const start=await request('/practice-sessions','POST',{subjectId:'mathematics',topicId:'all',difficulty:'mixed',totalQuestions:2,mode:'practice'},201);
 const session=start.data; assert.equal(session.questions.length,2);
 assert.equal(session.questions[0].correctOptionId,undefined,'answer key was exposed');
 await request(`/practice-sessions/${session.id}`,'GET',undefined,404,mintAccessToken(foreign,'student',null));
 const key=await requireDb(await db.from('questions').select('correct_option_id').eq('id',session.questions[0].id).single());
 const answer={questionId:session.questions[0].id,selectedOptionId:key.correct_option_id,isCorrect:false,timeSpentSeconds:12};
 const saved=await request(`/practice-sessions/${session.id}/answer`,'PATCH',answer); assert.equal(saved.data.answers[answer.questionId].isCorrect,true);
 await request(`/practice-sessions/${session.id}/answer`,'PATCH',answer);
 const finish=await request(`/practice-sessions/${session.id}/finish`,'POST'); assert.equal(finish.data.correctAnswers,1); assert.equal(finish.data.timeSpentSeconds,12);
 const profile1=(await request('/profile')).data;
 const repeated=await request(`/practice-sessions/${session.id}/finish`,'POST'); assert.equal(repeated.data.sessionId,finish.data.sessionId);
 const profile2=(await request('/profile')).data; assert.equal(profile1.xp,profile2.xp);
 await request(`/practice-sessions/${session.id}/answer`,'PATCH',answer,409);
 await request('/practice-history'); await request('/readiness');
 const writing=(await request('/practice-sessions','POST',{subjectId:'english',topicId:'english_beta_writing',difficulty:'easy',totalQuestions:1,mode:'practice'},201)).data;
 const wq=writing.questions[0]; assert.equal(wq.authoringContext.module,'writing');
 await request(`/practice-sessions/${writing.id}/answer`,'PATCH',{questionId:wq.id,selectedOptionId:null,answerText:'Too short.',isCorrect:true,timeSpentSeconds:10},400);
 const words=Array.from({length:90},()=> 'practice').join(' ');
 const essay=(await request(`/practice-sessions/${writing.id}/answer`,'PATCH',{questionId:wq.id,selectedOptionId:null,answerText:words,isCorrect:true,timeSpentSeconds:20})).data;
 assert.equal(essay.answers[wq.id].gradingStatus,'ungraded');
 const wf=(await request(`/practice-sessions/${writing.id}/finish`,'POST')).data; assert.equal(wf.ungradedCount,1); assert.equal(wf.totalQuestions,0); assert.equal(wf.wrongAnswers,0);
 const support=(await request('/support','POST',{kind:'help',message:'Synthetic test request; automatically cleaned up.'},201)).data;
 assert.ok(support.id); const own=(await request('/support')).data; assert.equal(own.items.length,1);
 const other=(await request('/support','GET',undefined,200,mintAccessToken(foreign,'student',null))).data; assert.equal(other.items.length,0);
 const mocks=(await request('/mock-exams')).data; const mock=mocks.items.find((m:any)=>m.subjectId==='mathematics'); assert.ok(mock);
 const attempt=(await request(`/mock-exams/${mock.id}/attempts`,'POST',{},201)).data;
 const submission={resultId:randomUUID(),mockId:mock.id,mockTitle:'untrusted title',subjectId:'english',type:mock.type,timeSpentSeconds:0,userAnswers:{},questionIds:attempt.questionIds,attemptId:attempt.attemptId};
 const mr=(await request('/mock-results','POST',submission,201)).data; assert.equal(mr.subjectId,'mathematics'); assert.equal(mr.mockTitle,mock.title);
 const xp=(await request('/profile')).data.xp; const replay=(await request('/mock-results','POST',submission)).data; assert.equal(replay.id,mr.id); assert.equal((await request('/profile')).data.xp,xp);
 await request('/b2b/groups','GET',undefined,404);
 const refresh=await request('/auth/refresh','POST'); assert.ok(refresh.data.accessToken); cookie=refresh.r.headers.get('set-cookie')?.split(';')[0]||cookie;
 const logout=await fetch(base+'/api/auth/logout',{method:'POST',headers:{cookie,Authorization:`Bearer ${token}`}}); assert.ok(logout.ok); checks++;
 await request('/auth/refresh','POST',undefined,401,'');
 console.log(`PASS: ${checks} live B2C API assertions, isolated synthetic accounts.`);
} finally {
 await requireDb(await db.from('profiles').delete().in('id',[uid,foreign]));
 await requireDb(await db.from('telegram_login_codes').delete().eq('code',code).eq('telegram_id',telegramId));
 await new Promise<void>((resolve,reject)=>server.close((e)=>e?reject(e):resolve()));
 console.log('Synthetic fixtures cleaned up; no Telegram messages sent.');
}
