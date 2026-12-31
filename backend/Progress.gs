function day_(date) {
  const d=new Date(date);
  const key='pt:'+Math.floor(d.getTime()/3600000);
  return requestCache_[key] || (requestCache_[key]=Utilities.formatDate(d,PACIFIC_TZ,'yyyy-MM-dd'));
}

function rankCompare_(a,b) {
  if (+a.score!==+b.score) return b.score-a.score;
  const parse = p=>String(p.wrong||'').split(',').filter(Boolean).map(Number);
  const x=parse(a), y=parse(b);
  for(let i=0;i<Math.max(x.length,y.length);i++){
    if(x[i]===undefined)return -1;
    if(y[i]===undefined)return 1;
    if(x[i]!==y[i]) return (y[i]||0)-(x[i]||0);
  }
  return Number(b.recall||0)-Number(a.recall||0);
}

function history_() {
  if (requestCache_.history) return requestCache_.history;
  const events = readTable_(SHEETS.SCORES).map(e=>{
    const date = e.createdAt && Number.isFinite(Date.parse(e.createdAt)) ? day_(e.createdAt) : String(e.monthKey).slice(0,7)+'-01';
    return {...e,date,monthKey:date.slice(0,7),points:Number(e.points)};
  }).sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt));
  return requestCache_.history=events;
}

// Fold score changes into Pacific daily closing standings. A live lead and
// a completed day are separate so a mid-day loss can be recovered.
function season_(month) {
  if (requestCache_[month]) return requestCache_[month];
  const today=pacificNow_().date;
  const events=history_().filter(e=>e.monthKey===month && e.date<=today && /^\d{4}-\d\d-\d\d$/.test(e.date));
  const totals=new Map(), best={}, starts={};
  let leader='', days=0, cursor=0;
  const end=month===today.slice(0,7) ? Number(today.slice(-2)) : new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate();
  let rows=[];
  for(let d=1;d<=end;d++){
    const date=month+'-'+String(d).padStart(2,'0');
    while(cursor<events.length && events[cursor].date===date){
      const e=events[cursor++];
      const row=totals.get(e.userId)||{userId:e.userId,score:0,events:0,highlighter:0,test:0,quickhits:0};
      row.score+=e.points;
      row[e.source]+=e.points;
      row.events++;
      row.wrong=e.wrong;
      row.recall=e.recall;
      totals.set(e.userId,row);
    }
    rows=Array.from(totals.values()).sort((a,b)=>rankCompare_(a,b) ||
      Number(b.userId===leader)-Number(a.userId===leader) || a.userId.localeCompare(b.userId));
    if(date===today || !rows.length) continue;
    const next=rows[0].userId;
    days=next===leader ? days+1 : 1;
    leader=next;
    if(days===d) starts[next]=days;
    best[next]=Math.max(best[next]||0,days);
  }
  return requestCache_[month]={rows,best,starts,leader,days,live:rows[0]?.userId};
}

function streak_(season,id) {
  if(season.leader!==id || season.days<5) return '';
  const n=season.days;
  return n<7 ? n+' days' : Math.floor(n/7)+(n<14?' week':' weeks');
}

