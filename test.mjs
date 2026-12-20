import {strict as assert} from 'node:assert'
import {formatEther,parseEther} from 'viem'
import {startChain} from './chain.mjs'
const c=await startChain()
const issue='https://github.com/openleaf/reader/issues/128'
const pr=(n,digit='a',previous)=>({url:'https://github.com/openleaf/reader/pull/'+n,sha:digit.repeat(40),previous})
let a
const tx=(...args)=>c.send(a,...args)
const denied=(reason,...args)=>assert.rejects(tx(...args),new RegExp(reason))
try{
  a=await c.deploy(issue)
  await denied('empty SHA',2,'submit',pr(1,'0'))
  await tx(2,'submit',pr(10))
  await denied('one active PR',2,'submit',pr(11))
  await denied('not active author',1,'updateCommit',pr(10,'b'))
  await denied('not active author',3,'withdrawPR',{previous:'10'})
  await denied('not active author',3,'updatePR',pr(11,'b','10'))
  await denied('unchanged SHA',2,'updateCommit',pr(10))
  await denied('empty SHA',2,'updateCommit',pr(10,'0'))
  await tx(2,'updateCommit',pr(10,'b'))
  assert.equal((await c.state(a)).prs[0].sha,'b'.repeat(40))
  await tx(3,'submit',pr(12))
  await denied('invalid or duplicate PR',2,'updatePR',pr(12,'d','10'))
  assert.equal(await c.read(a,'active_pr',c.accounts[2]),10n)
  await tx(2,'updatePR',pr(11,'c','10'))
  assert.equal(await c.read(a,'commit_sha',10n),'0x'+'0'.repeat(40))
  await denied('not active author',2,'withdrawPR',{previous:'10'})
  await tx(3,'withdrawPR',{previous:'12'})
  assert.equal(await c.read(a,'active_pr',c.accounts[3]),0n)
  await tx(3,'submit',pr(10,'d'))
  await tx(0,'fund','1')
  await c.advance(a)
  for(const [name,arg] of [['updatePR',pr(100,'a','11')],['updateCommit',pr(11,'a')],['withdrawPR',{previous:'11'}]]){
    await denied('submission closed',2,name,arg)
  }
  const locked=await c.state(a)
  assert.deepEqual(locked.prs.map(p=>[p.id,p.sha]),[['11','c'.repeat(40)],['10','d'.repeat(40)]])
  assert.deepEqual(locked.events.find(e=>e.name==='Replaced').previous,'10')
  await denied('unknown PR',0,'vote','12')
  await tx(0,'vote','11')
  await denied('winner only',3,'withdraw')
  await tx(2,'withdraw')
  assert.equal(await c.read(a,'commit_sha',11n),'0x'+'c'.repeat(40))
  console.log('Passed: single active PR, replacement rollback, owner checks, withdrawal, resubmission, locked SHA and winner.')
  a=await c.deploy(issue)
  const d=await c.state(a)
  assert.equal(d.deadline-d.now,14*86400)
  assert.equal(d.voteEnd-d.deadline,3*86400)
  await denied('empty pledge',0,'fund','0')
  await tx(0,'fund','0.15')
  await tx(2,'submit',pr(133))
  await denied('sponsor cannot submit',0,'submit',pr(100))
  await denied('developer cannot fund',2,'fund','0.1')
  await denied('invalid or duplicate PR',3,'submit',pr(133))
  await tx(3,'submit',pr(135))
  await tx(1,'fund','0.1')
  await tx(0,'fund','0.05')
  await denied('outside voting',0,'vote','133')
  await c.advance(a)
  assert.equal((await c.state(a)).now,d.deadline)
  await denied('funding closed',0,'fund','1')
  await denied('submission closed',3,'submit',pr(200))
  await denied('not a sponsor',3,'vote','133')
  await denied('unknown PR',0,'vote','137')
  await tx(1,'vote','135')
  await denied('already voted',1,'vote','133')
  await denied('refund unavailable',1,'refund')
  await tx(0,'vote','133')
  const result=await c.state(a)
  assert.equal(result.winner,'133')
  assert.equal(result.claimable,'0.3')
  assert.deepEqual(result.prs.map(p=>p.weight),['0.2','0.1'])
  await denied('winner only',3,'withdraw')
  await tx(2,'withdraw')
  await denied('already withdrawn',2,'withdraw')
  await denied('refund unavailable',1,'refund')
  assert.equal(await c.client.getBalance({address:a}),0n)
  for(const choice of ['2','0',null]){
    a=await c.deploy(issue)
    await tx(2,'submit',pr(1))
    await tx(3,'submit',pr(2))
    for(const i of [0,1]) await tx(i,'fund','0.15')
    await c.advance(a)
    await tx(0,'vote','1')
    if(choice)await tx(1,'vote',choice)
    const tied=await c.state(a)
    assert.equal(tied.prs[0].percent,50)
    assert.equal(tied.winner,'0')
    await denied('winner only',2,'withdraw')
    await c.advance(a)
    assert.equal((await c.state(a)).now,tied.voteEnd)
    await denied('outside voting',1,'vote','1')
    for(const i of [0,1])await tx(i,'refund')
    await denied('no refund',0,'refund')
    assert.equal((await c.state(a)).returned,'0.3')
    assert.equal(await c.client.getBalance({address:a}),0n)
  }
  a=await c.deploy(issue)
  await tx(0,'fund','0.001')
  await c.advance(a)
  await tx(0,'vote','0')
  await c.advance(a)
  await tx(0,'refund')
  assert.equal(await c.client.getBalance({address:a}),0n)
  console.log('Passed: deadlines, multiple PRs, late funding, unique weighted votes, winner payout, ties, rejection, abstention, zero candidates and refunds.')

  // Isolated Anvil accounts 0–2 sponsor, 3–4 submit competing PRs.
  const accounts=await c.client.request({method:'eth_accounts'})
  c.accounts.push(accounts[4])
  const half=parseEther('0.5')
  // Each row is [description, wei per sponsor, PR per sponsor (0 rejects, null abstains), winner].
  const cases=[
    ['one wei below half',[half-1n,half,1n],[1,2,null],0],
    ['exactly half with abstention',[half,half],[1,null],0],
    ['one wei above half',[half+1n,half-1n],[1,null],1],
    ['one wei breaks tie',[half,half-1n,1n],[1,2,1],1],
    ['odd total, minority',[1n,2n],[1,null],0],
    ['odd total, majority',[1n,2n],[1,2],2],
    ['single wei pot',[1n],[1],1],
    ['near unanimity',[1n,half],[1,2],2],
    ['plurality with abstention',[45n,35n,20n],[1,2,null],0],
    ['majority rejects',[51n,49n],[0,1],0],
    ['no participation',[1n,1n],[null,null],0],
    ['no funding',[],[],0],
    ['two votes beat largest sponsor',[40n,35n,25n],[1,2,2],2]
  ]
  for(const [label,amounts,choices,winner] of cases){
    a=await c.deploy(issue)
    await tx(3,'submit',pr(1))
    await tx(4,'submit',pr(2))
    const total=amounts.reduce((sum,v)=>sum+v,0n)
    for(const [i,value] of amounts.entries())await tx(i,'fund',formatEther(value))
    await c.advance(a)
    const tally=[0n,0n,0n]
    for(const [i,id] of choices.entries()){
      if(id===null)continue
      await tx(i,'vote',String(id))
      tally[id]+=amounts[i]
      assert.equal(await c.read(a,'votes',BigInt(id)),tally[id],label)
      assert.equal(await c.read(a,'winner'),id && 2n*tally[id]>total?BigInt(id):0n,label)
    }
    const state=await c.state(a)
    assert.equal(state.winner,String(winner),label)
    assert.equal(parseEther(state.raised),total,label)
    assert.equal(parseEther(state.claimable),winner?total:0n,label)
    if(winner){
      await denied('already won',0,'vote','2')
      await tx(winner+2,'withdraw')
      assert.equal(await c.read(a,'paid'),total,label)
    }else{
      await c.advance(a)
      for(const i of amounts.keys())await tx(i,'refund')
      assert.equal(await c.read(a,'returned'),total,label)
    }
    assert.equal(await c.client.getBalance({address:a}),0n,label)
    console.log('Passed:',label,'winner',winner,'PR weights',state.prs.map(p=>p.weight))
  }
}finally{c.close()}
