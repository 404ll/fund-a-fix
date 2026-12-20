import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises'
import {build} from 'esbuild'

const compiler=process.env.VYPER || (existsSync('.venv/bin/vyper')?'.venv/bin/vyper':'vyper')
const [abi,bytecode]=execFileSync(compiler,['-f','abi,bytecode','contracts/FundAFix.vy'],{encoding:'utf8'}).trim().split('\n')
await mkdir('dist',{recursive:true})
await build({entryPoints:['browser-chain.mjs'],bundle:true,platform:'browser',minify:true,
  define:{COMPILED_CONTRACT:JSON.stringify({abi:JSON.parse(abi),bytecode})},outfile:'dist/evm.js'})
for(const file of ['style.css','app.js','hero.svg','logo.svg'])await copyFile('web/'+file,'dist/'+file)
const html=(await readFile('web/index.html','utf8'))
  .replace('<script src="/app.js"', '<script src="/evm.js" defer></script>\n<script src="/app.js"')
  .replace('Anvil 本地链','浏览器 EVM').replace('连接钱包','演示说明')
await writeFile('dist/index.html',html)
