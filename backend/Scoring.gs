// The private SecureBank.gs must be installed in Apps Script separately.
function trustedQuestions_(session) {
  if(typeof SECURE_QUESTION_BANK==='undefined')throw Error('Private question bank is not configured.');
  const focus=JSON.parse(session.focus||'[]'), n=Number(session.questions);
  if(!Number.isInteger(n)||n<1||n>200)throw Error('Invalid session size.');
  return (session.mode==='test'?testQuestions_:highlighterQuestions_)(Number(session.set),focus,n);
}
function displaySeed_(session) {
  return parseInt(sha256Hex_(String(session.key)+':display-order').slice(0,8),16);
}
function clientBundle_(session, reveal) {
  const all=trustedQuestions_(session);
  const visible=session.mode==='test'?all.slice(0,Number(session.questions)):all;
  return visible.map(q=>{
    if(reveal)return q;
    const options=q.o.slice();
    for(let i=options.length-1;i>0;i--){
      const hex=Utilities.getUuid().replace(/-/g,'').slice(0,8);
      const j=Math.floor(parseInt(hex,16)/4294967296*(i+1));
      [options[i],options[j]]=[options[j],options[i]];
    }
    return {q:q.q,s:q.s,o:options};
  });
}
function gradeSession_(session, answers) {
  if(session.status!=='running'||remainingSeconds_(session)<=0)throw Error('Session is closed.');
  const qs=trustedQuestions_(session).slice(0,Number(session.questions));
  if(!Array.isArray(answers)||answers.length!==qs.length)throw Error('Incomplete results.');
  const wrong=[], flags=qs.map((q,i)=>{
    if(typeof answers[i]!=='string'||!q.o.includes(answers[i]))throw Error('Invalid answer.');
    return answers[i]===q.c;
  });
  // Match the fixed final-question order used by the client.
  const fin=session.mode==='test'?0:Number(session.questions)/5;
  const seed=displaySeed_(session)*31+fin;
  const ids=Array.from({length:qs.length},(_,i)=>i);
  let state=seed|0;
  function random(){state=state+0x6D2B79F5|0;let t=Math.imul(state^state>>>15,1|state);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
  for(let i=ids.length-1;i>0;i--){const j=random()*(i+1)|0;[ids[i],ids[j]]=[ids[j],ids[i]]}
  ids.forEach((id,i)=>{if(!flags[id])wrong.push(i+1)});
  return {score:flags.filter(Boolean).length,wrong:wrong.join(','),
    answers:JSON.stringify(qs.map((q,i)=>[q.q,flags[i]]))};
}
function highlighterQuestions_(seed,focus,n){
 const B=SECURE_QUESTION_BANK,S={focus},QN=()=>n;
function rng(s){return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296}}
function mix(a,r){a=a.slice();for(let i=a.length-1;i>0;i--){const j=r()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a}
const norm=s=>s.toLowerCase().split('•').map(x=>x.replace(/[^a-z0-9]/g,'')).sort().join('|');
const num=s=>/^[\d\s.,:%\/-]+/.test(s);
function wrong(e,n,r){return mix(e[3],r).slice(0,n)}
// Each session gets its own set of 50 questions; the host's question count uses the first ones of that set.
function classify(question) {
  const q=String(question).toLowerCase();
  const topics=[
    ['Navigation',/map|compass|latitude|longitude|chart|bearing|navigation|orientee|azimuth/],
    ['Health & fitness',/food|body|fitness|aid\b|exercise|blood|health|diet|drug|alcohol|injur|heart|nutri|muscle|poison/],
    ['Leadership',/leader|motivat|team|communicat|decision|management|responsib|ethic/],
    ['Citizenship',/amendment|constitution|government|president|citizen|congress|democra|rights|law\b/],
    ['Cadet skills',/uniform|rank|drill|salute|njrotc|cadet|insignia|flag|march|enlisted/],
    ['History',/war\b|battle|history|historical|\b(17|18|19)\d\d\b/],
    ['Science',/space|orbit|atmospher|earth|ocean|weather|wind|pressure|physics|aircraft/],
    ['Naval operations',/naval|navy|ship|sea\b|marine|sail|fleet|military|submarine/]
  ];
  return topics.find(t=>t[1].test(q))?.[0] || 'General studies';
}

function emphasize(list){
 const focus=S?.focus||[];
 if(!focus.length)return list;
 const preferred=[],rest=[];
 for(const item of list)(focus.includes(classify(item[0]))?preferred:rest).push(item);
 const take=Math.min(15,preferred.length);
 return preferred.slice(0,take).concat(rest,preferred.slice(take));
}
function buildBase(seed){const r=rng(seed);
 const F=B.filter(x=>!/(of the above|all answers|all (three|of these))/i.test(x[1])),per=Math.floor(F.length/50);
 const pool=mix(F,rng(1000+Math.floor(seed/per)));
 const pick=S?.focus?.length?emphasize(mix(pool,rng(seed+29))).slice(0,50):pool.slice(seed%per*50,seed%per*50+50);
 const tf=mix(pick.map((_,i)=>i%10<3),r);
 return pick.map((e,i)=>{if(tf[i]){const yes=r()<.5,sh=yes?e[1]:wrong(e,1,r)[0];return{q:'True or False: '+e[0],s:'Proposed answer: '+sh,o:['True','False'],c:yes?'True':'False',fix:yes?'':e[1]}}
  return{q:e[0],s:'',o:[e[1],...wrong(e,3,r)],c:e[1]}})}
// Recall gets 3 to 7 questions carried over from the previous session (the set before this one)
function build(seed){const base=buildBase(seed);if(!(seed>0))return base;
 const prev=buildBase(seed-1).slice(0,50),c=3+(seed*7)%5;
 return base.concat(mix(prev,rng(seed*13+5)).slice(0,c))}

 return build(seed);
}

function testQuestions_(seed,focus,n){
 const B=SECURE_QUESTION_BANK,S={focus},QN=()=>n;
function rng(s){return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t^=t+Math.imul(t^t>>>7,61|t);return((t^t>>>14)>>>0)/4294967296}}
function mix(a,r){a=a.slice();for(let i=a.length-1;i>0;i--){const j=r()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a}
const norm=s=>s.toLowerCase().split('•').map(x=>x.replace(/[^a-z0-9]/g,'')).sort().join('|');
const num=s=>/^[\d\s.,:%\/-]+/.test(s);
function wrong(e,n,r){return mix(e[3],r).slice(0,n)}
// Each session gets its own set of 50 questions; the host's question count uses the first ones of that set.
function classify(question) {
  const q=String(question).toLowerCase();
  const topics=[
    ['Navigation',/map|compass|latitude|longitude|chart|bearing|navigation|orientee|azimuth/],
    ['Health & fitness',/food|body|fitness|aid\b|exercise|blood|health|diet|drug|alcohol|injur|heart|nutri|muscle|poison/],
    ['Leadership',/leader|motivat|team|communicat|decision|management|responsib|ethic/],
    ['Citizenship',/amendment|constitution|government|president|citizen|congress|democra|rights|law\b/],
    ['Cadet skills',/uniform|rank|drill|salute|njrotc|cadet|insignia|flag|march|enlisted/],
    ['History',/war\b|battle|history|historical|\b(17|18|19)\d\d\b/],
    ['Science',/space|orbit|atmospher|earth|ocean|weather|wind|pressure|physics|aircraft/],
    ['Naval operations',/naval|navy|ship|sea\b|marine|sail|fleet|military|submarine/]
  ];
  return topics.find(t=>t[1].test(q))?.[0] || 'General studies';
}

function emphasize(list){
 const focus=S?.focus||[];
 if(!focus.length)return list;
 const preferred=[],rest=[];
 for(const item of list)(focus.includes(classify(item[0]))?preferred:rest).push(item);
 const take=Math.min(15,preferred.length);
 return preferred.slice(0,take).concat(rest,preferred.slice(take));
}
function buildBase(seed){
 const r=rng(seed+8307);
 return emphasize(mix(B,r)).slice(0,Math.max(50,QN())).map(e=>({q:e[0],s:'',o:[e[1],...wrong(e,3,r)],c:e[1]}))
}
function build(seed){return buildBase(seed)}

 return build(seed);
}
