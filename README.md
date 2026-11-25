# 森空岛卫戍协议 → 飞书签名槽位

从森空岛读取当前账号的卫戍协议生涯统计，生成并上传：

```text
卫了 {totalSingleBattleCnt + totalMultiBattleCnt} 把 {totalTrophyCnt} 杯
```

**文案可以按你的喜好定制**，例如展示奖杯、单人/多人胜场、胜率、蚀刻章进度或常用战团。可以直接告诉 agent 想展示的内容，也可以自行修改 `sync.mjs` 的 `formatCareer()`。
可用字段、请求协议和定制示例见 [森空岛数据接口文档](skills/create-lark-skland-auto-chess-sync/references/skland-api.md)。

## Agent skill

可以直接把下面这段话发送给 agent，让它使用 [本项目](https://github.com/CancerGary/lark-skland-auto-chess-sync) 完成配置：

```text
请使用 https://github.com/CancerGary/lark-skland-auto-chess-sync 帮我配置卫戍协议战绩同步到飞书动态签名。
先读取项目中的 skills/create-lark-skland-auto-chess-sync/SKILL.md，按指引创建本机运行目录、获取凭据和上传槽位。
告诉我有哪些文案和图标可以定制；验证同步链路成功后，再询问我是否设置定时任务。
```

[create-lark-skland-auto-chess-sync](skills/create-lark-skland-auto-chess-sync/SKILL.md) 提供可复用引导：使用内置脚本模板创建项目、通过浏览器或用户获取凭据、在线读取槽位管理技能、验证上传与回读，最后询问是否设置定时任务。
附带的 `assets/starter/` 是唯一维护的源码，不含本机凭据、槽位状态和个人路径。公共改进直接修改此处；个人文案仅修改自己的运行副本。
[卫戍图标列表](skills/create-lark-skland-auto-chess-sync/references/icons.md) 提供 12 个可选 key。

## 项目结构

仓库只维护一份源码：[assets/starter/](skills/create-lark-skland-auto-chess-sync/assets/starter/)。根目录用于文档与仓库配置，`skills/` 包含 agent 指引、接口文档和脚本模板。
本机使用独立运行目录保存部署副本、`.env` 和 `.sync-state.json`，例如 `~/.local/share/lark-skland-auto-chess-sync`。它不属于本仓库。

## 创建本机运行目录

需要 Node.js 22+，无第三方依赖。首次配置需要获取有效的森空岛凭据，可从已登录浏览器提取或由用户提供；配置完成后，脚本运行不依赖浏览器登录。

```bash
cd lark-skland-auto-chess-sync
# 首次安装：仅在目标目录不存在时执行，避免覆盖已有配置或定制代码。
RUNTIME_DIR="$HOME/.local/share/lark-skland-auto-chess-sync"
mkdir -p "$(dirname "$RUNTIME_DIR")"
mkdir -m 700 "$RUNTIME_DIR" && cp -R skills/create-lark-skland-auto-chess-sync/assets/starter/. "$RUNTIME_DIR/"
```

复制成功后，在运行目录填写自己的配置：

```bash
cd "$HOME/.local/share/lark-skland-auto-chess-sync"
cp .env.example .env  # 首次配置时执行；已有 .env 时不要覆盖
chmod 600 .env
# 填写 .env 中的凭据、游戏 UID 和目标赛季，然后执行：
npm test
npm run preview  # 获取最新数据、查询并预览槽位，不上传
npm run sync     # 获取最新数据、上传并回读确认
```

也可从任何目录运行 `node "$HOME/.local/share/lark-skland-auto-chess-sync/sync.mjs"`。
配置和状态始终相对于运行副本中的脚本加载，外部环境变量优先于 `.env`。下文的运行、测试和定制命令均在运行目录执行。

## 配置与凭据

| 配置 | 说明 |
| --- | --- |
| `SKLAND_CRED` | 森空岛 cred；失效后需更新 |
| `ARKNIGHTSS_UID` | 必填，明日方舟游戏角色 UID；没有个人账号默认值 |
| `SKLAND_ACTIVITY_ID` | 赛季，默认 `act3autochess`；下一赛季需修改 |
| `SLOT_CREDENTIAL` | l.garyyang.work 的槽位凭据；按下方槽位管理技能获取，或复用本人已有凭据 |
| `SKLAND_DEVICE_ID` | 可选；服务端要求设备标识时配置 |
| `SLOT_ICON_KEY` | 可选，卫戍系列图标 key；在输出的预览/使用链接中加入 `k` 参数 |

凭据仅放在本机 `.env`，已通过 `.gitignore` 排除。POSIX 系统执行 `chmod 600 .env` 限制权限；Windows 使用当前用户文件权限。程序输出不会打印凭据。
槽位凭据被重置或淘汰后，需要更新 `SLOT_CREDENTIAL`。
`.sync-state.json` 是本账号运行状态，同样不提交；分享或迁移给其他用户时只复制仓库文件，不复制凭据、状态和日志。

## 定制自己的文案

你可以这样向 agent 提出需求：

- “只显示奖杯和总场次，文案简短一点。”
- “显示多人胜场和胜率，没有对局时显示暂无战绩。”
- “显示蚀刻章解锁进度，再加一句自己的口头禅。”

当前脚本在 `formatCareer(career)` 中用 JavaScript 生成纯文本，没有额外的 `.env` 文案模板配置。修改该函数及相关测试即可；`fetchCareer()` 已返回完整的 `career` 对象。
需要逐局战绩、阵容或昵称时，要先扩展取数函数保留 `history` / `gameUserInfo`，详见接口文档。

定制后先运行 `npm test` 和 `npm run preview`，确认内容正确，再运行 `npm run sync` 更新原槽位。最长 200 个字符；新增字段需要校验，胜率需处理零场次。
签名链接继续引用同一槽位，改文案后通常无需替换链接。接口数据刷新和飞书预览缓存可能导致展示延迟。

## 槽位行为

- 首次读取 `/api/slot/info`，只选择值严格为空字符串的槽位。没有空位则报错。
- `.sync-state.json` 保存首次选择的槽位，后续更新该槽位，不会每次占用新槽位。
- 值没有变化时跳过写入。槽位被外部改成其他内容时停止，防止覆盖。
- 写入前保存待写状态；网络中断后可以再次执行，读取现有值恢复。
- `/api/slot/update` 限流为每分钟一次，429 时退出，至少 60 秒后再运行。
- `.sync.lock` 防止本机并发运行。异常强杀遗留锁时，先查看文件中的 PID，确认该进程已退出再删除锁。
- 输出包含 `template`、编辑器预览链接和直接使用链接。将动态槽位链接用于签名即可。

只上传生成的文案；默认文案不会上传原始战绩、干员资料或森空岛凭据。定制时按需选择希望公开展示的数据。

## 可选定时同步

先确认手动同步成功，再按需要配置系统定时任务。脚本本身不会自动安装任务。
下面是每 6 小时运行一次的 crontab 示例，需将路径替换为本机运行目录的实际绝对路径：

```cron
2 */6 * * * /bin/sh /path/to/lark-skland-auto-chess-sync/run-scheduled.sh
```

运行时间为系统本地时间每天 00:02、06:02、12:02、18:02；电脑需处于开机且唤醒状态。
`run-scheduled.sh` 根据自身位置定位运行目录，补充常见 Node.js 安装目录到 PATH，自动加载该目录的 `.env`。
也可在调度器环境中指定 `NODE_BIN`（Node.js 的绝对路径）和 `LOG_DIR`（日志目录）；这两个变量由 shell 入口读取，不放在项目 `.env` 中。
macOS 默认日志为 `~/Library/Logs/lark-skland-auto-chess-sync/sync.log`；Linux 为 `${XDG_STATE_HOME:-~/.local/state}/lark-skland-auto-chess-sync/sync.log`。超过 1 MiB 后保留一份 `.1` 备份。
用 `crontab -l` 检查已有任务，避免重复添加；停止时用 `crontab -e` 删除对应行。若同一凭据还有其他上传任务，应错开执行时间。
Windows 可通过任务计划程序调用 Node.js 和 `sync.mjs` 的绝对路径；此 shell 入口用于 macOS/Linux。

## 维护与更新

修改公共源码后，在 `skills/create-lark-skland-auto-chess-sync/assets/starter/` 执行 `npm test`。
仓库更新不会自动改动已部署的运行副本。需要升级时，先检查运行副本中的个人定制，再更新代码文件；保留 `.env`、`.sync-state.json` 和调度配置，预览验证后继续同步。

## 数据来源与签名

1. `GET https://zonai.skland.com/web/v1/auth/refresh` 获取签名 token。
2. `GET /api/ms/game/arknights/garrison/info?uid=...&activityId=...` 获取数据。
3. 从 `data.career` 读取三个非负整数，缺失或异常则终止上传。

签名与活动网页的 OneFetch 一致：将 path、原始 query、timestamp、按
`platform/timestamp/dId/vName` 顺序序列化的 JSON 拼接；HMAC-SHA256 得到十六进制文本后再取 MD5。
refresh 初始使用空 key；后续使用返回的 token，并按服务端时间校准。
`x-transformed: base64` 返回的 `data.content` 会解码为 JSON。

“最新数据”指接口当前返回的生涯统计；它与逐局记录可能存在刷新延迟，本脚本不会自行重算或替换奖杯数。

协议参考：
- [槽位管理技能](https://github.com/CancerGary/lark-url-preview-skills/blob/main/skills/manage-lark-custom-url-preview-slots/SKILL.md)
- [签名模板技能](https://github.com/CancerGary/lark-url-preview-skills/blob/main/skills/create-lark-custom-url-preview/SKILL.md)
- [森空岛请求封装](https://bbs.hycdn.cn/skland-fe-static/skland-activity/3633.8e627b07.js)
- [卫戍协议接口调用](https://bbs.hycdn.cn/skland-fe-static/skland-activity/main-0a037d97.fb80b32e.js)
