// Run from the spreadsheet editor after setupSheets. The dry run is read only.
function reviewHistory() {
  return reconcileHistory_(false);
}

function restoreHistory() {
  return reconcileHistory_(true);
}

function reconcileHistory_(write) {
  const lock=LockService.getScriptLock();
  lock.waitLock(15000);
  requestCache_={};
  try {
    const events=readTable_(SHEETS.SCORES);
    const users=new Set(readTable_(SHEETS.USERS).map(u=>u.userId));
    const sessions=readTable_(SHEETS.SESSIONS);
    const participants=readTable_(SHEETS.PARTICIPANTS);
    const attempts=readTable_(SHEETS.DAILY);
    const report={existing:events.length,restored:0,enriched:0,unlinked:0,ambiguous:0};
    function reconcile(opts){
      const epoch=PropertiesService.getScriptProperties().getProperty('SCORE_EPOCH');
      if(epoch && Date.parse(opts.createdAt)<Date.parse(epoch))return;
      if(!users.has(opts.userId)){report.unlinked++;return}
      const matches=events.filter(e=>e.userId===opts.userId && (e.attempt===opts.attempt ||
        (!e.attempt && e.source===opts.source && String(e.sessionCode)===String(opts.sessionCode))));
      if(matches.length>1){report.ambiguous++;return}
      const prev=matches[0];
      if(prev) {
        if(prev.attempt || Number(prev.correct)!==opts.correct || Number(prev.total)!==opts.total)return;
        if(write)updateRow_(SHEETS.SCORES,prev._row,{
          attempt:opts.attempt,topics:JSON.stringify(opts.topics),
          wrong:opts.wrong||'',recall:opts.recall||0
        });
        report.enriched++;
        return;
      }
      if(!opts.createdAt || !Number.isFinite(Date.parse(opts.createdAt))){report.ambiguous++;return}
      if(write)recordScoreEvent_(opts);
      report.restored++;
    }
    const seen=new Set();
    for(const r of attempts){
      if(r.finished!=='Yes')continue;
      const attempt='daily:'+r.date;
      const key=attempt+':'+r.userId;
      if(seen.has(key)){report.ambiguous++;continue}
      seen.add(key);
      const qs=JSON.parse(r.questionsJson||'[]'),answers=JSON.parse(r.answersJson||'[]');
      if(!qs.length || qs.length!==answers.length){report.ambiguous++;continue}
      const corr=JSON.parse(r.correctionsJson||'{}');
      const correct=qs.filter((q,i)=>q.c===answers[i]).length;
      const wroteCorrection=qs.every((q,i)=>q.c===answers[i]||corr[i]);
      const points=scoreQuickHits_(correct,qs.length,wroteCorrection).points;
      reconcile({source:'quickhits',sessionCode:r.date,attempt,userId:r.userId,correct,total:qs.length,
        points,wroteCorrection,topics:dailyTopics_(qs,answers),createdAt:r.createdAt,note:'Quick Hits '+r.date});
    }
    for(const session of sessions){
      if(session.awarded!=='Yes')continue;
      const group=participants.filter(p=>String(p.code)===String(session.code)&&p.score!=='').sort(rankCompare_);
      const source=session.mode==='test'?'test':'highlighter';
      const total=Number(session.questions);
      group.forEach((p,i)=>{
        const correct=Number(p.score),top3=i<3;
        if(!Number.isInteger(correct)||correct<0||!total||correct>total){report.ambiguous++;return}
        const points=(source==='test'?scoreTest_:scoreHighlighter_)(correct,total,top3).points;
        reconcile({source,sessionCode:session.code,userId:p.userId,correct,total,top3,points,
          attempt:'session:'+session.code+':'+session.createdAt,topics:sessionTopics_(p),
          wrong:p.wrong,recall:p.recall,createdAt:p.updatedAt||session.createdAt,note:'Session '+session.code});
      });
    }
    console.log(report);
    return report;
  }finally{
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}
