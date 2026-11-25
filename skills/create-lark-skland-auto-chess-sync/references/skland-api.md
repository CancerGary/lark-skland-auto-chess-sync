# 森空岛卫戍协议数据接口与文案定制

本文根据 2026-11-24 至 2026-11-25 对活动网页脚本和实际接口返回的检查整理，是本项目的集成说明，不是森空岛官方公开 API 承诺。字段、签名和赛季可能调整；接入其他赛季时以实际响应为准。示例数字均为虚构数据。

## 接口概览

基础地址：`https://zonai.skland.com`。

| 方法与路径 | 作用 | 参数 |
| --- | --- | --- |
| `GET /web/v1/auth/refresh` | 获取请求签名 token | 无 query；请求头带 `cred` 和签名元数据 |
| `GET /api/ms/game/arknights/garrison/info` | 角色生涯、逐局战绩、角色资料 | query：`uid`、`activityId` |
| `GET /api/ms/game/arknights/garrison/resource` | 赛季配置字典，解释战绩中的 ID | query：`activityId` |

接口参数 `uid` 对应环境变量 `ARKNIGHTSS_UID`，`activityId` 对应 `SKLAND_ACTIVITY_ID`。活动 URL 中的 `header`、`bg_color` 是页面参数，不需要传给数据接口。

上述三个接口已实际调用验证。页面另有收藏战绩写接口，本同步项目不需要调用。

## 鉴权、签名和响应解码

请求头：

| Header | 内容 |
| --- | --- |
| `cred` | 用户的 `SKLAND_CRED`，与槽位服务凭据无关 |
| `platform` | 网页端使用字符串 `3` |
| `timestamp` | Unix 秒级时间的字符串，按服务端时间校准 |
| `dId` | 设备标识；没有时签名元数据中保留空字符串 |
| `vName` | 网页端使用字符串 `1.0.0` |
| `sign` | 按下述算法生成的十六进制签名 |
| `x-transformed` | `info` / `resource` 请求使用 `base64` |

对于 GET 请求，待签名字符串依次拼接：

```text
path + rawQueryWithoutQuestionMark + timestamp + JSON.stringify(metadata)
```

`metadata` 的键顺序固定为 `platform`、`timestamp`、`dId`、`vName`。query 必须与实际发送的编码和顺序一致，不含 `?`；path 不含域名。先用 token 做 HMAC-SHA256，结果转十六进制文本，再对这段文本取 MD5。不要直接对二进制摘要取 MD5。

本项目先用空 key 签名调用 refresh，成功后使用 `data.token` 签名业务请求，并利用响应中的 `timestamp` 校准时间。这是已验证的当前网页协议；refresh token 是临时签名材料，不是用户的 `cred`。

业务请求成功时 `code === 0`。携带 `x-transformed: base64` 时，响应的 `data` 可能是 `{ "content": "Base64字符串" }`，需要先以 UTF-8 解码再 `JSON.parse`；也兼容直接返回 JSON 对象的形式。解码完成后的结构才是下文中的 `data`。

复用 `sync.mjs` 的 `signedHeaders()` 和 `fetchCareer()` 即可，无需重新实现签名。单独给裸请求加 `cred` 曾返回 HTTP 401 / code 10000，这不足以判断凭据失效；签名、时间、凭据都需检查。不要记录完整请求头或签名 token。

## info：数据结构

以下是解码后的响应节选，不是完整响应：

```json
{
  "code": 0,
  "message": "OK",
  "data": {
    "career": {
      "totalSingleBattleCnt": 3,
      "totalSingleBattleWinCnt": 2,
      "totalMultiBattleCnt": 9,
      "totalMultiBattleWinCnt": 5,
      "totalTrophyCnt": 42,
      "medal": { "current": 2, "count": 10 }
    },
    "history": { "records": [], "favourRecords": [] },
    "gameUserInfo": { "name": "示例博士", "level": 100 }
  }
}
```

### 生涯统计 `data.career`

