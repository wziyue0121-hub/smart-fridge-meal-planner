# Smart Fridge 在线站点

本目录保存已发布站点的前端、Cloudflare Worker、D1 迁移和菜谱助手测试。源码来自站点提交 `b25484937dc57e5f15027e9bb4b258abc980531f`。

- `web/` 包含登录页、库存页面、DeepSeek 菜谱助手和 PWA 资源。
- `worker/` 包含会话、库存、限流和 DeepSeek 服务端接口。
- `drizzle/` 包含数据库结构迁移。实际账户、库存及机密值由托管环境保存。

从本目录使用 Node.js 22.13 或更新版本构建和运行模拟测试。

```sh
node worker/build.mjs
node qa/recipe-assistant.mjs
```

在托管站点的设置中将 `DEEPSEEK_API_KEY` 配置为服务器机密。用现有站点部署时，继续使用其原有 `DB` 绑定和部署设置。
