# ShopPrism

**电商商品素材与评价数据工作台** · Manifest V3 浏览器扩展

[![version](https://img.shields.io/badge/version-1.27.5-1a1d21)](https://github.com/monagisa/shop-prism/releases)
[![manifest](https://img.shields.io/badge/Manifest-V3-0f1115)](https://developer.chrome.com/docs/extensions/develop/migrate)
[![license](https://img.shields.io/badge/license-MIT-22c55e)](./LICENSE)

在电商平台的商品详情页右侧注入一个素材面板，集中呈现当前页面的商品字段、主图、主图视频、SKU 图、详情图、完整评价与买家秀，并支持批量导出。

商家后台与列表页则自动切换为数据面板，可将页面内的表格导出为 CSV。

所有数据均取自当前页面已加载的内容与平台公开接口，**不经过任何第三方服务器**。

![商品面板](docs/screenshot-panel.png)

---

## 功能

- **商品信息** — 店铺、商品 ID、已售、SKU 数、销售额估算、评价数、好评率、收藏人数、问大家人数、付款人数、规格、发货地；数值单位自动补齐，无法获取的字段显示 `—`
- **素材下载** — 主图 / 主图视频 / SKU 图 / 详情图四组，逐张勾选、打包下载，附商品信息 CSV 导出
- **商品评价** — 打开工作台自动采集（首屏约 550 条，可在末页继续加载），13 列表格支持排序、日期与 SKU 筛选、全文搜索、批量下载
- **评价分析** — 好中差结构与趋势、SKU 差评率、问题关键词
- **SKU 分析** — 规格维度勾选、占比饼图、时间轴、SKU 明细
- **词频分析** — Canvas 词云与词频排行，占位文案自动剔除，可导出图片
- **买家秀下载** — 按 SKU / 日期归类，图片尺寸可选原图或 800px
- **店铺档案** — 综合体验星级、宝贝质量 / 物流速度 / 服务保障评分、店铺标签
- **店铺榜单** — 店铺商品列表，按销量、收藏排序

### 商品信息

![](docs/screenshot-info.png)

### 商品评价

打开工作台后自动采集，底部显示 `已成功加载：N/M 条数据`；右侧翻页仅用于浏览已采集的数据。

![](docs/screenshot-rates.png)

### 评价分析

![](docs/screenshot-analysis.png)

### SKU 分析

![](docs/screenshot-sku.png)

### 下载筛选

按 SKU、评价类型、评价时间三个维度叠加筛选，仅影响批量下载与导出，设置保存在本地。

![](docs/screenshot-dlset.png)

### 下载任务

分阶段进度（下载 → 打包 → 保存）、逐文件状态、失败重试，失败项降级为 `原名(请自行下载).txt`。

![](docs/screenshot-modal-progress.png)

![](docs/screenshot-modal-done.png)

### 店铺档案

![](docs/screenshot-shopcard.png)

---

## 安装

1. 取一份源码（二选一）：
   - 点右上角 **Code → Download ZIP**，解压后得到 `shop-prism-main/`，目录内应直接看到 `manifest.json`
   - 或 `git clone https://github.com/monagisa/shop-prism.git`，再 `cd shop-prism`
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`）
3. 开启右上角「开发者模式」
4. 点击「加载已解压的扩展程序」，选择该目录

> 本仓库不再为每个版本上传打包好的 zip，版本差异见 `CHANGELOG.md`，
> 历史版本按 `git tag` 检出。

要求 Chrome / Edge 104 及以上。更新扩展后需重新加载扩展并刷新商品页。

---

## 使用

### 素材面板

在商品详情页右侧自动出现，支持折叠与拖动调整位置，状态与位置保存在本地。

面板分三部分：商品信息、工具箱、图片分组。勾选所需图片后点击「下载所选」或「下载全部」，多文件自动打包为 ZIP。

### 评价工作台

点击面板上的「评价」进入，包含四个标签页：评价与买家秀下载、评价分析、SKU 分析、词频分析。

评价数据按平台接口分页拉取，支持按 SKU、评价类型、评价时间叠加筛选后批量下载买家秀。

### 数据面板

在商家后台或列表页自动出现。扫描当前页所有表格，支持单表复制（TSV）、单表导出 CSV、全部合并导出。

后台页面多为异步渲染，表格出现后会自动补扫。任意页面附加 `?sp_data=1` 可强制开启数据面板。

素材页若非详情页（如搜索页、列表页），会自动降级为数据面板，而非显示空面板。

### 工具栏弹窗

点击扩展图标弹出，包含三部分：

1. **当前页状态** — 识别到面板时显示「素材面板已就绪」，加载中提供「刷新」，不支持时说明应访问的页面类型
2. **常用平台** — 6 个常用平台入口，其余收进「更多平台」
3. **商家后台** — 10 个后台入口，默认折叠

---

## 支持平台

素材面板与数据面板的路由由 `source/adapters/registry.js` 统一管理（49 条规则，覆盖 285 个 host 片段）。

### 素材面板

| 平台 | 详情页 |
| --- | --- |
| 淘宝 / 天猫 | `item.taobao.com/item.htm?id=…`、`detail.tmall.com/item.htm?id=…`，含天猫超市、天猫国际、大药房、飞猪 |
| 京东 | `item.jd.com/<ID>.html`、`item.jd.hk`、`i-item`、`ic-item`、`npcitem.jd.hk`，含京东大药房、京东健康 |
| 1688 | `detail.1688.com/offer/<ID>.html`、`m.1688.com/offer/…` |
| 拼多多 | `mobile.yangkeduo.com/goods.html?goods_id=…`、`pifa.pinduoduo.com/goods/<ID>` |
| 小红书 | `www.xiaohongshu.com/goods-detail/<ID>` |
| 跨境 | Temu、eBay、Shopee、Lazada、Ozon、速卖通、阿里巴巴国际站、TikTok Shop |
| 国内批发 / 垂类 | 17货源（17zwd）、聚衣网、新款网、找家纺、苏宁易购、当当网、59货源、童商网、唯品会、义乌购、义乌小商品城 |
| 其他 | 纺织宝、3e3e、微商赢、慧聪，以及通用兜底规则 |

国内批发 / 垂类站点由 `source/adapters/domestic.js` 统一处理（一张配置表，按 host 选规则）。
规则参考店透视 `other_platform_detail` 模块的采集器逐站核对后用我们的格式重写；
纯 DOM 解析，不依赖它的 `#data-show[data-product_id]` 和 `/default/product/show_info` 接口，
因此不需要登录态与 cookie，代价是没有它的颜色/尺码 SKU 笛卡尔组合（我们只取参数表 `pairs`）。

已真机跑通：17货源（6 主图 / 25 详情图 / 标题 / 店铺 / 发货地 / 价格区间）。
苏宁、当当、找家纺因登录态 / 滑动验证 / 雷池 WAF，本机未能验证。

### 商品列表面板

搜索页、店铺页、类目页不是商品详情页，页面上的商品是几十张卡片而不是表格，
所以单独用一套「链接反推卡片」的扫描逻辑（`source/adapters/list.js`）。

| 平台 | 页面 |
| --- | --- |
| 1688 | `s.1688.com` 搜索页、`search.1688.com`、`1688.com/page/offerlist`、1688 首页 |
| 淘宝 / 天猫 | `s.taobao.com/search`、店铺页 `search.htm` / `category.htm`、店铺首页 |
| 京东 | `search.jd.com`、`list.jd.com`、`mall.jd.com` 店铺页 |

能导出所选商品的 CSV 或 xlsx（ID / 标题 / 价格 / 销量 / 店铺 / 主图 / 链接），也能打包下载所选商品的主图。
只扫当前已渲染的卡片，不滚动页面；用户滚动加载更多后点面板上的「刷新」即可。

订单页（`trade.taobao.com/trade/itemlist`、`order.1688.com/order/`）走同一套扫描器，
只是面板标题换成「订单商品」——订单列表同样是 div 卡片，数据面板的 `<table>` 扫描拿不到。

### 同款货源按钮

照店透视 AllTrigger 模块的 21 组 `selectorGroups` 完整移植（`source/adapters/similar.js`）。
在支持平台的搜索页 / 列表页 / 详情页商品卡片上挂一个「同款」按钮，点击跳小天铺货。
规则覆盖 Allegro、蝉妈妈、TikTok Shop 达人后台、飞瓜、美客多，另有通用兜底。
跳转参数与反编译原文一致：`itemUrls=<图片URL>`，飞瓜另带 `&platform=dd`；
三种跳转类型（小天分销 / 小天铺货 / 小天ERP）都实现了。
异步渲染的站点由 MutationObserver 自动补挂。这个按钮与素材采集完全独立。

### 统一商品模型

国内批发适配器额外输出 `product` 字段（`source/adapters/model.js`），结构与店透视一致：

```
productId / productUrl / title / sellerName / categoryId / categoryNamePath
attributes: [{name, values}]
skus: [{skuId, price, stock, imageUrl, specs:[{name, values}]}]
mainImages / detailImages / min_price / max_price / sale_region
```

接口采集（`source/adapters/collectors.js`）按反编译原文实现了 4 个独立采集器：

| 平台 | 接口 | 鉴权 |
| --- | --- | --- |
| 59货源 | `POST api.59ds.com/api/ware/info/` | `Admin-Token` |
| 找家纺 | `api.zhaojiafang.com/v1/goods/goodsdetailnew/<id>` | MD5 签名（固定盐） |
| 苏宁易购 | `icps.suning.com/.../getAllPriceFourPage/...` JSONP | 页面内嵌 config |
| 当当网 | `product.dangdang.com/index.php?r=callback/...` JSONP | 页面内嵌 `prodSpuInfo` |

另有 17zwd 老模板的 `show_info` + `get_description`（需 `#data-show`）。
全部输出同一份模型；接口不可用（未登录 / WAF）时退回纯 DOM。

新版 17zwd 已移除 `#data-show`，走 DOM 兜底。

评价、买家秀、店铺档案依赖平台登录态与对应接口，未登录时相关入口会给出提示。

### 数据面板

抖店、拼多多商家、生意参谋、电商罗盘、千牛、京麦、1688 工作台、万相台、千川、百应、灰豚、
小红书商家后台等 **21 条规则**。

这些页面不提供商品素材，面板仅提供表格导出。

---

## 数据来源

| 数据 | 来源 |
| --- | --- |
| 标题 / 店铺 / 规格 / 发货地 | 页面 DOM 与内嵌 JSON，多选择器兜底 |
| 价格 / 已售 / SKU 数 | 页面内嵌数据（`priceVO` 等） |
| 收藏人数 / 好评率 / 店铺评分 | `mtop.taobao.detail.getdetail`、`rateVO` / `storeCardVO` |
| 完整评价 | 淘宝 `mtop.taobao.rate.detaillist.get`、京东 `club.jd.com`、1688 `mtop…queryItemRatedListV2`、拼多多 `GET /proxy/api/reviews/{id}/list` |
| 详情图 | 淘宝 mtop descV8、京东 `api.m.jd.com/description/channel`、1688 描述页 HTML、拼多多与 Temu 页面 DOM |
| 小红书商品数据 | 商城接口 `/api/store/jpd/edith/detail/h5/toc`（签名由页面 `window._webmsxyw` 提供） |
| 列表页商品 | 页面 DOM：从商品详情链接往上找到卡片容器，再抽图/价/标题/销量/店铺 |
| 规格 / 发货地 / 货号 | 参数表 `<tr>/<dt>/<li>` 与图标标签式 `<i>发货</i><div>…</div>`（`fieldByLabel`） |
| xlsx 导出 | `core/xlsx.js` 自写 OOXML，复用 zip.js 打包，无需 SheetJS |

---

## 隐私

- 所有解析在浏览器本地完成，不上传商品、评价、店铺或账号数据
- 扩展不接入自有服务端，无统计上报
- 登录态由浏览器自身管理，扩展仅以当前页面身份调用平台接口

---

## 设计原则

**一、不干扰宿主页面**

扩展不滚动、不点击宿主页面，不修改页面内容。缺失的数据通过平台接口补齐；用户自行滚动后，页面 DOM 中的懒加载属性会自然出现，面板重新采集时即可读取。

**二、接口优先，DOM 兜底**

平台提供接口时优先调用，可获取更完整、更稳定的数据；接口不可用时回退到 DOM 解析。

**三、无法获取时显示 `—`，不做推测**

字段取不到时留空并显示 `—`，不使用估算值填充，避免产生误导。

---

## 已知限制

| 项 | 说明 |
| --- | --- |
| 抖音 | 平台不向网页开放商品数据：详情页对所有网页访问者均跳转 APP 扫码，接口需 `bdms` 风控签名，精选联盟后台需达人账号。插件在抖音页面不注入面板，仅提示原因 |
| 拼多多 H5 主图 | 轮播仅渲染当前帧，SSR 只提供 1~2 张，其余位于加密接口中 |
| 拼多多评价类型 | 该接口不返回星级，评价类型统一为「未标注」，好评率不可计算 |
| 小红书 | 素材已真机跑通（标题/店铺/已售/规格/主图/详情图）；商品评价页面本身不展示，暂未支持 |
| 部分跨境站点 | 反爬策略较强，尚未全部完成真机验证 |
| 店铺榜单 | 展示页面可见的累计值；近 30 天聚合数据属服务端指标，不在网页端提供 |

---

## 开发

各平台实现细节、版本变更与历史取舍见 [CHANGELOG.md](./CHANGELOG.md)。

```
manifest.json            扩展声明
popup.html / popup.js    工具栏弹窗
script/                  内容脚本引导器与后台服务
source/adapters/         各平台适配器与路由注册表
source/page/             注入页面主世界的签名与数据桥
source/core/             采集、评价、下载、打包、存储
source/ui/               面板与各类弹窗
page/                    评价工作台
```

设计取舍：

- 不引入前端框架，面板与工作台均为原生 DOM，安装包维持在 1 MB 以内
- 不依赖 JSZip，ZIP 打包由 `source/core/zip.js` 自行实现（STORE 模式）
- 媒体下载统一经后台抓取，规避跨域与图片防盗链
- 图表使用手写 SVG，不引入 echarts 等图表库

---

## 许可

[MIT](./LICENSE)
