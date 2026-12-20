const $ = selector => document.querySelector(selector)
const icons={
 plus:'M12 5v14M5 12h14',down:'m6 9 6 6 6-6',clock:'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
 layers:'m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',link:'M13 4h7v7M10 14 20 4M10 5H5a2 2 0 0 0-2 2v12q0 2 2 2h12q2 0 2-2v-5',
 copy:'M9 9h12v12H9zM5 15H3V3h12v2',check:'m5 12 4 4L19 6',pr:'M6 8v8m-3 3a3 3 0 1 0 6 0 3 3 0 1 0-6 0M3 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0m12 14a3 3 0 1 0 6 0 3 3 0 1 0-6 0M18 16V8q0-3-3-3h-2m3-3-3 3 3 3',
 reset:'M3 11a9 9 0 1 1 2 7M3 4v7h7',fast:'M3 5v14l9-7zm9 0v14l9-7z',close:'M5 5l14 14M19 5 5 19',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',bolt:'M14 2 4 14h7l-1 8 10-12h-7z',
 code:'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',arrow:'M4 12h16m-6-6 6 6-6 6',user:'M4 21v-2q0-5 8-5t8 5v2M8 7a4 4 0 1 0 8 0 4 4 0 1 0-8 0'
}
const icon=k=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg>`
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon))
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const names=['林夏','陈宇','Alex']
const displayName=i=>names[i]||short(data.accounts[i])
const avatar=i=>`<span class="avatar a${i}">${['夏','宇','A'][i]||data.accounts[i].slice(2,4)}</span>`
const short=s=>s.slice(0,6)+'…'+s.slice(-4)
const labels={Funded:'资助了需求',Submitted:'提交了 PR',Approved:'确认了交付',Withdrawn:'提取了报酬',Refunded:'取回了资助'}
let data, actor=0, tab=0, busy=false, timer
const modal=$('#modal')
function toast(message) {
  clearTimeout(timer)
  $('#toast').textContent=message
  $('#toast').classList.add('show')
  timer=setTimeout(()=>$('#toast').classList.remove('show'),3200)
}
async function api(body){
  const res=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const next=await res.json()
  if(!res.ok)throw Error(next.error)
  return next
}
async function run(action='state',arg,address=data?.address) {
  if(busy)return
  busy=true
  document.body.classList.add('waiting')
  try{
    const viewer=walletSession?.account
    const session=walletSession
    const signed=['create','fund','submit','approveWork','withdraw','refund'].includes(action)
    if(session && signed){
      if(!session.ready)throw Error('请先切换至本地测试链')
      await verifyNetwork(session)
    }
    let next=await api({action,arg,actor,address,viewer})
    if(next.tx){
      if(!session || session.account!==viewer)throw Error('签名账户已变化，请重新操作')
      await verifyNetwork(session)
      if(!session.ready || session.account!==viewer)throw Error('请重新确认钱包网络和地址')
      showPending('请在钱包中确认本地链交易')
      const hash=await session.provider.request({method:'eth_sendTransaction',params:[{...next.tx,chainId:data.network.id}]})
      showPending('正在等待链上确认…')
      next=await api({action:'confirm',address,viewer,hash,token:next.token})
    }
    if(session!==walletSession || viewer!==walletSession?.account)return
    data=next
    modal.close()
    if(['reset','state','create'].includes(action)) {tab=0;actor=0}
    if(viewer)actor=next.viewer
    if(action==='submit')tab=1
    if(['approveWork','withdraw','refund'].includes(action))tab=2
    render()
    const msg={faucet:'已收到 1 枚本地测试 ETH',fund:'资助成功，资金已由合约托管',submit:'已提交 PR，等待赞助人验收',approveWork:'验收成功，你的资助已转为可提现金额',withdraw:'提现成功，资金已转入开发者账户',refund:'退款已到账',advance:'本地链已推进至截止时间',reset:'示例已重置',create:'悬赏已部署到本地链'}
    if(msg[action])toast(msg[action])
  }catch(e){if(!data)$('#main').textContent=e.message;showFailure(e)}
  finally{busy=false;document.body.classList.remove('waiting');if(refreshAfter){refreshAfter=false;run('state')}}
}
function activity(events){
  return events.map(e=>`<div class="activity row">${avatar(e.actor)}<div><strong>${displayName(e.actor)}</strong> ${labels[e.name]} <span class="money">${e.amount==='0'?'':e.amount+' ETH'}</span><small>区块 #${e.block}</small></div>
  <button class="plain mono" data-act="copy" data-val="${e.hash}" title="复制交易哈希">${short(e.hash)} ${icon('copy')}</button></div>`).join('')||'<p>暂无交易记录</p>'
}
function details(){
  const p=data.project
  if(tab===2)return activity(data.events)
  if(tab===1)return data.pull_request?
    `<h3>开发者提交的 Pull Request</h3>${prLink()}<p>请自行核对代码与验收标准。每位赞助人仅能确认自己的资助，确认后不可退款。</p>`
    :'<h3>等待开发者提交 PR</h3><p>开发者提交 Pull Request 后，赞助人可以独立验收。</p>'
  return `<h3>需求描述</h3><p>${esc(p.description)}</p><h3>验收标准</h3>
    <ul>${p.criteria.map(c=>`<li><span>${icon('check')}</span>${esc(c)}</li>`).join('')}</ul>`
}
function validPr(){
  const id=data.pull_request.split('/').pop()
  return /^[1-9][0-9]*$/.test(id) && data.pull_request===data.issue.split('/issues/')[0]+'/pull/'+id
}
function prLink(){
  if(!validPr())
    return '<p>链上的 PR 地址与仓库不匹配，请勿验收。</p>'
  if(data.project.sample)return `<span class="pr">${icon('pr')}示例 PR #${data.pull_request.split('/').pop()}</span>`

  return `<a class="pr" href="${esc(data.pull_request)}" target="_blank" rel="noopener noreferrer">${icon('pr')}${data.project.sample?'示例 ':''}PR #${data.pull_request.split('/').pop()} ${icon('link')}</a>`
}
function actions(closed){
  if(walletSession && !walletSession.ready)return '<button class="primary wide" data-act="network">切换至本地测试链</button>'
  if(walletSession && +data.balance===0)return '<button class="primary wide" data-act="faucet">领取 1 测试 ETH</button><small>仅用于本地测试，无需充值</small>'
  const mine=data.pledges[actor], dev=actor===(data.developer??2)
  const button=(act,text)=>`<button class="primary wide" data-act="${act}">${text}${icon('arrow')}</button>`
  if(dev){
    if(+data.claimable)return button('withdraw',`提取 ${data.claimable} ETH`)
    if(closed)return '<p class="note">已截止，暂无可提现金额。</p>'
    return data.pull_request?`${prLink()}<p class="note">等待赞助人验收，确认后的资金可随时提现。</p>`:button('deliver','提交 Pull Request')
  }
  if(closed)return +mine?button('refund',`退回我的 ${mine} ETH`):'<p class="note">已截止，你没有待退款的资助。</p>'
  if(+mine && data.pull_request && !validPr())return prLink()
  if(+mine && data.pull_request)return `${prLink()}${button('approve','验收并支付 '+mine+' ETH')}<small>仅支付你的份额，未确认可到期退款</small>`
  if(+mine)return `<div class="owned">我的托管资金 <strong>${mine} ETH</strong></div><p class="note">等待开发者提交 PR，截止前未验收可退款。</p><button class="outline wide" data-act="more">追加资助</button>`
  return fundForm()
}
function fundForm(){
  return `<form id="fund"><label for="amount">资助金额</label><div class="field"><input id="amount" name="amount" inputmode="decimal" value="0.1" required autocomplete="off"><b>ETH</b></div>
  <div class="presets">${['0.05','0.1','0.2','0.5'].map(x=>`<button type="button" data-act="amount" data-val="${x}" class="${x==='0.1'?'selected':''}">${x}</button>`).join('')}</div>
  <button class="primary wide">${icon('bolt')}资助这个需求</button></form><small>${icon('lock')}合约托管 · 截止前未验收可退款</small>`
}
function render(){
  const d=data,p=d.project,closed=d.now>=d.deadline
  const sponsors=[...new Set(d.events.filter(e=>e.name==='Funded').map(e=>e.actor))]
  const repo=p.url.split('/').slice(3,5).join(' / ')
  const days=Math.ceil((d.deadline-d.now)/86400)
  const status=closed?'已截止':d.pull_request?'待验收':'资助中'
  $('#main').innerHTML=`
    <section class="hero">
      <div class="repo row">${icon('code')}${esc(repo)} <span>#${p.url.split('/').pop()}</span>${p.sample?'<em>示例项目</em>':`<a target="_blank" rel="noopener noreferrer" href="${esc(p.url)}">${icon('link')}</a>`}</div>
      <h1>${esc(p.title)}</h1>
      <div class="meta row"><span class="status ${closed?'closed':''}"><b></b>${status}</span><span title="${new Date(d.deadline*1000).toLocaleString()}">${icon('clock')}${closed?'验收已结束':'剩余 '+days+' 天'}</span><span>${icon('user')}开发者 ${displayName(d.developer??2)}</span></div>
    </section>
    <div class="columns">
      <div class="left">
      <article class="card">
      <div class="tabs">${['需求详情','交付结果','链上动态'].map((t,i)=>`<button data-act="tab" data-val="${i}" class="${tab===i?'on':''}">${t}${i===2?'<em>'+d.events.length+'</em>':''}</button>`).join('')}</div>
      <div class="content">${details()}</div></article>
      <div class="contract row">${icon('lock')}Vyper 合约 <button data-act="copy" class="plain mono" data-val="${d.address}">${short(d.address)} ${icon('copy')}</button><span>仅使用本地测试 ETH</span></div>
      </div>
      <aside class="card"><div class="row total">累计资助<div class="spacer"></div>${sponsors.map(avatar).join('')}<span>${sponsors.length} 位赞助人</span></div>
      <div class="balance">${d.raised} <span>ETH</span></div>
      <div class="stats">${[['待验收',d.pending],['可提现',d.claimable],['已提现',d.paid],...(+d.returned?[['已退回',d.returned]]:[])].map(([t,n])=>`<div>${t}<strong>${n}</strong></div>`).join('')}</div>
      <div id="actions">${actions(closed)}</div>
      </aside>
    </div>`
  $('#wallet').textContent=walletSession ? short(walletSession.account) : '连接钱包'
  if(walletSession){
    $('#demo').innerHTML=`<div class="row walletInfo">${avatar(actor)}<strong>${actor===data.developer?'开发者':'赞助人'}</strong>
      <span>${walletSession.ready?Number(data.balance).toFixed(4)+' 测试 ETH':'网络未匹配'}</span></div>
      <div class="spacer"></div>
      ${walletSession.ready?'<button class="outline" data-act="faucet">领取测试 ETH</button>':'<button class="outline" data-act="network">切换网络</button>'}
      <button class="plain" data-act="time" ${closed?'disabled':''}>${icon('fast')}快进至截止</button>
      <button class="plain" data-act="disconnect">返回演示</button>`
    return
  }
  $('#demo').innerHTML=`<strong>演示身份</strong><div class="roles">${names.map((name,i)=>`<button data-act="actor" data-val="${i}" class="${actor===i?'active':''}" title="${d.accounts[i]}">${avatar(i)}${name}<span>${i===2?'开发者':'赞助人'}</span></button>`).join('')}</div>
    <div class="spacer"></div><button class="plain" data-act="time" ${closed?'disabled':''}>${icon('fast')}快进至截止</button>
    <button class="plain" data-act="restart">${icon('reset')}重置示例</button>`
}
function dialog(title,html){
  modal.innerHTML=`<div class="row"><h2>${title}</h2><button data-act="cancel" class="plain" aria-label="关闭">${icon('close')}</button></div><div role="alert" id="error"></div>`+html
  modal.showModal()
}
function confirmAction(title,hint,action){
  dialog(title,`<p>${hint}</p><button class="primary wide" data-act="${action}">确认</button>`)
}
document.addEventListener('click',event=>{
  const btn=event.target.closest('[data-act]')
  if(!btn || busy || !data)return
  const {act,val}=btn.dataset
  switch(act){
    case 'wallet': walletDialog();break
    case 'provider': connectProvider(+val);break
    case 'disconnect': disconnectWallet();break
    case 'network': switchNetwork();break
    case 'tab': tab=+val;render();break
    case 'actor': actor=+val;render();break
    case 'copy': navigator.clipboard.writeText(val).then(()=>showPending('已复制')).catch(()=>showPending(val));break
    case 'amount': $('#amount').value=val;$('#amount').dispatchEvent(new Event('input',{bubbles:true}));break
    case 'more': $('#actions').innerHTML=fundForm();break
    case 'cancel': modal.close();break
    case 'approve':confirmAction('确认验收？',`你资助的 ${data.pledges[actor]} ETH 将归开发者所有，确认后不可退款。`,'approveWork');break
    case 'time':confirmAction('快进至验收截止时间？','所有悬赏共用同一条本地链。时间推进后，已截止的悬赏只能提现或退款。','advance');break
    case 'restart':confirmAction('重新开始示例？','将重新部署示例合约并预置一笔资助。你创建的其他悬赏会保留。','reset');break
    case 'deliver':
      dialog('提交交付结果',`<form id="deliver"><label>Pull Request 链接<input type="url" name="pr" required maxlength="240" value="${data.project.sample?data.issue.split('/issues/')[0]+'/pull/139':''}" placeholder="https://github.com/owner/repo/pull/1"></label><p>仅可提交一次。赞助人独立验收，合约不验证 GitHub 内容。</p><button class="primary wide">提交 PR</button></form>`);break
    case 'list':dialog('悬赏列表',data.list.map(p=>`<button class="project" data-act="switch" data-val="${p.id}">${esc(p.title)}${icon(p.id===data.address?'check':'arrow')}</button>`).join(''));break
    case 'switch':run('state',null,val);break
    case 'new':
      dialog('发起悬赏',`<form id="create">
      <label>GitHub Issue 链接<input type="url" name="url" placeholder="https://github.com/owner/repo/issues/1" required maxlength="240"></label>
      <label>需求标题<input name="title" maxlength="70" required></label>
      <label>需求描述<textarea name="description" required maxlength="600"></textarea></label>
      <label>验收标准<textarea name="criteria" placeholder="每行一条，最多 8 条" required maxlength="1440"></textarea></label>
      ${walletSession?'<label>开发者钱包地址<input name="recipient" required value="'+walletSession.account+'"></label><p>由当前钱包签名部署':'<p>指定开发者 Alex'} · 7 天验收期 · 仅本地测试<br>服务重启后清空，链接不会自动同步 GitHub。</p>
      <button class="primary wide">创建合约</button></form>`);break
    default:run(act)
  }
})
document.addEventListener('input',e=>{
  if(e.target.id==='amount')document.querySelectorAll('.presets button').forEach(b=>b.classList.toggle('selected',b.dataset.val===e.target.value))
})
document.addEventListener('submit',e=>{
  e.preventDefault()
  const form=Object.fromEntries(new FormData(e.target))
  if(e.target.id==='fund')run('fund',form.amount.trim())
  if(e.target.id==='deliver')run('submit',form.pr.trim())
  if(e.target.id==='create')run('create',{...form,url:form.url.trim(),criteria:form.criteria.split('\n').map(s=>s.trim()).filter(Boolean)})
})