| 字段 | 已观察到的类型 | 含义 / 可用文案 |
| --- | --- | --- |
| `totalTrophyCnt` | number | 累计奖杯数量，默认文案的杯数 |
| `totalSingleBattleCnt` | number | 单人总局数 |
| `totalSingleBattleWinCnt` | number | 单人胜场 |
| `totalSingleBattleHardWinCnt` | number | 单人高难胜场统计；具体难度口径需按赛季确认 |
| `totalMultiBattleCnt` | number | 多人总局数 |
| `totalMultiBattleWinCnt` | number | 多人胜场 |
| `totalMultiBattleHardWinCnt` | number | 多人高难胜场统计；具体难度口径需按赛季确认 |
| `totalBeLikeCnt` | number | 已获赞数量 |
| `medal.current` / `medal.count` | number | 已解锁蚀刻章数 / 总数 |
| `bp.current` / `bp.count` | number | 页面使用 `current` 显示累计消耗认证；`count` 为进度参考总量 |
| `bpPercent` | number | 接口返回的认证进度百分比，可能封顶；不要假设 `current <= count` |
| `mode` | string | 页面“最佳记录”文案，例如规程等级 |
| `modeDifficulty` | string | 最佳记录的难度标识；已观察到 `ABYSS`，未枚举全部取值 |
| `top1ActivateBondId` 至 `top3ActivateBondId` | string | 排名前三的盟约 ID，名称需结合资源字典 |
| `top1BandUseId` 至 `top3BandUseId` | string | 排名前三的战团 ID |
| `top1BandUseCnt` 至 `top3BandUseCnt` | number | 对应战团使用次数 |
| `titleCntInfo` | object | 称号 ID → 获取次数 |
| `normalTitles` / `specialTitles` | array | 称号条目：`id`、`name`、`count`、`type`、`picId` |
| `titleTypeCnt` | object | 按类别统计称号次数；观察到 BOND、CHAR、COIN、DAMAGE、EQUIP、KILL |
| `bandBadges` | array | 战团徽章：`id`、`masterVictor`；布尔标识的具体名称需结合页面解释 |
| `specialBandIds` | array | 特殊战团 ID 列表；本次样本为空，未核对非空条目 |

可自行计算：

- 总局数 = 单人总局数 + 多人总局数。
- 对应模式负场 = 总局数 − 胜场。
- 对应模式胜率 = 胜场 ÷ 总局数 × 100%；零场次应显示“暂无战绩”等明确占位。

`totalBattleCnt`、`totalSingleBattleLoseCnt`、`totalMultiBattleLoseCnt` 在所检查的网页代码中由前端计算，不能假设原始 API 已提供。本项目直接读取原始字段。

### 历史对局 `data.history`

`records` 是返回的对局数组，`favourRecords` 是收藏对局数组。本次未验证分页参数、保留上限或跨赛季查询能力，不把当前数组视为全部历史档案，也不假设数组已经按时间排序。

| 对局字段 | 含义 |
| --- | --- |
| `id`、`sceneId` | 记录与场景标识 |
| `gameStartTs`、`gameEndTs` | 秒级 Unix 时间戳，观察到字符串；求时长前转数值并校验 |
| `trophyBefore`、`trophyAfter` | 对局前后奖杯，可求本局变化 |
| `completeState`、`teamComplete` | 完成状态原始编码；未完整验证枚举，勿直接套用胜负含义 |
| `mode`、`modeType`、`modeDifficulty` | 模式展示名、模式类型、难度标识 |
| `passRound` | 已通过轮数 |
| `coinCost`、`syncCnt`、`killCnt` | 金币消耗、同步计数、击杀数 |
| `bandId`、`title` | 战团 ID、对局称号字段 |
| `bondInfo[]` | 盟约条目，包含 `bondId`、`layer`、`activate`；数值编码需结合页面解释 |
| `chessSquad[]` | 对局阵容；见下文 |
| `acBossInfo[]` | Boss ID、`isHidden`、`isKilled` |
| `events` | 事件数组；本次样本为空，未验证条目结构 |
| `versionId`、`activityId` | 配置版本和赛季；资源映射应匹配这些标识 |
| `canPublish` | 是否可发布记录的标识，不代表同步脚本有发布授权 |

阵容条目中观察到：`chessId`、`equips`、`moduleId`、`skillId`、`mergeLevel`、`charId`，以及嵌套 `chessInfo`。
`chessInfo` 包含棋子等级 `chessLevel`、干员等级 `charLevel`、精英化 `evolvePhase`、干员名称 `charName`、职业 `charProfession` / `charSubProfession`，以及 `upgradeNum`、`purchasePrice`、`garrisonIds`、`bondIds`、`skillLevel`、`equipLevel` 等。
不能把这里的阵容理解为账号持有的全部干员；`equips` 的非空条目结构需查看实际对局。

### 角色资料 `data.gameUserInfo`

| 字段 | 含义 |
| --- | --- |
| `name` | 游戏角色昵称 |
| `level` | 账号等级 |
| `avatar` | 头像对象，含 `type`、`id`、`url` |
| `isOfficial` | 官服标识 |
| `registerTs` | 注册时间，观察到秒级 Unix 时间戳字符串 |

还观察到 `data.currentTs`，样本中为字符串 `"0"`，不把它当作可靠的刷新时间。需要显示同步时间时使用脚本成功取数的本地时间，并明确标注“同步于”，不能冒充游戏数据更新时间。

