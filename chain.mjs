import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createPublicClient, createWalletClient, http, parseEther, formatEther, parseEventLogs, encodeFunctionData, encodeDeployData, toHex } from 'viem'
import { foundry } from 'viem/chains'

export const chainId = 414173

export async function startChain() {
  const compiler = process.env.VYPER || (existsSync('.venv/bin/vyper') ? '.venv/bin/vyper' : 'vyper')
  const [json, bytecode] = execFileSync(compiler, ['-f', 'abi,bytecode', 'contracts/FundAFix.vy'], {encoding:'utf8'}).trim().split('\n')
  const abi = JSON.parse(json)
  const node = spawn('anvil', ['--host','127.0.0.1','--port','0','--chain-id',String(chainId)])
  const close = () => node.kill()
  process.once('exit',close)
  const url = await new Promise((resolve, reject) => {
    node.on('error',reject)
    node.once('exit',() => reject(Error('Anvil exited')))
    node.stderr.pipe(process.stderr)
    node.stdout.on('data',chunk => {
      const match = chunk.toString().match(/Listening on (127\.0\.0\.1:\d+)/)
      if (match) resolve('http://' + match[1])
    })
  })
  const config = {chain:{...foundry,id:chainId}, transport:http(url,{retryCount:0}), cacheTime:0}
  const client = createPublicClient(config)
  const wallet = createWalletClient(config)
  const accounts = (await wallet.getAddresses()).slice(0,3)
  const receipt = async hash => {
    const result = await client.waitForTransactionReceipt({hash,pollingInterval:60})
    if(result.status !== 'success') throw Error('交易执行失败')
    return result
  }
  async function deploy(issue,days=7) {
    const deadline = (await client.getBlock()).timestamp + BigInt(days * 86400)
    const hash = await wallet.deployContract({abi,bytecode,account:accounts[2],args:[issue,accounts[2],deadline]})
    return (await receipt(hash)).contractAddress
  }
  async function send(address,index,fn,arg) {
    const request = {address,abi,account:accounts[index],functionName:fn,
      args:fn==='submit'?[arg]:[], value:fn==='fund'?parseEther(arg):0n}
    const {request:tx} = await client.simulateContract(request)
    return receipt(await wallet.writeContract(tx))
  }
  const read = (address,functionName,...args) => client.readContract({address,abi,functionName,args})
  async function advance(address) {
    const end = await read(address,'deadline')
    if((await client.getBlock()).timestamp >= end) throw Error('已经截止')
    await client.request({method:'evm_setNextBlockTimestamp',params:[Number(end)]})
    await client.request({method:'evm_mine',params:[]})
  }
  async function buildTransaction(from,address,action,arg) {
    if(action==='create'){
      const deadline=(await client.getBlock()).timestamp + 604800n
      return {from,data:encodeDeployData({abi,bytecode,args:[arg.url,arg.recipient,deadline]}),value:'0x0'}
    }
    const args=action==='submit'?[arg]:[]
    const value=action==='fund'?parseEther(arg):0n
    await client.simulateContract({account:from,address,abi,functionName:action,args,value})
    return {from,to:address,data:encodeFunctionData({abi,functionName:action,args}),value:toHex(value)}
  }
  async function confirm(hash,expected) {
    const result=await client.waitForTransactionReceipt({hash,pollingInterval:200,timeout:15000})
    const tx=await client.getTransaction({hash})
    if(result.status!=='success' || tx.from.toLowerCase()!==expected.from.toLowerCase()
        || tx.to?.toLowerCase()!==expected.to?.toLowerCase() || tx.input!==expected.data
        || tx.value!==BigInt(expected.value)) throw Error('链上交易与请求不符，请检查交易记录')
    return result.contractAddress
  }
  async function faucet(to){
    const hash=await wallet.sendTransaction({account:accounts[0],to,value:parseEther('1')})
    await receipt(hash)
  }
  async function state(address,viewer) {
    const fields = ['issue','maintainer','deadline','pull_request','raised','paid','claimable','returned']
    const [values,pledges,logs,block,balance,own] = await Promise.all([
      Promise.all(fields.map(f=>read(address,f))),
      Promise.all(accounts.map(a=>read(address,'pledge',a))),
      client.getLogs({address,fromBlock:0n,toBlock:'latest'}),client.getBlock(),
      viewer && client.getBalance({address:viewer}),viewer && read(address,'pledge',viewer)
    ])
    const result = Object.fromEntries(fields.map((f,i)=>[f,i>=4?formatEther(values[i]):values[i]]))
    result.deadline = Number(result.deadline)
    result.pending = formatEther(values[4]-values[5]-values[6]-values[7])
    result.pledges = pledges.map(v=>formatEther(v))
    result.now = Number(block.timestamp)
    const participants=accounts.map(a=>a.toLowerCase())
    function index(a){
      const key=a.toLowerCase()
      if(!participants.includes(key))participants.push(key)
      return participants.indexOf(key)
    }
    result.developer=index(result.maintainer)
    if(viewer){
      result.viewer=index(viewer)
      result.balance=formatEther(balance)
      result.pledges[result.viewer]=formatEther(own)
    }
    result.events = parseEventLogs({abi,logs}).map(e=>({
      name:e.eventName,hash:e.transactionHash,block:Number(e.blockNumber),
      actor:index(e.args.sponsor || result.maintainer),
      amount:formatEther(e.args.amount||0n)
    })).reverse()
    return {address,accounts:participants,...result}
  }
  return {client,accounts,deploy,send,read,advance,state,close,buildTransaction,confirm,faucet}
}
