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
const live=document.body.classList.contains('sepolia')
const explorer='https://sepolia.etherscan.io'
const external=(type,id,label)=>`<a target="_blank" rel="noopener noreferrer" href="${explorer}/${type}/${id}">${label} ↗</a>`
const names=['林夏','陈宇','Alex','Mia']
const roleNames=['lin','chen','alex','Mia','dev']
const displayName=i=>live?short(data.accounts[i]):(data.roleBalances?roleNames:names)[i]||short(data.accounts[i])
const roleLabel=i=>i<3?'赞助人':i<5?'开发者':'未分配角色'
const canSubmit=()=>live?walletSession?.ready:!data.roleBalances || walletSession?.ready && (actor===3 || actor===4)
const avatar=i=>`<span class="avatar a${i}">${live?data.accounts[i].slice(2,4).toUpperCase():(data.roleBalances?['L','C','A','M','D']:['夏','宇','A','M'])[i]||data.accounts[i].slice(2,4)}</span>`
const short=s=>s.slice(0,6)+'…'+s.slice(-4)
const labels={Funded:'资助了需求',Submitted:'提交',Replaced:'替换方案',CommitUpdated:'更新版本',Retracted:'撤回',Voted:'投票',Withdrawn:'提取了报酬',Refunded:'取回了资助'}
let data, actor=0, tab=0, busy=false, timer
const modal=$('#modal')
function toast(message) {
  clearTimeout(timer)
  $('#toast').textContent=message
  $('#toast').classList.add('show')
  timer=setTimeout(()=>$('#toast').classList.remove('show'),3200)
}
async function api(body){
  if(live){
    if(!window.sepoliaChain)throw Error('网络组件加载失败，请刷新页面。')
    return window.sepoliaChain(body)
  }
  if(window.browserChain)return window.browserChain(body)
  if(document.querySelector('script[src="/evm.js"]'))throw Error('浏览器 EVM 加载失败，请刷新页面。')
  const res=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
  const next=await res.json()
  if(!res.ok)throw Error(next.error)
  return next
}
const pendingTransactions=new Map()
async function run(action='state',arg,address=data?.key||data?.address) {
  if(busy)return
  busy=true
  let pending
  document.body.classList.add('waiting')
  try{
    const viewer=walletSession?.account
    const session=walletSession
    const retry=action==='recheck'
    if(retry){
      pending=pendingTransactions.get(arg)
      if(!pending || pending.viewer!==viewer){
        pending=undefined
        throw Error('请切回提交这笔交易的钱包后重新查询。')
      }
      action=pending.action
      address=pending.address
    }
    const edit=['submit','updatePR','updateCommit'].includes(action)
    const signed=edit || ['create','fund','withdrawPR','vote','withdraw','refund'].includes(action)
    const key=retry?arg:JSON.stringify([viewer?.toLowerCase(),action,action==='create'?arg.url:address])
    if(live && signed && !retry && pendingTransactions.has(key)){
      showTransaction(pendingTransactions.get(key))
      return
    }
    if(edit && !retry){
      const form=$('#deliver')
      arg=await resolvePR(action,arg)
      if(!modal.open || form!==$('#deliver') || session!==walletSession || viewer!==walletSession?.account)return
    }
    if(session && signed && !retry){
      if(!session.ready)throw Error(live?'请先切换至 Ethereum Sepolia':'请先切换至本地测试链')
      await verifyNetwork(session)
    }
    let next=retry?null:await api({action,arg,actor,address,viewer})
    if(next?.tx){
      if(!session || session.account!==viewer)throw Error('签名账户已变化，请重新操作')
      await verifyNetwork(session)
      if(!session.ready || session.account!==viewer)throw Error('请重新确认钱包网络和地址')
      showPending(live?'请在钱包中确认 Sepolia 交易':'请在钱包中确认本地链交易')
      const hash=await session.provider.request({method:'eth_sendTransaction',params:[{...next.tx,chainId:data.network.id}]})
      pending={key,action,address,viewer,hash,token:next.token}
      if(live)pendingTransactions.set(key,pending)
    }
    if(pending){
      showPending('正在等待链上确认…')
      if(live)transactionLink(pending.hash)
      next=await api({action:'confirm',address,viewer,hash:pending.hash,token:pending.token})
      pendingTransactions.delete(key)
      pending=undefined
      if(live)$('#transaction')?.remove()
    }
    if(session!==walletSession || viewer!==walletSession?.account)return
    data=next
    if(live){
      lastRead=Date.now()
      if(next.address)history.replaceState(null,'','?bounty='+next.address+(action==='create'?'':location.hash))
    }
    modal.close()
    if(['reset','state','create'].includes(action)) {tab=0;actor=0}
    if(viewer)actor=next.viewer
    if(live && !viewer)actor=-1
    if(edit || action==='withdrawPR' || action==='advance' || action==='vote' || action==='state' && next.phase==='vote')tab=1
    if(['withdraw','refund'].includes(action))tab=2
    if(['withdraw','refund','reset','create'].includes(action) && onBallot())history.replaceState(null,'',location.pathname+location.search)
    if(action==='advance' && next.phase==='vote')history.replaceState(null,'','#vote')
    if(onBallot())tab=1
    render()
    if(live && openCreate && session?.ready){
      openCreate=false
      queueMicrotask(()=>$('[data-act=new]').click())
    }
    const msg={faucet:'已收到 1 枚本地测试 ETH',fund:'资助成功，资金已由合约托管',submit:'已提交 PR，集资仍在继续',updateCommit:'参赛版本已更新',updatePR:'已替换参赛 PR',withdrawPR:'已撤回，可在截止前重新参赛',vote:'投票已记录',withdraw:'提现成功，资金已转入开发者账户',refund:'退款已到账',advance:'已进入'+phases[next.phase],reset:'示例已重置',create:'悬赏合约已部署'}
    if(msg[action])toast(msg[action])
  }catch(e){
    if(live && pending){
      if(e.reverted)pendingTransactions.delete(pending.key)
      showTransaction(pending,e)
      return
    }
    if(!data){
      if(live)$('#main').innerHTML='<section class="card content"><h2>暂时无法读取悬赏</h2><p>请检查 Sepolia 连接或悬赏地址。</p><a href="/">返回首页</a> · <button class="outline" onclick="location.reload()">重新加载</button></section>'
      else $('#main').textContent=e.message
    }
    showFailure(e)
  }
  finally{busy=false;document.body.classList.remove('waiting');if(refreshAfter){refreshAfter=false;run('state')}}
}
function activity(events){
  return events.map(e=>{
    const choice=e.previous?' · #'+e.previous+' → #'+e.pr:e.pr==='0'?' · 全部拒绝':e.pr?' · PR #'+e.pr:''
    return `<div class="activity row">${avatar(e.actor)}<div><strong>${displayName(e.actor)}</strong> ${labels[e.name]}${choice} <span class="money">${e.amount==='0'?'':e.amount+' ETH'}</span><small>区块 #${e.block}${e.sha?` · <button class="plain mono" data-act="copy" title="复制版本 SHA" data-val="${e.sha}">${e.sha.slice(0,8)} ${icon('copy')}</button>`:''}</small></div>
    ${live?external('tx',e.hash,short(e.hash)):e.hash?`<button class="plain mono" data-act="copy" data-val="${e.hash}" title="复制交易哈希">${short(e.hash)} ${icon('copy')}</button>`:''}</div>`
  }).join('')||'<p>暂无合约记录</p>'
}
const ethWei=v=>{const [n,f='']=v.split('.');return BigInt(n+f.padEnd(18,'0'))}
const share=v=>+data.raised?Number((ethWei(v)*10000n+ethWei(data.raised)/2n)/ethWei(data.raised))/100:0
// Keep the bar numeric, but never round a minority or a majority into a tie.
function shareLabel(value){
  const percent=share(value)
  const weight=ethWei(value), total=ethWei(data.raised)
  if(percent===50 && weight*2n!==total)return weight*2n>total?'&gt;50%':'&lt;50%'
  if(percent===0 && weight>0n)return '&lt;0.01%'
  if(percent===100 && weight<total)return '&gt;99.99%'
  return percent+'%'
}
const choiceLabel=id=>id==='0'?'全部拒绝':'PR #'+id
const phases={open:'集资与开发',vote:'社区投票',won:'已选出获胜者',refund:'未通过 · 退款'}
const myPR=()=>data.prs.find(p=>p.actor===actor)
const repoURL=()=>data.issue.split('/issues/')[0]
function versionPanel(pr){
  const locked=data.phase!=='open'
  const own=canSubmit() && pr.actor===actor && !locked
  return `<div class="version row">
    ${icon(locked?'lock':'code')}${locked?'已锁定':'当前版本'}
    <button class="plain mono" data-act="copy" title="复制完整 Commit SHA" data-val="${pr.sha}">${pr.sha.slice(0,8)} ${icon('copy')}</button>
    ${data.project.sample?'<span>示例 SHA</span>':`<a target="_blank" rel="noopener noreferrer" href="${esc(repoURL())}/commit/${pr.sha}">查看参赛代码 ↗</a>`}
  </div>${own?`<div class="row controls">
    <button class="outline" data-act="sync">更新版本</button>
    <button class="outline" data-act="replace">替换 PR</button>
    <button class="plain" data-act="retract">撤回参赛</button>
  </div>`:''}`
}
function editPR(action){
  const pr=myPR()
  const sync=action==='updateCommit'
  const label={submit:'提交候选 PR',updatePR:'替换 PR',updateCommit:'更新版本'}[action]
  const base=repoURL()+'/pull/'
  const nextId=data.events.length+150
  const url=sync?base+pr.id:data.project.sample?base+nextId:''
  const demo=Array.from(crypto.getRandomValues(new Uint8Array(20)),v=>v.toString(16).padStart(2,'0')).join('')
  dialog(label,`<form id="deliver" data-method="${action}">
    ${pr?`<p>当前方案 · PR #${pr.id} · <code>${pr.sha.slice(0,8)}</code></p>`:''}
    <label>Pull Request 链接<input type="url" name="pr" required maxlength="240" ${sync?'readonly':''} value="${esc(url)}" placeholder="${esc(base)}1"></label>
    ${data.project.sample?`<label>示例 Commit SHA<input class="sha-input" name="sha" value="${demo}" required maxlength="40" pattern="[0-9a-fA-F]{40}"></label>`:''}
    <p>${data.project.sample?'示例使用模拟 SHA，可修改。':'提交时读取公开 GitHub PR 的最新 Commit SHA。'}集资截止后会锁定最后一次登记的版本。后续推送请在截止前点击「更新版本」。</p>
    <button class="primary wide">${label}</button></form>`)
}
async function resolvePR(action,arg){
  const base=repoURL()+'/pull/'
  const id=arg.url.slice(base.length)
  if(!arg.url.startsWith(base) || !/^[1-9]\d{0,15}$/.test(id))throw Error('请填写该仓库的 PR 链接')
  if(data.prs.some(p=>p.id===id) && action!=='updateCommit')throw Error('该 PR 已参赛，请选择其他 PR。')
  if(!data.project.sample){
    const repo=repoURL().slice('https://github.com/'.length)
    let response
    try{
      response=await fetch('https://api.github.com/repos/'+repo+'/pulls/'+id,
        {credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)})
    }catch{throw Error('无法连接 GitHub，请检查网络后重试。')}
    if(!response.ok)throw Error('无法读取公开 PR，请检查仓库、编号或 GitHub 请求额度。')
    const info=await response.json()
    if(info.base?.repo?.full_name?.toLowerCase()!==repo.toLowerCase() || String(info.number)!==id)
      throw Error('返回的 PR 不属于目标仓库。')
    arg.sha=info.head?.sha
  }
  if(!/^[a-f0-9]{40}$/.test(arg.sha)||/^0+$/.test(arg.sha))throw Error('请输入完整的 40 位非零 Commit SHA。')
  if(action==='updateCommit' && arg.sha===myPR()?.sha)throw Error('已是最新版本，无需重复提交。')
  return arg
}
function proposals(){
  const d=data
  const eligible=(!(live || d.roleBalances) || walletSession?.ready) && d.phase==='vote' && +d.pledges[actor]>0 && d.votes[actor]===undefined
  const options=[...d.prs]
  if(d.phase!=='open')options.push({id:'0',...d.rejected})
  return `<div class="row heading"><h3>${d.phase==='open'?'候选方案':'加权投票'}</h3>
    ${d.phase==='open' && canSubmit() && !+d.pledges[actor] && !d.prs.some(pr=>pr.actor===actor)?'<button class="outline" data-act="deliver">提交 PR</button>':''}</div>
    <p class="note">${d.phase==='open'?'每个地址保留一个候选 PR。截止前可更新版本、替换或撤回，截止时锁定最后登记的 SHA。':'按全部出资计算，单个 PR 必须超过 50% 才能获胜。弃权和拒绝票均计入总额。'}</p>
    ${options.map(pr=>{
      const won=d.winner!=='0' && d.winner===pr.id
      const label=choiceLabel(pr.id)
      const url=esc(d.issue.split('/issues/')[0]+'/pull/'+pr.id)
      return `<div class="option ${won?'won':''}"><div class="row">
        ${pr.id==='0'?icon('close'):avatar(pr.actor)}
        <strong>${pr.id!=='0'&&!d.project.sample?`<a href="${url}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`:label}</strong>
        ${pr.id==='0'?'':`<span>${displayName(pr.actor)}</span>`}<div class="spacer"></div>
        ${won?'<em>获胜</em>':''}${d.votes[actor]===pr.id?'<em>我的选择</em>':''}
        ${eligible?`<button class="outline" data-act="choose" data-val="${pr.id}">${pr.id==='0'?'拒绝':'投票'}</button>`:''}
        </div>${pr.id==='0'?'':versionPanel(pr)}${d.phase==='open'?'':`<div class="row score"><progress max="100" value="${pr.percent}"></progress><span>${pr.weight} ETH · ${shareLabel(pr.weight)}</span></div>`}</div>`
    }).join('')||'<p>还没有 PR，欢迎提交首个解决方案。</p>'}
    <small>${d.project.sample?'示例 PR 仅供演示':'请人工核对代码和提交者身份，系统未验证 GitHub 归属'}</small>`
}
function details(){
  const p=data.project
  if(tab===2)return activity(data.events)
  if(tab===1)return proposals()
  return `<h3>需求描述</h3><p>${esc(p.description)}</p><h3>验收标准</h3>
    <ul>${p.criteria.map(c=>`<li><span>${icon('check')}</span>${esc(c)}</li>`).join('')}</ul>
    <div class="rule">集资和提交同步开放 ${live?'5 分钟，随后投票 3 分钟':'14 天，随后投票 3 天'}。单个 PR 获得超过总出资 50% 的支持，即可领取全部奖金。无人过半则各自退款。</div>`
}
function actions(){
  const d=data, mine=d.pledges[actor]||'0'
  const dev=d.prs.some(p=>p.actor===actor)
  const button=(act,text)=>`<button class="primary wide" data-act="${act}">${text}${icon('arrow')}</button>`
  if(live && !walletSession)return button('wallet','连接钱包参与')
  if(live && !walletSession.ready)return button('network','切换至 Ethereum Sepolia')
  if(live && +d.balance===0)return '<p class="note">当前钱包无 Sepolia ETH，交易需要支付网络费用。</p>'
  if(d.roleBalances && !walletSession)return button('wallet','连接钱包签名')+'<small>仅预览地址，请在扩展中选择对应账户。</small>'
  if(d.roleBalances && actor>4)return '<p class="note">请在扩展中切换至 lin、chen、alex、Mia 或 dev。</p>'
  if(walletSession && !walletSession.ready)return button('network','切换至本地测试链')
  if(walletSession && +d.balance===0)return button('faucet','领取 1 测试 ETH')+'<small>仅用于本地测试，无需充值</small>'
  if(d.phase==='won'){
    const author=d.prs.find(p=>p.id===d.winner).actor
    return `<h3>PR #${d.winner} 获胜</h3><p class="note">${displayName(author)} · ${+d.paid?'已领取':'可领取'} ${d.raised} ETH</p>`+
      (!+d.paid && actor===author?button('withdraw','提取全部奖金'):'')
  }
  if(d.phase==='refund')return `<h3>无人获得过半支持</h3>`+(+mine?button('refund','退回我的 '+mine+' ETH'):'<p class="note">当前账户没有待领取的退款。</p>')
  if(d.phase==='vote')return `<h3>${+mine?'我的票权 '+shareLabel(mine):'投票进行中'}</h3>
    <p class="note">${d.votes[actor]!==undefined?'已投给「'+choiceLabel(d.votes[actor])+'」，不能重复投票。':+mine?'每个地址只能选择一次，提交后无法更改。':'只有在截止前出资的地址可以投票。'}</p>
    ${tab===1?'':button('showPR','查看投票')}`
  if(dev)return `<h3>我的方案 · PR #${myPR().id}</h3><p class="note">新提交需要在截止前更新。替换、撤回和更新将保留历史记录。</p>`+(tab===1?'':button('showPR','管理我的 PR'))
  if(d.roleBalances && (actor===3 || actor===4))return button('deliver','提交候选 PR')
  if(+mine)return `<div class="owned">我的出资 <strong>${mine} ETH</strong></div><p class="note">当前票权 ${shareLabel(mine)}，集资截止时锁定。</p><button class="outline wide" data-act="more">追加资助</button>`
  return fundForm()+(d.roleBalances?'':'<button class="plain wide" data-act="deliver">作为开发者提交 PR</button>')
}
function fundForm(){
  const preset=live?'0.001':'0.2'
  return `<form id="fund"><label for="amount">资助金额</label><div class="field"><input id="amount" name="amount" inputmode="decimal" value="${preset}" required autocomplete="off"><b>ETH</b></div>
  <div class="presets">${(live?['0.0005','0.001','0.002','0.005']:['0.05','0.1','0.2','0.5']).map(x=>`<button type="button" data-act="amount" data-val="${x}" class="${x===preset?'selected':''}">${x}</button>`).join('')}</div>
  <button class="primary wide">${icon('bolt')}资助这个需求</button></form><small>${icon('lock')}合约托管 · 投票期满无人过半可退款</small>`
}
const onBallot=()=>location.hash==='#vote'
window.addEventListener('hashchange',()=>{
  if(!data || live && !data.project)return
  tab=onBallot()?1:0
  render()
  window.scrollTo(0,0)
})
function weights(){
  const d=data
  const totals=new Map()
  for(const e of d.events)if(e.name==='Funded')totals.set(e.actor,(totals.get(e.actor)||0n)+ethWei(e.amount))
  const rows=[...totals].sort(([a,x],[b,y])=>x===y?a-b:x>y?-1:1)
  const count=rows.filter(([i])=>d.votes[i]!==undefined).length
  return `<section class="weights">
    <div class="row heading"><h3>赞助人票权</h3><span>${d.phase==='open'?'截止时锁定':count+' / '+rows.length+' 已投票'}</span></div>
    ${rows.map(([i,wei])=>{
      const value=String(wei).padStart(19,'0')
      const eth=(value.slice(0,-18)+'.'+value.slice(-18)).replace(/0+$/,'').replace(/\.$/,'')
      const percent=share(eth)
      const vote=d.votes[i]
      return `<div class="weight"><strong title="${d.accounts[i]}">${avatar(i)}${displayName(i)}</strong><span>${eth} ETH</span>
        <div><progress max="100" value="${percent}"></progress><b>${shareLabel(eth)}</b></div>
        <span>${vote===undefined?(d.phase==='open'?'待开始':d.phase==='vote'?'未投票':'未投') : choiceLabel(vote)}</span></div>`
    }).join('')||'<p class="note">第一笔出资到账后，这里会按出资比例显示每个人的票权。</p>'}
    <small>票权 = 个人累计出资 ÷ 全部出资。单个 PR 须超过 50% 才能获胜。</small></section>`
}
function render(){
  if(live){
    $('#wallet').textContent=walletSession?short(walletSession.account):'连接钱包'
    if(!data.project)return landing()
  }
  const d=data,p=d.project,closed=['won','refund'].includes(d.phase)
  const end=d.phase==='open'?d.deadline:d.voteEnd
  const step=d.phase==='open'?'进入投票':'结束投票'
  const sponsors=[...new Set(d.events.filter(e=>e.name==='Funded').map(e=>e.actor))]
  const repo=p.url.split('/').slice(3,5).join(' / ')
  const days=Math.ceil((end-d.now)/86400)
  const status=phases[d.phase]
  const ballot=onBallot()
  $('#main').innerHTML=`
    ${ballot?`<section class="ballotTitle">
      <a href="#">← 返回悬赏</a><h1>方案对比与加权投票</h1>
      <div class="row"><span class="status">${status}</span>${esc(p.title)} · ${d.prs.length} 个候选 PR ${live?clockLabel():''}</div>
    </section>`:`<section class="hero">
      <div class="repo row">${icon('code')}${esc(repo)} <span>#${p.url.split('/').pop()}</span>${p.sample?'<em>示例项目</em>':`<a target="_blank" rel="noopener noreferrer" href="${esc(p.url)}">${icon('link')}</a>`}</div>
      <h1>${esc(p.title)}</h1>
      <div class="meta row"><span class="status ${closed?'closed':''}"><b></b>${status}</span><span title="${new Date(end*1000).toLocaleString()}">${icon('clock')}${live?clockLabel():closed?'已结束':'剩余 '+days+' 天'}</span><span>${icon('user')}${d.prs.length} 个候选 PR</span></div>
    </section>`}
    <div class="columns">
      <div class="left">
      <article class="card">
      ${ballot?`<div class="content">${weights()}${proposals()}</div>`:`<div class="tabs">${['需求详情','候选 PR','链上动态'].map((t,i)=>`<button data-act="tab" data-val="${i}" class="${tab===i?'on':''}">${t}${i===1?'<em>'+d.prs.length+'</em>':i===2?'<em>'+d.events.length+'</em>':''}</button>`).join('')}</div>
      <div class="content">${details()}</div>`}</article>
      <div class="contract row">${icon('lock')}Vyper 合约 <button data-act="copy" class="plain mono" data-val="${d.address}">${short(d.address)} ${icon('copy')}</button><span>${live?external('address',d.address,'Etherscan'):d.localVM?'浏览器模拟 · 刷新重置':'仅使用本地测试 ETH'}</span></div>
      </div>
      <aside class="card"><div class="row total">累计资助<div class="spacer"></div>${sponsors.map(avatar).join('')}<span>${sponsors.length} 位赞助人</span></div>
      <div class="balance">${d.raised} <span>ETH</span></div>
      <div class="stats">${[[d.phase==='refund'?'待退款':'托管中',+d.claimable?'0':d.pending],['可提现',d.claimable],['已提现',d.paid],...(+d.returned?[['已退回',d.returned]]:[])].map(([t,n])=>`<div>${t}<strong>${n}</strong></div>`).join('')}</div>
      ${d.roleBalances?`<section class="keyInfo">
        <div class="row"><strong>${displayName(actor)} · ${roleLabel(actor)}</strong><button class="plain mono" data-act="copy" data-val="${d.accounts[actor]}" title="复制钱包地址">${short(d.accounts[actor])} ${icon('copy')}</button></div>
        <div class="row">本地余额 ${Number(d.roleBalances[actor]??d.balance).toFixed(5)} ETH <a href="/sepolia.html">Sepolia 分发 ↗</a></div>
        <small>${walletSession?'已授权 · 交易需在钱包中签名':'预览 · 未连接扩展钱包'}</small></section>`:''}
      ${live && walletSession?`<div class="keyInfo row">${icon('user')}${short(walletSession.account)}<div class="spacer"></div>${walletSession.ready?Number(d.balance).toFixed(5)+' ETH':'网络未匹配'}</div>`:''}
      <div id="actions">${actions()}</div>
      ${ballot?'':'<a class="ballotLink" href="#vote">方案对比与加权投票 →</a>'}
      </aside>
    </div>`
  if(live)return
  $('#wallet').textContent=walletSession ? short(walletSession.account) : d.localVM?'演示说明':'连接钱包'
  if(walletSession){
    $('#demo').innerHTML=`<div class="row walletInfo">${avatar(actor)}<strong>${d.roleBalances?displayName(actor):d.prs.some(pr=>pr.actor===actor)?'开发者':+d.pledges[actor]?'赞助人':'已连接'}</strong>
      <span>${walletSession.ready?Number(data.balance).toFixed(4)+' 测试 ETH':'网络未匹配'}</span></div>
      <div class="spacer"></div>
      ${walletSession.ready?'<button class="outline" data-act="faucet">领取测试 ETH</button>':'<button class="outline" data-act="network">切换网络</button>'}
      <button class="plain" data-act="time" ${closed?'disabled':''}>${icon('fast')}${step}</button>
      <button class="plain" data-act="disconnect">${d.roleBalances?'断开连接':'返回演示'}</button>`
    return
  }
  $('#demo').innerHTML=`<strong>${d.roleBalances?'地址预览':'演示身份'}</strong><div class="roles">${(d.roleBalances?roleNames:names).map((name,i)=>`<button data-act="actor" data-val="${i}" class="${actor===i?'active':''}" title="${d.accounts[i]}">${avatar(i)}${displayName(i)}<span>${d.roleBalances?roleLabel(i):d.prs.some(pr=>pr.actor===i)?'开发者':+d.pledges[i]?'赞助人':'可参与'}</span></button>`).join('')}</div>
    <div class="spacer"></div><button class="plain" data-act="time" ${closed?'disabled':''}>${icon('fast')}${step}</button>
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
    case 'cancel': openCreate=false;modal.close();break
    case 'recheck':run('recheck',val);break
    case 'showPR':tab=1;render();break
    case 'choose':
      dialog('确认选择「'+choiceLabel(val)+'」？',`<p>${val==='0'?'':'锁定版本 '+data.prs.find(p=>p.id===val).sha.slice(0,8)+'。'}本次投票权重为 ${data.pledges[actor]} ETH。提交后不能修改。</p><button class="primary wide" data-act="vote" data-val="${val}">确认投票</button>`);break
    case 'vote':run('vote',val);break
    case 'time':confirmAction(data.phase==='open'?'结束集资，进入投票？':'结束投票？',(data.localVM?'仅快进当前演示。':'时间快进将影响本地链所有悬赏。')+(data.phase==='open'?'将锁定出资、候选 PR 和各自的 Commit SHA。投票期为 3 天。':'无人过半时，赞助人可逐笔取回出资。'),'advance');break
    case 'restart':confirmAction('重新开始示例？',data.roleBalances?'将部署空白示例，所有出资和提交需由对应钱包签名。':'将重新部署示例合约并预置一笔资助和两份 PR。你创建的其他悬赏会保留。','reset');break
    case 'deliver':editPR('submit');break
    case 'sync':editPR('updateCommit');break
    case 'replace':editPR('updatePR');break
    case 'retract':confirmAction('撤回 PR #'+myPR().id+'？','此方案将从候选列表移除。截止前可以重新提交。','withdrawPR');break
    case 'withdrawPR':run('withdrawPR',{previous:myPR().id});break
    case 'list':
      if(live){dialog('最近悬赏',data.list.map(item=>`<button class="project" data-act="switch" data-val="${item.id}">${esc(item.title)} · ${short(item.id)}</button>`).join('')||'<p class="note">暂无悬赏</p>');break}
      dialog('悬赏列表',data.list.map(p=>`<button class="project" data-act="switch" data-val="${p.id}">${esc(p.title)}${icon(p.id===(data.key||data.address)?'check':'arrow')}</button>`).join(''));break
    case 'switch':if(live)history.replaceState(null,'',location.pathname+location.search);run('state',null,val);break
    case 'new':
      if(live && !walletSession?.ready){
        openCreate=true
        if(walletSession)switchNetwork()
        else walletDialog()
        break
      }
      if(data.roleBalances && !walletSession){walletDialog();break}
      dialog('发起悬赏',`<form id="create">
      <label>GitHub Issue 链接<input type="url" name="url" placeholder="https://github.com/owner/repo/issues/1" required maxlength="240"></label>
      <label>需求标题<input name="title" maxlength="70" required></label>
      <label>需求描述<textarea name="description" required maxlength="600"></textarea></label>
      <label>验收标准<textarea name="criteria" placeholder="每行一条，最多 8 条" required maxlength="1440"></textarea></label>
      <p>${live?'信息将公开写入 Sepolia。交易确认后立即开始 5 分钟集资与提交，随后投票 3 分钟。':'开放集资与提交 14 天，随后投票 3 天。'}提交方案时读取公开仓库的 PR 版本。</p>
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
  if(e.target.id==='deliver')run(e.target.dataset.method,{url:form.pr.trim(),previous:myPR()?.id,sha:form.sha?.trim().toLowerCase()})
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
  if(data.localVM){
    dialog('浏览器 EVM 演示','<p>这个页面在浏览器内运行编译后的 Vyper 合约，没有接入公共网络。每位访客使用独立测试账户，刷新页面即重置。</p><p>用林夏资助 0.2 ETH，点击「进入投票」，为任一 PR 投票，再切换到获胜开发者提现。若要体验退款，将出资改为 0.1 ETH，投票后点击「结束投票」。</p>')
    return
  }
  if(!data.network){
    dialog('连接钱包','<p>本页保留原来的演示记录。请在有钱包扩展的浏览器中打开钱包版。</p><a href="http://127.0.0.1:4176/">打开钱包版 →</a>')
    return
  }
  if(walletSession){
    dialog('已连接钱包',`<p class="address">${esc(walletSession.name)}<br>${walletSession.account}</p>
      <p>${live?'Ethereum Sepolia · 11155111':`本地链 ID ${Number(data.network.id)} · 仅测试 ETH`}</p>
      ${live && !walletSession.ready?'<button class="primary wide" data-act="network">切换至 Sepolia</button>':''}
      <button class="outline wide" data-act="copy" data-val="${walletSession.account}">复制钱包地址</button>
      <button class="plain wide" data-act="disconnect">${live?'断开连接':'断开本站连接，返回演示'}</button>`)
    return
  }
  window.dispatchEvent(new Event('eip6963:requestProvider'))
  choices=[...providers.entries()]
  if(!choices.length && window.ethereum?.request)choices=[[window.ethereum,'浏览器钱包']]
  dialog('连接钱包',choices.length?
    `<p>${live?'连接钱包后请使用 Ethereum Sepolia。每笔交易都需要你签名。':'选择扩展并授权地址。接下来会请求切换至 Fund a Fix 本地测试链，仅使用测试 ETH。'}</p>
     ${choices.map(([,name],i)=>`<button class="project" data-act="provider" data-val="${i}">${esc(name)}${icon('arrow')}</button>`).join('')}`:
    `<p>当前浏览器未检测到钱包扩展。用装有 MetaMask、Rabby 或其他 EVM 钱包的桌面浏览器打开下面的地址。</p>
     <input readonly value="${location.origin}"><button class="primary wide" data-act="copy" data-val="${location.origin}">复制网址</button>`)
}
function showPending(text){
  if(modal.open)$('#error').textContent=text
  else toast(text)
}
function showFailure(e){
  const message=e.code===4001?'已取消钱包请求':e.code===-32002?'请先处理钱包里已有的请求':
    e.code===4902?'请在钱包中添加对应网络':e.message?.length<130?e.message:live?'交易未完成，请检查余额、截止时间和 Sepolia 连接':'钱包操作失败，请检查钱包和本地网络'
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
  toast(live?'钱包已断开':data.roleBalances?'已断开，返回地址预览':'已返回演示账户')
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
  if(id.toLowerCase()!==data.network.id)throw Error('请切换到 Fund a Fix 投票链')
  const [genesis,accounts]=await Promise.all([
    provider.request({method:'eth_getBlockByNumber',params:['0x0',false]}),
    provider.request({method:'eth_accounts'})
  ])
  if(genesis?.hash!==data.network.genesis)throw Error(live?'请检查 Sepolia 网络设置':'本地网络不匹配，请检查钱包 RPC '+location.origin+'/rpc')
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
          chainId,chainName:live?'Ethereum Sepolia':'Fund a Fix Vote Local',rpcUrls:live?data.network.rpcUrls:[location.origin+'/rpc'],
          nativeCurrency:{name:live?'Sepolia Ether':'Test Ether',symbol:'ETH',decimals:18}
        }]})
        if(await provider.request({method:'eth_chainId'})!==chainId)await select()
      }
    }
    await verifyNetwork(session)
    session.ready=true
    toast(live?'钱包已连接 Ethereum Sepolia':'钱包已连接本地测试链')
  }catch(e){showFailure(e)}
  finally{
    busy=false
    session.switching=false
    refreshAfter=false
    refreshWallet()
  }
}
let lastRead=0,openCreate=false,updating=false
function showTransaction({key,hash},error={}){
  const message=error.reverted || error.unmatched || error.confirmed?error.message:'已提交，暂时无法确认结果。请重新查询，勿重复提交。'
  $('#transaction')?.remove()
  dialog(error.reverted?'交易已回滚':error.confirmed?'交易已确认':'核对交易',
    `<p>${esc(message)}</p>
     ${error.confirmed?`<p><a href="?bounty=${error.confirmed}">打开悬赏 →</a></p>`:''}
     ${error.reverted?'':`<button class="primary wide" data-act="recheck" data-val="${esc(key)}">重新查询交易</button>`}`)
  transactionLink(hash,'')
}
function transactionLink(hash,prefix='已提交 · '){
  if(!/^0x[0-9a-f]{64}$/i.test(hash))return
  $('#transaction')?.remove()
  const note=document.createElement('div')
  note.id='transaction'
  note.innerHTML=prefix+external('tx',hash,'查看交易')
  ;(modal.open?modal:document.body).append(note)
}
function clockText(){
  if(!['open','vote'].includes(data.phase))return '已结束'
  const until=data.phase==='open'?data.deadline:data.voteEnd
  const seconds=Math.max(0,until-data.now-Math.floor((Date.now()-lastRead)/1000))
  return seconds?'剩余 '+String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'):'等待区块确认'
}
function clockLabel(){return '<span id="clock">'+clockText()+'</span>'}
function landing(){
  const items=data.list
  $('#main').innerHTML=`
    <section class="hero intro">
      <div class="repo row">${icon('code')} GitHub 开源悬赏</div>
      <h1>一起出资，解决开源难题</h1>
      <p>为 GitHub Issue 筹集奖金，由赞助人投票选出最佳 PR。</p>
      <button class="primary" data-act="new">${icon('plus')}发起悬赏</button>
    </section>
    <section class="journey">
      <div>${icon('layers')}<strong>共同出资</strong><p>5 分钟内可追加出资，奖金由合约托管。</p></div>
      <div>${icon('pr')}<strong>提交 PR</strong><p>多人可提交方案，截止前可更新或撤回。</p></div>
      <div>${icon('check')}<strong>投票与领奖</strong><p>按出资比例投票 3 分钟，过半获胜，无人过半可退款。</p></div>
    </section>
    <section class="card directory">
      <div class="row heading"><h2>最近悬赏</h2><span>${external('address',data.network.factory,'链上合约')}</span></div>
      ${items.map(item=>`<a class="listing" href="?bounty=${item.id}"><div>${icon('code')} ${esc(item.url.split('/').slice(3,5).join('/'))} #${item.url.split('/').pop()}</div><strong>${esc(item.title)}</strong><span>${short(item.id)} ${icon('arrow')}</span></a>`).join('')||
      '<div class="empty">'+icon('pr')+'<h3>还没有公开悬赏</h3><p>从一个需要解决的 GitHub Issue 开始。</p><button class="outline" data-act="new">发布第一份悬赏</button></div>'}
    </section>`
}
async function syncPublic(){
  if(!data || busy || updating || document.hidden || modal.open)return
  const current=data, session=walletSession
  updating=true
  try{
    const next=await api({action:'state',address:current.address,viewer:session?.account})
    if(busy || modal.open || current!==data || session!==walletSession)return
    const changed=next.events?.[0]?.hash!==current.events?.[0]?.hash || next.phase!==current.phase ||
      next.list[0]?.id!==current.list[0]?.id || next.balance!==current.balance
    if(next.now<current.now)return
    if(next.now!==current.now)lastRead=Date.now()
    data=next
    if(changed){
      const amount=$('#amount')?.value
      if(next.phase==='vote' && current.phase==='open')tab=1
      render()
      if(amount!==undefined && $('#amount'))$('#amount').value=amount
    }
  }catch{toast('Sepolia 更新延迟，稍后自动重试')}
  finally{updating=false}
}
if(live){
  modal.addEventListener('cancel',()=>{openCreate=false})
  setInterval(()=>{if($('#clock'))$('#clock').textContent=clockText()},1000)
  setInterval(syncPublic,10000)
  document.addEventListener('visibilitychange',syncPublic)
  run('state',null,new URLSearchParams(location.search).get('bounty')||undefined)
}else run()
