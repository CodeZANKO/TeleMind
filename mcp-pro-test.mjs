import assert from 'node:assert/strict'
import {advancedTools,prepareProArgs,scopedCollections} from './mcp-pro.js'
import {accessPolicy,authorized} from './security.js'
import {scopedBotRead,legacyBotToolNames,botTools} from './bot-studio.js'
const policy=accessPolicy({mode:'selected',chats:['123','456'],tools:advancedTools.map(t=>t.name)})
assert.equal(accessPolicy(null).tools.length,3)
assert.equal(authorized(accessPolicy(null),'get_chat_info',{chat_id:'123'}),false)
assert.equal(authorized(policy,'get_chat_info',{chat_id:'123'}),true)
assert.equal(authorized(policy,'get_chat_info',{chat_id:'789'}),false)
const a=prepareProArgs('fetch',{id:'123:456'},policy);assert.deepEqual(a,{chat_id:'123',message_id:456});assert.equal(authorized(policy,'fetch',a),true)
assert.equal(authorized(policy,'fetch',prepareProArgs('fetch',{id:'789:1'},policy)),false)
assert.throws(()=>prepareProArgs('fetch',{id:'123:0'},policy))
assert.throws(()=>prepareProArgs('search_by_date',{chat_id:'123',afterDate:2,beforeDate:1},policy))
assert.throws(()=>prepareProArgs('get_latest_messages',{chat_id:'123',limit:31},policy))
assert.throws(()=>prepareProArgs('search',{query:'x',chat_ids:['1','2','3','4']},policy))
assert.throws(()=>prepareProArgs('search',{query:'x'},{...policy,mode:'all'}))
assert.deepEqual(prepareProArgs('search',{query:'x'},policy).chat_ids,['123','456'])
assert.equal(authorized(policy,'search_multiple_chats',{chat_ids:['123','789'],query:'x'}),false)
assert.deepEqual(scopedCollections({collections:[{id:'a',name:'A',chats:['123','789']},{id:'b',name:'B',chats:['789']}]},policy),[{id:'a',name:'A',chats:['123']}])
assert.equal(legacyBotToolNames.length,3);assert.equal(botTools.length,5)
assert.throws(()=>scopedBotRead('bot_get_analytics',{chat_id:'789'},[],['123']))
assert.equal(scopedBotRead('bot_get_analytics',{chat_id:'123'},[{chat_id:'123',kind:'received'},{chat_id:'789',kind:'sent'}],['123']).total,1)
console.log('MCP Pro tests passed: legacy scopes unchanged, explicit advanced permissions, ID validation, bounded search, collection filtering and bot analytics isolation.')
