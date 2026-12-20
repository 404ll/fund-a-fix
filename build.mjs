import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises'
import {build} from 'esbuild'

const compiler=process.env.VYPER || (existsSync('.venv/bin/vyper')?'.venv/bin/vyper':'vyper')
const [json,bytecode]=execFileSync(compiler,['-f','abi,bytecode','contracts/FundAFix.vy'],{encoding:'utf8'}).trim().split('\n')
const local=process.argv.includes('--local')
const dir=local?'dist-local':'dist'
const script=local?'evm':'sepolia'
await mkdir(dir,{recursive:true})
await build({entryPoints:[local?'browser-chain.mjs':'sepolia-chain.mjs'],bundle:true,platform:'browser',minify:true,
  define:local?{COMPILED_CONTRACT:JSON.stringify({abi:JSON.parse(json),bytecode})}:{CONTRACT_ABI:json},outfile:dir+'/'+script+'.js'})
for(const file of ['style.css','app.js','hero.svg','logo.svg'])await copyFile('web/'+file,dir+'/'+file)
let html=(await readFile('web/index.html','utf8'))
  .replace('<script src="/app.js"', '<script src="/'+script+'.js" defer></script>\n<script src="/app.js"')
  .replace('Anvil 本地链',local?'浏览器 EVM':'Ethereum Sepolia')
  .replace('正在读取本地合约…',local?'正在加载…':'正在读取 Sepolia 悬赏…')
if(local)html=html.replace('连接钱包','演示说明')
else html=html.replace('<body>','<body class="sepolia">').replace('<div class="logo">','<a class="logo" href="/">').replace('Fund a Fix</div>','Fund a Fix</a>')
await writeFile(dir+'/index.html',html)
