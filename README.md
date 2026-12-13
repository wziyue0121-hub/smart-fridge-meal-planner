# Smart Fridge · Group 13

## 直接打开
保留整个文件夹，双击 index.html 即可使用，无需联网或安装 Node。离线入口为 offline.js。请使用允许本地存储的浏览器。文件路径、浏览器或访问方式变化时，原有数据可能不共享。

## 开发与测试
修改 JS 或 JSON 后，运行 npm.cmd run build（首次需联网获取 esbuild） 更新 offline.js 并一起提交。不要直接修改打包文件。HTTP 模式直接使用源码。


安装 Node.js 20 或以上版本。在包含 `package.json` 的项目根目录打开 PowerShell：

```powershell
npm.cmd start
npm.cmd test
```

`start` 启动本地网页，打开 <http://127.0.0.1:8000>。服务运行时可以在另一个终端执行 `test`，它会用 Node 内建的测试运行器检查 UC-01～UC-08 以及快捷操作。运行网页无需第三方依赖。macOS 和 Linux 用 `npm start`、`npm test`。

## 演示

- **载入演示数据**会替换当前库存、清空购物清单，保留自定义菜谱。**清空数据**会清除当前浏览器里的库存、清单、自定义菜谱和临期设置。
- **检查库存 / 生成购物清单**只按相同食材和单位计算，遇到单位冲突时提示人工核对。生成清单只会保存缺料结果。
- **快捷操作（v2 扩展）**中可以勾选已购食材，填共用到期日期后批量入库。确认做菜会先检查整组菜所需库存，然后优先扣减最早到期的可用批次，到期日相同则按录入顺序扣减。

## 验收与复现

- [测试与验收记录](TEST_REPORT.md)列出白盒分支、黑盒操作、原始需求与未完成的真人测试。[影响评估](ETHICS_AND_LEGAL.md)说明本地存储、AI 插图及来源登记。
- 在项目根目录运行 `npm.cmd test` 和 `npm.cmd run test:coverage`。本次覆盖率使用 Node 26.13.1。浏览器测试需要另备 Edge 和 Playwright，运行网页本身不需要它们。
- 如果 Playwright 已装在独立工具目录，可在 PowerShell 将 `$env:NODE_PATH` 指向该目录下的 node_modules，再运行 `npm.cmd run test:browser`。测试自动启动本机 19893 端口并关闭服务，使用独立浏览器环境。修改源码后先执行 `npm.cmd run build`。
- 菜谱依次按临期食材种类多、缺料种类少、菜谱 ID 升序排列。购物清单只在主动生成时重算，已购入库会移除对应行。库存改变后请根据提示复核，不要直接按旧数量采购。
