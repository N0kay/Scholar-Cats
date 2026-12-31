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
  const pinSalt=Utilities.getUuid();
  const pinDigest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid()+':'+pinSalt, Utilities.Charset.UTF_8);
  const pinNum=(((pinDigest[0]&0xff)<<24)|((pinDigest[1]&0xff)<<16)|((pinDigest[2]&0xff)<<8)|(pinDigest[3]&0xff))>>>0;
  const pin=String(pinNum%1000000).padStart(6,'0');
  const rawUrl=String(body.returnUrl||'').trim();
  const safeUrl=/^https:\/\/[a-z0-9.-]+\/[^\s"'<>]*account\.html$/i.test(rawUrl)
    ? rawUrl
    : 'https://n0kay.github.io/Scholar-Cats/account.html';
  const signInLink=safeUrl+'?email='+encodeURIComponent(email)+'&code='+encodeURIComponent(code);
  rate.count++;sends.count++;daily.count++;
  props.setProperties({AUTH_MAIL_RATE:JSON.stringify(rate),
    AUTH_MAIL_DAY:JSON.stringify(daily),[sendKey]:JSON.stringify(sends),
    [key]:JSON.stringify({hash:sha256Hex_(code),pinSalt,pinHash:sha256Hex_(pinSalt+':'+pin),sent:now,expires:now+600000,tries:0})});
  const plainBody='Scholar Cats Sign-In\n\n'
    +'Your 6-digit sign-in code is: '+pin+'\n\n'
    +'Or open this one-time sign-in link:\n'+signInLink+'\n\n'
    +'This code expires in 10 minutes and can only be used once. Do not share it.\n'
    +'If you did not request this email, you can safely ignore it.';
  const htmlBody='<div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#0d0b0f;color:#fff4e0;border:1px solid #392d34">'
    +'<p style="margin:0 0 8px;font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#bcb0b2">Scholar Cats</p>'
    +'<h1 style="margin:0 0 16px;font-size:24px;color:#fff4e0">Your sign-in code</h1>'
    +'<div style="margin:0 0 20px;padding:16px;text-align:center;background:#171418;border:1px solid #392d34;font-size:32px;font-weight:700;letter-spacing:8px;color:#fff4e0">'+pin+'</div>'
    +'<p style="margin:0 0 18px;font-size:15px;line-height:1.5;color:#eee4de">Enter the 6-digit code above, or tap the button below to sign in directly:</p>'
    +'<p style="margin:0 0 22px"><a href="'+signInLink+'" style="display:inline-block;padding:12px 22px;background:#bb1d3b;color:#fff8ed;text-decoration:none;font-weight:700;letter-spacing:1px;text-transform:uppercase;font-size:13px">Sign in to Scholar Cats</a></p>'
    +'<p style="margin:0;font-size:12px;line-height:1.5;color:#bcb0b2">Expires in 10 minutes &middot; Single-use only. If you did not request this, you can safely ignore this email.</p>'
    +'</div>';
  try{
    MailApp.sendEmail(email,'Your Scholar Cats sign-in code: '+pin,plainBody,{name:'Scholar Cats',htmlBody});
  }catch(e){props.deleteProperty(key);throw Error('Email sign-in is temporarily unavailable.')}
  return {ok:true};
}

function emailVerify_(body) {
  const email=String(body.email||'').trim().toLowerCase(), code=String(body.code||'').trim();
  const props=PropertiesService.getScriptProperties(), key='AUTH_CHALLENGE_'+sha256Hex_(email);
  const rec=JSON.parse(props.getProperty(key)||'{}');
  if(!rec.hash || rec.expires<Date.now() || rec.tries>=5)throw Error('Request a new sign-in code.');
  rec.tries++;
  const hexMatch=/^[a-f0-9]{64}$/i.test(code) && sha256Hex_(code)===rec.hash;
  const pinMatch=/^\d{6}$/.test(code) && rec.pinHash && rec.pinSalt && sha256Hex_(rec.pinSalt+':'+code)===rec.pinHash;
  if(!hexMatch && !pinMatch){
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
