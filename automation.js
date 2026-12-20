// Local, bounded workflow definitions and deterministic matching.
export const workflowKinds=['alert','report','draft','task','calendar']
export function normalizeWorkflows(items){
 const seen=new Set(),out=[]
 for(const a of Array.isArray(items)?items.slice(0,8):[]){
  if(!a||typeof a.id!=='string'||!/^w-[a-f0-9-]{1,40}$/.test(a.id)||seen.has(a.id)||typeof a.chat!=='string'||!/^[-]?\d{1,22}$/.test(a.chat)||!workflowKinds.includes(a.kind)||typeof a.name!=='string'||!a.name.trim()||typeof a.keyword!=='string'||!a.keyword.trim())continue
  seen.add(a.id);out.push({id:a.id,name:a.name.trim().slice(0,40),chat:a.chat,keyword:a.keyword.trim().slice(0,80),kind:a.kind,template:typeof a.template==='string'?a.template.trim().slice(0,400):'',monitor:a.monitor===true})
 }
 return out
}
export function workflowMatches(rule,messages){
 if(!rule?.keyword||!Array.isArray(messages))return []
 const q=rule.keyword.toLocaleLowerCase()
 return messages.filter(m=>m.chat_id===rule.chat&&typeof m.text==='string'&&m.text.toLocaleLowerCase().includes(q)).slice(0,20)
}
const escapeIcs=s=>String(s).replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/[,;]/g,'\\$&')
const stamp=d=>new Date(d).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')
export function calendarFile({title,start,end,description='',uid,now=Date.now()}){
 const a=new Date(start),b=new Date(end)
 if(!title.trim()||!Number.isFinite(+a)||!Number.isFinite(+b)||b<=a||typeof uid!=='string'||!/^[-a-f0-9]+$/.test(uid))throw Error('Enter a title and valid start and end time.')
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//TeleMind//Studio//EN','BEGIN:VEVENT','UID:'+uid+'@telemind','DTSTAMP:'+stamp(now),'DTSTART:'+stamp(a),'DTEND:'+stamp(b),'SUMMARY:'+escapeIcs(title.slice(0,100)),'DESCRIPTION:'+escapeIcs(description.slice(0,500)),'END:VEVENT','END:VCALENDAR',''].join('\r\n')
}
