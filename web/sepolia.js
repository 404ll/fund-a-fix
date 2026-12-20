// Only the browser extension signs. No keys or raw signed transactions go to the app server.
const $=id=>document.getElementById(id)
const network='0xaa36a7', amount=10000000000000000n
const names=['lin','chen','alex','Mia']
const providers=new Map()
let payer,roles,provider
window.addEventListener('eip6963:announceProvider',({detail})=>{
  if(detail?.provider?.request)providers.set(detail.info?.rdns,detail.provider)
})
window.dispatchEvent(new Event('eip6963:requestProvider'))
const rpc=(method,params=[])=>provider.request({method,params})
const key=to=>['fund-a-fix',network,payer,to,amount].join('/')
const same=(a,b)=>a?.toLowerCase()===b.toLowerCase()
function status(to,text,hash){
  const row=$(to)
  row.textContent=text
  if(hash)row.href='https://sepolia.etherscan.io/tx/'+hash
  else row.removeAttribute('href')
}
async function check(){
  const [account]=await rpc('eth_accounts')
  if(!same(account,payer))throw Error('请在扩展中选择上方付款地址，再继续。')
  if(!same(await rpc('eth_chainId'),network))throw Error('请切换至 Ethereum Sepolia。')
}
async function connect(){
  provider=providers.get('io.metamask')||window.ethereum||providers.values().next().value
  if(!provider)throw Error('请在装有 MetaMask 的浏览器中打开本页面。')
  const [address]=await rpc('eth_requestAccounts')
  if(!same(address,payer))throw Error('当前账户与付款地址不符，请在扩展中切换账户。')
  if(!same(await rpc('eth_chainId'),network))
    await rpc('wallet_switchEthereumChain',[{chainId:network}])
  await check()
  const balance=BigInt(await rpc('eth_getBalance',[payer,'latest']))
  $('balance').textContent=(Number(balance)/1e18).toFixed(6)+' ETH'
}
async function distribute(){
  for(const [i,to] of roles.entries()){
    await check()
    let hash=localStorage.getItem(key(to))
    if(!hash){
      $('message').textContent='请在钱包确认第 '+(i+1)+' 笔 · '+names[i]+' · 0.01 Sepolia ETH'
      hash=await rpc('eth_sendTransaction',[{from:payer,to,chainId:network,value:'0x'+amount.toString(16)}])
      if(!/^0x[a-f0-9]{64}$/i.test(hash))throw Error('钱包未返回有效哈希，请先检查交易记录。')
      localStorage.setItem(key(to),hash)
    }
    status(to,'等待确认 ↗',hash)
    $('message').textContent='核对 '+names[i]+' 的转账回执…'
    let receipt
    for(let attempt=0;attempt<60;attempt++){
      await check()
      receipt=await rpc('eth_getTransactionReceipt',[hash])
      if(receipt)break
      await new Promise(resolve=>setTimeout(resolve,2000))
    }
    if(!receipt)throw Error('交易仍在等待确认。稍后继续会先复查该笔交易。')
    const tx=await rpc('eth_getTransactionByHash',[hash])
    if(!same(tx?.from,payer)||!same(tx?.to,to)||BigInt(tx.value)!==amount||tx.input!=='0x'||!same(receipt.transactionHash,hash))
      throw Error('回执与计划不符，已停止。请核对交易。')
    if(receipt.status!=='0x1'){
      if(receipt.status==='0x0')localStorage.removeItem(key(to))
      status(to,'转账失败 ↗',hash)
      throw Error('转账未成功，请检查交易记录。')
    }
    status(to,'已确认 ↗',hash)
  }
  $('message').textContent='已核对全部 4 笔交易，共 0.04 Sepolia ETH。'
  $('send').textContent='分发完成'
}
async function init(){
  const response=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'recipients'})})
  if(!response.ok)throw Error('无法读取本机地址簿。')
  const book=await response.json()
  payer=book.payer
  roles=book.roles
  $('payer').textContent=payer
  for(const [i,to] of roles.entries()){
    const section=document.createElement('div')
    section.className='recipient'
    section.innerHTML='<div class="row"><strong>'+names[i]+' · '+(i===3?'开发者':'赞助人')+'</strong><div class="spacer"></div>0.01 ETH <a target="_blank" rel="noopener noreferrer"></a></div><code></code>'
    section.querySelector('code').textContent=to
    section.querySelector('a').id=to
    $('recipients').append(section)
    const hash=localStorage.getItem(key(to))
    status(to,hash?'已提交 · 复查 ↗':'待发送',hash)
  }
  $('message').textContent='请核对地址并连接付款钱包，连接后才能开始转账。'
  const button=$('send')
  let connected=false
  button.disabled=false
  button.onclick=async()=>{
    button.disabled=true
    try{
      if(!connected){
        await connect()
        connected=true
        $('message').textContent='付款地址和网络已核对。已提交的交易会先复查，不会再次发送。'
        button.textContent='开始或继续分发'
      }else{
        await navigator.locks.request('fund-a-fix-sepolia',distribute)
        return
      }
    }catch(e){
      $('message').textContent=e.code===4001?'已取消，未继续发送。':e.message
      connected=false
      button.textContent='重新连接付款钱包'
    }
    button.disabled=false
  }
}
init().catch(e=>{$('message').textContent=e.message})
