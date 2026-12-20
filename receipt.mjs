import {isAddressEqual,parseEventLogs} from 'viem'

const events={
  create:'Created',fund:'Funded',submit:'Submitted',updateCommit:'CommitUpdated',
  updatePR:'Replaced',withdrawPR:'Retracted',vote:'Voted',withdraw:'Withdrawn',refund:'Refunded'
}

// Smart wallets may route a call through another contract. Verify the effect
// emitted by our registry or the selected bounty, never the router's own logs.
export function confirmedAddress(abi,receipt,hash,{from,to,action,args,value}){
  if(receipt.status!=='success' || receipt.transactionHash.toLowerCase()!==hash.toLowerCase())return
  const logs=receipt.logs.filter(log=>!log.removed && isAddressEqual(log.address,to))
  const matches=parseEventLogs({abi,logs,eventName:events[action],strict:true}).filter(({args:a})=>{
    if(action==='create')return isAddressEqual(a.creator,from) && a.metadata===args[1] && JSON.parse(a.metadata).url===args[0]
    if(!isAddressEqual(a.actor,from))return false
    switch(action){
      case 'fund':return a.amount===BigInt(value)
      case 'submit':
      case 'updateCommit':return a.pr===args[0] && a.sha===args[1]
      case 'updatePR':return a.previous===args[0] && a.pr===args[1] && a.sha===args[2]
      case 'withdrawPR':
      case 'vote':return a.pr===args[0]
      case 'withdraw':
      case 'refund':return a.amount>0n
      default:return false
    }
  })
  if(matches.length===1)return action==='create'?matches[0].args.bounty:to
}
