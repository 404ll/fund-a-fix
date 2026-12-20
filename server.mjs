import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {demoPR,sample,projectData,check,validate} from './protocol.mjs'
import {randomUUID} from 'node:crypto'
import {isAddress,zeroAddress,toHex} from 'viem'
import {walletRpc} from './rpc.mjs'
import {startChain,chainId} from './chain.mjs'

const book=process.argv.includes('--wallets')?
  JSON.parse(await readFile(join(homedir(),'.config','fund-a-fix','roles.json'),'utf8')):null
const roles=book && [book.lin,book.chen,book.alex,book.Mia,book.payer]
if(book){
  check(roles.every(a=>isAddress(a) && a!==zeroAddress) && new Set(roles.map(a=>a.toLowerCase())).size===5,'请检查本机钱包地址簿')
}
const chain = await startChain(roles)
if(book)for(const address of roles)await chain.faucet(address)
const projects = new Map()
const pending = new Map()
const network={id:toHex(chainId),genesis:(await chain.client.getBlock({blockNumber:0n})).hash}
const port = Number(process.env.PORT || 4176)
const host = '127.0.0.1:' + port
async function create(data) {
  const address = await chain.deploy(data.url)
  if(data.sample && !roles){
    await chain.send(address,1,'fund','0.1')
    await chain.send(address,2,'submit',demoPR(139,'a'))
    await chain.send(address,3,'submit',demoPR(142,'b'))
  }
  projects.set(address,data)
  return address
}
let initial = await create(sample)
const routes = {'/':'text/html','/app.js':'text/javascript','/style.css':'text/css','/hero.svg':'image/svg+xml','/logo.svg':'image/svg+xml'}
if(book)Object.assign(routes,{'/sepolia.html':'text/html','/sepolia.js':'text/javascript'})
async function api(body) {
  const {action,actor,arg,viewer}=body
  if(viewer!==undefined)check(isAddress(viewer) && viewer!==zeroAddress,'钱包地址无效')
  if(action==='recipients' && book)return {payer:book.payer,roles:roles.slice(0,4)}
  if(roles && !['state','advance','reset'].includes(action)){
    const index=roles.findIndex(a=>a.toLowerCase()===viewer?.toLowerCase())
    check(index!==-1,'请在扩展中连接对应的角色钱包')
    if(!['create','faucet','confirm'].includes(action))
      check((index<3)===['fund','vote','refund'].includes(action),'请切换至对应角色的钱包')
  }
  async function prepare(){
    const tx=await chain.buildTransaction(viewer,address,action,arg)
    for(const [key,v] of pending)if(v.expires<Date.now())pending.delete(key)
    const token=randomUUID()
    pending.set(token,{tx,project:action==='create'?projectData(arg):null,expires:Date.now()+600000})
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
    const fresh=projectData(arg)
    if(viewer)return prepare()
    address=await create(fresh)
  } else if(action==='reset'){
    initial=await create(sample)
    address=initial
    for(const [id,p] of projects) if(p.sample && id!==initial) projects.delete(id)
  } else if(action==='advance') {
    await chain.advance(address)
  } else if(action!=='state') {
    check(viewer || [0,1,2,3].includes(actor),'身份无效')
    validate(project,action,arg)
    if(viewer)return prepare()
    await chain.send(address,actor,action,arg)
  }
  return {network,project:projects.get(address),list:[...projects].map(([id,p])=>({id,title:p.title})),...await chain.state(address,viewer)}
}
let queue=Promise.resolve()
createServer(async (req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' https://api.github.com; object-src 'none'; frame-ancestors 'none'; base-uri 'none'")
  try {
    check(req.headers.host===host,'仅限本机访问')
    if(req.url==='/rpc')return await walletRpc(req,res,chain.client,host)
    if(req.method==='GET' && Object.hasOwn(routes,req.url)){
      res.setHeader('Content-Type',routes[req.url]+'; charset=utf-8')
      return res.end(await readFile('web'+(req.url==='/'?'/index.html':req.url)))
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
