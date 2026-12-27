// Counts visits and runs. Sends no identifier and stores nothing in the browser.
// docs/privacy.md says what the database keeps.
export const optedOut=n=>!!n.globalPrivacyControl||n.doNotTrack==='1';
export function count(event,{course='',night=false,member=false}={}){
  if(!SERVICE_URL||!PUBLIC_KEY||optedOut(navigator))return;
  const device=matchMedia('(pointer: coarse)').matches?'phone':'computer';
  // keepalive lets the request finish when the page closes. Counting must never disturb the game.
  fetch(SERVICE_URL+'/rest/v1/rpc/log_event',{method:'POST',keepalive:true,
    headers:{apikey:PUBLIC_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({event,course,device,night,member})}).catch(()=>{});
}
