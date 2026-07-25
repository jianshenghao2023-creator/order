# 中国船厂接单查询

这是一个手机端优先的纯静态查询页面，用于检索 2023 年以来的新船订单数据。页面直接读取随站点发布的 `orders-data.json`，不需要登录 OpenAI 或其他账号；部署到 GitHub Pages 后，任何人都可以直接访问。

## 查询方式

- 在搜索框输入多个关键词，空格、逗号或顿号分隔，页面会按“同时命中”筛选。
- 可切换 `订单`、`单厂`、`集团` 三个视图。
- 可按集团、船型、新闻核对状态筛选。
- 支持搜索集团、船厂、船东、船型、规格、年份、来源和核对依据标题。

## 数据更新

先运行 `scripts/build_orders_data_2023.py` 从 `最终订单多口径统计视图.xlsx` 生成 `orders-data.json`，然后运行 `npm run build` 生成 `dist` 静态发布目录。

## GitHub Pages

本目录已经包含 `.github/workflows/deploy-pages.yml`。推送到 GitHub 仓库的 `main` 分支后，GitHub Actions 会把当前目录发布到 `gh-pages` 分支。仓库设置中把 Pages 来源设为 `gh-pages` 分支即可公开访问。
