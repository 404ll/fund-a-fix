import {createEVM} from '@ethereumjs/evm'
import {createBlock} from '@ethereumjs/block'
import {createAccount,createAddressFromString,hexToBytes,bytesToHex} from '@ethereumjs/util'
import {encodeFunctionData,encodeDeployData,decodeFunctionResult} from 'viem'
import {params,validate,demoPR,sample,projectData,snapshot,check} from './protocol.mjs'

const {abi,bytecode}=COMPILED_CONTRACT
const accounts=[1,2,3,4].map(n=>'0x'+String(n).repeat(40))
const projects=new Map()
let initial, deployments=0n
async function create(project){
  const evm=await createEVM()
  for(const a of accounts)await evm.stateManager.putAccount(createAddressFromString(a),createAccount({balance:10n**24n,nonce:deployments}))
  let now=BigInt(Math.floor(Date.now()/1000)),height=0n
  const logs=[]
  async function execute(actor,data,to,value=0n,read=false){
    if(!read)height++
    const block=createBlock({header:{number:height,timestamp:now}})
    const result=await evm.runCall({block,caller:createAddressFromString(accounts[actor]),to,data:hexToBytes(data),value,isStatic:read})
    if(result.execResult.exceptionError)throw Error('合约拒绝了这次操作，请检查所处阶段、PR 编号及当前身份。')
    for(const [source,topics,bytes] of result.execResult.logs||[]){
      logs.push({address:bytesToHex(source),topics:topics.map(t=>bytesToHex(t)),data:bytesToHex(bytes),blockNumber:height})
    }
    return result
  }
  const {createdAddress:to}=await execute(2,encodeDeployData({abi,bytecode,args:[project.url]}))
  const address=to.toString()
  // Each tab has its own EVM. Serialize calls because the EVM shares a journal.
  let reads=Promise.resolve()
  function read(functionName,...args){
    reads=reads.then(async()=>{
      const result=await execute(0,encodeFunctionData({abi,functionName,args}),to,0n,true)
      return decodeFunctionResult({abi,functionName,data:bytesToHex(result.execResult.returnValue)})
    })
    return reads
  }
  async function send(actor,action,arg){
    validate(project,action,arg)
    const {args,value}=params(action,arg)
    await execute(actor,encodeFunctionData({abi,functionName:action,args}),to,value)
  }
  if(project.sample){
    await send(1,'fund','0.1')
    await send(2,'submit',demoPR(139,'a'))
    await send(3,'submit',demoPR(142,'b'))
  }
  // The same deployer on independent VMs needs distinct nonces for distinct projects.
  deployments++
  const key=address
  const state=()=>snapshot({address,abi,accounts,logs,now,read})
  async function advance(){
    const end=await read('deadline')
    now=now<end?end:await read('vote_end')
  }
  projects.set(key,{project,state,send,advance})
  return key
}
window.browserChain=async({action,arg,actor,address:key})=>{
  if(!initial)initial=await create(sample)
  if(!key)key=initial
  if(action==='reset'){
    projects.delete(initial)
    initial=key=await create(sample)
  }else if(action==='create')key=await create(projectData(arg))
  const item=projects.get(key)
  check(item,'找不到悬赏')
  if(action==='advance')await item.advance()
  else if(!['state','create','reset'].includes(action))await item.send(actor,action,arg)
  const list=[...projects].map(([id,{project}])=>({id,title:project.title}))
  return {...await item.state(),project:item.project,list,key,localVM:true}
}