// Discover injected providers without requesting any account until a user selects one.
let walletSession, refreshAfter=false, choices=[]
const providers=new Map()
window.addEventListener('eip6963:announceProvider',({detail})=>{
  if(detail?.provider?.request && typeof detail.info?.name==='string')
    providers.set(detail.provider,detail.info.name.slice(0,50))
})
window.dispatchEvent(new Event('eip6963:requestProvider'))
function walletDialog(){
  if(!data.network){
    dialog('连接钱包','<p>本页保留原来的演示记录。请在有钱包扩展的浏览器中打开钱包版。</p><a href="http://127.0.0.1:4174/">打开钱包版 →</a>')
    return
  }
  if(walletSession){
    dialog('已连接钱包',`<p class="address">${esc(walletSession.name)}<br>${walletSession.account}</p>
      <p>本地链 ID ${Number(data.network.id)} · 仅测试 ETH</p>
      <button class="outline wide" data-act="copy" data-val="${walletSession.account}">复制钱包地址</button>
      <button class="plain wide" data-act="disconnect">断开本站连接，返回演示</button>`)
    return
  }
  window.dispatchEvent(new Event('eip6963:requestProvider'))
  choices=[...providers.entries()]
  if(!choices.length && window.ethereum?.request)choices=[[window.ethereum,'浏览器钱包']]
  dialog('连接钱包',choices.length?
    `<p>选择扩展并授权地址。接下来会请求切换至 Fund a Fix 本地测试链，仅使用测试 ETH。</p>
     ${choices.map(([,name],i)=>`<button class="project" data-act="provider" data-val="${i}">${esc(name)}${icon('arrow')}</button>`).join('')}`:
    `<p>当前浏览器未检测到钱包扩展。用装有 MetaMask、Rabby 或其他 EVM 钱包的桌面浏览器打开下面的地址。</p>
     <input readonly value="${location.origin}"><button class="primary wide" data-act="copy" data-val="${location.origin}">复制本地网址</button>`)
}
function showPending(text){
  if(modal.open)$('#error').textContent=text
  else toast(text)
}
function showFailure(e){
  const message=e.code===4001?'已取消钱包请求':e.code===-32002?'请先处理钱包里已有的请求':
    e.code===4902?'请在钱包中添加本地网络':e.message?.length<130?e.message:'钱包操作失败，请检查钱包和本地网络'
  showPending(message)
}
function refreshWallet(){
  modal.close()
  if(busy)refreshAfter=true
  else run('state')
}
function disconnectWallet(){
  const session=walletSession
  walletSession=undefined
  if(session)for(const [event,fn] of Object.entries(session.handlers))
    session.provider.removeListener?.(event,fn)
  refreshWallet()
  toast('已返回演示账户')
}
function validAccount(a){return /^0x[0-9a-f]{40}$/i.test(a) && !/^0x0+$/i.test(a)}
async function connectProvider(i){
  const [provider,name]=choices[i]
  busy=true
  try{
    showPending('请在钱包中授权地址…')
    const [account]=await provider.request({method:'eth_requestAccounts'})
    if(!validAccount(account))throw Error('未获得可用的钱包地址')
    const session={account,provider,name,ready:false}
    const handlers={
      accountsChanged:accounts=>{
        if(walletSession!==session)return
        if(!validAccount(accounts[0]))return disconnectWallet()
        if(session.account.toLowerCase()===accounts[0].toLowerCase())return
        session.account=accounts[0]
        refreshWallet()
      },
      chainChanged:async id=>{
        if(walletSession!==session || session.switching)return
        // MetaMask may deliver the requested chain change after the switch resolves.
        const change=session.change=Symbol()
        if(id?.toLowerCase()===data.network.id){
          try{
            await verifyNetwork(session)
            if(session.change!==change || walletSession!==session || session.ready)return
            session.ready=true
          }catch(e){
            if(session.change!==change || walletSession!==session)return
            session.ready=false
            showFailure(e)
          }
        }else session.ready=false
        refreshWallet()
      },
      disconnect:()=>{if(walletSession===session)disconnectWallet()}
    }
    session.handlers=handlers
    walletSession=session
    for(const [event,fn] of Object.entries(handlers))provider.on?.(event,fn)
    modal.close()
  }catch(e){showFailure(e);return}
  finally{busy=false}
  await switchNetwork()
}
async function verifyNetwork(session){
  if(!session || session!==walletSession)throw Error('钱包已断开')
  const {provider,account}=session
  const id=await provider.request({method:'eth_chainId'})
  if(id.toLowerCase()!==data.network.id)throw Error('请切换到 Fund a Fix 本地链')
  const [genesis,accounts]=await Promise.all([
    provider.request({method:'eth_getBlockByNumber',params:['0x0',false]}),
    provider.request({method:'eth_accounts'})
  ])
  if(genesis?.hash!==data.network.genesis)throw Error('本地网络不匹配，请检查钱包 RPC '+location.origin+'/rpc')
  if(accounts[0]?.toLowerCase()!==account.toLowerCase() || session!==walletSession || session.account!==account || refreshAfter)
    throw Error('钱包账户已变更，请重新确认')
}
async function switchNetwork(){
  const session=walletSession
  if(!session)return
  const {provider}=session
  const chainId=data.network.id
  session.change=Symbol()
  session.switching=true
  session.ready=false
  busy=true
  try{
    if(await provider.request({method:'eth_chainId'})!==chainId){
      const select=()=>provider.request({method:'wallet_switchEthereumChain',params:[{chainId}]})
      try{await select()}catch(e){
        if(e.code!==4902 && e.data?.originalError?.code!==4902)throw e
        await provider.request({method:'wallet_addEthereumChain',params:[{
          chainId,chainName:'Fund a Fix Local',rpcUrls:[location.origin+'/rpc'],
          nativeCurrency:{name:'Test Ether',symbol:'ETH',decimals:18}
        }]})
        if(await provider.request({method:'eth_chainId'})!==chainId)await select()
      }
    }
    await verifyNetwork(session)
    session.ready=true
    toast('钱包已连接本地测试链')
  }catch(e){showFailure(e)}
  finally{
    busy=false
    session.switching=false
    refreshAfter=false
    refreshWallet()
  }
}
run()
