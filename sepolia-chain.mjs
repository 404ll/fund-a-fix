import {createPublicClient,encodeFunctionData,fallback,formatEther,getAddress,http,isAddress,keccak256,parseEventLogs,toHex} from 'viem'
import {sepolia} from 'viem/chains'
import {check,projectData,params,snapshot,validate} from './protocol.mjs'
import {confirmedAddress} from './receipt.mjs'

const abi=CONTRACT_ABI
const factory='0x861020181121cAf80052fab31bd7CaB490fbeA6f'
const expectedCode='0xe58850510928b550246c2bc29f6c07c8c0e976a793888dbaa5d2e6290b7eed90'
const rpcUrls=['https://ethereum-sepolia-rpc.publicnode.com','https://sepolia.drpc.org']
const client=createPublicClient({chain:sepolia,cacheTime:0,pollingInterval:2500,
  transport:fallback(rpcUrls.map(url=>http(url,{batch:{batchSize:20,wait:8},retryCount:0,timeout:8000})),{retryCount:1})})
const network={id:toHex(sepolia.id),rpcUrls,factory}
const read=(address,functionName,args=[],blockNumber)=>client.readContract({address,abi,functionName,args,blockNumber})
let connected=false
async function verify(){
  if(connected)return
  const [id,code,genesis]=await Promise.all([client.getChainId(),client.getCode({address:factory}),client.getBlock({blockNumber:0n})])
  check(id===sepolia.id && code && keccak256(code)===expectedCode,'Sepolia 合约校验失败，请刷新。')
  network.genesis=genesis.hash
  connected=true
}
const projects=new Map()
async function project(id){
  check(isAddress(id),'无效的悬赏地址')
  const address=getAddress(id)
  if(projects.has(address))return projects.get(address)
  const start=await read(factory,'created_at',[address])
  check(start>0n,'此地址未登记在 Fund a Fix')
  const logs=await client.getLogs({address:factory,fromBlock:start,toBlock:start})
  const record=parseEventLogs({abi,logs,eventName:'Created'}).find(e=>e.args.bounty===address)
  check(record,'未读取到悬赏记录')
  const info=projectData(JSON.parse(record.args.metadata))
  check(info.url===await read(address,'issue'),'Issue 与合约不一致')
  const item={...info,start,id:address,creator:record.args.creator}
  projects.set(address,item)
  return item
}
let listing=[],lastCount=-1n
async function list(block){
  const count=await read(factory,'count',[],block)
  if(count===lastCount)return listing
  const size=Number(count>24n?24n:count)
  const items=await Promise.allSettled(Array.from({length:size},async(_,i)=>{
    const address=await read(factory,'projects',[count-BigInt(i)],block)
    return project(address)
  }))
  listing=items.filter(x=>x.status==='fulfilled').map(x=>x.value)
  if(listing.length===size)lastCount=count
  return listing
}
const history=new Map()
async function events(address,start,tip){
  let cached=history.get(address)
  if(!cached || cached.next>tip+1n)cached={next:start,logs:[]}
  // Re-read recent blocks to tolerate short reorganizations.
  const from=cached.next>start+5n?cached.next-5n:start
  const logs=cached.logs.filter(l=>l.blockNumber<from)
  for(let n=from;n<=tip;n+=4096n)
    logs.push(...await client.getLogs({address,fromBlock:n,toBlock:n+4095n>tip?tip:n+4095n}))
  history.set(address,{next:tip+1n,logs})
  return logs
}
async function state(id,viewer,minBlock=0n){
  const block=await client.getBlock()
  check(block.number>=minBlock,'正在同步最新区块')
  const [items,balance]=await Promise.all([list(block.number),viewer && client.getBalance({address:viewer,blockNumber:block.number})])
  const base={network,list:items,now:Number(block.timestamp),balance:viewer?formatEther(balance):undefined}
  if(!id)return base
  const item=await project(id)
  const address=item.id
  const logs=await events(address,item.start,block.number)
  return {...base,project:item,...await snapshot({address,abi,accounts:[],viewer,balance,logs,now:block.timestamp,
    read:(fn,...args)=>read(address,fn,args,block.number)})}
}
const intents=new Map()
async function confirm(hash,token,viewer){
  const expected=intents.get(token)
  check(expected && expected.from===viewer,'签名请求已过期，请刷新。')
  const receipt=await client.waitForTransactionReceipt({hash,timeout:150000,confirmations:1})
  if(receipt.status==='reverted' && receipt.transactionHash.toLowerCase()===hash.toLowerCase()){
    intents.delete(token)
    throw Object.assign(Error('交易已回滚，操作未生效。请在 Etherscan 查看原因。'),{reverted:true})
  }
  const address=confirmedAddress(abi,receipt,hash,expected)
  if(!address)throw Object.assign(Error('交易已上链，但未匹配到本次操作。请核对交易，勿重复提交。'),{unmatched:true})
  let result
  try{result=await state(address,viewer,receipt.blockNumber)}
  catch{throw Object.assign(Error('交易已确认，悬赏数据尚未同步。请重新查询，勿重复提交。'),{confirmed:address})}
  intents.delete(token)
  return result
}
window.sepoliaChain=async({action,address,viewer,arg,hash,token})=>{
  await verify()
  if(action==='state')return state(address,viewer)
  check(viewer && isAddress(viewer),'请先连接钱包')
  if(action==='confirm')return confirm(hash,token,viewer)
  let to,options
  if(action==='create'){
    const info=projectData(arg)
    const metadata=JSON.stringify(info)
    check(new TextEncoder().encode(metadata).length<=8192,'请缩短需求说明或验收标准')
    to=factory
    options={args:[info.url,metadata],value:0n}
  }else{
    const item=await project(address)
    validate(item,action,arg)
    to=item.id
    options=params(action,arg)
  }
  const request={address:to,abi,functionName:action,...options}
  await client.simulateContract({...request,account:viewer})
  const tx={from:viewer,to,data:encodeFunctionData(request),value:toHex(options.value)}
  const key=crypto.randomUUID()
  intents.set(key,{...tx,action,args:options.args})
  return {tx,token:key}
}
