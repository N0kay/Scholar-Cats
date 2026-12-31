// Editor-only launch operation. No web action exposes this function.
// Set LAUNCH_COMMANDER_EMAIL and LAUNCH_RESET_CONFIRM in Script Properties.
function resetScoresForLaunch() {
  const props=PropertiesService.getScriptProperties();
  const email=String(props.getProperty('LAUNCH_COMMANDER_EMAIL')||'').trim().toLowerCase();
  if(!email || props.getProperty('LAUNCH_RESET_CONFIRM')!=='RESET SCORES AND ASSIGN COMMANDER')
    throw Error('Set the private launch properties before running this function.');
  if(props.getProperty('LAUNCH_RESET_STATE'))throw Error('A launch reset was already started. Inspect its state first.');
  const lock=LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    requestCache_={};
    const ss=getSpreadsheet_(), users=readTable_(SHEETS.USERS);
    const matches=users.filter(u=>String(u.email).trim().toLowerCase()===email);
    if(matches.length!==1)throw Error('Exactly one existing account must match the private email.');
    const target=matches[0];
    if(!target.emailVerifiedAt)throw Error('The commander must sign in with a verified email first.');
    const userSheet=getSheet_(SHEETS.USERS);
    const headers=userSheet.getRange(1,1,1,userSheet.getLastColumn()).getValues()[0];
    const roleCol=headers.indexOf('role')+1, titleCol=headers.indexOf('title')+1;
    if(!roleCol || !titleCol)throw Error('Run setupSheets before the launch reset.');
    const scores=getSheet_(SHEETS.SCORES), badges=getSheet_(SHEETS.ACHIEVEMENTS);
    if(!scores || !badges)throw Error('Score and achievement sheets must exist.');
    const backup=ss.copy('Scholar Cats pre-launch backup '+new Date().toISOString());
    props.setProperties({LAUNCH_RESET_STATE:'started',LAUNCH_BACKUP_ID:backup.getId(),
      SCORE_EPOCH:new Date().toISOString()});
    for(const sheet of [scores,badges]){
      const rows=sheet.getLastRow()-1;
      if(rows>0)sheet.getRange(2,1,rows,sheet.getLastColumn()).clearContent();
    }
    for(const u of users){
      if(u.userId===target.userId || u.role==='commander'){
        userSheet.getRange(u._row,roleCol).setValue(u.userId===target.userId?'commander':'student');
      }
      userSheet.getRange(u._row,titleCol).clearContent();
    }
    SpreadsheetApp.flush();
    props.setProperty('LAUNCH_RESET_STATE','complete');
    props.deleteProperty('LAUNCH_RESET_CONFIRM');
    props.deleteProperty('LAUNCH_COMMANDER_EMAIL');
    return {ok:true,accounts:users.length,backupCreated:true};
  } finally { lock.releaseLock(); }
}
