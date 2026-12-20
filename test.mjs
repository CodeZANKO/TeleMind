import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import worker from './out.mjs'
const origin='https://example.test', env={SUPABASE_URL:'https://db.test',SUPABASE_KEY:'public-test',VAULT_KEY:randomBytes(32).toString('base64url')}
const original=globalThis.fetch
globalThis.fetch=async (url,opts={})=>{
const token=opts.headers?.Authorization?.slice(7)
if(url.endsWith('/auth/v1/user'))return Response.json(token==='alice'||token==='bob'?{id:token,email:token+'@example.test',email_confirmed_at:'2026-12-19'}:{},{status:token==='alice'||token==='bob'?200:401})
if(url.includes('/rest/v1/telegram_vault')){assert.equal(new URL(url).searchParams.get('user_id'),'eq.'+token);return Response.json([])}
throw Error('unexpected external request')
}
const call=(path,body,token,site=origin,extra={})=>worker.fetch(new Request(origin+path,{method:'POST',headers:{...extra,origin:site,'Content-Type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),env)
assert.equal((await worker.fetch(new Request(origin),env)).status,200)
assert.equal((await call('/api',{task:'status'})).status,401)
assert.equal((await call('/api',{task:'message_action',args:{action:'send',chat_id:'12',text:'sample',confirmed:true}})).status,401)
assert.equal((await call('/api',{task:'message_action',args:{action:'send',chat_id:'12',text:'sample',confirmed:true}},'alice')).status,403)
assert.equal((await call('/api',{task:'status'},'alice','https://wrong.test')).status,403)
for(const token of ['alice','bob'])assert.deepEqual(await (await call('/api',{task:'status'},token)).json(),{connected:false,email:token+'@example.test',accounts:[{id:'primary',name:'Main Telegram'}],accountId:'primary',admin:false,aiEnabled:false})
assert.equal((await call('/api',{task:'list_chats'},'alice')).status,400)
assert.equal((await call('/mcp',{method:'tools/list'})).status,401)
assert.equal((await call('/register',{redirect_uris:['https://evil.test/callback']})).status,400)
assert.equal((await call('/register',{redirect_uris:['https://chatgpt.com/connector_platform_oauth_redirect']})).status,201)
assert.equal((await worker.fetch(new Request(origin+'/.well-known/oauth-protected-resource/mcp'),env)).status,200)
globalThis.fetch=original
console.log('Passed: landing, anonymous denial, origin validation, two separate identity checks, disconnected read denial, MCP challenge, OAuth redirect restrictions, discovery.')

import {defaults, normalizePreferences, filterChats} from './preferences.js'
const db=new Map()
let providerCalls=0;const fakeKey='mock-key-not-real-1234567890'
globalThis.fetch=async (url,opts={})=>{
const token=opts.headers?.Authorization?.slice(7)
if(url.endsWith('/auth/v1/user'))return Response.json(['alice','bob'].includes(token)?{id:token,email:token+'@example.test',email_confirmed_at:'2026-12-19'}:{},{status:['alice','bob'].includes(token)?200:401})
if(url.includes('/rest/v1/telegram_vault')){
 const query=new URL(url).searchParams
 if(opts.method==='GET'){assert.equal(query.get('user_id'),'eq.'+token);const item=db.get(token+':'+query.get('slot').slice(3));return Response.json(item?[item]:[])}
 if(opts.method==='POST'){const row=JSON.parse(opts.body);assert.equal(row.user_id,token);db.set(token+':'+row.slot,row);return new Response(null,{status:201})}
 if(opts.method==='DELETE'){assert.equal(query.get('user_id'),'eq.'+token);const key=token+':'+query.get('slot').slice(3);const item=db.get(key);db.delete(key);return Response.json(item?[item]:[])}
}
if(url==='https://openrouter.ai/api/v1/chat/completions'){
 providerCalls++;assert.equal(opts.headers.Authorization,'Bearer '+fakeKey);assert.equal(opts.redirect,'error')
 const b=JSON.parse(opts.body);assert.equal(b.model,'openrouter/free');assert.deepEqual(b.provider.max_price,{prompt:0,completion:0});return Response.json({choices:[{message:{content:'Mock response'}}]})
}
throw Error('unexpected external request')
}
const custom={...defaults(),theme:'dark',density:'compact',pageSize:15,defaultView:'c-school',favorites:['123'],collections:[{id:'c-school',name:'University',chats:['123','-444'],rule:'',kind:''}]}
assert.deepEqual(await (await call('/api',{task:'get_preferences'},'alice')).json(),defaults())
assert.deepEqual(await (await call('/api',{task:'save_preferences',args:{preferences:custom}},'alice')).json(),custom)
assert.deepEqual(await (await call('/api',{task:'get_preferences'},'alice')).json(),custom)
assert.deepEqual(await (await call('/api',{task:'get_preferences'},'bob')).json(),defaults())
const studioPrefs={...custom,midnight:true,widgetOrder:['studio','types','actions'],studio:[{id:'s-note-1',kind:'note',text:'My private note',chat:'123',message:1,done:false,due:''},{id:'s-task-1',kind:'task',text:'Review lecture',chat:'123',message:2,done:true,due:'2026-12-25'},{id:'s-link-1',kind:'link',text:'javascript:alert(1)',chat:'',message:0,due:''}]}
const savedStudio=await (await call('/api',{task:'save_preferences',args:{preferences:studioPrefs}},'alice')).json()
assert.equal(savedStudio.studio.length,2)
assert.equal(savedStudio.studio[0].text,'My private note')
assert.equal(savedStudio.midnight,true)
assert.equal(savedStudio.widgetOrder[0],'studio')
assert.deepEqual((await (await call('/api',{task:'get_preferences'},'bob')).json()).studio,[])
assert.deepEqual((await (await call('/api',{task:'get_preferences'},'alice')).json()).studio,savedStudio.studio)
await call('/api',{task:'save_preferences',args:{preferences:custom}},'alice')
console.log('Passed: studio record filtering, private encrypted persistence, dark theme and dashboard order.')

assert.ok(!db.get('alice:preferences').ciphertext.includes('University'))
const chats=[{chat_id:'-444',title:'Study group',type:'group'},{chat_id:'123',title:'Professor',type:'private'},{chat_id:'55',title:'News',type:'channel'}]
assert.deepEqual(filterChats(chats,custom,'c-school').map(x=>x.chat_id),['123','-444'])
assert.deepEqual(filterChats(chats,custom,'favorites').map(x=>x.chat_id),['123'])
assert.deepEqual(filterChats(chats,custom,'c-school','study').map(x=>x.chat_id),['-444'])
assert.deepEqual(normalizePreferences({...custom,theme:'whatever',pageSize:999,favorites:['<script>', '123','123']}).favorites,['123'])
assert.equal(normalizePreferences({...custom,collections:[]}).defaultView,'all')
assert.equal((await call('/api',{task:'save_preferences',args:{preferences:custom}},'bob','https://wrong.test')).status,403)
assert.equal((await call('/api',{task:'save_preferences',args:{preferences:custom}})).status,401)
const providerArgs={provider:'openrouter',key:fakeKey,freeConfirmed:true}
assert.equal((await call('/api',{task:'save_ai_provider',args:providerArgs})).status,401)
assert.equal((await call('/api',{task:'save_ai_provider',args:{...providerArgs,freeConfirmed:false}},'alice')).status,400)
assert.equal((await call('/api',{task:'save_ai_provider',args:{...providerArgs,provider:'gemini'}},'alice')).status,403)
assert.ok((await call('/api',{task:'save_ai_provider',args:providerArgs},'alice')).ok)
assert.ok(!db.get('alice:ai-provider:openrouter').ciphertext.includes(fakeKey))
const providerStatus=await (await call('/api',{task:'get_ai_providers'},'alice')).json()
assert.equal(providerStatus.find(x=>x.id==='openrouter').configured,true)
assert.ok(!JSON.stringify(providerStatus).includes(fakeKey))
assert.equal((await (await call('/api',{task:'get_ai_providers'},'bob')).json()).find(x=>x.id==='openrouter').configured,false)
assert.equal((await call('/api',{task:'test_ai_provider',args:{provider:'openrouter',consent:true}},'bob')).status,403)
assert.equal((await call('/api',{task:'test_ai_provider',args:{provider:'openrouter'}},'alice')).status,403)
assert.equal((await call('/api',{task:'external_ai',args:{provider:'openrouter',consent:true,context:'sample'}},'alice')).status,400)
assert.equal(providerCalls,0)
assert.ok((await call('/api',{task:'test_ai_provider',args:{provider:'openrouter',consent:true}},'alice')).ok)
const result=await (await call('/api',{task:'external_ai',args:{provider:'openrouter',consent:true,reviewed:true,context:'fictional sample',mode:'summary',model:'paid-model',url:'https://invalid.example'}},'alice')).json()
assert.equal(result.text,'Mock response');assert.equal(providerCalls,2)
assert.ok((await call('/api',{task:'remove_ai_provider',args:{provider:'openrouter'}},'alice')).ok)
assert.equal((await call('/api',{task:'test_ai_provider',args:{provider:'openrouter',consent:true}},'alice')).status,403)
assert.ok((await call('/api',{task:'save_ai_provider',args:providerArgs},'alice')).ok)
console.log('Passed: BYOK credentials encrypted, not returned, user scoped, consent required, free-only OpenRouter, blocked Gemini, no caller URLs/models, test and removal.')
assert.ok((await call('/api',{task:'disconnect'},'alice')).ok)
assert.deepEqual(await (await call('/api',{task:'get_preferences'},'alice')).json(),{...custom,favorites:[],collections:[],defaultView:'all'});assert.equal(db.has('alice:ai-provider:openrouter'),false)
globalThis.fetch=original
console.log('Passed: encrypted preferences, per-account isolation, validation, favorite and collection filters, disconnect cleanup.')
import {accessPolicy,authorized,filterAuthorized} from './security.js'
const selected=accessPolicy({mode:'selected',chats:['123'],tools:['list_chats','read_messages','search_messages']})
assert.equal(authorized(selected,'read_messages',{chat_id:'123'}),true)
assert.equal(authorized(selected,'read_messages',{chat_id:'456'}),false)
assert.equal(authorized(selected,'search_messages',{query:'test'}),false)
assert.equal(authorized({...selected,tools:[]},'list_chats'),false)
assert.deepEqual(filterAuthorized(selected,chats).map(x=>x.chat_id),['123'])
assert.equal(authorized(accessPolicy({mode:'all'}),'search_messages',{}),true)
const jwt='test.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.signature'
const cryptokey=await crypto.subtle.importKey('raw',Buffer.from(env.VAULT_KEY,'base64url'),'AES-GCM',false,['encrypt'])
const iv=randomBytes(12)
const sealed=Buffer.concat([iv,Buffer.from(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:Buffer.from('alice:account')},cryptokey,Buffer.from(JSON.stringify({sid:'test-session',apiId:1,apiHash:'0'.repeat(32),session:''})) ))]).toString('base64url')
db.set('alice:account',{ciphertext:sealed,expires_at:new Date(Date.now()+86400000).toISOString()})
globalThis.fetch=async (url,opts={})=>{
 const token=opts.headers?.Authorization?.slice(7), user=token===jwt?'alice':token==='bob'?'bob':null
 if(url.endsWith('/auth/v1/user'))return Response.json(user?{id:user,email:user+'@example.test',email_confirmed_at:'2026-12-19'}:{},{status:user?200:401})
 if(url.includes('/rest/v1/telegram_vault')){
  const query=new URL(url).searchParams
  if(opts.method==='GET'){assert.equal(query.get('user_id'),'eq.'+user);const a=db.get(user+':'+query.get('slot').slice(3));return Response.json(a?[a]:[])}
  if(opts.method==='POST'){const row=JSON.parse(opts.body);assert.equal(row.user_id,user);db.set(user+':'+row.slot,row);return new Response(null,{status:201})}
  if(opts.method==='DELETE'){assert.equal(query.get('user_id'),'eq.'+user);const k=user+':'+query.get('slot').slice(3);const a=db.get(k);db.delete(k);return Response.json(a?[a]:[])}
 }
 throw Error('unexpected URL')
}
const redirect_uri='https://chatgpt.com/connector_platform_oauth_redirect'
const reg=await (await call('/register',{redirect_uris:[redirect_uri]})).json()
const verifier='v'.repeat(43), challenge=Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(verifier))).toString('base64url')
const authArgs={redirect_uri,client_id:reg.client_id,code_challenge:challenge,code_challenge_method:'S256',response_type:'code',state:'test'}
assert.equal((await call('/api',{task:'authorize',args:authArgs},jwt)).status,400)
assert.equal((await call('/api',{task:'save_access',args:selected},jwt)).status,200)
const auth=await (await call('/api',{task:'authorize',args:authArgs},jwt)).json()
const code=new URL(auth.url).searchParams.get('code')
const tokenReq=()=>worker.fetch(new Request(origin+'/token',{method:'POST',body:new URLSearchParams({code,client_id:reg.client_id,redirect_uri,grant_type:'authorization_code',code_verifier:verifier})}),env)
const exchanged=await (await tokenReq()).json();assert.ok(exchanged.access_token)
assert.equal((await tokenReq()).status,400)
const mcpToken=exchanged.access_token
const oldCatalog=await (await call('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},mcpToken)).json();assert.equal(oldCatalog.result.tools.length,3)
const newDeny=await (await call('/mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_chat_info',arguments:{chat_id:'123'}}},mcpToken)).json();assert.equal(newDeny.result.isError,true)
const sim=await (await call('/api',{task:'mcp_playground',args:{tool:'get_chat_info',arguments:{chat_id:'123'}}},jwt)).json();assert.equal(sim.allowed,false)
const deny=await (await call('/mcp',{jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'read_messages',arguments:{chat_id:'456'}}},mcpToken)).json();assert.equal(deny.result.isError,true)
assert.equal((await call('/api',{task:'revoke_access'},jwt)).status,200)
assert.equal((await call('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},mcpToken)).status,401)
await call('/api',{task:'save_bookmarks',args:{bookmarks:[{chat_id:'123',id:1,text:'allowed'},{chat_id:'456',id:2,text:'not allowed'}]}},jwt)
await call('/api',{task:'save_access',args:{...selected,tools:['get_bookmarks','search','fetch']}},jwt)
const proAuth=await (await call('/api',{task:'authorize',args:authArgs},jwt)).json()
const proCode=new URL(proAuth.url).searchParams.get('code')
const proToken=await (await worker.fetch(new Request(origin+'/token',{method:'POST',body:new URLSearchParams({code:proCode,client_id:reg.client_id,redirect_uri,grant_type:'authorization_code',code_verifier:verifier})}),env)).json()
const proList=await (await call('/mcp',{jsonrpc:'2.0',id:2,method:'tools/list'},proToken.access_token)).json();assert.deepEqual(proList.result.tools.map(t=>t.name),['get_bookmarks','search','fetch'])
const proBookmarks=await (await call('/mcp',{jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'get_bookmarks',arguments:{}}},proToken.access_token)).json();assert.deepEqual(JSON.parse(proBookmarks.result.content[0].text).map(x=>x.text),['allowed'])
const proDenied=await (await call('/mcp',{jsonrpc:'2.0',id:4,method:'tools/call',params:{name:'fetch',arguments:{id:'456:2'}}},proToken.access_token)).json();assert.equal(proDenied.result.isError,true)
await call('/api',{task:'revoke_access'},jwt)
console.log('Passed: explicit MCP Pro OAuth scope, bookmark filtering, fetch isolation, legacy compatibility.')
const work=await (await call('/api',{task:'add_account',args:{name:'Work'}},jwt)).json()
assert.ok(work.id&&work.id!=='primary')
const wh={'x-inbox-account':work.id}
assert.equal((await call('/api',{task:'status'},jwt,origin,wh)).status,200)
assert.equal((await call('/api',{task:'status'},'bob',origin,wh)).status,403)
assert.equal((await (await call('/api',{task:'status'},jwt,origin,wh)).json()).connected,false)
assert.deepEqual(await (await call('/api',{task:'get_preferences'},jwt,origin,wh)).json(),defaults())
assert.equal((await call('/api',{task:'save_preferences',args:{preferences:{...defaults(),name:'Work profile'}}},jwt,origin,wh)).status,200)
assert.notEqual((await (await call('/api',{task:'get_preferences'},jwt)).json()).name,'Work profile')
const named=await (await call('/api',{task:'create_profile',args:{name:'Study'}},jwt)).json()
assert.ok(named.id)
const ph={'x-inbox-profile':named.id}
assert.equal((await call('/api',{task:'save_access',args:{...selected,minutes:5}},jwt,origin,ph)).status,200)
const authNamed=await (await call('/api',{task:'authorize',args:authArgs},jwt,origin,ph)).json()
const namedCode=new URL(authNamed.url).searchParams.get('code')
const namedToken=await (await worker.fetch(new Request(origin+'/token',{method:'POST',body:new URLSearchParams({code:namedCode,client_id:reg.client_id,redirect_uri,grant_type:'authorization_code',code_verifier:verifier})}),env)).json()
assert.ok(namedToken.access_token)
assert.ok(namedToken.expires_in<=300)
assert.equal((await call('/api',{task:'revoke_access'},jwt)).status,200)
assert.equal((await call('/mcp',{jsonrpc:'2.0',id:2,method:'tools/list'},namedToken.access_token)).status,200)
assert.equal((await call('/api',{task:'revoke_access'},jwt,origin,ph)).status,200)
assert.equal((await call('/mcp',{jsonrpc:'2.0',id:2,method:'tools/list'},namedToken.access_token)).status,401)
assert.deepEqual(filterChats(chats,{...defaults(),collections:[{id:'c-rule',name:'Smart',chats:[],rule:'study',kind:'group'}]},'c-rule').map(c=>c.chat_id),['-444'])
console.log('Passed: multi-account isolation, named MCP profiles, independent revocation, configurable expiry, smart folder matching.')
globalThis.fetch=original
console.log('Passed: per-chat and per-tool permission checks, mandatory policy, PKCE, code replay denial, unauthorized reading blocked, token revocation.')

import {validateMessageAction,executeMessageAction} from './message-actions.js'
const calls=[]
const dialogs=[{id:'12',isUser:true,inputEntity:'peer12'},{id:'-123',isGroup:true,inputEntity:'peerGroup'},{id:'-10099',isGroup:false,isUser:false,inputEntity:'peerChannel'}]
let target={id:7,chatId:'12',className:'Message',out:true,media:null}
const client={getMessages:async()=>[target]}
for(const name of ['sendMessage','editMessage','deleteMessages','forwardMessages','sendReaction','pinMessage','unpinMessage','markAsRead'])client[name]=async(...args)=>{calls.push([name,...args]);return true}
const mockApi={ReactionEmoji:class{constructor(x){Object.assign(this,x)}}}
const base={chat_id:'12',id:7,confirmed:true}
const act=(a)=>executeMessageAction(client,mockApi,dialogs,{...base,...a})
assert.ok(validateMessageAction({...base,action:'send',text:'test',confirmed:false}))
assert.ok(validateMessageAction({...base,action:'delete',scope:'all',id:0}))
await assert.rejects(()=>act({action:'send',text:'test',confirmed:false}))
await act({action:'send',text:'test'});assert.equal(calls.at(-1)[0],'sendMessage');assert.deepEqual(calls.at(-1)[2],{message:'test',formattingEntities:[],linkPreview:false,clearDraft:false})
await act({action:'reply',text:'reply'});assert.equal(calls.at(-1)[2].replyTo,7)
await act({action:'edit',text:'edited'});assert.equal(calls.at(-1)[0],'editMessage')
await act({action:'delete',scope:'me'});assert.equal(calls.at(-1)[3].revoke,false)
await act({action:'delete',scope:'everyone'});assert.equal(calls.at(-1)[3].revoke,true)
await act({action:'forward',destination:'-123'});assert.deepEqual(calls.at(-1),['forwardMessages','peerGroup',{messages:7,fromPeer:'peer12'}])
await act({action:'react',emoji:'👍'});assert.equal(calls.at(-1)[3][0].emoticon,'👍')
await act({action:'react',emoji:''});assert.deepEqual(calls.at(-1)[3],[])
await act({action:'pin'});assert.equal(calls.at(-1)[0],'pinMessage')
await act({action:'unpin'});assert.equal(calls.at(-1)[0],'unpinMessage')
await act({action:'mark_read'});assert.equal(calls.at(-1)[0],'markAsRead')
const count=calls.length;target={...target,out:false}
await assert.rejects(()=>act({action:'delete',scope:'everyone'}),/only modify/)
await assert.rejects(()=>act({action:'edit',text:'test'}),/only modify/)
target={...target,out:true,chatId:'other'};await assert.rejects(()=>act({action:'delete',scope:'everyone'}),/not found/)
target={...target,chatId:'-123'};await assert.rejects(()=>act({action:'delete',chat_id:'-123',scope:'me'}),/private chats/)
target={...target,chatId:'-10099'};await assert.rejects(()=>act({action:'reply',chat_id:'-10099',text:'test'}),/channel comments/)
assert.equal(calls.length,count)
console.log('Passed: mocked Telegram action methods, explicit confirmation, exact message/chat binding, owner-only edit/delete, deletion scope, fixed forwarding destination and no broadcast comments.')
import {normalizeWorkflows,workflowMatches,calendarFile} from './automation.js'
const rule={id:'w-abcd',name:'Exam alerts',chat:'12',keyword:'exam',kind:'report',template:'',monitor:true}
assert.deepEqual(normalizeWorkflows([rule,rule,{...rule,id:'w-other',chat:'invalid'}]),[rule])
assert.deepEqual(normalizePreferences({...defaults(),workflows:[rule]}).workflows,[rule])
assert.deepEqual(workflowMatches(rule,[{chat_id:'12',text:'EXAM tomorrow'},{chat_id:'13',text:'exam'}, {chat_id:'12',text:'other'}]).map(x=>x.text),['EXAM tomorrow'])
const ics=calendarFile({title:'Exam\rBEGIN:BAD',start:'2026-12-21T10:00:00Z',end:'2026-12-21T11:00:00Z',uid:'abcd',description:'A,B;C'})
assert.ok(ics.includes('DTSTART:20261221T100000Z'))
assert.ok(ics.includes('SUMMARY:Exam\\nBEGIN:BAD'))
assert.ok(!ics.includes('\rBEGIN:BAD'))
assert.throws(()=>calendarFile({title:'Exam',start:'2026-12-21T11:00:00Z',end:'2026-12-21T10:00:00Z',uid:'abcd'}))
client.editPeerFolders=async(...args)=>calls.push(['editPeerFolders',...args])
client.sendFile=async(...args)=>calls.push(['sendFile',...args])
await act({action:'archive'});assert.deepEqual(calls.at(-1),['editPeerFolders','peer12',1])
await act({action:'unarchive'});assert.deepEqual(calls.at(-1),['editPeerFolders','peer12',0])
const schedule=Math.floor(Date.now()/1000)+600
await act({action:'schedule',text:'sample',schedule});assert.equal(calls.at(-1)[2].schedule,schedule)
await assert.rejects(()=>act({action:'schedule',text:'sample',schedule:0}))
await act({action:'send_file',text:'sample',fileName:'sample.txt',fileData:'aGVsbG8='})
assert.equal(calls.at(-1)[2].file.toString(),'hello');assert.equal(calls.at(-1)[2].file.name,'sample.txt')
await assert.rejects(()=>act({action:'send_file',text:'sample',fileName:'../sample.txt',fileData:'aGVsbG8='}))
await assert.rejects(()=>act({action:'send_file',text:'sample',fileName:'sample.txt',fileData:'!!!!'}))
console.log('Passed: workflow normalization and chat-scoped matching, calendar injection escaping, schedule bounds, archive and file upload mocks.')