function honors_(u) {
  const id=u.userId, current=monthKeyOf_(new Date());
  const now=season_(current);
  if(!requestCache_.badges){
    requestCache_.badges=new Map();
    for(const a of readTable_(SHEETS.ACHIEVEMENTS)){
      const items=requestCache_.badges.get(a.userId)||[];
      items.push(a);
      requestCache_.badges.set(a.userId,items);
    }
  }
  const achievements=(requestCache_.badges.get(id)||[])
    .map(a=>ACHIEVEMENT_DEFS[a.achievementId]).filter(Boolean)
    .map(a=>({id:a.id,name:a.name,icon:a.icon}));
  const titles=achievements.filter(a=>['perfectionist','quick_draw','hot_streak','first_point'].includes(a.id)).map(a=>a.name);
  if(now.live===id) titles.push('Smartest Cookie');
  if(isStaff_(u)) titles.push(u.role==='commander'?'Commander':'Co-Commander');
  let prior='';
  const months=requestCache_.months || (requestCache_.months=Array.from(new Set(history_().map(e=>e.monthKey))).sort());
  for(const month of months){
    const season=season_(month);
    if(season.best[id]>14) titles.push('Academic Daddy');
    if(prior===month && season.starts[id]>=7) titles.push('Sovereign of Two Moons');
    const next=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),1)).toISOString().slice(0,7);
    prior=season.leader===id && season.days>=7 ? next : '';
  }
  if(months.some(m=>season_(m).best[id]>=21) && !achievements.some(a=>a.id==='hot_streak')){
    const {id:badgeId,name,icon}=ACHIEVEMENT_DEFS.hot_streak;
    achievements.push({id:badgeId,name,icon});
    titles.push(name);
  }
  const choices=[...new Set(titles)];
  return {achievements,titles:choices,title:choices.includes(u.title)?u.title:'',streak:streak_(now,id)};
}

function member_(u) {
  const {achievements,...status}=honors_(u);
  return {...publicUser_(u,true),...status};
}

function handleLeaderboard_(body) {
  const currentMonth=monthKeyOf_(new Date());
  const months=Array.from(new Set([currentMonth,...history_().map(e=>e.monthKey)])).sort().reverse();
  const month=months.includes(body.month)?body.month:currentMonth;
  const users=new Map(readTable_(SHEETS.USERS).map(u=>[u.userId,u]));
  const season=season_(month);
  const rows=season.rows.filter(r=>users.has(r.userId)).map(r=>{
    const u=users.get(r.userId);
    const {title}=honors_(u);
    return {userId:u.userId,displayName:u.displayName,avatar:u.avatar,score:r.score,
      title,role:u.role,streak:streak_(season,u.userId)};
  });
  return {ok:true,month,months,currentMonth,rows};
}

function profile_(body) {
  const u=readTable_(SHEETS.USERS).find(x=>x.userId===body.id);
  if(!u) throw Error('Profile unavailable.');
  const {achievements,title,streak}=honors_(u);
  const events=history_().filter(e=>e.userId===u.userId);
  const results=events.map(({date,source,correct,total,points})=>({date,source,correct,total,points})).reverse();
  const viewer=getUserByToken_(body.token);
  const allowed=viewer && (viewer.userId===u.userId || isStaff_(viewer));
  return {ok:true,displayName:u.displayName,avatar:u.avatar,role:u.role,title,streak,achievements,
    results:allowed?results:[]};
}

function siteContact_() {
  const commander=readTable_(SHEETS.USERS).find(u=>u.role==='commander');
  if(!commander) return {ok:true,name:'Sabino Meza',email:'',role:'commander'};
  const full=[commander.firstName,commander.lastName].filter(Boolean).join(' ').trim();
  return {ok:true,name:full||commander.displayName||'Sabino Meza',email:String(commander.email||'').trim(),role:'commander'};
}

