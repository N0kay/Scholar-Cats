// Email possession verification. All public login and registration use this flow.
// Script Properties store only code hashes and short-lived rate-limit state.
function emailChallenge_(body) {
  const email=String(body.email||'').trim().toLowerCase();
  if(email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Enter a valid email.');
  const props=PropertiesService.getScriptProperties(), now=Date.now();
  const key='AUTH_CHALLENGE_'+sha256Hex_(email);
  const sendKey='AUTH_SEND_'+sha256Hex_(email);
  const prior=JSON.parse(props.getProperty(key)||'{}');
  if(now-(prior.sent||0)<60000)throw Error('Please wait before requesting another code.');
  let sends=JSON.parse(props.getProperty(sendKey)||'{}');
  if(!sends.start || now-sends.start>=3600000)sends={start:now,count:0};
  if(sends.count>=3)throw Error('Please wait before requesting another code.');
  const all=props.getProperties();
  for(const k of Object.keys(all)){
    if(k.startsWith('AUTH_CHALLENGE_')){
      try{if(JSON.parse(all[k]).expires<now)props.deleteProperty(k)}catch(_){props.deleteProperty(k)}
    }
    if(k.startsWith('AUTH_SEND_')){
      try{if(now-JSON.parse(all[k]).start>=3600000)props.deleteProperty(k)}catch(_){props.deleteProperty(k)}
    }
  }
  let rate=JSON.parse(props.getProperty('AUTH_MAIL_RATE')||'{}');
  if(!rate.start || now-rate.start>=3600000)rate={start:now,count:0};
  if(rate.count>=40 || MailApp.getRemainingDailyQuota()<1)throw Error('Email sign-in is temporarily unavailable.');
  let daily=JSON.parse(props.getProperty('AUTH_MAIL_DAY')||'{}');
  const day=new Date(now).toISOString().slice(0,10);
  if(daily.day!==day)daily={day,count:0};
  if(daily.count>=80)throw Error('Email sign-in is temporarily unavailable.');
  const code=(Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'');
  rate.count++;sends.count++;daily.count++;
  props.setProperties({AUTH_MAIL_RATE:JSON.stringify(rate),
    AUTH_MAIL_DAY:JSON.stringify(daily),[sendKey]:JSON.stringify(sends),
    [key]:JSON.stringify({hash:sha256Hex_(code),sent:now,expires:now+600000,tries:0})});
  try{
    MailApp.sendEmail(email,'Scholar Cats sign-in code',
      'Your single-use sign-in code is:\n\n'+code+'\n\nIt expires in 10 minutes. Do not share it.');
  }catch(e){props.deleteProperty(key);throw Error('Email sign-in is temporarily unavailable.')}
  return {ok:true};
}

function emailVerify_(body) {
  const email=String(body.email||'').trim().toLowerCase(), code=String(body.code||'').trim();
  const props=PropertiesService.getScriptProperties(), key='AUTH_CHALLENGE_'+sha256Hex_(email);
  const rec=JSON.parse(props.getProperty(key)||'{}');
  if(!rec.hash || rec.expires<Date.now() || rec.tries>=5)throw Error('Request a new sign-in code.');
  rec.tries++;
  if(!/^[a-f0-9]{64}$/i.test(code) || sha256Hex_(code)!==rec.hash){
    props.setProperty(key,JSON.stringify(rec));throw Error('Invalid sign-in code.');
  }
  const users=readTable_(SHEETS.USERS);
  let user=users.find(u=>String(u.email).toLowerCase()===email);
  if(!user){
    if(body.create!==true)throw Error('Create an account first.');
    const firstName=String(body.firstName||'').trim(), lastName=String(body.lastName||'').trim();
    const displayName=String(body.displayName||'').trim()||(firstName+' '+lastName[0]+'.');
    if(!firstName || !lastName || displayName.length>32)throw Error('Enter your name.');
    [firstName,lastName,displayName].forEach(checkName_);
    user={userId:'u_'+Utilities.getUuid(),email,passwordHash:'',salt:'',firstName,lastName,displayName,
      avatar:sanitizeAvatar_(body.avatar),role:'student',title:'',createdAt:new Date().toISOString(),
      emailVerifiedAt:new Date().toISOString()};
    appendObj_(SHEETS.USERS,user);
  }else{
    updateRow_(SHEETS.USERS,user._row,{emailVerifiedAt:new Date().toISOString(),passwordHash:'',salt:''});
    user.emailVerifiedAt=new Date().toISOString();
  }
  props.deleteProperty(key);
  const token=issueToken_(user.userId);
  return {ok:true,token,user:member_(user),achievements:honors_(user).achievements};
}

function requireRecent_(token) {
  const u=requireUser_(token);
  if(!u._authAt || Date.now()-Date.parse(u._authAt)>600000)
    throw Error('Sign in again with an email code before this action.');
  return u;
}
