// Keep unlocked Anvil accounts and development methods off the wallet RPC endpoint.
const allowed=new Set([
  'eth_chainId','eth_blockNumber','eth_getBalance','eth_getCode','eth_call','eth_estimateGas',
  'eth_getBlockByNumber','eth_getBlockByHash','eth_getTransactionByHash','eth_getTransactionReceipt',
  'eth_getTransactionCount','eth_getLogs','eth_getStorageAt','eth_gasPrice','eth_feeHistory',
  'eth_maxPriorityFeePerGas','eth_sendRawTransaction','eth_createAccessList','eth_blobBaseFee',
  'net_version','net_listening','web3_clientVersion','eth_syncing'
])
export async function walletRpc(req,res,client,host){
  const origin=req.headers.origin
  if(origin && origin!=='http://'+host && !/^(chrome|moz)-extension:\/\/[a-z0-9-]+$/.test(origin)){
    return res.writeHead(403).end()
  }
  if(origin)res.setHeader('Access-Control-Allow-Origin',origin)
  res.setHeader('Access-Control-Allow-Headers','Content-Type')
  res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
  if(req.method==='OPTIONS')return res.writeHead(204).end()
  if(req.method!=='POST')return res.writeHead(405).end()
  let text=''
  for await(const chunk of req.setEncoding('utf8')){
    text+=chunk
    if(text.length>300000)return res.writeHead(413).end()
  }
  const input=JSON.parse(text)
  async function call({method,params=[],id}){
    const base={jsonrpc:'2.0',id}
    if(!allowed.has(method))return {...base,error:{code:-32601,message:'Unsupported method'}}
    try{return {...base,result:await client.request({method,params})}}
    catch(e){return {...base,error:{code:e.cause?.code??-32000,message:e.shortMessage||'RPC failed',data:e.cause?.data}}}
  }
  if(Array.isArray(input)&&input.length>50)return res.writeHead(413).end()
  res.setHeader('Content-Type','application/json')
  res.end(JSON.stringify(Array.isArray(input)?await Promise.all(input.map(call)):await call(input)))
}
