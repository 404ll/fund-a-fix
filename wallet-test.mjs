import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {spawn} from 'node:child_process'
import {createWalletClient, http, toHex} from 'viem'
import {foundry} from 'viem/chains'
import {generatePrivateKey,privateKeyToAccount} from 'viem/accounts'

const port=14174, origin='http://127.0.0.1:'+port
const server=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','inherit']})
process.on('exit',()=>server.kill())
await new Promise((resolve,reject)=>{
  server.stdout.once('data',resolve)
  server.on('exit',()=>reject(Error('Wallet test server failed to start')))
})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage()
  page.setDefaultTimeout(5500)
  page.on('pageerror',console.error)
  page.on('console',m=>console.log(m.text().slice(0,160)))
  const chain={...foundry,id:414176}
  const accounts=[0,1].map(()=>privateKeyToAccount(generatePrivateKey()))
  const wallet=createWalletClient({chain,transport:http(origin+'/rpc')})
  let sends=0
  await assert.rejects(wallet.request({method:'eth_sendTransaction',params:[{}]}))
  await page.exposeFunction('walletRequest',async ({method,params})=>{
    if(method==='eth_sendTransaction'){
      const [{from,to,data,value,chainId}]=params
      const account=accounts.find(a=>a.address===from)
      assert(account)
      assert.equal(chainId,toHex(chain.id))
      sends++
      return wallet.sendTransaction({account,to,data,value:BigInt(value)})
    }
    return wallet.request({method,params})
  })
  await page.addInitScript(addresses=>{
    let current=addresses[0], network='0x1'
    const events={}
    window.changeAccount=i=>{current=addresses[i];events.accountsChanged([current])}
    window.notifyNetwork=()=>events.chainChanged(network)
    window.changeChain=()=>{network='0x1';events.chainChanged(network)}
    const provider={
      on:(name,cb)=>events[name]=cb,
      removeListener:name=>delete events[name],
      request:async ({method,params})=>{
        if(method==='eth_requestAccounts'||method==='eth_accounts')return [current]
        if(method==='eth_chainId')return window.reportedChain||network
        if(method==='eth_getBlockByNumber' && params[0]==='0x0' && window.wrongGenesis)
          return {hash:'0x'+'0'.repeat(64)}
        if(method==='wallet_switchEthereumChain')throw {code:4902}
        if(method==='wallet_addEthereumChain'){
          if(params[0].rpcUrls[0]!==location.origin+'/rpc')throw Error('bad RPC')
          network=params[0].chainId
          events.chainChanged(network)
          return null
        }
        if(method==='eth_sendTransaction'&&window.rejectNext){window.rejectNext=false;throw {code:4001}}
        return window.walletRequest({method,params})
      }
    }
    window.addEventListener('eip6963:requestProvider',()=>dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:{info:{name:'Test signer'},provider}})))
  },accounts.map(a=>a.address))
  const act=name=>page.locator('[data-act="'+name+'"]').first().click()
  const wait=text=>page.getByText(text,{exact:true}).first().waitFor()
  const submit=id=>page.locator('#'+id+' .primary').click()
  let head='5'.repeat(40)
  await page.route('https://api.github.com/repos/demo/repo/pulls/*',route=>route.fulfill({json:{
    number:Number(route.request().url().split('/').pop()),base:{repo:{full_name:'demo/repo'}},head:{sha:head}
  }}))
  await page.goto(origin)
  await wait('资助这个需求')
  await act('wallet')
  await act('provider')
  await wait('领取 1 测试 ETH')
  await act('faucet')
  await wait('1.0000 测试 ETH')
  await page.evaluate(()=>window.notifyNetwork())
  await wait('1.0000 测试 ETH')
  // A stale connection indicator cannot authorize a payment on a different chain.
  await page.evaluate(()=>window.reportedChain='0xaa36a7')
  await submit('fund')
  await wait('请切换到 Fund a Fix 投票链')
  assert.equal(sends,0)
  await page.evaluate(()=>{window.reportedChain=null;window.wrongGenesis=true})
  await submit('fund')
  await wait('本地网络不匹配，请检查钱包 RPC '+origin+'/rpc')
  assert.equal(sends,0)
  await page.evaluate(()=>window.wrongGenesis=false)
  console.log('Passed: no signing requests on Ethereum Sepolia or an unrelated local chain.')
  await page.evaluate(()=>window.rejectNext=true)
  await submit('fund')
  await wait('已取消钱包请求')
  assert.equal(sends,0)
  await act('new')
  await page.fill('[name=url]','https://github.com/demo/repo/issues/23')
  await page.fill('[name=title]','钱包部署')
  await page.fill('[name=description]','浏览器钱包签名')
  await page.fill('[name=criteria]','资金由签名人支配')
  await submit('create')
  await wait('钱包部署')
  await page.evaluate(()=>window.changeAccount(1))
  await wait('领取 1 测试 ETH')
  await act('faucet')
  await wait('资助这个需求')
  await submit('fund')
  await wait('追加资助')
  await page.evaluate(()=>window.changeAccount(0))
  await page.locator('#actions [data-act=deliver]').click()
  await page.fill('[name=pr]','https://github.com/demo/repo/pull/50')
  await submit('deliver')
  await wait('PR #50 ↗')
  head='6'.repeat(40)
  await act('sync')
  await submit('deliver')
  await wait('66666666')
  head='7'.repeat(40)
  await act('replace')
  await page.fill('[name=pr]','https://github.com/demo/repo/pull/51')
  await submit('deliver')
  await wait('PR #51 ↗')
  await act('retract')
  await act('withdrawPR')
  await wait('0 个候选 PR')
  await page.locator('#actions [data-act=deliver]').click()
  await page.fill('[name=pr]','https://github.com/demo/repo/pull/52')
  await submit('deliver')
  await wait('PR #52 ↗')
  head='8'.repeat(40)
  await page.evaluate(()=>window.changeAccount(1))
  await wait('追加资助')
  await act('time')
  await act('advance')
  await wait('77777777')
  assert.equal(await page.locator('.version a').getAttribute('href'),'https://github.com/demo/repo/commit/'+'7'.repeat(40))
  await act('choose')
  await act('vote')
  await wait('已选出获胜者')
  await page.evaluate(()=>window.changeAccount(0))
  await act('withdraw')
  await page.locator('.activity').filter({hasText:'提取了报酬'}).waitFor()
  assert.equal(sends,9)
  await page.evaluate(()=>window.changeChain())
  await wait('切换至本地测试链')
  await act('network')
  await wait('返回演示')
  await act('new')
  await page.fill('[name=url]','https://github.com/demo/repo/issues/24')
  await page.fill('[name=title]','退款检查')
  await page.fill('[name=description]','退款')
  await page.fill('[name=criteria]','应当退款')
  await submit('create')
  await wait('退款检查')
  await submit('fund')
  await wait('追加资助')
  await act('time')
  await act('advance')
  await wait('结束投票')
  await act('time')
  await act('advance')
  await act('refund')
  await page.locator('.activity').filter({hasText:'取回了资助'}).waitFor()
  assert.equal(sends,12)
  await act('disconnect')
  await wait('演示身份')
  console.log('Passed: EIP-6963, network switch, rejection, two ephemeral signers, deploy, fund, submit, update, replace, withdraw PR, vote, withdraw, refund, disconnect.')
} finally{server.kill();await browser.close()}
