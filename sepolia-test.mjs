// Exercise the public UI with a private RPC and disposable accounts. Never broadcast to Sepolia.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {readFile} from 'node:fs/promises'
import {createWalletClient,http,getAddress,keccak256,toHex} from 'viem'
import {foundry} from 'viem/chains'
import {startChain,chainId} from './chain.mjs'
const c=await startChain()
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const factory=getAddress(await c.deploy(''))
  const codeHash=keccak256(await c.client.getCode({address:factory}))
  const origin='http://127.0.0.1:14182'
  const wallet=createWalletClient({chain:{...foundry,id:chainId},transport:http(c.client.transport.url)})
  const accounts=await wallet.getAddresses()
  let sends=0,omitLogs=true
  const page=await browser.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>console.log('page error',e.message))
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin===origin && url.pathname==='/rpc'){
      const response=await fetch(c.client.transport.url,{method:'POST',body:req.postData(),headers:{'Content-Type':'application/json'}})
      const json=await response.json()
      for(const {result} of [json].flat()){
        if(!result?.transactionHash || !result.logs)continue
        // A wallet wrapper changes the outer recipient. On the first lookup
        // also omit the logs, so only a read-only retry can confirm creation.
        result.to=accounts[8]
        if(omitLogs){result.logs=[];omitLogs=false}
      }
      return route.fulfill({json})
    }
    if(url.origin==='https://api.github.com'){
      const number=Number(url.pathname.split('/').pop())
      return route.fulfill({json:{number,base:{repo:{full_name:'demo/repo'}},head:{sha:String(number).repeat(40)}}})
    }
    if(url.origin!==origin)return route.abort()
    const file=url.pathname.slice(1)||'index.html'
    if(!/^[a-z]+\.(html|js|css|svg)$/.test(file))return route.abort()
    let body=await readFile('dist/'+file,'utf8')
    if(file==='sepolia.js'){
      body=body.replace('0x861020181121cAf80052fab31bd7CaB490fbeA6f',factory).replace('0xe58850510928b550246c2bc29f6c07c8c0e976a793888dbaa5d2e6290b7eed90',codeHash)
        .replaceAll('11155111',String(chainId)).replaceAll('https://ethereum-sepolia-rpc.publicnode.com',origin+'/rpc').replaceAll('https://sepolia.drpc.org',origin+'/rpc')
    }
    return route.fulfill({body,contentType:({js:'text/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml'})[file.split('.')[1]]+';charset=utf-8'})
  })
  await page.exposeFunction('localRPC',async ({method,params})=>{
    if(method==='eth_sendTransaction'){
      sends++
      assert.equal(params[0].chainId,toHex(chainId))
      const {from,to,value,data}=params[0]
      return wallet.sendTransaction({account:from,to,value:BigInt(value),data})
    }
    return wallet.request({method,params})
  })
  await page.addInitScript(addresses=>{
    const handlers={}
    let i=0
    window.selectAddress=n=>{i=n;handlers.accountsChanged([addresses[i]])}
    window.ethereum={on:(key,fn)=>handlers[key]=fn,request:async args=>
      ['eth_accounts','eth_requestAccounts'].includes(args.method)?[addresses[i]]:window.localRPC(args)}
  },accounts)
  const click=sel=>page.locator(sel).first().click()
  const act=name=>click('[data-act="'+name+'"]')
  const wait=text=>page.getByText(text,{exact:true}).first().waitFor()
  const change=async i=>{
    await page.evaluate(n=>window.selectAddress(n),i)
    await page.locator('#wallet').getByText(accounts[i].slice(0,6)+'…'+accounts[i].slice(-4),{exact:true}).waitFor()
  }
  await page.goto(origin)
  await wait('还没有公开悬赏')
  await act('new')
  await act('provider')
  await page.fill('[name=url]','https://github.com/demo/repo/issues/1')
  await page.fill('[name=title]','新增导出功能')
  await page.fill('[name=description]','支持导出')
  await page.fill('[name=criteria]','文件可读')
  await click('#create .primary')
  await wait('核对交易')
  assert.equal(await page.locator('#create').count(),0)
  await act('recheck')
  await wait('新增导出功能')
  assert.equal(sends,1)
  assert.equal(await c.read(factory,'count'),1n)
  const link=page.url(),address=new URL(link).searchParams.get('bounty')
  assert.ok(address)
  await page.reload()
  await wait('新增导出功能')
  await act('wallet')
  await act('provider')
  await wait('资助这个需求')
  for(const [i,value] of ['0.004','0.0035','0.0025'].entries()){
    if(i)await change(i)
    await page.fill('#amount',value)
    await click('#fund .primary')
    await wait('追加资助')
  }
  for(const i of [3,4]){
    await change(i)
    await click('#actions [data-act=deliver]')
    await page.fill('[name=pr]','https://github.com/demo/repo/pull/'+i)
    await click('#deliver .primary')
    await wait('PR #'+i+' ↗')
  }
  await c.advance(address)
  await change(0)
  await click('.ballotLink')
  await wait('我的票权 40%')
  for(const [i,pr] of [[0,3],[1,4],[2,3]]){
    if(i)await change(i)
    await click('[data-act=choose][data-val="'+pr+'"]')
    await act('vote')
    await wait('我的选择')
  }
  await wait('PR #3 获胜')
  await change(3)
  await act('withdraw')
  await page.locator('.activity').filter({hasText:'提取了报酬'}).waitFor()
  assert.equal(await c.client.getBalance({address}),0n)
  assert.doesNotMatch(await page.locator('body').innerText(),/测试|演示|本地|Anvil|快进|重置/)
  console.log('Public UI passed: create, reopen, 3 sponsors, 2 PRs, 65% vote, withdrawal.')
}catch(e){console.log((await browser.contexts()[0]?.pages()[0]?.locator('body').innerText())?.slice(-700));throw e}
finally{await browser.close();c.close()}
