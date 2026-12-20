import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createWalletClient,http,parseEventLogs,parseEther} from 'viem'
import {foundry} from 'viem/chains'
import {chainId,startChain} from './chain.mjs'
import {confirmedAddress} from './receipt.mjs'
import {params} from './protocol.mjs'
const c=await startChain()
try{
  const abi=JSON.parse(execFileSync(process.env.VYPER||'.venv/bin/vyper',['-f','abi','contracts/FundAFix.vy']))
  const factory=await c.deploy('')
  const wallet=createWalletClient({chain:{...foundry,id:chainId},transport:http(c.client.transport.url)})
  const url='https://github.com/vyperlang/vyper/issues/1'
  const metadata=JSON.stringify({url,title:'多人出资',description:'社区悬赏',criteria:['签名确认']})
  const create=async()=>{
    const hash=await wallet.writeContract({address:factory,account:c.accounts[0],abi,functionName:'create',args:[url,metadata]})
    const receipt=await c.client.waitForTransactionReceipt({hash})
    assert.equal(receipt.status,'success')
    const [{args}]=parseEventLogs({logs:receipt.logs,abi,eventName:'Created'})
    assert.equal(args.metadata,metadata)
    const expected={action:'create',to:factory,from:c.accounts[0],args:[url,metadata]}
    const wrapped={...receipt,to:c.accounts[1],from:c.accounts[2]}
    assert.equal(confirmedAddress(abi,wrapped,hash,expected),args.bounty)
    for(const change of [{from:c.accounts[1]},{to:c.accounts[1]},{args:[url,metadata+' ']}]){
      assert.equal(confirmedAddress(abi,wrapped,hash,{...expected,...change}),undefined)
    }
    for(const change of [{status:'reverted'},{transactionHash:'0x00'},{logs:[]},{logs:[...receipt.logs,...receipt.logs]}]){
      assert.equal(confirmedAddress(abi,{...wrapped,...change},hash,expected),undefined)
    }
    assert.equal(await c.read(factory,'created_at',args.bounty),receipt.blockNumber)
    assert.equal((await c.read(args.bounty,'factory')).toLowerCase(),factory.toLowerCase())
    assert.equal(await c.read(args.bounty,'issue'),url)
    const block=await c.client.getBlock({blockNumber:receipt.blockNumber})
    assert.equal(await c.read(args.bounty,'deadline'),block.timestamp+300n)
    assert.equal(await c.read(args.bounty,'vote_end'),block.timestamp+480n)
    return args.bounty
  }
  const a=await create(),b=await create()
  assert.notEqual(a,b)
  assert.equal(await c.read(factory,'count'),2n)
  assert.equal(await c.read(factory,'projects',2n),b)
  for(const [address,functionName,args] of [[a,'initialize',[url]],[factory,'initialize',[url]],[a,'create',[url,metadata]]]){
    await assert.rejects(c.client.simulateContract({address,account:c.accounts[0],abi,functionName,args}),/factory only/)
  }
  await assert.rejects(c.send(factory,0,'fund','0.1'),/funding closed/)
  const accounts=await wallet.getAddresses()
  c.accounts.push(accounts[4])
  for(const [i,value] of ['0.004','0.0035','0.0025'].entries())await c.send(a,i,'fund',value)
  const verifySend=async(to,i,action,arg)=>{
    const receipt=await c.send(to,i,action,arg)
    const expected={to,from:accounts[i],action,...params(action,arg)}
    const verify=change=>confirmedAddress(abi,receipt,receipt.transactionHash,{...expected,...change})
    assert.equal(verify({}),to)
    assert.equal(verify({from:accounts[7]}),undefined)
    if(action==='fund')assert.equal(verify({value:1n}),undefined)
    if(expected.args.length)assert.equal(verify({args:[99n,...expected.args.slice(1)]}),undefined)
    if(arg?.sha)assert.equal(verify({args:[...expected.args.slice(0,-1),'0x'+'f'.repeat(40)]}),undefined)
  }
  await verifySend(b,1,'fund','0.001')
  const pr={url:'https://github.com/vyperlang/vyper/pull/7',sha:'7'.repeat(40)}
  await verifySend(b,3,'submit',pr)
  await verifySend(b,3,'updateCommit',{...pr,sha:'8'.repeat(40)})
  await verifySend(b,3,'updatePR',{...pr,previous:'7',url:'https://github.com/vyperlang/vyper/pull/8'})
  await verifySend(b,3,'withdrawPR',{previous:'8'})
  for(const i of [3,4])await c.send(a,i,'submit',{url:'https://github.com/vyperlang/vyper/pull/'+i,sha:String(i).repeat(40)})
  await c.advance(a)
  await assert.rejects(c.send(a,3,'withdrawPR',{previous:'3'}),/submission closed/)
  for(const [i,choice] of ['3','4','3'].entries())await verifySend(a,i,'vote',choice)
  assert.equal(await c.read(a,'winner'),3n)
  await verifySend(a,3,'withdraw')
  assert.equal(await c.read(a,'paid'),parseEther('0.01'))
  assert.equal(await c.client.getBalance({address:a}),0n)
  assert.equal(await c.client.getBalance({address:b}),parseEther('0.001'))
  await c.advance(b)
  if((await c.state(b)).phase==='vote')await c.advance(b)
  await verifySend(b,1,'refund')
  assert.equal(await c.client.getBalance({address:b}),0n)
  console.log('Factory: independent bounties, 300/180 seconds, 3 funders, 2 PRs, 65% winner, payout and refund passed')
}finally{c.close()}
