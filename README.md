# ShopPrism

**电商商品素材与评价数据工作台** · Manifest V3 浏览器扩展

[![version](https://img.shields.io/badge/version-1.30.0-2563eb)](https://github.com/monagisa/shop-prism/releases)
[![manifest](https://img.shields.io/badge/Manifest-V3-0f172a)](https://developer.chrome.com/docs/extensions/develop/migrate)
[![license](https://img.shields.io/badge/license-MIT-10b981)](./LICENSE)

在电商平台的商品详情页右侧注入轻盈通透的浅色素材与选品面板，集中呈现当前商品核心 KPI、数据变化监控、中文类目与商品参数、完整 SKU 价格库存矩阵、主图/视频/详情长图拼接、**多目标平台「发品素材包」工作台**、完整评价、问大家与买家秀，并支持多表 XLSX 批量导出。

搜索列表页与淘宝首页自动开启「市场与列表」面板（支持无限滚动增量采集、主图对比墙、销量头部集中度、标题高频卖点词与查排名）；商家后台自动切换为多表导出与参谋本地解密面板。

所有数据均取自当前页面已加载的内容与平台公开接口，**全本地解析、零账号依赖、不经过任何第三方服务器**。

<img src="docs/screenshot-panel.png" alt="商品面板" width="320" />

---

## 功能

- **多目标「发品素材包」工作台（v1.30.0 新增）** — 一次采集源商品，可同时勾选多个目标发品平台（淘宝/天猫、拼多多、抖店、1688、通用/跨境）；各平台独立类目树召回 Top-3 候选叶子并按类目级 `FieldSpec` 逐格校验必填项与枚举，一键打包分平台发品表 XLSX、离线审包预览页、JSON 契约与字节级去重后的规范素材目录
- **商品信息与变化监控** — 核心 KPI 条（价格 / 销量 / 评价 / 好评率），自动隐藏空字段；淘宝/天猫新版数字类目 ID 自动解析为精确中文类目并补采商品参数；再次访问同一商品时自动对比上次快照并提示价格/销量/评价变化
- **素材下载与长图拼接** — 主图 / 主图视频 / SKU 图 / 详情图四组，悬停放大镜预览大图、逐张勾选打包 ZIP；支持 750 / 790 / 800px 详情长图 Canvas 拼接、800×800 / 1000×1000 白底方图规范化与多表 XLSX 数据包导出
- **SKU 完整明细表** — 覆盖淘宝/天猫、京东、1688、拼多多（含 H5 分页全量 SKU）、亚马逊的多维规格组合、价格、库存、SKU ID 与规格图，支持搜索、复制 TSV 及 CSV/XLSX 导出
- **标题优化 & 全网找货** — 60 字节占用率校验、敏感/极限词检测、词根拆解与淘宝/京东/1688 实时下拉热词挖掘；一键按标题或主图（原生 GBK 编码 + PNG 位图剪贴板）跨平台找源头货源
- **单品利润 & 保本 ROI 测算** — 自动带入售价，实时测算单笔毛利、含退货净利、净利率与保本 ROI
- **选品池与数据监控工作台** — 跨平台收藏商品库、2~6 款同屏竞品对比、重点关注店铺管理、浏览历史波动监控与多表 XLSX 汇总导出
- **商品评价 & 问大家 & 买家秀** — 13 列表格筛选/多表 XLSX 导出、首屏 550 条后支持一键「继续加载（+10 页）」分批续载、评价结构与趋势、SKU 差评率、词云与词频排行、问大家多源提取与买家秀按规格/日期归类下载
- **市场与列表分析** — 支持淘宝首页/搜索页、1688、京东、拼多多批发、义乌购、Amazon 12 国站；下滑无限滚动自动增量采集商品卡片并保留已勾选项，内置主图对比墙、价格带分布、Top5 销量头部集中度（CR5）、标题高频卖点词与查排名
- **店铺档案 & 店铺榜单** — 支持淘宝/天猫、京东、1688 店铺评分档案与榜单 CSV/XLSX 导出
- **商家后台多表导出** — 自动识别页面表格导出多工作表 XLSX，生意参谋页支持本地 AES-128-CBC 解密与 18 项常用衍生指标自动补算

### 多目标「发品素材包」工作台（v1.30.0）

点击侧边栏「商品」工具组中的 **「发品素材包」** 打开双栏预检工作台，采用「来源事实与目标契约解耦」架构：

1. **多平台并行选品**：一次可同时勾选淘宝/天猫、拼多多、抖店、1688、通用/跨境中的 1 个或多个目标平台，源商品与媒体只采一次。
2. **各平台独立类目召回**：基于商品语义分别在每个目标平台独立的类目树里召回 Top-3 候选叶子类目（互不复用跨平台 catId），一页内点选确认。
3. **类目级 FieldSpec 逐格校验**：按「目标平台 × 叶子类目」检查专属必填字段与合法枚举（如拼多多的发货承诺、抖店的品牌与安全等级、1688 的货号与起批量），区分「已验证 / 待确认 / 缺失」，支持一键清洗违禁词、按字节/字符上限裁剪标题与枚举一键点选。
4. **规范化出包**：下载媒体时支持按文件字节跨组去重（优先保留主图、SKU 规格图独立保留并附 `去重说明.txt`）、可选 `800×800` / `1000×1000` 白底方图与本地详情长图拼接，输出结构清晰的 ZIP 交付包：

```text
<商品标题>_<目标平台>_发品素材包.zip
├── 00_发品预检总览.html          # 双击离线审包（分平台契约、预检项、素材画廊与 SKU 表）
├── 商品信息.xlsx                 # 按平台独立分表（如 拼多多_发品表、抖店_发品表）+ SKU明细 + 来源商品属性 + 发布前预检报告
├── product_draft.json            # 标准化源商品事实草稿
├── preflight_report.json         # 分平台预检门禁、双指标与去重映射报告
├── 商品主图/                     # 主图_01.jpg ...（可选 800² / 1000² 白底方图 + 去重说明.txt）
├── SKU规格图/                    # 独立保留不误删
├── 商品详情图/                   # 详情图_01.jpg ...（跨组去重 + 去重说明.txt）
├── 商品详情长图/                 # 可选，基于已下载详情图本地零重复拼接
└── 商品视频/                     # 主图视频
```

<img src="docs/screenshot-bundle.png" alt="多目标发品素材包工作台" width="640" />

### 选品池与同屏竞品对比

<img src="docs/screenshot-pool.png" alt="选品池与同屏竞品对比" width="720" />

### 商品信息与工具箱

<img src="docs/screenshot-info.png" alt="商品信息与工具箱" width="320" />

### 标题优化与下拉热词

<img src="docs/screenshot-titleopt.png" alt="标题优化与下拉热词" width="520" />

### 全网找货与同款比价

<img src="docs/screenshot-sourcing.png" alt="全网找货与同款比价" width="480" />

### 工具栏弹窗

<img src="docs/screenshot-popup.png" alt="工具栏弹窗" width="320" />

### 商品评价

打开工作台后自动采集，底部显示 `已成功加载：N/M 条数据`；右侧翻页仅用于浏览已采集的数据。

<img src="docs/screenshot-rates.png" alt="商品评价" width="720" />

### 评价分析

<img src="docs/screenshot-analysis.png" alt="评价分析" width="720" />

### SKU 分析

<img src="docs/screenshot-sku.png" alt="SKU 分析" width="720" />

### 下载筛选

按 SKU、评价类型、评价时间三个维度叠加筛选，仅影响批量下载与导出，设置保存在本地。

<img src="docs/screenshot-dlset.png" alt="下载筛选" width="560" />

### 下载任务

分阶段进度（下载 → 打包 → 保存）、逐文件状态、失败重试，失败项降级为 `原名(请自行下载).txt`。

<p>
  <img src="docs/screenshot-modal-progress.png" alt="下载进度" width="380" />
  <img src="docs/screenshot-modal-done.png" alt="下载完成" width="380" />
</p>

### 店铺档案

<img src="docs/screenshot-shopcard.png" alt="店铺档案" width="360" />

---

## 安装

1. 获取扩展包（二选一）：
   - **推荐**：前往 [Releases](https://github.com/monagisa/shop-prism/releases) 下载最新版 `ShopPrism-v1.30.0.zip` 并解压
   - 或克隆源码：`git clone https://github.com/monagisa/shop-prism.git`，目录内应直接看到 `manifest.json`
2. 打开 `chrome://extensions`（Edge 为 `edge://extensions`）
3. 开启右上角「开发者模式」
4. 点击「加载已解压的扩展程序」，选择解压后的目录

要求 Chrome / Edge 104 及以上。更新扩展后需重新加载扩展并按 **F5 刷新已打开的商品页**。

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
逐站核对过页面结构，全部走纯 DOM 解析，不依赖站点的 `#data-show[data-product_id]` 与
`/default/product/show_info` 私有接口，因此不需要登录态与 cookie；
代价是只取参数表 `pairs`，不做颜色 × 尺码的 SKU 笛卡尔组合。

已真机跑通：17货源（6 主图 / 25 详情图 / 标题 / 店铺 / 发货地 / 价格区间）。
苏宁、当当、找家纺因登录态 / 滑动验证 / 雷池 WAF，本机未能验证。

### 商品列表面板

搜索页、店铺页、类目页不是商品详情页，页面上的商品是几十张卡片而不是表格，
所以单独用一套「链接反推卡片」的扫描逻辑（`source/adapters/list.js`）。

| 平台 | 页面 |
| --- | --- |
| 淘宝 / 天猫 | 淘宝首页推荐流、`s.taobao.com/search`、店铺页 `search.htm` / `category.htm`、店铺首页 |
| 1688 | `s.1688.com` 搜索页、`search.1688.com`、`1688.com/page/offerlist`、1688 首页 |
| 京东 | `search.jd.com`、`list.jd.com`、`mall.jd.com` 店铺页 |
| 拼多多批发 / 义乌购 / Amazon | `pifa.pinduoduo.com/search`、`yiwugo.com/search`、Amazon 12 国站搜索页 |

能导出所选商品的 CSV 或 xlsx（ID / 标题 / 价格 / 销量 / 店铺 / 主图 / 链接），也能打包下载高清主图。
支持**下滑无限滚动与 DOM 变更自动增量采集**（采用内容哈希稳定去重，滚动加载更多商品时自动追加且保留已勾选项）。

订单页（`trade.taobao.com/trade/itemlist`、`order.1688.com/order/`）走同一套扫描器，
只是面板标题换成「订单商品」——订单列表同样是 div 卡片，数据面板的 `<table>` 扫描拿不到。

### 同款货源按钮

在支持平台的搜索页 / 列表页 / 详情页商品卡片上挂一个「同款」按钮，点击跳小天铺货
（`source/adapters/similar.js`，21 组 `selectorGroups`）。
规则覆盖 Allegro、蝉妈妈、TikTok Shop 达人后台、飞瓜、美客多，另有通用兜底。
跳转参数：`itemUrls=<图片URL>`，飞瓜另带 `&platform=dd`；
三种跳转类型（小天分销 / 小天铺货 / 小天ERP）都实现了。
异步渲染的站点由 MutationObserver 自动补挂。这个按钮与素材采集完全独立。

### 统一商品模型

国内批发适配器额外输出 `product` 字段（`source/adapters/model.js`），字段如下：

```
productId / productUrl / title / sellerName / categoryId / categoryNamePath
attributes: [{name, values}]
skus: [{skuId, price, stock, imageUrl, specs:[{name, values}]}]
mainImages / detailImages / min_price / max_price / sale_region
```

接口采集（`source/adapters/collectors.js`）实现了 4 个独立采集器：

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
