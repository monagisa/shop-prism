# ShopPrism

**电商商品素材与评价数据工作台** · Manifest V3 浏览器扩展

[![version](https://img.shields.io/badge/version-1.17.0-0551fd)](https://github.com/monagisa/shop-prism/releases)
[![manifest](https://img.shields.io/badge/Manifest-V3-0f1115)](https://developer.chrome.com/docs/extensions/develop/migrate)
[![license](https://img.shields.io/badge/license-MIT-22c55e)](./LICENSE)

在淘宝/天猫、京东、1688、抖店、拼多多的商品详情页右侧挂一个面板，把这一页的商品字段、主图、视频、SKU 图、详情图、完整评价、买家秀、店铺数据一次收拢，并导出为文件。

数据全部来自当前页面已加载的内容与平台公开接口，不经过任何第三方服务器。

![商品面板](docs/screenshot-panel.png)

---

## 功能

- **商品信息** — 店铺、宝贝 ID、已售、SKU 数、销售额估算、评价数、好评率、收藏人数、问大家人数、付款人数、规格、发货地；数值单位自动补齐，拿不到的字段显示 `—`
- **素材下载** — 主图 / 主图视频 / SKU 图 / 详情图四组，逐张勾选、打包下载，附商品信息 CSV 导出
- **商品评价** — 打开即按接口总页数自动采集全部评价，13 列表格支持排序、日期与 SKU 筛选、全文搜索、批量下载
- **评价分析** — 好中差结构与趋势、SKU 差评率、问题关键词
- **SKU 分析** — 规格维度勾选、占比饼图、时间轴、SKU 明细
- **词频分析** — Canvas 词云 + 词频排行，占位文案自动剔除，可导出图片
- **买家秀下载** — 按 SKU / 日期归类，图片尺寸可选原图或 800px
- **店铺档案** — 综合体验星级、宝贝质量 / 物流速度 / 服务保障评分、店铺标签
- **店铺榜单** — 店铺商品列表，按销量、收藏排序

### 商品信息

![](docs/screenshot-info.png)

### 商品评价

打开工作台后自动采集，底部显示 `已成功加载：N/M 条数据`；右侧翻页只用于浏览已采集的数据。

![](docs/screenshot-rates.png)

### 评价分析

![](docs/screenshot-analysis.png)

### SKU 分析

![](docs/screenshot-sku.png)

### 下载筛选

按 SKU、评价类型、评价时间三个维度叠加筛选，只影响批量下载与导出，设置存本地。

![](docs/screenshot-dlset.png)

### 下载任务

分阶段进度（下载 → 打包 → 保存）、逐文件状态、失败重试，失败项降级为 `原名(请自行下载).txt`。

![](docs/screenshot-modal-progress.png)

![](docs/screenshot-modal-done.png)

### 店铺档案

![](docs/screenshot-shopcard.png)

---

## 安装

1. 下载 [Release](https://github.com/monagisa/shop-prism/releases) 中的 zip 并解压（目录内应直接看到 `manifest.json`）
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`）
3. 开启右上角「开发者模式」
4. 点击「加载已解压的扩展程序」，选择解压后的目录

要求 Chrome / Edge 104+。更新扩展后需重载扩展并刷新商品页。

---

## 支持页面

| 平台 | 详情页 |
| --- | --- |
| 淘宝 / 天猫 | `item.taobao.com/item.htm?id=…`、`detail.tmall.com/item.htm?id=…` |
| 京东 | `item.jd.com/…html` |
| 1688 | `detail.1688.com/offer/…html` |
| 抖店 | `haohuo.jinritemai.com/views/product/detail?id=…` |
| 拼多多 | `mobile.yangkeduo.com/goods.html?goods_id=…` |

评价、买家秀、店铺档案依赖登录态与平台接口。

---

## 数据来源

| 数据 | 来源 |
| --- | --- |
| 标题 / 店铺 / 规格 / 发货地 | 页面 DOM 与内嵌 JSON，多选择器兜底 |
| 价格 / 已售 / SKU 数 | 页面 `priceVO` 等内嵌数据 |
| 收藏人数 / 好评率 / 店铺评分 | `mtop.taobao.detail.getdetail`、页面 `rateVO` / `storeCardVO` |
| 完整评价 | 淘宝 `mtop.taobao.rate.detaillist.get`、京东 `club.jd.com` 评价接口 |
| 评价类型 | 接口 `rateType`；缺失时按评价文本兜底判定 |

口径说明：`付款人数`在淘宝/天猫等同「已售」；`月收货人数`属服务端 30 天聚合数据，取不到时显示 `—`。

---

## 架构

```
manifest.json      MV3 声明
script/            content script（路由、适配器注入、页面桥）与 service worker（抓取、下载）
source/adapters/   五个平台适配器
source/core/       采集、下载、ZIP、评价接口、本地存储
source/ui/         面板、下载弹窗、大图预览、买家秀、店铺档案、店铺榜单
page/              评价工作台（四标签页）、Canvas 词云
```

设计取舍：

- 不引入前端框架，面板与工作台均为原生 DOM，安装包保持在 1 MB 量级
- 不依赖 JSZip，ZIP 打包由 `source/core/zip.js` 实现（STORE 模式）
- 媒体下载统一经 background 抓取，绕开 CORS 与图片防盗链
- 评论视频在商品页内播放：CDN 校验 referer，扩展页直连会卡在 `readyState=0`

---

## 已知限制

- 京东新版详情图由 `api.m.jd.com` 带签名异步加载，前端抓不到
- 淘宝/天猫类目只拿到类目 ID，中文名需要离线类目表
- `月收货人数` 需要服务端聚合，页面未暴露
- 抖店、拼多多的适配为通用实现，选择器可能随站点改版失效
- 部分接口需要登录态，未登录时字段显示 `—`

---

## 开发

```bash
node tools/gen-icon-prism.js            # 生成图标
node tools/load-ext.js "<扩展目录>" 9222  # CDP 重载扩展
node tools/serve.js                     # 本地联调页 http://localhost:8899/fixture.html
node tools/_test-topwords.js            # 词频算法单测
```

---

## 许可

[MIT](./LICENSE)
