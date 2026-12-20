// Read-only, localhost-only block explorer for a running Fund a Fix instance.
import { createServer } from 'node:http'
import { createPublicClient, http, formatEther } from 'viem'
const origin='http://127.0.0.1:4176'
const host='127.0.0.1:4177'
const client=createPublicClient({transport:http(origin+'/rpc',{retryCount:0}),cacheTime:0})
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const short=s=>s.slice(0,10)+'…'+s.slice(-6)
const link=(type,id,label=id)=>`<a href="/${type}/${encodeURIComponent(id)}">${esc(label)}</a>`
const field=(title,value)=>`<div><span>${title}</span><b>${value}</b></div>`
const names={Funded:'出资',Voted:'投票',Submitted:'提交 PR',Replaced:'替换 PR',CommitUpdated:'更新版本',Retracted:'撤回 PR',Withdrawn:'提现',Refunded:'退款'}
async function state(address){
  const r=await fetch(origin+'/api',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({action:'state',address})})
  if(!r.ok)throw Error('unknown contract')
  return r.json()
}
function page(body){
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fund a Fix · 本地区块浏览器</title>
  <style>*{box-sizing:border-box}body{background:#f7f8fb;color:#242134;font:15px/1.6 system-ui;margin:0}main{width:min(960px,93%);margin:auto;padding:28px 0 64px}header,form,div{display:flex;align-items:center;justify-content:space-between;gap:12px}header{flex-wrap:wrap}header a{font-weight:800;font-size:21px;color:#242134}small{background:#ddf7ea;padding:4px 12px;border-radius:15px;color:#06654a}h1{font-size:25px;margin:32px 0 14px}h2{font-size:18px;margin:24px 0 12px}section{background:white;border:1px solid #e1e2ec;padding:9px 22px;border-radius:14px}div{padding:13px 0}div+div{border-top:1px solid #eeeef5}a{color:#6340db;text-decoration:none}a:hover{text-decoration:underline}span{color:#686676}b{font:500 14px/1.6 ui-monospace,monospace;text-align:right}b,span,code{overflow-wrap:anywhere;min-width:0}code{font-size:14px}form{margin-top:24px}input,button{padding:12px 16px;border:1px solid #deddea;border-radius:10px;font-size:14px}input{flex:1;min-width:0}button{color:white;background:#6947e9;cursor:pointer}details{padding:15px 0}summary{cursor:pointer}@media(max-width:660px){div{align-items:start;flex-direction:column;gap:4px}b{text-align:left}}</style>
  <main><header><a href="/">Fund a Fix · 区块浏览器</a><small>Anvil 本地链 · 414176</small></header>
  <form action="/"><input name="q" placeholder="输入合约地址、交易哈希或区块号" required><button>查询</button></form>${body}</main></html>`
}
async function browse(key){
  if(await client.getChainId()!==414176)throw Error('unexpected chain')
  if(!key){
    const [d,tip]=await Promise.all([state(),client.getBlockNumber()])
    const blocks=await Promise.all(Array.from({length:Math.min(12,Number(tip)+1)},(_,i)=>client.getBlock({blockNumber:tip-BigInt(i)})))
    return '<h1>悬赏合约</h1><section>'+d.list.map(p=>field(esc(p.title),link('address',p.id))).join('')+'</section><h2>最近区块</h2><section>'+blocks.map(b=>field(link('block',b.number,'#'+b.number),b.transactions.map(t=>link('tx',t,short(t))).join(' · ')||'无交易')).join('')+'</section>'
  }
  if(/^0x[a-f0-9]{40}$/i.test(key)){
    const [balance,code,info]=await Promise.all([client.getBalance({address:key}),client.getCode({address:key}),state(key.toLowerCase()).catch(()=>null)])
    const title=info?info.project.title:code?'合约地址':'账户地址'
    return '<h1>'+esc(title)+'</h1><section>'+field('地址',esc(key))+field('当前余额',formatEther(balance)+' ETH')+
      (info?field('累计出资',info.raised+' ETH')+field('托管余额',info.pending+' ETH')+field('可提现',info.claimable+' ETH')+field('已提现',info.paid+' ETH')+field('已退回',info.returned+' ETH')+field('获胜方案',info.winner==='0'?'尚无':'PR #'+info.winner)+info.prs.map(pr=>field('PR #'+pr.id+' · '+pr.percent+'%',link('address',info.accounts[pr.actor])+'<br>'+(info.phase==='open'?'当前版本 ':'锁定版本 ')+pr.sha)).join(''):'')+
      (code?'<details><summary>已部署字节码 · '+(code.length-2)/2+' 字节</summary><code>'+esc(code)+'</code></details>':'')+'</section>'+
      (info?'<h2>合约事件 · '+info.events.length+'</h2><section>'+info.events.map(e=>field(link('block',e.block,'#'+e.block)+' · '+names[e.name]+(e.previous?' #'+e.previous+' →':'')+(e.pr==='0'?' · 全部拒绝':e.pr?' · PR #'+e.pr:'')+(e.amount==='0'?'':' · '+e.amount+' ETH'),link('tx',e.hash,short(e.hash))+(e.sha?'<br>'+e.sha:''))).join('')+'</section>':'')
  }
  if(/^0x[a-f0-9]{64}$/i.test(key)){
    const [tx,r]=await Promise.all([client.getTransaction({hash:key}),client.getTransactionReceipt({hash:key})])
    const target=tx.to||r.contractAddress
    const info=target?await state(target.toLowerCase()).catch(()=>null):null
    const event=info?.events.find(e=>e.hash===r.transactionHash)
    return '<h1>交易详情</h1><section>'+field('交易哈希',esc(key))+field('执行状态',r.status==='success'?'成功':'失败')+field('区块',link('block',r.blockNumber,'#'+r.blockNumber))+field('发起人',link('address',tx.from))+field(tx.to?'接收方':'创建合约',target?link('address',target):'—')+field('交易附带金额',formatEther(tx.value)+' ETH')+(event?field('合约事件',names[event.name]+(event.amount==='0'?'':' · '+event.amount+' ETH')):'')+(event?.sha?field('Commit SHA',event.sha):'')+field('Gas 用量',r.gasUsed)+field('本地网络费',formatEther(r.gasUsed*r.effectiveGasPrice)+' ETH')+'</section>'
  }
  if(/^\d{1,15}$/.test(key)){
    const b=await client.getBlock({blockNumber:BigInt(key)})
    return '<h1>区块 #'+key+'</h1><section>'+field('区块哈希',b.hash)+field('出块时间',new Date(Number(b.timestamp)*1000).toLocaleString('zh-CN'))+field('交易数',b.transactions.length)+b.transactions.map(tx=>field('交易',link('tx',tx))).join('')+'</section>'
  }
  throw Error('unknown key')
}
createServer(async(req,res)=>{
  if(req.headers.host!==host||req.method!=='GET')return res.writeHead(403).end()
  res.setHeader('Content-Type','text/html; charset=utf-8')
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'")
  res.setHeader('Cache-Control','no-store')
  const url=new URL(req.url,'http://'+host)
  try{res.end(page(await browse(url.searchParams.get('q')?.trim()||url.pathname.split('/').pop())))}
  catch{res.writeHead(404).end(page('<h1>未查到记录</h1>请检查查询内容和本地 4176 服务是否运行。'))}
}).listen(4177,'127.0.0.1',()=>console.log('http://'+host))