## resource：把 ID 转成名称

调用 `/api/ms/game/arknights/garrison/resource?activityId=...`，沿用上述签名和解码。解码后的 `data.resources` 是配置版本数组，条目中观察到：

| 字段 | 用途 |
| --- | --- |
| `bandInfo` | 战团字典 |
| `bondInfo` | 盟约字典 |
| `equipInfo` | 装备字典 |
| `chessInfo` | 棋子字典 |
| `titleInfo` | 称号字典 |
| `bossInfo` | Boss 字典 |
| `garrisonInfo` | 卫戍相关配置字典；具体条目结构按响应核对 |
| `diyCharInfo` | 自定义干员相关配置字典 |
| `charInfo` | 干员配置字段；本次样本为空 |
| `richText` | 富文本配置 |
| `versionInfo` | `versionId`、`activityId`、`seasonName`、`startTime`、`endTime` |
| `banner` | 活动横幅字段，可为空 |

顶层还返回 `guidePublishUrl`、`guideTagUrl`。不要为了取统计数据调用攻略发布功能。
字典内部名称字段和富文本规则未在本文逐一验证，先检查实际条目再映射，不能只凭 ID 猜中文名称。

## 定制文案

### 可以直接定制的内容

`fetchCareer()` 返回解码后的整个 `data.career`，因此奖杯、局数、胜场、蚀刻章、认证、获赞和称号等生涯字段可以直接用于 `formatCareer(career)`。
目前没有 `TEXT_TEMPLATE` 等环境变量，也不在该函数内执行 Handlebars。README 中的花括号只是说明计算关系；真正的格式化逻辑是 JavaScript。

例如，把原 `formatCareer()` 替换为以下函数，可展示多人胜场与胜率：

```js
export function formatCareer(career) {
  const battles = career?.totalMultiBattleCnt;
  const wins = career?.totalMultiBattleWinCnt;
  if (!Number.isSafeInteger(battles) || !Number.isSafeInteger(wins)
      || battles < 0 || wins < 0 || wins > battles) {
    throw new Error('多人战绩不完整，停止上传');
  }
  if (battles === 0) return '卫戍多人模拟：暂无战绩';
  return `多人 ${battles} 把赢 ${wins} 把 · 胜率 ${(wins / battles * 100).toFixed(1)}%`;
}
```

虚构的 9 场 5 胜会生成 `多人 9 把赢 5 把 · 胜率 55.6%`。
也可选择“奖杯 + 蚀刻章进度”“最佳记录 + 自定义口头禅”等组合。每个新增字段均需校验；字段不存在时停止上传或使用用户认可的明确占位，不把未知数据默认为 0。

### 需要扩展取数的内容

默认 `fetchCareer()` 在解码后只返回 `data.career`，所以“最近一局涨了几杯”“最近使用的阵容”“角色昵称”不能直接从 `career` 获取。
需要时重构为返回完整 `data` 的函数（例如 `fetchGarrisonInfo()`），并相应修改调用处与格式化函数；继续保留原有签名、解码和失败保护。
“最近一局”应校验并比较时间戳，不能直接默认 `records[0]` 最新；战团/盟约名称需额外调用 resource 并匹配版本。

### 验证与更新

1. 在自己的脚本副本修改格式化逻辑，并调整相关测试；覆盖零场次、缺字段和正常结果。
2. 运行 `npm test`，然后 `npm run preview` 检查实际文案。
3. 文案最长 200 字符，不包含凭据；运行 `npm run sync` 更新并回读原槽位。
4. 签名链接继续使用 `{{slot id="实际槽位ID"}}`，所以同槽位改文案通常不需要改链接。图标变化需要更新链接的 `k` 参数。

生涯统计、逐局记录可能存在刷新时间差。飞书签名预览还可能有缓存；数据接口和槽位回读通过不意味着所有客户端立刻展示新值。

## 实现依据

- [活动页面](https://act.skland.com/arknights/auto-chess?header=0&bg_color=181818&activityId=act3autochess)
- [网页 OneFetch 签名与解码实现](https://bbs.hycdn.cn/skland-fe-static/skland-activity/3633.8e627b07.js)
- [卫戍协议接口定义及生涯数据处理](https://bbs.hycdn.cn/skland-fe-static/skland-activity/main-0a037d97.fb80b32e.js)
- [页面数据展示与奖杯字段](https://bbs.hycdn.cn/skland-fe-static/skland-activity/5337.df086ed0.js)

以上带版本 hash 的脚本链接是检查时的证据；协议变化时应重新观察页面网络请求和已加载脚本。
