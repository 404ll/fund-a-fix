import {parseEther,formatEther,parseEventLogs} from 'viem'

export const sample={
  title:'支持将收藏批量导出为 Markdown',
  url:'https://github.com/openleaf/reader/issues/128',
  description:'目前只能逐篇复制收藏内容。希望能一次导出选中的文章，保留原文链接和标签，方便迁移到 Obsidian 或本地知识库。',
  criteria:['支持多选文章，一键导出 ZIP 压缩包','每篇文章独立保存为 .md 文件，保留标题、来源和标签','批量导出 100 篇文章时，界面可正常操作'],
  sample:true
}
export const check=(ok,message)=>{if(!ok)throw Error(message)}
export function projectData({url,title,description,criteria}){
  check(typeof url==='string' && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/[1-9]\d*$/.test(url) && url.length<=240,'请填写有效的 GitHub Issue 链接')
  check(title?.trim() && title.length<=70 && description?.trim() && description.length<=600,'请填写标题和说明')
  check(Array.isArray(criteria) && criteria.length>0 && criteria.length<=8 && criteria.every(v=>v.trim() && v.length<=180),'请填写 1–8 条验收标准，每条最多 180 字')
  return {url,title,description,criteria}
}
export const demoPR=(n,digit)=>({url:'https://github.com/openleaf/reader/pull/'+n,sha:digit.repeat(40)})
export function validate(project,action,arg){
  check(['fund','submit','updateCommit','updatePR','withdrawPR','vote','withdraw','refund'].includes(action),'操作无效')
  if(action==='fund')check(typeof arg==='string' && /^\d{1,2}(\.\d{1,6})?$/.test(arg) && Number(arg)>0 && Number(arg)<=10,'请输入大于 0 且不超过 10 的金额，最多 6 位小数')
  if(['submit','updatePR','updateCommit'].includes(action)){
    const prefix=project.url.split('/issues/')[0]+'/pull/'
    check(typeof arg?.url==='string' && arg.url.startsWith(prefix) && /^[1-9]\d{0,15}$/.test(arg.url.slice(prefix.length)),'请填写该仓库的 PR 链接')
    check(typeof arg.sha==='string' && /^[a-f0-9]{40}$/.test(arg.sha) && !/^0+$/.test(arg.sha),'需要 40 位非零 Commit SHA')
  }
  if(action==='updatePR'||action==='withdrawPR')check(/^[1-9]\d{0,15}$/.test(arg?.previous),'缺少原 PR 编号')
  if(action==='vote')check(typeof arg==='string' && /^(0|[1-9]\d{0,15})$/.test(arg),'投票选项无效')
}
export function params(fn,arg){
  let args=[]
  if(['submit','updatePR','updateCommit'].includes(fn)){
    args=[BigInt(arg.url.split('/').pop()),'0x'+arg.sha]
    if(fn==='updatePR')args.unshift(BigInt(arg.previous))
  }else if(fn==='withdrawPR')args=[BigInt(arg.previous)]
  else if(fn==='vote')args=[BigInt(arg)]
  return {args,value:fn==='fund'?parseEther(arg):0n}
}
export async function snapshot({address,abi,accounts,logs,now,read,viewer,balance}){
  const [issue,deadline,end,raised,paid,returned,winner]=await Promise.all(
    ['issue','deadline','vote_end','raised','paid','returned','winner'].map(f=>read(f)))
  const people=accounts.map(a=>a.toLowerCase())
  const index=a=>{
    const key=a.toLowerCase()
    if(!people.includes(key))people.push(key)
    return people.indexOf(key)
  }
  const me=viewer?index(viewer):undefined
  const events=parseEventLogs({abi,logs}).map(e=>({
    name:e.eventName,hash:e.transactionHash,block:Number(e.blockNumber),actor:index(e.args.actor),
    amount:formatEther(e.args.amount||0n),pr:e.args.pr?.toString(),
    previous:e.args.previous?.toString(),sha:e.args.sha?.slice(2)
  }))
  const votes={},prs=[],pledges=[]
  for(const event of events){
    if(event.name==='Voted')votes[event.actor]=event.pr
  }
  // Current contract state is authoritative. Withdrawn and replaced PRs stay in the history only.
  for(const [actor,a] of people.entries()){
    pledges.push(formatEther(await read('pledge',a)))
    const id=await read('active_pr',a)
    if(id)prs.push({id:String(id),actor,sha:(await read('commit_sha',id)).slice(2)})
  }
  const score=async id=>{
    const weight=await read('votes',BigInt(id))
    return {weight:formatEther(weight),percent:raised?Number((weight*10000n+raised/2n)/raised)/100:0}
  }
  for(const pr of prs)Object.assign(pr,await score(pr.id))
  const phase=winner?'won':now<deadline?'open':now<end?'vote':'refund'
  return {address,issue,now:Number(now),deadline:Number(deadline),voteEnd:Number(end),phase,
    winner:String(winner),paid:formatEther(paid),raised:formatEther(raised),returned:formatEther(returned),
    pending:formatEther(raised-paid-returned),claimable:formatEther(winner?raised-paid:0n),
    accounts:people,viewer:me,balance:viewer?formatEther(balance):undefined,events:events.reverse(),
    pledges,prs,votes,rejected:await score('0')}
}
