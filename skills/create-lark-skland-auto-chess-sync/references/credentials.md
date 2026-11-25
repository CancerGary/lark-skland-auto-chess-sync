# 获取凭据与角色 UID

## 浏览器路径

使用当前环境可用的浏览器调试工具。优先复用用户指定的森空岛标签页；需要新开页面时使用用户提供的活动链接。示例：

```text
https://act.skland.com/arknights/auto-chess?header=0&bg_color=181818&activityId=act3autochess
```

1. 查看登录态和当前角色。如果需要登录，让用户在浏览器完成登录，不要求用户把密码或验证码交给 agent。
2. 监听页面正常触发的 Fetch/XHR，必要时刷新活动页面。优先检查 `zonai.skland.com` 上 `/api/ms/game/arknights/garrison/info` 的请求。
3. 从请求头 `cred` 取得 `SKLAND_CRED`；从该请求 query 的 `uid` 取得 `ARKNIGHTSS_UID`，从 `activityId` 取得赛季。不要把用户中心的社区 ID、鹰角账号 ID 当作游戏角色 UID。
4. 如果活动页面没有发起请求，可查看同站已登录请求的 `cred`，同时请用户选择/提供游戏角色 UID。多账号、多角色时展示必要的角色昵称/服务器供用户选择，不自行猜测。
5. 仅提取配置需要的字段，不输出整个 Cookie、所有 localStorage 或完整请求头。工具支持时直接写入本机配置并隐藏值；不能安全直写时只在必要的工具上下文传递，不在普通回复中重复秘密。

没有浏览器工具、无登录态或无法捕获相关请求时，走用户提供路径；不要猜测存储键、构造账号凭据或绕过登录。

## 用户提供路径

一次询问缺失的配置：

- 森空岛 `cred`（不是鹰角 `token`）。用户可通过已登录页面的开发者工具 Network → `zonai.skland.com` 请求 → Request Headers 获取。
- 明日方舟游戏角色 UID；它是接口 query 的 `uid`，环境变量名固定为 `ARKNIGHTSS_UID`。
- 目标赛季活动链接（仅在上下文无法确定赛季时）。

用户也可以自行填入 `.env`，完成后再让 agent 验证，避免在聊天中发送密钥。填写示意：

```dotenv
SKLAND_CRED=
ARKNIGHTSS_UID=
SKLAND_ACTIVITY_ID=act3autochess
SLOT_CREDENTIAL=
SLOT_ICON_KEY=
```

不要执行不明来源的 shell `.env` 文件；脚本使用 Node 的 `process.loadEnvFile` 读取。POSIX 系统将 `.env` 权限设为 0600，Windows 使用当前用户文件权限。

游戏角色 UID 统一配置为 `ARKNIGHTSS_UID`，必须由用户提供或从已确认的角色请求中获取，代码不设置个人账号默认值。

## 校验与故障边界

- `SKLAND_CRED` 只发往 `https://zonai.skland.com`；`SLOT_CREDENTIAL` 只发往 `https://l.garyyang.work`。
- `/web/v1/auth/refresh` 返回的签名 token 由脚本临时使用，不能当作 `SKLAND_CRED` 保存。
- refresh 或业务接口失败时保留原槽位值，说明 HTTP 状态和业务 code，避免打印密钥。
- 生涯统计可能晚于逐局战绩刷新。同步的是接口当前数据，不保证等于刚结束对局的即时结果。
