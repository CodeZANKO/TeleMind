import {normalizeWorkflows} from './automation.js'
export const defaults=()=>({theme:'system',density:'comfortable',pageSize:30,defaultView:'all',favorites:[],collections:[],name:'',language:'en',keyword:'',accent:'blue',alerts:false,aiInstructions:'',midnight:false,actionsEnabled:false,workflows:[],agents:[],studio:[],widgetOrder:['types','actions','studio']})
const chatId=x=>typeof x==='string'&&/^-?\d{1,22}$/.test(x)
const ids=x=>Array.isArray(x)?[...new Set(x.filter(chatId))].slice(0,120):[]
export function normalizePreferences(x){
 const d=defaults();if(!x||typeof x!=='object')return d
 d.theme=['light','dark','system'].includes(x.theme)?x.theme:d.theme
 d.density=['comfortable','compact'].includes(x.density)?x.density:d.density
 d.pageSize=[15,30,50].includes(x.pageSize)?x.pageSize:d.pageSize
 d.accent=['blue','violet','teal','rose'].includes(x.accent)?x.accent:'blue';d.alerts=x.alerts===true;d.aiInstructions=typeof x.aiInstructions==='string'?x.aiInstructions.slice(0,300):'';d.favorites=ids(x.favorites);d.name=typeof x.name==='string'?x.name.trim().slice(0,60):'';d.language=['en','ku','ar'].includes(x.language)?x.language:'en';d.keyword=typeof x.keyword==='string'?x.keyword.trim().slice(0,60):''
 d.workflows=normalizeWorkflows(x.workflows);
 const agentIds=new Set()
 for(const a of Array.isArray(x.agents)?x.agents.slice(0,6):[]){
  if(!a||typeof a.id!=='string'||!/^a-[a-f0-9-]{1,40}$/.test(a.id)||agentIds.has(a.id)||typeof a.name!=='string'||!a.name.trim()||typeof a.instructions!=='string'||!a.instructions.trim())continue
  agentIds.add(a.id);d.agents.push({id:a.id,name:a.name.trim().slice(0,40),instructions:a.instructions.trim().slice(0,300),chat:chatId(a.chat)?a.chat:''})
 }
 d.midnight=x.midnight===true;d.actionsEnabled=x.actionsEnabled===true
 const widgetKeys=['types','actions','studio'];d.widgetOrder=[...new Set((Array.isArray(x.widgetOrder)?x.widgetOrder:[]).filter(v=>widgetKeys.includes(v)).concat(widgetKeys))]
 const saved=new Set()
 for(const i of Array.isArray(x.studio)?x.studio.slice(0,24):[]){
  if(!i||!/^s-[a-z0-9-]{1,40}$/.test(i.id||'')||saved.has(i.id)||!['note','task','tag','link'].includes(i.kind)||typeof i.text!=='string'||!i.text.trim())continue
  const item={id:i.id,kind:i.kind,text:i.text.trim().slice(0,220),done:i.kind==='task'&&i.done===true,chat:chatId(i.chat)?i.chat:'',message:Number.isSafeInteger(i.message)&&i.message>0?i.message:0,due:typeof i.due==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(i.due)?i.due:''}
  if(item.kind==='tag'&&!item.chat)continue
  if(item.kind==='link'){try{const u=new URL(item.text);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)continue}catch{continue}}
  saved.add(i.id);d.studio.push(item)
 }
 const seen=new Set()
 for(const c of Array.isArray(x.collections)?x.collections.slice(0,12):[]){
  if(!c||typeof c.id!=='string'||!/^c-[a-z0-9-]{1,40}$/.test(c.id)||seen.has(c.id)||typeof c.name!=='string'||!c.name.trim())continue
  seen.add(c.id);d.collections.push({id:c.id,name:c.name.trim().slice(0,40),chats:ids(c.chats).slice(0,60),rule:typeof c.rule==='string'?c.rule.trim().slice(0,60):'',kind:['private','group','channel'].includes(c.kind)?c.kind:''})
 }
 d.defaultView=['all','favorites','unread','private','group','channel'].includes(x.defaultView)||d.collections.some(c=>c.id===x.defaultView)?x.defaultView:'all'
 return d
}
export function filterChats(rows,prefs,view,query=''){
 const q=query.trim().toLocaleLowerCase(),collection=prefs.collections.find(c=>c.id===view)
 return rows.filter(c=>(!q||String(c.title||'').toLocaleLowerCase().includes(q))&&(
 view==='all'||(view==='unread'&&c.unread>0)||(view==='favorites'&&prefs.favorites.includes(c.chat_id))||(collection&&(collection.chats.includes(c.chat_id)||((collection.rule||collection.kind)&&(!collection.kind||c.type===collection.kind)&&(!collection.rule||String(c.title||'').toLocaleLowerCase().includes(collection.rule.toLocaleLowerCase())))))||c.type===view
 )).sort((a,b)=>Number(prefs.favorites.includes(b.chat_id))-Number(prefs.favorites.includes(a.chat_id)))
}
