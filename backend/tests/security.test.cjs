const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');

function fixture(){
  const props={},mail=[],tables={Users:[],Tokens:[]};
  const c=vm.createContext({
    Utilities:{getUuid:crypto.randomUUID,DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},
      computeDigest:(_,s)=>Array.from(crypto.createHash('sha256').update(s).digest())},
    PropertiesService:{getScriptProperties:()=>({
      getProperty:k=>props[k]??null,setProperty:(k,v)=>{props[k]=v},
      setProperties:o=>Object.assign(props,o),deleteProperty:k=>delete props[k],
      getProperties:()=>({...props})
    })},
    MailApp:{getRemainingDailyQuota:()=>100,sendEmail:(to,subject,body)=>mail.push({to,body})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,hasLock:()=>true,releaseLock(){}})},
    SpreadsheetApp:{flush(){}},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:text=>({setMimeType:()=>text})}
  });
  const dir=path.resolve(__dirname,'..');
  for(const file of ['Code.gs','Progress.gs','Security.gs','Scoring.gs'])
    vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),c,{filename:file});
  vm.runInContext(fs.readFileSync(process.env.SECURE_BANK_FILE,'utf8'),c);
  c.readTable_=name=>tables[name]||(tables[name]=[]);
  c.appendObj_=(name,obj)=>c.readTable_(name).push({...obj,_row:c.readTable_(name).length+2});
  c.updateRow_=(name,row,patch)=>Object.assign(c.readTable_(name).find(x=>x._row===row),patch);
  c.member_=u=>({userId:u.userId,role:u.role});
  c.honors_=()=>({achievements:[]});
  return {c,mail,tables,props};
}

test('email verification is single-use and old tokens cannot authenticate',()=>{
  const {c,mail,tables}=fixture();
  c.emailChallenge_({email:'cadet@example.org'});
  assert.throws(()=>c.emailChallenge_({email:'cadet@example.org'}),/wait/);
  const code=mail[0].body.match(/[a-f0-9]{64}/)[0];
  assert.throws(()=>c.emailVerify_({email:'cadet@example.org',code:'bad'}),/Invalid/);
  const result=c.emailVerify_({email:'cadet@example.org',code,create:true,firstName:'Jane',lastName:'Doe'});
  assert.equal(result.user.role,'student');
  assert.equal(c.getUserByToken_(result.token).email,'cadet@example.org');
  assert.equal(c.getUserByToken_('legacy-token'),null);
  assert.throws(()=>c.emailVerify_({email:'cadet@example.org',code}),/new sign-in/);
  tables.Tokens[0].createdAt=new Date(Date.now()-700000).toISOString();
  assert.throws(()=>c.requireRecent_(result.token),/Sign in again/);
});

test('6-digit sign-in code works and is single-use',()=>{
  const {c,mail}=fixture();
  c.emailChallenge_({email:'pin@example.org'});
  const pin=mail[0].body.match(/6-digit sign-in code is: (\d{6})/)[1];
  const result=c.emailVerify_({email:'pin@example.org',code:pin,create:true,firstName:'Sam',lastName:'Lee'});
  assert.equal(result.user.role,'student');
  assert.equal(c.getUserByToken_(result.token).email,'pin@example.org');
  assert.throws(()=>c.emailVerify_({email:'pin@example.org',code:pin}),/new sign-in/);
});

test('server grades selected answers and never exposes test keys before submission',()=>{
  const {c}=fixture();
  const session={set:123,focus:'[]',questions:50,mode:'test',key:'staff:private',
    status:'running',minutes:45,elapsedBefore:0,startedAt:new Date().toISOString()};
  const trusted=c.trustedQuestions_(session).slice(0,50);
  const publicQs=c.clientBundle_(session,false);
  assert.equal(publicQs.length,50);
  assert.ok(publicQs.every(q=>q.c===undefined && q.fix===undefined));
  const answers=trusted.map(q=>q.c);
  assert.equal(c.gradeSession_(session,answers).score,50);
  answers[0]=trusted[0].o.find(o=>o!==trusted[0].c);
  assert.equal(c.gradeSession_(session,answers).score,49);
  assert.throws(()=>c.gradeSession_(session,answers.map(()=>['forged','forged'])),/Invalid answer/);
  assert.throws(()=>c.gradeSession_({...session,status:'stopped'},answers),/closed/);
});

test('Highlighters grade against the same server bundle',()=>{
  const {c}=fixture();
  const session={set:7,focus:'[]',questions:20,mode:'highlighter',key:'staff:private',
    status:'running',minutes:45,startedAt:new Date().toISOString()};
  const qs=c.trustedQuestions_(session).slice(0,20);
  assert.equal(c.gradeSession_(session,qs.map(q=>q.c)).score,20);
  assert.throws(()=>c.gradeSession_(session,[]),/Incomplete/);
});

test('staff-only hosting and participant submissions are checked through the API',()=>{
  const {c,mail,tables}=fixture();
  const post=body=>JSON.parse(c.doPost({postData:{contents:JSON.stringify(body)}}));
  function signIn(email){
    c.emailChallenge_({email});
    const code=mail.at(-1).body.match(/[a-f0-9]{64}/)[0];
    return c.emailVerify_({email,code,create:true,firstName:'Jane',lastName:'Doe'});
  }
  const staff=signIn('staff@example.org'),student=signIn('student@example.org');
  tables.Users.find(u=>u.userId===staff.user.userId).role='commander';
  c.focus_=()=>[];
  assert.equal(post({action:'create',authToken:student.token,mode:'test'}).ok,false);
  const host=post({action:'create',authToken:staff.token,mode:'test'});
  assert.equal(host.ok,true);
  const joined=post({action:'join',authToken:student.token,code:host.code,mode:'test'});
  assert.equal(joined.ok,true);
  assert.equal(joined.bundle.length,0);
  assert.equal(post({action:'control',authToken:student.token,code:host.code,key:host.key,status:'running'}).ok,false);
  assert.equal(post({action:'control',authToken:staff.token,code:host.code,key:host.key,status:'running'}).ok,true);
  const packet=post({action:'ping',authToken:student.token,code:host.code,id:joined.id,bundleReady:false});
  assert.ok(packet.bundle.every(q=>q.c===undefined));
  const session=tables.Sessions.find(s=>s.code===host.code);
  const answers=c.trustedQuestions_(session).slice(0,50).map(q=>q.c);
  assert.equal(post({action:'ping',authToken:student.token,code:host.code,id:joined.id,score:999,answers:answers.map(()=>['fake','fake'])}).ok,false);
  const result=post({action:'ping',authToken:student.token,code:host.code,id:joined.id,score:999,answers});
  assert.equal(result.ok,true);
  assert.equal(result.myScore,50);
});

test('brawl.questions requires sign-in and returns shuffled questions with topics',()=>{
  const {c,mail}=fixture();
  const post=body=>JSON.parse(c.doPost({postData:{contents:JSON.stringify(body)}}));
  assert.equal(post({action:'brawl.questions',count:10}).ok,false);
  c.emailChallenge_({email:'brawler@example.org'});
  const code=mail.at(-1).body.match(/[a-f0-9]{64}/)[0];
  const user=c.emailVerify_({email:'brawler@example.org',code,create:true,firstName:'Alex',lastName:'Chen'});
  const res=post({action:'brawl.questions',authToken:user.token,count:10});
  assert.equal(res.ok,true);
  assert.equal(res.questions.length,10);
  assert.ok(Array.isArray(res.topics) && res.topics.length>0);
  assert.ok(res.questions.every(q=>q.q && q.a && q.category));
});
