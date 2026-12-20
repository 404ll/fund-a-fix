# Fund a Fix

**项目简介**　让开源用户共同为 GitHub Issue 出资，通过加权投票选出最佳 PR，由获胜开发者从 Vyper 合约领取奖金。

**项目类别**　公共物品资助（Public Goods Funding） · 开发者工具（Developer Tools） · 链上治理

## 项目说明

许多用户遇到同一个开源问题，却很难独自承担解决它的费用。Fund a Fix 把这些需求聚合成一份悬赏。发起人填写 GitHub Issue 和验收标准，赞助人可以持续追加出资。多名开发者并行提交方案，赞助人可以通过锁定的 Commit SHA 审阅确定的版本，随后按累计出资投票。获胜者自行领取奖金，无人过半时赞助人各自取回出资。

[打开应用（Vercel Preview）](https://fund-a-cl8nm71hr-elemens-projects.vercel.app) · [Sepolia 创建合约](https://sepolia.etherscan.io/address/0x861020181121cAf80052fab31bd7CaB490fbeA6f) · [部署交易](https://sepolia.etherscan.io/tx/0xbe31c2bf5d896dc5b0fc3fd5f7fdca04387f2476b3eb115beb5e05a13d2d940e)

## Ethereum Sepolia

- 链 ID 为 11155111。创建合约地址为 `0x861020181121cAf80052fab31bd7CaB490fbeA6f`，部署区块为 12375091。仅使用 Sepolia ETH。
- 打开应用，连接钱包，点击「发起悬赏」。每次创建会生成一个独立托管资金的代理合约，计时从创建交易上链开始。请预先准备好公开 Issue、同仓库的候选 PR 和参与钱包。
- 钱包可能通过中间合约转发请求。页面会核对交易哈希、目标合约发出的事件、操作地址和对应参数。如果看到「核对交易」，点击「重新查询交易」即可读取原交易，无需再次签名。刷新或关闭页面后，先在 Etherscan 和最近悬赏中核对结果，避免重复提交。
- 进入悬赏后复制浏览器地址即可分享。首页列出最近 24 份悬赏，早期悬赏可通过保存的 `?bounty=合约地址` 链接访问。标题、说明、验收标准和钱包活动公开上链，请勿填写敏感信息。
- 例如三位赞助人分别出资 0.004、0.0035 和 0.0025 Sepolia ETH。第一位和第三位投同一个 PR，该方案即以 65% 的支持率胜出。需为每笔操作预留网络费用。请在截止前留出区块确认时间。

## 如何决定获胜方案

1. 创建后开放 5 分钟。出资可追加，多个 PR 并行提交，提交不会提前结束集资。一个钱包地址在同一悬赏中只能有一个有效 PR，每个 PR 编号只能由一个有效地址占用。同一地址不能同时出资和参赛。
2. 截止时锁定总额、候选名单和已登记的 Commit SHA，进入 3 分钟投票期。每位出资人只能投一次，票权为累计出资，可选一个 PR 或全部拒绝。
3. 单个 PR 票数严格超过总出资的一半即胜出，立即停止投票，只有该 PR 的提交地址能一次性领取全部奖金。弃权和拒绝票均计入总出资。合约以 wei 精确判定，页面显示两位小数，临近过半时用 >50% 或 <50% 标明方向。
4. 投票期满无人过半，每位赞助人自行领取原额退款。恰好 50%、无人提交和全部拒绝都不会触发奖金支付。

## 更新参赛版本

开发者在「候选 PR」中管理自己的方案。每次登记均需签名。

- **更新版本**会为同一个 PR 重新读取并登记提交。向 GitHub 推送新代码后，需要在截止前点击更新，并等待交易成功。
- **替换 PR** 会在一笔交易内移除旧候选、登记新 PR 和 SHA。如果替换失败，原方案保持有效。
- **撤回参赛** 会释放 PR 编号并保留历史记录。截止前可以重新报名。
- 投票开始时，合约禁止变更，冻结最后一次成功登记的版本。「查看参赛代码」始终指向该提交。点击 PR 编号可以查看之后的 GitHub 变动。

自建项目在提交、更新和替换时由浏览器调用 [GitHub 公开 PR API](https://docs.github.com/en/rest/pulls/pulls#get-a-pull-request)，校验仓库和 PR 编号，读取 `head.sha`。不支持私有仓库。请求失败时不会覆盖原记录。没有后台同步服务，锁定的是登记版本，不能保证它与截止那一刻的 GitHub 分支顶端一致。

## 构建和验证

需要 Node 22、Python 3.11、Vyper 0.4.3。运行自动化验证还需 Foundry 的 Anvil 和 Chrome。

```sh
python3.11 -m venv .venv
.venv/bin/python -m pip install vyper==0.4.3
npm ci
npm run build
python3 -m http.server 4180 --bind 127.0.0.1 --directory dist
```

`dist` 只发布静态资源，钱包在浏览器扩展中签名，应用不需要保存私钥。客户端校验网络和创建合约代码，从链上读取悬赏与交易记录。开发环境可以用以下命令验证。

```sh
npm test
node sepolia-test.mjs
npm run build:local
node smoke.mjs
node wallet-test.mjs
```

`sepolia-test.mjs` 将打包后的前端接到隔离链验证全流程，不向 Sepolia 广播交易。旧版 `npm start` 使用独立 Anvil 开发环境，`npm run build:local` 生成离线版本到 `dist-local`，仅这两个环境使用 14 天与 3 天的可快进时限。五地址本地开发模式通过 `npm run start:wallets` 启动，仅读取用户目录 `~/.config/fund-a-fix/roles.json` 中的公开地址字段 lin、chen、alex、Mia 和 payer。

## 边界

合约未经审计，不用于主网资产。合约按地址识别参与者，不能证明 GitHub 作者归属、代码质量或合并状态。审阅时请核对作者及提交内容。合约仅根据赞助投票结算，退款与领奖均需主动发起。
