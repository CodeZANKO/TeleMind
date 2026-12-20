import {oldToolNames,advancedToolNames,proAuthorized} from './mcp-pro.js'
export const toolNames=[...oldToolNames,...advancedToolNames]
export const chatId=x=>typeof x==='string'&&/^-?\d{1,22}$/.test(x)
export function accessPolicy(x){return {mode:x?.mode==='all'?'all':'selected',chats:Array.isArray(x?.chats)?[...new Set(x.chats.filter(chatId))].slice(0,120):[],tools:Array.isArray(x?.tools)?[...new Set(x.tools.filter(t=>toolNames.includes(t)))]:[...oldToolNames]}}
export function authorized(policy,task,args={}){if(advancedToolNames.includes(task))return proAuthorized(policy,task,args);if(!policy.tools.includes(task))return false;if(policy.mode==='all')return true;if(task==='list_chats')return true;return chatId(args.chat_id)&&policy.chats.includes(args.chat_id)}
export function filterAuthorized(policy,rows){return policy.mode==='all'?rows:rows.filter(row=>policy.chats.includes(row.chat_id))}
export function cleanBookmarks(rows){return (Array.isArray(rows)?rows:[]).filter(x=>x&&chatId(x.chat_id)&&Number.isSafeInteger(x.id)&&x.id>0).slice(0,60).map(x=>({chat_id:x.chat_id,id:x.id,date:Number(x.date)||0,text:String(x.text||'').slice(0,150)}))}