function topic_(question) {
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

function countTopics_(answers) {
  const counts={};
  answers.forEach(([q,ok])=>{
    const key=topic_(q);
    const pair=counts[key] || (counts[key]=[0,0]);
    pair[0]+=Number(ok);
    pair[1]++;
  });
  return counts;
}

function dailyTopics_(qs,ans) {
  return countTopics_(qs.map((q,i)=>[q.q,q.c===ans[i]]));
}

function sessionTopics_(p) {
  try {
    return countTopics_(JSON.parse(p.answers||'[]').map(a=>[a[0],a.length===2?a[1]:a[3]==='Yes']));
  } catch (_) { return {}; }
}

function metrics_(scores) {
  const groups={};
  scores.forEach(e=>{
    if(!['test','highlighter','quickhits'].includes(e.source))return;
    for(const key of ['overall',e.source]){
      const group=groups[key] || (groups[key]={correct:0,total:0,points:0,count:0,topics:{},trend:{}});
      group.points+=e.points;
      group.correct+=Number(e.correct);
      group.total+=Number(e.total);
      group.count++;
      if(!group.byDay)group.byDay={};
      const daily=group.byDay[e.date] || (group.byDay[e.date]={});
      const day=group.trend[e.date] || (group.trend[e.date]=[0,0]);
      day[0]+=Number(e.correct);
      day[1]+=Number(e.total);
      for(const [name,pair] of Object.entries(JSON.parse(e.topics||'{}'))){
        const count=daily[name] || (daily[name]=[0,0]);
        count[0]+=pair[0];
        count[1]+=pair[1];
        const topic=group.topics[name] || (group.topics[name]=[0,0]);
        topic[0]+=pair[0];
        topic[1]+=pair[1];
      }
    }
  });
  return groups;
}

function focus_() {
  const topics=metrics_(history_().slice(-300)).overall?.topics || {};
  return Object.keys(topics).filter(k=>topics[k][1]>=5 && k!=='General studies')
    .sort((a,b)=>topics[a][0]/topics[a][1]-topics[b][0]/topics[b][1]).slice(0,2);
}

function buildUserSummary_(id) {
  const month=monthKeyOf_(new Date());
  const scores=history_().filter(e=>e.userId===id);
  const breakdown={highlighter:0,test:0,quickhits:0,total:0};
  scores.filter(e=>e.monthKey===month).forEach(e=>{
    breakdown[e.source]+=e.points;
    breakdown.total+=e.points;
  });
  const recent=scores.slice(-12).reverse().map(({source,note,correct,total,points,createdAt})=>
    ({source,note,correct,total,points,createdAt}));
  return {month,breakdown,recent,stats:metrics_(scores),team:metrics_(history_())};
}

function isStaff_(u) {
  return ['commander','co-commander'].includes(u.role);
}

function roster_() {
  return readTable_(SHEETS.USERS).map(({userId,displayName,role,firstName,lastName})=>
    ({userId,displayName,role,firstName,lastName}));
}

function reportWindow_(body) {
  const today=pacificNow_().date;
  const end=body.date || today;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(end) || end>today ||
      new Date(end+'T12:00:00Z').toISOString().slice(0,10)!==end)throw Error('Choose a valid Pacific date.');
  const days=Number(body.days||0);
  if(![0,7,30,90].includes(days))throw Error('Choose a time range.');
  const start=days?new Date(Date.parse(end+'T12:00:00Z')-(days-1)*86400000).toISOString().slice(0,10):'';
  const scores=history_().filter(e=>e.date<=end && e.date>=start);
  return {today,start,end,scores};
}

function progress_(body) {
  const u=requireUser_(body.token);
  const {scores,start,end,today}=reportWindow_(body);
  const mine=scores.filter(e=>e.userId===u.userId);
  const recent=mine.slice(-20).reverse().map(({date,source,correct,total,points})=>({date,source,correct,total,points}));
  return {ok:true,user:member_(u),start,end,today,stats:metrics_(mine),team:metrics_(scores),recent};
}

