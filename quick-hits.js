const daily = document.querySelector('#daily');
const participants = document.querySelector('#people');
let current, answers = [], busy = false;
async function api(body) {
  body.authToken=SC.getToken();
  const r = await fetch(API_URL,{method:'POST',body:JSON.stringify(body)});
  const d = await r.json();
  if(!d.ok)throw Error(d.error || 'Could not load the exercise');
  return d;
}
function el(tag,text,cls) {
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  if(cls)n.className=cls;
  return n;
}
function button(text,fn) {
  const n=el('button',text);n.type='button';n.onclick=fn;return n;
}
function people(rows) {
  participants.replaceChildren(...(rows.length?rows.map(row=>el('span','✓ '+row.name)):[el('p','No completions yet today.')]));
}
function report(error) {
  const old=daily.querySelector('.error');if(old)old.remove();
  const message=el('p',error.message,'error');message.role='alert';daily.append(message);
}
function review() {
  daily.replaceChildren(el('h2','Result & Review'),el('p','Your score: '+current.score+' / 5'));
  if(current.linked){
    const pts=current.points!==undefined?current.points:0;
    daily.append(el('p','Leaderboard points: '+(pts>0?'+':'')+pts+' pt'+(Math.abs(pts)===1?'':'s')));
  }
  if(current.score<5)daily.append(el('p',current.questions.every((q,i)=>q.answer===q.c||current.corrections[i])?'Corrections complete.':'Correct each missed question to recover one point.'));
  current.questions.forEach((q,i)=>{
    const card=el('div',undefined,'question');
    card.append(el('strong',(i+1)+'. '+q.q),el('p','Your answer: '+q.answer));
    if(q.answer===q.c)card.append(el('p','Correct','correct'));
    else {
      card.append(el('p','Correct answer: '+q.c,'correct'));
      const input=el('input');input.placeholder='Type the correct answer';input.ariaLabel='Correction for question '+(i+1);
      const status=el('p');
      const check=button('Save correction',async()=>{
        if(busy)return;busy=true;check.disabled=true;
        try{
          const result=await api({action:'daily.correct',id:current.id,index:i,answer:input.value});
          current=result;review();
        }catch(e){status.textContent=e.message;check.disabled=false}
        finally{busy=false}
      });
      if(current.corrections[i]){input.value=q.c;input.disabled=true;check.disabled=true;status.textContent='Correction saved'}
      card.append(input,check,status);
    }
    daily.append(card);
  });
}
function exercise() {
  daily.replaceChildren(el('h2','Today’s five questions'));
  current.questions.forEach((q,i)=>{
    const card=el('div',undefined,'question');card.append(el('strong',(i+1)+'. '+q.q));
    q.o.forEach(option=>{
      const label=el('label'),radio=el('input');
      radio.type='radio';radio.name='daily-'+i;radio.value=option;
      radio.checked=answers[i]===option;
      radio.onchange=()=>{answers[i]=option;try{localStorage.setItem('quick-draft-'+current.id,JSON.stringify(answers))}catch{}};
      label.append(radio,el('span',option));card.append(label);
    });
    daily.append(card);
  });
  const submit=button('Submit',async()=>{
    if(busy)return;
    if(answers.filter(Boolean).length!==5){report(Error('Answer all five questions'));return}
    busy=true;submit.disabled=true;
    try{
      const result=await api({action:'daily.submit',id:current.id,answers});
      current=result;try{localStorage.removeItem('quick-draft-'+current.id)}catch{}review();people(result.people);
    }catch(e){report(e);submit.disabled=false}
    finally{busy=false}
  });
  daily.append(submit);
}
function entry(status) {
  daily.replaceChildren();
  if(!status.open){daily.append(el('p','Quick Hits opens at 8 AM Pacific. Come back for five new questions.'));return}
  daily.append(el('h2','Ready for today?'));
  if(!SC.getToken()){
    const link=el('a','Sign in to start');link.href='account.html';daily.append(link);return;
  }
  const form=el('form');
  const start=el('button','Start Quick Hits');start.type='submit';
  form.append(start);
  form.onsubmit=async event=>{
    event.preventDefault();if(busy)return;busy=true;start.disabled=true;
    try{
      const authToken=window.SC?SC.getToken():'';
      current=await api({action:'daily.join',authToken});
      answers=[];if(current.finished)review();else exercise();people(current.people);
    }catch(e){report(e);start.disabled=false}
    finally{busy=false}
  };
  daily.append(form);
}
async function load() {

  try{
    const status=await api({action:'daily.status'});daily.classList.remove('phantom');dateShown=status.date;wasOpen=status.open;people(status.people);
    if(status.attempt){
      const attempt=status.attempt;
        if(attempt.date===status.date){
          current=attempt;
          if(attempt.finished){review();return}
          if(attempt.open){try{answers=JSON.parse(localStorage.getItem('quick-draft-'+attempt.id)||'[]')}catch{answers=[]}exercise();return}
          daily.replaceChildren(el('p','This exercise has closed. New questions open at 8 AM Pacific.'));return;
        }
    }
    entry(status);
  }catch(e){
    daily.replaceChildren(el('p','Quick Hits could not connect. Please try again.'));
    report(e);daily.append(button('Try again',load));
    participants.textContent='Unavailable until the connection is restored.';
  }
}
let dateShown, wasOpen;
setInterval(async()=>{
  if(busy||document.hidden)return;
  try{
    const status=await api({action:'daily.status',peopleOnly:!!current?.finished});people(status.people);
    if(status.attempt?.finished&&!current?.finished){current=status.attempt;review()}
    if(dateShown!==undefined && (status.date!==dateShown || status.open!==wasOpen)){answers=[];current=null;await load()}
    else if(current&&!current.finished && !status.open){daily.replaceChildren(el('p','This exercise has closed at midnight Pacific.'))}
    dateShown=status.date;wasOpen=status.open;
  }catch{}
},60000);
load();
