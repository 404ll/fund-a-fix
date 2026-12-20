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
  const chain={...foundry,id:414173}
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
        if(method==='eth_chainId')return network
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
  await page.goto(origin)
  await wait('资助这个需求')
  await act('wallet')
  await act('provider')
  await wait('领取 1 测试 ETH')
  await act('faucet')
  await wait('1.0000 测试 ETH')
  await page.evaluate(()=>window.notifyNetwork())
  await wait('1.0000 测试 ETH')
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
  await wait('提交 Pull Request')
  await page.evaluate(()=>window.changeAccount(1))
  await wait('领取 1 测试 ETH')
  await act('faucet')
  await wait('资助这个需求')
  await submit('fund')
  await wait('追加资助')
  await page.evaluate(()=>window.changeAccount(0))
  await act('deliver')
  await page.fill('[name=pr]','https://github.com/demo/repo/pull/50')
  await submit('deliver')
  await wait('开发者提交的 Pull Request')
  await page.evaluate(()=>window.changeAccount(1))
  await act('approve')
  await act('approveWork')
  await page.locator('.activity').filter({hasText:'确认了交付'}).waitFor()
  await page.evaluate(()=>window.changeAccount(0))
  await act('withdraw')
  await page.locator('.activity').filter({hasText:'提取了报酬'}).waitFor()
  assert.equal(sends,5)
  await page.evaluate(()=>window.changeChain())
  await wait('切换至本地测试链')
  await act('network')
  await wait('返回演示')
  await act('list')
  await act('switch')
  await wait('资助这个需求')
  await submit('fund')
  await wait('追加资助')
  await act('time')
  await act('advance')
  await act('refund')
  await page.locator('.activity').filter({hasText:'取回了资助'}).waitFor()
  assert.equal(sends,7)
  await act('disconnect')
  await wait('演示身份')
  console.log('Passed: EIP-6963, network switch, rejection, two ephemeral signers, deploy, fund, submit, approve, withdraw, refund, disconnect.')
} finally{server.kill();await browser.close()}
