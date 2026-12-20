// Website-only single-message mutations. Never expose these through MCP.
export const messageActions=['send','reply','edit','delete','forward','react','pin','unpin','mark_read','schedule','send_file','archive','unarchive']
const chatId=x=>typeof x==='string'&&/^-?\d{1,22}$/.test(x)
const messageId=x=>Number.isSafeInteger(x)&&x>0&&x<=2147483647
const text=x=>typeof x==='string'&&x.trim().length>0&&x.length<=4096
export function validateMessageAction(a){
 if(!a||!messageActions.includes(a.action)||a.confirmed!==true||!chatId(a.chat_id))return 'Choose a chat and explicitly confirm the action.'
 if(!['send','mark_read','schedule','send_file','archive','unarchive'].includes(a.action)&&!messageId(a.id))return 'Select a valid message.'
 if(['send','reply','edit','schedule'].includes(a.action)&&!text(a.text))return 'Enter 1–4096 characters of text.'
 if(a.action==='forward'&&(!chatId(a.destination)||a.destination===a.chat_id))return 'Choose a different destination chat.'
 if(a.action==='delete'&&!['everyone','me'].includes(a.scope))return 'Choose who the deletion affects.'
 if(a.action==='react'&&!['👍','❤️','🔥','😂','😢',''].includes(a.emoji))return 'Choose a supported reaction.'
 if(a.action==='schedule'&&(!Number.isSafeInteger(a.schedule)||a.schedule<Math.floor(Date.now()/1000)+60||a.schedule>Math.floor(Date.now()/1000)+30*86400))return 'Schedule between one minute and 30 days from now.'
 if(a.action==='send_file'&& (typeof a.fileName!=='string'||!/^[^/\\\x00-\x1f]{1,120}$/.test(a.fileName)||typeof a.fileData!=='string'||a.fileData.length>349528||!/^[A-Za-z0-9+/]+={0,2}$/.test(a.fileData)||a.fileData.length%4!==0||typeof a.text!=='string'||a.text.length>1024))return 'Select a file up to 256 KiB and a short caption.'
 return ''
}
export async function executeMessageAction(t,Api,dialogs,a){
 const invalid=validateMessageAction(a)
 if(invalid)throw Error(invalid)
 const peer=dialogs.find(d=>String(d.id)===a.chat_id)
 if(!peer)throw Error('Chat not in recent dialogs.')
 const entity=peer.inputEntity
 if(a.action==='archive'||a.action==='unarchive'){await t.editPeerFolders(entity,a.action==='archive'?1:0);return}
 if(a.action==='schedule'){await t.sendMessage(entity,{message:a.text,schedule:a.schedule,formattingEntities:[],linkPreview:false,clearDraft:false});return}
 if(a.action==='send_file'){
  const bytes=Buffer.from(a.fileData,'base64')
  if(!bytes.length||bytes.length>262144||bytes.toString('base64')!==a.fileData)throw Error('Invalid file.')
  bytes.name=a.fileName
  await t.sendFile(entity,{file:bytes,caption:a.text,formattingEntities:[],forceDocument:true});return
 }
 if(a.action==='send'){await t.sendMessage(entity,{message:a.text,formattingEntities:[],linkPreview:false,clearDraft:false});return}
 if(a.action==='mark_read'){if(await t.markAsRead(entity,undefined,{maxId:0})===false)throw Error('Read receipt not confirmed.');return}
 // Non-channel MTProto message IDs are account-global. Always verify the returned peer.
 const [m]=await t.getMessages(entity,{ids:a.id})
 if(!m||m.className!=='Message'||m.id!==a.id||String(m.chatId)!==a.chat_id)throw Error('Message not found in this conversation.')
 if(a.action==='reply'){
  if(!peer.isUser&&!peer.isGroup)throw Error('Broadcast-channel comments are not supported.')
  await t.sendMessage(entity,{message:a.text,replyTo:a.id,formattingEntities:[],linkPreview:false,clearDraft:false});return
 }
 if(a.action==='edit'||a.action==='delete'){
  if(m.out!==true)throw Error('You can only modify messages you sent.')
  if(a.action==='edit'){if(m.media)throw Error('Only text messages can be edited.');await t.editMessage(entity,{message:a.id,text:a.text,formattingEntities:[],linkPreview:false});return}
  if(a.scope==='me'&&!peer.isUser)throw Error('Delete for me is only supported in private chats.')
  await t.deleteMessages(entity,[a.id],{revoke:a.scope==='everyone'});return
 }
 if(a.action==='forward'){
  const dest=dialogs.find(d=>String(d.id)===a.destination)
  if(!dest)throw Error('Destination not in recent dialogs.')
  // Telegram enforces protected-content restrictions. No forwarding-by-copy fallback.
  await t.forwardMessages(dest.inputEntity,{messages:a.id,fromPeer:entity});return
 }
 if(a.action==='react'){await t.sendReaction(entity,a.id,a.emoji?[new Api.ReactionEmoji({emoticon:a.emoji})]:[],false,false);return}
 if(a.action==='pin'){await t.pinMessage(entity,a.id,{notify:false,pmOneSide:!!peer.isUser});return}
 if(a.action==='unpin'){await t.unpinMessage(entity,a.id,{notify:false,pmOneSide:!!peer.isUser});return}
 throw Error('Unsupported action.')
}