function portal_(body) {
  const actor=requireUser_(body.token);
  if(!isStaff_(actor)) throw Error('Command access required.');
  const users=roster_();
  const {scores,start,end,today}=reportWindow_(body);
  if(body.id && !users.some(u=>u.userId===body.id))throw Error('Choose an active cadet.');
  const groups=new Map(),attendance=new Map();
  for(const score of scores){
    if(score.source==='quickhits'){
      if(!attendance.has(score.date))attendance.set(score.date,new Set());
      attendance.get(score.date).add(score.userId);
    }
    if(!groups.has(score.userId))groups.set(score.userId,[]);
    groups.get(score.userId).push(score);
  }
  const attempts=new Map();
  for(const r of readTable_(SHEETS.DAILY)){
    if(r.date!==end || !r.userId)continue;
    if(r.finished==='Yes')attempts.set(r.userId,'Complete');
    else if(!attempts.has(r.userId))attempts.set(r.userId,'Started');
  }
  for(const e of scores)if(e.source==='quickhits' && e.date===end)attempts.set(e.userId,'Complete');
  const open=end===today && pacificNow_().open;
  const roster=users.map(u=>{
    const events=groups.get(u.userId)||[];
    const byMode=metrics_(events);
    const status=attempts.get(u.userId) || (end===today ? open?'Not started':'Opens at 8 AM':'No record');
    const stats={};
    for(const [key,g] of Object.entries(byMode)){
      stats[key]={correct:g.correct,total:g.total,count:g.count,points:g.points,last:Object.keys(g.trend).sort().pop()};
    }
    return {...u,status,stats};
  });
  const student=body.id && groups.get(body.id)||[];
  const daily=roster.filter(u=>u.status==='Complete').length;
  const dailyHistory=Array.from(attendance,([date,ids])=>[date,ids.size]).sort(([a],[b])=>a.localeCompare(b)).slice(-14);
  const perActivity=['highlighter','test','quickhits'].map(key=>{
    const active=roster.filter(u=>u.stats[key]);
    return {key,count:active.length,attempts:active.reduce((n,u)=>n+u.stats[key].count,0)};
  });
  return {ok:true,actor:member_(actor),users:roster,team:metrics_(scores),today,start,end,dailyHistory,perActivity,
    participation:{active:groups.size,roster:roster.length,daily},focus:focus_(),
    summary:body.id?{stats:metrics_(student),recent:student.slice(-12).reverse().map(e=>({
      source:e.source,date:e.date,correct:e.correct,total:e.total,points:e.points}))}:null};
}

function danger_(body) {
  const actor=requireUser_(body.token);
  const users=isStaff_(actor)?roster_():[];
  return {ok:true,actor:member_(actor),users};
}

function deleteAccount_(body) {
  const actor=requireRecent_(body.token);
  const target=readTable_(SHEETS.USERS).find(u=>u.userId===body.id);
  if(!target || (actor.userId!==target.userId && !isStaff_(actor)))throw Error('Access denied.');
  if(isStaff_(target))throw Error('Transfer command or remove the co-commander rank first.');
  if(body.confirm!==target.displayName)throw Error('Type the exact display name to confirm.');
  const id=target.userId;
  for(const name of [SHEETS.TOKENS,SHEETS.ACHIEVEMENTS,SHEETS.DAILY,SHEETS.PARTICIPANTS,SHEETS.SCORES,SHEETS.USERS]){
    const rows=readTable_(name).filter(r=>r.userId===id).reverse();
    if(rows.length){
      const sh=getSheet_(name);
      rows.forEach(r=>sh.deleteRow(r._row));
      delete requestCache_[name];
    }
  }
  return {ok:true};
}

function leadership_(body) {
  const actor=requireRecent_(body.token);
  if(actor.role!=='commander') throw Error('Only the commander can assign leadership.');
  const users=readTable_(SHEETS.USERS);
  const target=users.find(u=>u.userId===body.id);
  if(!target || !['commander','co-commander','student'].includes(body.role) || target.userId===actor.userId)
    throw Error('Select another member.');
  if(body.confirm!==target.displayName)throw Error('Confirm the selected member by name.');
  if(body.role==='student' && target.role!=='co-commander')throw Error('Choose the current co-commander.');
  const sh=getSheet_(SHEETS.USERS);
  const column=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0].indexOf('role')+1;
  const roles=users.map(u=>{
    if(u.userId===target.userId) return [body.role];
    if(body.role!=='student' && u.role===body.role) return ['student'];
    return [u.role];
  });
  sh.getRange(2,column,roles.length,1).setValues(roles);
  return {ok:true};
}

function checkName_(value) {
  const raw=String(value).normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'')
    .replace(/[013457@$!]/g,c=>'oieastasi'['013457@$!'.indexOf(c)]);
  const flat=raw.replace(/[^a-z]/g,'').replace(/(.)\1+/g,'$1');
  if(/nig(er|a|uh|let)|fagot|raghead|wetback|beaner|fuck|bitch|cunt|whore|retard/.test(flat) ||
      /\b(kike|chink|spic|coon|tranny|dyke|fag)s?\b/.test(raw) ||
      /^[\s]*[=+@-]/.test(value) || value.length>40) throw Error('Please choose a different name.');
}
