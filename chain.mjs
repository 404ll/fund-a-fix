import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createPublicClient, createWalletClient, http, parseEther, formatEther, encodeFunctionData, encodeDeployData, toHex } from 'viem'
import {params,snapshot} from './protocol.mjs'
import { foundry } from 'viem/chains'

export const chainId = 414176

export async function startChain(roles) {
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
  const builtin = (await wallet.getAddresses()).slice(0,4)
  const accounts = roles || builtin
  const receipt = async hash => {
    const result = await client.waitForTransactionReceipt({hash,pollingInterval:60})
    if(result.status !== 'success') throw Error('交易执行失败')
    return result
  }
  async function deploy(issue) {
    const hash=await wallet.deployContract({abi,bytecode,account:builtin[2],args:[issue]})
    return (await receipt(hash)).contractAddress
  }
  async function send(address,index,fn,arg) {
    if(roles)throw Error('请使用钱包扩展签名')
    const request={address,abi,account:accounts[index],functionName:fn,...params(fn,arg)}
    const {request:tx} = await client.simulateContract(request)
    return receipt(await wallet.writeContract(tx))
  }
  const read = (address,functionName,...args) => client.readContract({address,abi,functionName,args})
  async function advance(address) {
    const now=(await client.getBlock()).timestamp
    const deadline=await read(address,'deadline')
    const end=now<deadline?deadline:await read(address,'vote_end')
    if(now>=end || await read(address,'winner'))throw Error('已结束')
    await client.request({method:'evm_setNextBlockTimestamp',params:[Number(end)]})
    await client.request({method:'evm_mine',params:[]})
  }
  async function buildTransaction(from,address,action,arg) {
    if(action==='create'){
      return {from,data:encodeDeployData({abi,bytecode,args:[arg.url]}),value:'0x0'}
    }
    const {args,value}=params(action,arg)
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
    const hash=await wallet.sendTransaction({account:builtin[0],to,value:parseEther('1')})
    await receipt(hash)
  }
  async function state(address,viewer) {
    const block=await client.getBlock()
    const logs=await client.getLogs({address,fromBlock:0n,toBlock:block.number})
    const result=await snapshot({address,abi,accounts,logs,now:block.timestamp,viewer,
      balance:viewer && await client.getBalance({address:viewer,blockNumber:block.number}),
      read:(functionName,...args)=>client.readContract({address,abi,functionName,args,blockNumber:block.number})})
    if(roles)result.roleBalances=await Promise.all(accounts.map(async address=>
      formatEther(await client.getBalance({address,blockNumber:block.number}))))
    return result
  }
  return {client,accounts,deploy,send,read,advance,state,close,buildTransaction,confirm,faucet}
}
