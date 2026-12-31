(() => {
  function node(tag, text, cls) {
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  }
  const card=()=>node('section',null,'sc-card progress-card');
  const roles={commander:'Commander','co-commander':'Co-Commander'};
  const identity=u=>u.title || roles[u.role] || '';
  function cover(first,last){
    const box=node('div',null,'chapter-cover');
    const heading=node('h1',first+' ');
    heading.append(node('em',last));
    box.append(node('div','Scholar Cats / Account','kicker'),heading);
    return box;
  }
  function skeleton(){
    const n=node('div',null,'phantom');
    n.setAttribute('role','status');
    n.ariaLabel='Loading';
    n.append(node('div'),node('div'),node('div'));
    return n;
  }
  function badges(items){
    if(!items?.length)return null;
    const box=card();
    box.append(node('h3','Achievements'));
    for(const a of items)box.append(node('span',a.icon+' '+a.name,'sc-badge ach'));
    return box;
  }
  function crop(file){
    return new Promise((resolve,reject)=>{
      const img=new Image(), url=URL.createObjectURL(file);
      img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Choose a valid photo.'))};
      img.onload=()=>{
        URL.revokeObjectURL(url);
        const dialog=node('dialog',null,'sc-card crop');
        const canvas=node('canvas');
        canvas.width=canvas.height=256;
        const ctx=canvas.getContext('2d');
        function slider(label,initial,max){
          const field=node('label',label),input=node('input');
          input.type='range';input.min=label==='Zoom'?100:0;input.max=max;input.value=initial;
          input.oninput=paint;
          field.append(input);dialog.append(field);return input;
        }
        dialog.append(node('h2','Frame your photo'),canvas);
        const zoom=slider('Zoom',100,400),x=slider('Horizontal',50,100),y=slider('Vertical',50,100);
        function paint(){
          const side=Math.min(img.width,img.height)*100/zoom.value;
          ctx.drawImage(img,(img.width-side)*x.value/100,(img.height-side)*y.value/100,side,side,0,0,256,256);
        }
        const use=node('button','Use photo','sc-btn'), cancel=node('button','Cancel','sc-btn ghost');
        cancel.type=use.type='button';
        use.onclick=()=>dialog.close('save');
        cancel.onclick=()=>dialog.close();
        dialog.onclose=()=>{
          dialog.remove();
          if(dialog.returnValue!=='save')return resolve(null);
          const out=node('canvas');
          out.width=out.height=144;
          out.getContext('2d').drawImage(canvas,0,0,144,144);
          resolve(out.toDataURL('image/jpeg',.82));
        };
        dialog.append(use,cancel);document.body.append(dialog);dialog.showModal();paint();
      };
      img.src=url;
    });
  }

  const rate=pair=>pair?.[1]?Math.round(100*pair[0]/pair[1]):null;
  const label=n=>n==null?'—':n+'%';
  function chart(title,values,comparison,radar){
    const box=node('figure'),canvas=node('canvas');
    canvas.width=640;canvas.height=360;
    canvas.setAttribute('role','img');
    const ctx=canvas.getContext('2d');
    const keys=[...new Set([...Object.keys(values),...Object.keys(comparison)])].sort();
    const axes=radar?Math.max(3,keys.length):keys.length;
    const pos=(i,v)=>{
      const theta=i*2*Math.PI/axes-Math.PI/2;
      return radar?[320+v*1.42*Math.cos(theta),180+v*1.42*Math.sin(theta)]:
        [58+i*545/Math.max(keys.length-1,1),315-2.8*v];
    };
    function path(points,color,fill){
      if(!points.length)return;
      ctx.beginPath();points.forEach(([x,y])=>ctx.lineTo(x,y));
      if(fill){ctx.closePath();ctx.fillStyle=color+'25';ctx.fill()}
      ctx.strokeStyle=color;ctx.stroke();
    }
    ctx.lineWidth=2;
    ctx.font='20px sans-serif';
    ctx.fillStyle=getComputedStyle(document.body).color;
    for(const n of [0,25,50,75,100]){
      if(radar)path(Array.from({length:axes},(_,i)=>pos(i,n)),'#92858877');
      else{
        const y=315-2.8*n;
        path([[58,y],[603,y]],'#92858877');
        ctx.fillText(n+'%',0,y+6);
      }
    }
    keys.forEach((k,i)=>{
      if(radar){
        path([[320,180],pos(i,100)],'#92858877');
        ctx.fillText(i+1,...pos(i,113));
      }else if(i===0||i===keys.length-1)ctx.fillText(k.slice(5),pos(i,0)[0]-24,350);
    });
    const base=ctx.getImageData(0,0,canvas.width,canvas.height);
    const personal={label:'Personal',data:values,color:'#e93255',points:[]};
    const team={label:'Team',data:comparison,color:'#c59b48',points:[]};
    const series=[team,personal].filter(item=>Object.keys(item.data).length);
    const legend=node('div',null,'chart-key');
    const tip=node('output',null,'plot-tip');
    tip.hidden=true;
    let scale=1,active=null;
    function draw(item){
      const group=item===team;
      const selected=item===active;
      ctx.save();
      ctx.lineWidth=(group?2.8:4.5)+(selected?2.2:0);
      ctx.lineCap='round';
      ctx.lineJoin='round';
      ctx.globalAlpha=active?(selected?1:.3):(group ? .82 : 1);
      if(group)ctx.setLineDash([10,8]);
      item.points=[];
      keys.forEach((key,i)=>{
        const v=rate(item.data[key]);
        if(v===null)return;
        const [x,y]=pos(i,v*scale);
        item.points.push({x,y,key,v});
      });
      const closed=radar && item.points.length===axes;
      path(item.points.map(p=>[p.x,p.y]),item.color,closed);
      ctx.setLineDash([]);
      ctx.fillStyle=item.color;
      for(const p of item.points){
        ctx.beginPath();
        ctx.arc(p.x,p.y,selected?8:group?4.5:5.5,0,2*Math.PI);
        ctx.fill();
      }
      ctx.restore();
    }
    function paint(factor){
      ctx.putImageData(base,0,0);
      scale=factor;
      for(const item of series)if(item!==active)draw(item);
      if(active)draw(active);
    }
    let lastPoint;
    function highlight(item,point){
      if(active===item && point===lastPoint)return;
      lastPoint=point;
      if(active!==item){
        active=item;
        paint(scale);
        for(const target of series)target.key.classList.toggle('is-active',target===item);
      }
      if(!item){tip.hidden=true;return}
      tip.hidden=false;
      const caption=point?(radar?point.key:point.key.slice(5))+' · '+label(point.v):label(rate(Object.values(item.data).reduce((s,v)=>[s[0]+v[0],s[1]+v[1]],[0,0])));
      tip.textContent=item.label+' · '+caption;
      const ratio=canvas.clientWidth/canvas.width;
      const x=point?point.x*ratio:canvas.clientWidth/2;
      const y=point?point.y*ratio:0;
      tip.style.left=Math.min(Math.max(0,x-tip.offsetWidth/2),Math.max(0,canvas.clientWidth-tip.offsetWidth))+'px';
      tip.style.top=(y>tip.offsetHeight+12?y-tip.offsetHeight-10:y+10)+'px';
    }
    function inspect(e){
      const rect=canvas.getBoundingClientRect();
      const unit=canvas.width/rect.width;
      const x=(e.clientX-rect.left)*unit,y=(e.clientY-rect.top)*unit;
      let target=null,point=null,closest=10*unit;
      for(const item of series){
        const points=item.points;
        for(let i=0;i<points.length;i++){
          const a=points[i],b=points[i+1]||(radar&&points.length===axes?points[0]:a);
          const dx=b.x-a.x,dy=b.y-a.y;
          const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
          const distance=Math.hypot(x-a.x-t*dx,y-a.y-t*dy);
          if(distance<=closest){
            closest=distance;
            target=item;
            point=t<.5?a:b;
          }
        }
      }
      highlight(target,point);
    }
    for(const item of series.slice().reverse()){
      const key=node('button',item.label,'plot-key '+(item===team?'is-team':'is-personal'));
      key.type='button';
      item.key=key;
      key.onpointerenter=key.onfocus=()=>highlight(item);
      key.onpointerleave=key.onblur=()=>highlight(null);
      key.onclick=()=>highlight(item);
      legend.append(key);
    }
    canvas.onpointermove=canvas.onpointerdown=inspect;
    canvas.onpointerleave=canvas.onpointercancel=()=>highlight(null);
    box.onkeydown=e=>{if(e.key==='Escape')highlight(null)};
    const stage=node('div',null,'plot-stage');
    stage.append(canvas,tip);
    if(!radar || matchMedia('(prefers-reduced-motion:reduce)').matches)paint(1);
    else{
      const animate=()=>{
        let start;
        const expand=now=>{
          if(!canvas.isConnected)return;
          start??=now;
          const progress=Math.min(1,(now-start)/680);
          paint(1-(1-progress)**3);
          if(progress<1)requestAnimationFrame(expand);
        };
        requestAnimationFrame(expand);
      };
      paint(0);
      if('IntersectionObserver' in window){
        const observer=new IntersectionObserver(entries=>{
          if(!canvas.isConnected || entries.some(e=>e.isIntersecting)){
            observer.disconnect();
            if(canvas.isConnected)animate();
          }
        });
        observer.observe(canvas);
        canvas._stop=()=>observer.disconnect();
      }else animate();
    }
    const table=node('table',null,'sc-table');
    const head=node('tr');
    [radar?'Topic':'Day','Score','Team'].forEach(h=>head.append(node('th',h)));table.append(head);
    keys.forEach((k,i)=>{
      const tr=node('tr');
      const v=values[k];
      tr.append(node('td',radar?(i+1)+'. '+k:k),node('td',label(rate(v))+(v?' · '+v.join('/') :'')),node('td',label(rate(comparison[k]))));
      table.append(tr);
    });
    if(!Object.keys(values).length){
      head.children[1].remove();
      for(const row of Array.from(table.rows).slice(1))row.cells[1].remove();
    }
    const details=node('details');details.append(node('summary','Daily results'),table);
    canvas.ariaLabel=title+' · see table for exact results';
    box.append(node('figcaption',title),legend,stage,radar?table:details);
    return box;
  }

  function charts(stats={},team={},teamOnly=false){
    const box=card(),sel=node('select',null,'sc-select'),body=node('div');
    sel.ariaLabel='Activity';
    for(const [key,name] of Object.entries({overall:'Overall',highlighter:'Highlighters',test:'Test',quickhits:'Quick Hits'}))
      sel.append(new Option(name,key));
    box.append(node('h3',teamOnly?'Team performance':'Performance vs. team'),sel,body);
    sel.onchange=()=>{
      const a=stats?.[sel.value],b=team?.[sel.value];
      body.querySelectorAll('canvas').forEach(c=>c._stop?.());
      body.replaceChildren();
      if(!a){
        body.append(node('p','No scores for this activity yet.'));
        if(!teamOnly && b)body.append(node('p','Team accuracy · '+measure(b)));
        return;
      }
      const accuracy=rate([a.correct,a.total]),mean=rate([b?.correct,b?.total]);
      body.append(node('h2',label(accuracy)+' accuracy'),node('p',a.count+(a.count===1?' attempt':' attempts')+' · '+a.points+' points · '+a.correct+' of '+a.total+' correct'));
      if(!teamOnly)body.append(node('p','Team average '+label(mean)+' · '+(accuracy>mean?'+':'')+(accuracy-mean)+' percentage point'+(Math.abs(accuracy-mean)===1?'':'s')));
      const sorted=Object.keys(a.topics).sort((x,y)=>rate(a.topics[y])-rate(a.topics[x]));
      if(sorted.length>1 && rate(a.topics[sorted[0]])!==rate(a.topics[sorted.at(-1)]))
        body.append(node('p','Strongest · '+sorted[0]+'   /   Practice · '+sorted.at(-1)));
      body.append(node('p','Pacific time','sc-note'));
      const grid=node('div',null,'plot-grid');
      const comparison=teamOnly?{}:b||{};
      grid.append(chart('Daily accuracy',teamOnly?{}:a.trend,teamOnly?a.trend:comparison.trend||{},false));
      if(sorted.length){
        const radar=node('div');
        const dates=Object.keys(a.byDay||{}).sort().reverse();
        const day=selectBox('Topic date',[['','Entire period'],...dates.map(x=>[x,x])],'');
        day.onchange=()=>{
          const key=day.value;
          const mine=key?a.byDay[key]:a.topics;
          const others=(key?comparison.byDay?.[key]:comparison.topics)||{};
          radar.querySelector('canvas')?._stop?.();
          radar.replaceChildren(day,chart('Topic accuracy',teamOnly?{}:mine,teamOnly?mine:others,true));
        };
        day.onchange();
        grid.append(radar);
      }
      else grid.append(node('p','Topic detail starts with categorized results.'));
      body.append(grid);
    };
    sel.onchange();
    return box;
  }

  const names={highlighter:'Highlighters',test:'Test',quickhits:'Quick Hits'};
  const percent=g=>rate([g?.correct,g?.total]);
  function results(entries){
    const box=card();
    box.append(node('h3','Recorded scores'));
    const table=node('table',null,'sc-table');
    const head=node('tr');
    for(const h of ['Pacific date','Activity','Result','Points'])head.append(node('th',h));
    table.append(head);
    for(const e of entries){
      const row=node('tr');
      for(const v of [e.date,names[e.source]||e.source,e.correct+'/'+e.total,signed(e.points)])row.append(node('td',v));
      table.append(row);
    }
    box.append(table);
    return box;
  }
  const signed=n=>(n>0?'+':'')+n;
  function measure(group){
    return group?label(percent(group))+' · '+group.correct+'/'+group.total:'No attempts';
  }
  function movement(g){
    if(!g)return 'No results';
    const entries=Object.entries(g.trend).sort(([a],[b])=>a.localeCompare(b));
    if(entries.length<2)return 'One scored day';
    const [before,last]=entries.slice(-2);
    return signed(rate(last[1])-rate(before[1]))+' pp · '+before[0].slice(5)+' → '+last[0].slice(5);
  }
  function overview(stats,team,teamOnly){
    const wrap=node('div',null,'insight-grid');
    for(const [key,title] of Object.entries(names)){
      const g=stats?.[key],section=node('div',null,'metric');
      section.append(node('small',title),node('strong',measure(g)));
      if(g){
        section.append(node('p',signed(g.points)+' pts · '+g.count+(g.count===1?' attempt':' attempts')));
        if(!teamOnly)section.append(node('p','Team '+label(percent(team?.[key]))));
        section.append(node('span',movement(g),'sc-note'));
      }
      wrap.append(section);
    }
    return wrap;
  }
  function insight(stats){
    const section=card();
    const overall=stats?.overall;
    section.append(node('h3','Practice priorities'));
    const topics=Object.entries(overall?.topics||{}).sort((a,b)=>(b[1][1]-b[1][0])-(a[1][1]-a[1][0]));
    if(!topics.length){section.append(node('p','Question details are unavailable for these scores.'));return section}
    const counted=topics.reduce((n,[,v])=>n+v[1],0);
    section.append(node('p',counted+' of '+overall.total+' questions have topic data · sorted by missed questions','sc-note'));
    if(topics.every(([,pair])=>pair[0]===pair[1])){
      section.append(node('p','All questions with a recorded topic were answered correctly.'));
      return section;
    }
    for(const [name,[right,total]] of topics.filter(([,v])=>v[0]<v[1]).slice(0,5)){
      const line=node('div',null,'skill-row');
      const bar=node('progress');
      bar.max=total;bar.value=right;bar.ariaLabel=name+' accuracy';
      line.append(node('span',name),bar,node('strong',(total-right)+' missed · '+label(rate([right,total]))));
      section.append(line);
    }
    return section;
  }
  function selectBox(label,options,value){
    const select=node('select',null,'sc-select');
    select.setAttribute('aria-label',label);
    for(const [id,caption] of options)select.append(new Option(caption,id));
    select.value=value;
    return select;
  }
  function roster(data,onPick){
    const box=card(),table=node('table',null,'sc-table roster-table');
    const heading=node('div',null,'report-controls');
    const mode=selectBox('Roster activity',Object.entries({overall:'Overall',...names}),'overall');
    const states=['All members','Outstanding','Complete','Started','Not started','No record'];
    const filter=selectBox('Quick Hits status',states.map(s=>[s,s]),'All members');
    const search=node('input',null,'sc-input');
    search.type='search';search.placeholder='Search cadets';search.ariaLabel='Search cadets';
    const total=node('p',null,'sc-note');
    const pending=node('button','Show outstanding','sc-btn ghost small');
    const count=data.users.filter(u=>u.status==='Complete').length;
    box.append(node('div','Quick Hits · '+data.end+' PT','kicker'),
      node('h2',count+' of '+data.users.length+' complete'));
    const bar=node('div',null,'completion-bar');
    for(const [state,color] of [['Complete','#289470'],['Started','#c59b48'],['Other','#90888a55']]){
      const part=node('div');
      const n=data.users.filter(u=>state==='Other'?!['Started','Complete'].includes(u.status):u.status===state).length;
      part.style.flex=String(n);part.style.backgroundColor=color;bar.append(part);
    }
    box.append(bar);
    const started=data.users.filter(u=>u.status==='Started').length;
    box.append(node('p',started+' started · '+(data.users.length-started-count)+' without a submission or start · '+data.participation.active+' active in the selected period'));
    if(data.end!==data.today)box.append(node('p','No record means the archive has no linked completion for that name and day.','sc-note'));
    heading.append(search,mode,filter,pending);
    box.append(heading,total,table);
    const render=()=>{
      const matching=data.users.filter(u=>{
        const status=filter.value==='All members'||(filter.value==='Outstanding'?u.status!=='Complete':filter.value===u.status);
        return status && [u.firstName,u.lastName,u.displayName].join(' ').toLowerCase().includes(search.value.toLowerCase());
      }).sort((a,b)=>Number(a.status==='Complete')-Number(b.status==='Complete') || a.displayName.localeCompare(b.displayName));
      total.textContent=matching.length+' shown · select a name for individual results';
      const tr=node('tr');
      for(const h of ['Cadet','Daily status','Accuracy','Points','Last score'])tr.append(node('th',h));
      table.replaceChildren(tr);
      for(const u of matching){
        const line=node('tr'),cell=node('td'),a=node('button',u.displayName,'cadet-link');
        a.onclick=()=>onPick(u.userId);
        cell.append(a);
        const g=u.stats[mode.value];
        line.append(cell,node('td',u.status,u.status==='Complete'?'done-state':''),node('td',label(percent(g))),node('td',g?signed(g.points):'—'),node('td',g?.last||'—'));
        table.append(line);
      }
    };
    pending.onclick=()=>{filter.value='Outstanding';render()};
    mode.onchange=filter.onchange=search.oninput=render;
    render();
    return box;
  }

  function commandView(data,id,choose){
    const head=card(),person=data.users.find(u=>u.userId===id);
    const sel=selectBox('Team or cadet',[['','Entire team'],...data.users.map(u=>[u.userId,u.displayName+(u.lastName?' · '+u.firstName+' '+u.lastName:'')])],id);
    sel.onchange=()=>choose(sel.value);
    head.append(node('h3',person?person.displayName:'Team overview'),sel);
    if(!person){
      const hosts=node('div',null,'account-links');
      for(const [href,text] of [['highlighters.html','Host Highlighters'],['test.html','Host Test']]){
        const link=node('a',text,'sc-btn ghost small');link.href=href;hosts.append(link);
      }
      head.append(hosts);
    }
    const stats=data.summary?.stats||data.team;
    const blocks=[head];
    if(person)head.append(node('p','Quick Hits · '+person.status+' · '+data.end));
    else {
      blocks.push(roster(data,choose));
      const section=card(),bars=node('div',null,'participation-chart');
      section.append(node('h3','Quick Hits participation'),node('p','Unique cadets who completed Quick Hits each day · Pacific','sc-note'));
      const counts=new Map(data.dailyHistory);
      const end=Date.parse(data.end+'T12:00:00Z');
      const ceiling=Math.max(1,data.users.length,...counts.values());
      const scale=node('div',null,'participation-scale');
      for(const n of [...new Set([ceiling,Math.round(ceiling*2/3),Math.round(ceiling/3),0])].sort((a,b)=>b-a)){
        const tick=node('span',n);tick.style.bottom=(100*n/ceiling)+'%';scale.append(tick);
      }
      const plot=node('div',null,'participation-plot');
      for(let i=13;i>=0;i--){
        const date=new Date(end-i*86400000).toISOString().slice(0,10);
        const n=counts.get(date)||0;
        const column=node('button',null,'participation-day');
        const bar=node('i');bar.style.height=(100*n/ceiling)+'%';
        const label=date.slice(5);
        column.setAttribute('aria-label',label+': '+n+' of '+data.users.length+' cadets completed');
        column.title=column.getAttribute('aria-label');
        column.append(bar);
        const caption=node('span',i%2===0||i===13||i===0?label:'');
        column.append(caption);column.onclick=()=>choose('',date);plot.append(column);
      }
      bars.append(scale,plot);section.append(bars,node('p','Scale shows cadets · Select a day to review its roster.','sc-note'));
      const activity=node('div',null,'insight-grid');
      for(const {key,count,attempts} of data.perActivity){
        const entry=node('div',null,'metric');
        entry.append(node('small',names[key]),node('strong',count+' active'),node('span',attempts+' attempts · '+(data.users.length-count)+' without scores'));
        activity.append(entry);
      }
      section.append(activity);
      blocks.push(section);
    }
    blocks.push(overview(data.summary?stats:data.team,data.team,!id),charts(data.summary?stats:data.team,data.team,!id),insight(stats));
    if(data.summary?.recent.length)blocks.push(results(data.summary.recent));
    return blocks;
  }

  function danger(data){
    const actor=data.actor,staff=!!roles[actor.role];
    const section=card();
    section.classList.add('risk-panel');
    section.append(node('h2','Account deletion'),node('p','Deleting a profile signs it out on every device and removes its points, attempts, and achievements. This cannot be undone.'));
    const controls=node('div');
    const eligible=data.users.filter(u=>u.role==='student' && u.userId!==actor.userId);
    const targets=staff?eligible:[];
    const target=selectBox('Account to delete',[['','Choose an account'],[actor.userId,'My account · '+actor.displayName],...targets.map(u=>[u.userId,u.displayName])],'');
    function confirmAction(host,person,request,caption,warning,done){
      host.replaceChildren(node('p',warning));
      const form=node('form',null,'danger-form');
      const check=node('input',null,'sc-input');
      check.autocomplete='off';check.required=true;check.ariaLabel='Type the display name';
      const prompt=node('label','Type “'+person.displayName+'” to confirm');
      prompt.append(check);
      form.append(prompt);
      const pass=node('input',null,'sc-input');
      {
        const field=node('label',window.localReview?'Type PREVIEW to test locally':'Your account password');
        pass.type='password';pass.autocomplete='current-password';pass.required=true;
        field.append(pass);form.append(field);
      }
      const submit=node('button',caption,'sc-btn');
      submit.type='submit';submit.disabled=true;
      check.oninput=()=>submit.disabled=check.value!==person.displayName;
      const msg=node('p',null,'sc-msg');msg.role='alert';
      form.append(submit,msg);
      form.onsubmit=async e=>{
        e.preventDefault();
        if(check.value!==person.displayName || !confirm(warning+' Continue?'))return;
        submit.disabled=true;
        try{
          await SC.api({...request,id:person.userId,token:SC.getToken(),confirm:check.value,password:pass.value});
          done();
        }catch(error){msg.textContent=error.message;submit.disabled=false}
      };
      host.append(form);
    }
    target.onchange=()=>{
      const u=target.value===actor.userId?actor:eligible.find(x=>x.userId===target.value);
      controls.replaceChildren();
      if(!u)return;
      if(roles[u.role]){controls.append(node('p','Transfer command or have your command rank removed before deleting this account.'));return}
      const self=u.userId===actor.userId;
      confirmAction(controls,u,{action:'deleteAccount'},self?'Delete my account':'Delete account','Permanently delete '+u.displayName+' and the associated results?',()=>{
        if(self){SC.clearAuth();location.replace('account.html')}
        else location.reload();
      });
    };
    section.append(target,controls);
    if(!staff){target.value=actor.userId;target.onchange()}
    if(actor.role!=='commander')return [section];
    const transfer=card(),detail=node('div');
    transfer.classList.add('risk-panel');
    const options=data.users.filter(u=>u.userId!==actor.userId);
    const student=selectBox('Leadership recipient',[['','Select a member'],...options.map(u=>[u.userId,u.displayName+' · '+(roles[u.role]||'Cadet')])],'');
    const rank=selectBox('New rank',[['co-commander','Appoint Co-Commander'],['commander','Transfer Commander'],['student','Remove Co-Commander']],'co-commander');
    const update=()=>{
      detail.replaceChildren();
      const user=options.find(u=>u.userId===student.value);
      if(!user)return;
      if(user.role===rank.value || (rank.value==='student'&&user.role!=='co-commander')){
        detail.append(node('p','Select a different rank or member.'));return;
      }
      const current=options.find(u=>u.role==='co-commander');
      const warning=rank.value==='commander'?'You will immediately lose command privileges and the Commander title.':
        rank.value==='student'?'This removes command access from '+user.displayName+'.':
        'Assign co-command to '+user.displayName+(current?' and remove it from '+current.displayName:'')+'?';
      confirmAction(detail,user,{action:'leadership',role:rank.value},rank.selectedOptions[0].text,warning,()=>location.replace('account.html'));
    };
    student.onchange=rank.onchange=update;
    transfer.append(node('h2','Command transfer'),node('p','Commander and Co-Commander share team reports and session controls. Only the Commander can change ranks.'),student,rank,detail);
    return [transfer,section];
  }

  async function openPage(root,view,user){
    const [first,last,action]={
      progress:['My','Progress','progress'],command:['Commander','Portal','portal'],danger:['Danger','Zone','danger']
    }[view];
    document.title=first+' '+last+' | Scholar Cats';
    const back=node('a','‹ My Profile','sc-note');
    back.href='account.html';
    const header=cover(first,last);
    const controls=node('div',null,'report-controls'),content=node('div');
    if(view!=='danger')content.className='analytics';
    if(view==='command'){
      const refresh=node('button','Refresh','sc-btn ghost small');
      refresh.onclick=()=>update();
      controls.append(refresh);
    }
    const range=selectBox('Period',[['0','All history'],['7','Last 7 days'],['30','Last 30 days'],['90','Last 90 days']],'0');
    const date=node('input',null,'sc-input');
    date.type='date';date.ariaLabel='Pacific day';
    if(view!=='danger'){
      controls.append(range,node('span','Through','sc-note'),date,node('span','Pacific','sc-note'));
    }
    root.replaceChildren(header,back,controls,content);
    let id='',version=0;
    async function update(chosen=id,day){
      if(day)date.value=day;
      const n=++version;
      id=chosen;content.replaceChildren(skeleton());
      try{
        const response=await SC.api({action,token:SC.getToken(),days:Number(range.value),date:date.value,id});
        if(n!==version)return;
        const actor=response.actor||response.user;
        SC.setAuth({token:SC.getToken(),user:actor});
        window.refreshAccountMenu?.(actor);
        if(view==='danger'){content.replaceChildren(...danger(response));return}
        date.max=response.today;date.value=response.end;
        if(view==='command')content.replaceChildren(...commandView(response,id,update));
        else {
          const stats=response.stats;
          content.replaceChildren(overview(stats,response.team,false),charts(stats,response.team),insight(stats));
          if(response.recent?.length)content.append(results(response.recent));
        }
      }catch(e){
        if(n!==version)return;
        if(/sign in/i.test(e.message)){SC.clearAuth();location.replace('account.html');return}
        const retry=node('button','Retry','sc-btn ghost');
        retry.onclick=()=>update('');
        content.replaceChildren(node('p',e.message,'sc-msg'),retry);
      }
    }
    range.onchange=date.onchange=()=>update();
    await update();
  }
  Object.assign(SC,{cover,skeleton,badges,identity,crop,charts,results,openPage});
})();