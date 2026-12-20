import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {isAddress,zeroAddress,toHex} from 'viem'
import {walletRpc} from './rpc.mjs'
import {startChain,chainId} from './chain.mjs'

const chain = await startChain()
const projects = new Map()
const pending = new Map()
const network={id:toHex(chainId),genesis:(await chain.client.getBlock({blockNumber:0n})).hash}
const port = Number(process.env.PORT || 4174)
const host = '127.0.0.1:' + port
const sample = {
  title:'支持将收藏批量导出为 Markdown',
  url:'https://github.com/openleaf/reader/issues/128',
  description:'目前只能逐篇复制收藏内容。希望能一次导出选中的文章，保留原文链接和标签，方便迁移到 Obsidian 或本地知识库。',
  criteria:['支持多选文章，一键导出 ZIP 压缩包','每篇文章独立保存为 .md 文件，保留标题、来源和标签','批量导出 100 篇文章时，界面可正常操作'],
  sample:true
}
async function create(data) {
  const address = await chain.deploy(data.url)
  if(data.sample) await chain.send(address,1,'fund','0.3')
  projects.set(address,data)
  return address
}
let initial = await create(sample)
const check=(v,msg)=>{if(!v)throw Error(msg)}
const routes = {'/':'text/html','/app.js':'text/javascript','/style.css':'text/css','/hero.svg':'image/svg+xml','/logo.svg':'image/svg+xml'}
async function api(body) {
  const {action,actor,arg,viewer}=body
  if(viewer!==undefined)check(isAddress(viewer) && viewer!==zeroAddress,'钱包地址无效')
  async function prepare(){
    const tx=await chain.buildTransaction(viewer,address,action,arg)
    for(const [key,v] of pending)if(v.expires<Date.now())pending.delete(key)
    const token=randomUUID()
    pending.set(token,{tx,project:action==='create'?arg:null,expires:Date.now()+600000})
    return {tx,token}
  }
  let address = body.address || initial
  check(projects.has(address),'悬赏已重置，请刷新页面')
  const project=projects.get(address)
  if(action==='confirm'){
    const intent=pending.get(body.token)
    check(intent && intent.tx.from===viewer && /^0x[a-fA-F0-9]{64}$/.test(body.hash),'未找到签名请求')
    const deployed=await chain.confirm(body.hash,intent.tx)
    pending.delete(body.token)
    if(intent.project){
      address=deployed
      projects.set(address,intent.project)
    }
  }else if(action==='faucet'){
    check(viewer,'请先连接钱包')
    await chain.faucet(viewer)
  }else if(action==='create') {
    const {title,url,description,criteria}=arg
    check(typeof url==='string' && !arg.sample,'无效的悬赏信息')
    check(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/[1-9]\d*$/.test(url) && url.length<=240,'请填写有效的 GitHub Issue 链接')
    check(title?.trim() && title.length<=70 && description?.trim() && description.length<=600,'请填写标题和说明')
    check(Array.isArray(criteria) && criteria.length>0 && criteria.length<=8 && criteria.every(v=>v.trim() && v.length<=180),'请填写 1–8 条验收标准，每条最多 180 字')
    if(viewer){
      check(isAddress(arg.recipient) && arg.recipient!==zeroAddress,'请填写有效的开发者钱包地址')
      return prepare()
    }
    address=await create({title,url,description,criteria})
  } else if(action==='reset'){
    initial=await create(sample)
    address=initial
    for(const [id,p] of projects) if(p.sample && id!==initial) projects.delete(id)
  } else if(action==='advance') {
    await chain.advance(address)
  } else if(action!=='state') {
    check((viewer || [0,1,2].includes(actor)) && ['fund','submit','approveWork','withdraw','refund'].includes(action),'操作无效')
    if(action==='fund') check(typeof arg==='string' && /^\d{1,2}(\.\d{1,6})?$/.test(arg) && Number(arg)>0 && Number(arg)<=10,'请输入大于 0 且不超过 10 的金额，最多 6 位小数')
    if(action==='submit') {
      const prefix=project.url.split('/issues/')[0]+'/pull/'
      check(typeof arg==='string' && arg.startsWith(prefix) && /^[1-9]\d*$/.test(arg.slice(prefix.length)) && arg.length<=240,'请填写该仓库的 GitHub PR 链接')
    }
    if(viewer)return prepare()
    await chain.send(address,actor,action,arg)
  }
  return {network,project:projects.get(address),list:[...projects].map(([id,p])=>({id,title:p.title})),...await chain.state(address,viewer)}
}
let queue=Promise.resolve()
createServer(async (req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
  try {
    check(req.headers.host===host,'仅限本机访问')
    if(req.url==='/rpc')return await walletRpc(req,res,chain.client,host)
    if(req.method==='GET' && Object.hasOwn(routes,req.url)){
      res.setHeader('Content-Type',routes[req.url]+'; charset=utf-8')
      return res.end(await readFile('public'+(req.url==='/'?'/index.html':req.url)))
    }
    if(req.method!=='POST' || req.url!=='/api') return res.writeHead(404).end()
    check(req.headers.origin==='http://'+host && req.headers['content-type']==='application/json','请求来源无效')
    let input=''
    for await(const chunk of req.setEncoding('utf8')){input+=chunk;check(input.length<6000,'输入过长')}
    const job=queue.then(()=>api(JSON.parse(input)))
    queue=job.catch(()=>{})
    res.setHeader('Content-Type','application/json')
    res.end(JSON.stringify(await job))
  }catch(e){
    res.writeHead(400,{'Content-Type':'application/json'})
    res.end(JSON.stringify({error:e.message.length<100?e.message:'合约拒绝交易，请刷新后检查身份、余额和截止时间'}))
  }
}).listen(port,'127.0.0.1',()=>console.log('Fund a Fix → http://'+host))
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>process.exit())
