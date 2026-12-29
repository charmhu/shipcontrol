# 中枢原型 0.1：后台与总控

详细流程与后续开发顺序见 [系统程序流程图](https://github.com/charmhu/ship101/blob/main/esp10.1/资料/系统程序流程图.md)（[离线图册](https://github.com/charmhu/ship101/blob/main/esp10.1/资料/系统程序流程图.html)）。2026-12-12 确认的 `ship=1` 目标是“舵轮 + 两套全回转”；当前模拟代码仍为“两套全回转 + 侧推”，尚未按该目标修改。

第二轮需求已整理为 23 张图：外部顶层 `SHIP`、电机 4→S/5→B、启动输入门禁、停止保留最后输出、双向同步、无有效视景来源时本地演示/维护，以及三面舵 RUD 桥。小屏已确认两类均为 S3，目标共用一个 bin；用户的板级示例已调通，但这些新业务流程尚未并入当前程序。具体以设计中的“现有/目标/待确认”标记为准。

已实现 **TypeScript 中枢 + Python 模拟电机进程 + MQTT 屏幕网关** 的本机闭环。本版本只支持 `demo`，不会打开电机串口，也不会向现场发送 UDP。

已接入 **7 寸总控 Electron 原型**，提供概览、自动控制、屏幕管理、设置四个视图，也可在本机浏览器预览。5 寸罗经窗口尚未实现；7 寸原生分辨率和触摸物理尺寸仍待实屏确认。

## 1. 启动

要求 Node.js 22.12+、Python 3.11+。本机验证版本为 Node.js 22.14.0、Python 3.13.3。Python 进程仅使用标准库，无需安装电机 SDK。

在 PowerShell 运行：

```powershell
# 在本仓库根目录运行

# 首次使用或依赖变化时执行；请执行以下命令。
npm ci

# 当前电脑已验证的解释器；换电脑时填写实际路径。
$env:PYTHON_EXEC = 'C:/Users/WHu6/AppData/Local/Programs/Python/Python313/python.exe'
npm run demo
```

`npm run demo` 先构建总控资源，再启动 Python 模拟进程、独立 TCP MQTT 测试 Broker 和本机 API/页面。默认地址为 `http://127.0.0.1:8787`，Broker 自动选择空闲端口，实际地址显示在终端。测试 Broker 使用 Aedes，带随机账号密码、主题权限及回环地址限制，不是 Mosquitto 服务。

若 API 端口占用，启动前设置 `$env:HUB_PORT = '8788'`。Linux 默认使用 `python3`，电机 IPC 使用 Unix socket；Windows 开发使用经过认证的回环 TCP。Linux 运行尚未实测。

按 Ctrl+C 退出。主进程与 Python 之间连接断开时，模拟目标被撤销，Python 进程退出；不会自动恢复自动状态。

### 总控窗口

保持后台终端运行，在第二个终端进入同一目录：

```powershell
# 在本仓库根目录运行
npm run ui
```

Electron 自动读取同一运行目录中的地址和令牌，不需要把凭据粘贴到界面。首次使用新电脑时需要下载 Electron 运行时，可在联网准备阶段运行 `npx install-electron --no`；本机已安装并完成实测。TLS 证书错误应修复受信证书配置，不要禁用证书校验。

- **概览**：当前界面提供 `ship=0/1` 选择，API/CLI 还可设置 `ship=2`；查看活动轴实际值、已执行目标、到位状态和会话事件。
- **自动控制**：设置模拟目标，确认后启用跟随；支持模拟人工接管、故障复位。运行中输入锁定，“软件停止”始终位于底栏，它不等于物理急停。
- **屏幕管理**：显示 10.1/4 寸上报状态、配置角色、发送识别请求和提前进入运行。已配置但无新鲜上报的设备显示“待确认”，不会凭空变成在线。
- **设置**：中英文、深浅主题与 MQTT 显示配置一起保存；可注入和清除模拟故障。清除条件后仍需显式复位，不恢复自动。

UI 只续租本窗口主动获得的自动会话，不接管 CLI/其他窗口已有的自动授权。窗口失焦、切到后台或正常离开会请求释放；窗口崩溃、进程强杀或连接中断时停止续租，由 Python 的租约超时撤销目标。恢复焦点、重新连接或重开页面均不会自动重新启用。后台重启后应重开 Electron，以读取新地址/令牌。后台进程独立于界面，关闭窗口不会关闭后台。

浏览器打开上述 HTTP 地址也能操作，需在登录页输入运行目录中 `api-token` 文件的内容；不要把令牌发到聊天或截图里。浏览器只在当前页内存保存令牌，刷新后需重新认证。Electron 的令牌只保留在主进程，渲染页无 Node/任意文件/命令执行权限，通过白名单 preload 接口操作后台。

界面采用 100 ms 周期认证 HTTP 快照读取；它不是电机控制循环。过期反馈或断线时禁用控制，旧值不继续显示为有效反馈。布局已验证 1280×800、1024×600、390×844，支持内容区滚动，底部停止按钮不会盖住内容；不代表实物 7 寸触摸验收。

## 2. 命令行演示

另开一个终端，同样进入本目录：

```powershell
# 在本仓库根目录运行
npm run ctl -- state
npm run ctl -- ship 0
npm run ctl -- follow rudder 10
```

最后一条命令申请自动授权并将**模拟舵轴**的目标设为 10 度，保持当前终端运行以续租。它会显示实测模拟角度与目标，不会驱动实体机构。

在第三个终端进入同一目录，可模拟人工接管：

```powershell
npm run ctl -- takeover
```

接管后自动退出，原跟随命令停止续租。也可在跟随终端按 Ctrl+C，或运行 `npm run ctl -- release` 主动释放控制。终端被强制关闭时续租中止，由模拟进程租约超时撤销目标并锁存故障。

其他操作：

| 命令 | 用途 |
|---|---|
| `npm run ctl -- ship 1` | 当前模拟实现为两套全回转 + 侧推；后续目标见上述流程图 |
| `npm run ctl -- ship 2` | 舵 + 左右车钟的模拟船型 |
| `npm run ctl -- assign T10-000001 log_sounder` | 为示例 10.1 寸设备分配计程仪/测深仪角色 |
| `npm run ctl -- assign R4-000001 rudder` | 为示例 4 寸设备分配舵角表角色 |
| `npm run ctl -- identify R4-000001` | 识别已上报的测试设备 |
| `npm run ctl -- start` | 提前结束屏幕就绪等待；不启用自动电机控制 |
| `npm run ctl -- fault rudder on` | 注入模拟反馈故障 |
| `npm run ctl -- fault rudder off` | 清除故障条件，但不自动解除锁存 |
| `npm run ctl -- reset` | 故障条件消失后显式复位，仍保持手动 |

设备 ID 只是示例，角色分配不会凭空创建在线设备。真实设备 ID 必须以屏幕上报为准。

可用模拟轴：`rudder`、`telegraph.left/right`、`thruster.axis_a/axis_b`、`azimuth_1.horizontal/lever`、`azimuth_2.horizontal/lever`。各船型只接受活动组内的目标。模拟角度限幅、30 度/秒跟随速度、800 ms 租约和 250 ms 循环超时均用于演示测试，**不是实际机构的标定或安全参数**。

## 3. MQTT 已实现范围

| 主题 | 行为 |
|---|---|
| `ship/state` | 每 500 ms 下发兼容旧页面字段的模拟船舶数据，QoS 0，保留 |
| `ship/serial` | 每 500 ms 下发模拟舵/车钟/侧推兼容反馈，QoS 0，不保留 |
| `ship/lang`、`ship/theme` | 持久化语言和主题，QoS 1，保留 |
| `system/state` | 每秒发布启动/运行状态，不保留；默认等待上限 60 秒 |
| `screen/{id}/config` | 双向角色配置，拒绝操作页角色冲突，允许重复纯显示仪表 |
| `screen/{id}/status` | 接收状态/遗嘱，保留的旧在线值标为未知，不伪装成新鲜就绪 |
| `screen/{id}/cmd` | 10.1 寸命令按角色、字段白名单和状态校验，写入 `simulated_output` |
| `screen/{id}/identify` | 指定测试设备识别请求 |
| `hub/mode`、`ship/quality` | 新版模式与模拟来源信息；旧固件未必识别 |

4 寸屏只有显示和设置/状态上报权限，操纵命令会被拒绝。船型 1/2 时，中枢拒绝 10.1 寸操作，但**旧固件尚不会真的黑屏**，不能把门禁测试当作黑屏固件已完成。

旧命令示例 `{"id":"5","DL":"0,1","ES":"0,-1.80"}` 不带 Electron 外层包装。本轮只验证字段/角色和模拟汇总，尚未实现旧 `D/LC/RC/CT` 与真实电机位置的完整标定映射，也未启动外部 UDP 发送器。

现有 [PC 页面模拟器](https://github.com/charmhu/ship101/blob/main/esp10.1/simulator/main_sim.c) 使用内置假 Broker，不会直接连接这个中枢。当前集成测试使用真实 TCP Broker 和 MQTT 协议测试客户端，但尚未接入实际 10.1/4 寸屏。内置测试 Broker 仅绑定本机，不能直接让局域网实物屏连入。

### 可选：本机 Mosquitto

本机目前没有 Mosquitto，因此本轮运行测试使用 Aedes 1.2.0。后续可用 [本机配置模板](deploy/mosquitto.conf.example) 和 [ACL 模板](deploy/mosquitto.acl.example) 验证 Mosquitto 兼容性；模板同样只监听回环地址。

安装 Mosquitto 后，在本目录创建密码文件，密码在你自己的终端交互输入，不写入源码：

```powershell
New-Item -ItemType Directory -Force runtime
mosquitto_passwd -c runtime/mosquitto.passwd hub
mosquitto -c deploy/mosquitto.conf.example
```

另一个终端设置 `HUB_MQTT_URL` 为 `mqtt://127.0.0.1:1883`、`HUB_MQTT_PASSWORD` 为刚设置的 hub 测试密码，然后运行 `npm run dev`。屏幕协议测试账号的用户名应为对应设备 ID，并另外加入密码文件。

实物屏台架接入、独立测试网卡/ACL 和每设备账号管理尚未开放。本版本会拒绝非回环 Broker 地址，不要直接改为现场 Broker；不能把保留的模拟数据发送到现场。

## 4. API、配置与安全边界

入口只监听 `127.0.0.1`。`GET /health` 不需认证，仅返回服务状态；总控 HTML/JS/CSS/字体/标志通过静态文件白名单提供，不含凭据。所有业务 HTTP 和 WebSocket 接口仍需要 `Authorization: Bearer ...`。启动生成的令牌写入运行数据目录，CLI/Electron 主进程自动读取，不在终端打印令牌。

已提供 `GET /api/v1/state`、`GET /api/v1/devices`、`GET/PUT /api/v1/config`、`POST /api/v1/commands`、`GET /api/v1/commands/{id}`、`WS /api/v1/events`。命令格式见 [command.schema.json](contracts/command.schema.json)。WebSocket 使用请求头认证，供本机程序使用；当前界面使用同一 API 的 HTTP 快照。

- 运动请求带中枢会话、模式版本和控制代次；接管、故障或断线后旧授权失效。
- 同一命令 ID、相同内容返回已有结果，不再次执行；不同内容拒绝。执行前由 Python 再次校验活动轴、范围和租约。
- Python 接管先本地撤销目标，不等待中枢或界面回复。释放控制优先于普通目标队列。
- 本版普通命令记录上限 1024，达到上限后拒绝新普通操作并要求重启会话，但仍允许释放控制。续租仅保存最近 64 条结果，旧挑战不能重复续租；该原型限制后续由有界会话序号方案替换。
- 配置以版本前置条件和原子替换保存；自动状态、目标、租约不持久化。配置读取失败时拒绝启动，不静默覆盖。
- 默认数据目录为 `runtime/`，已加入 Git 忽略。可以用 `HUB_DATA_DIR` 为测试实例指定独立目录；不要让多个实例共用它。默认文件权限在 Unix 为用户私有，Windows 仍需依赖账户目录 ACL。
- 出于隔离，本版没有真实驱动回退路径；配置 `HUB_ENV=field` 会直接拒绝启动。

## 5. 测试与结构

```powershell
npm test
npm run test:ui
npm run test:python
npm audit
```

`npm test` 先严格编译 TypeScript，再运行 HTTP/WebSocket、真实 Python 子进程、真实 MQTT 收发、Broker 重启、CLI 启动退出和权限回归测试。`test:python` 遵循 `PYTHON_EXEC`，使用可控时钟验证模拟控制核心。

`test:ui` 使用真实后台、MQTT 客户端、浏览器及 Electron，覆盖跟随/接管、窗口失焦、故障、角色/识别、断线、中英文/主题和移动布局，并检查 Canvas 非空、标志加载和底栏不重叠。Windows 默认使用已安装的 Edge；其他系统需先 `npx playwright install chromium`，也可用 `PLAYWRIGHT_CHANNEL` 指定已安装的受支持浏览器。本机 Chromium 下载受证书链阻碍，已改用 Edge 验证，没有绕过 TLS。

本轮 `npm test` 14 项、`test:ui` 2 项通过。截图输出到 `runtime/ui-snapshots/`；Python 9 项测试沿用上一阶段验证，控制模型本轮未修改。事件列表仅是当前 UI 会话记录，不是完整持久审计。

测试中的配置、Broker 端口和运行数据相互隔离；不会操作现场设备。

| 目录 | 内容 |
|---|---|
| [service](service/) | TypeScript 中枢、API、MQTT 网关、进程客户端和测试 Broker |
| [ui](ui/) | 7 寸总控视图、受限 Electron/preload、控制会话逻辑与浏览器测试 |
| [motor-service](motor-service/) | Python 模拟执行模型、进程服务和单元测试 |
| [contracts](contracts/) | 当前 API 命令 JSON Schema |
| [tests](tests/) | TypeScript 与跨进程/MQTT 集成测试 |
| [deploy](deploy/) | CLI、Python 测试入口、Mosquitto 本机模板 |

## 6. 尚未实现

5 寸罗经与 Electron 双屏定位、真实 S288 SDK/串口与独立硬件保护、现场 UDP、实物 P4 屏黑屏/新版授权协议、2.16/3.49 寸统一业务固件与 RS-485 网关集成、三面舵 RUD 桥、OTA、灯控、标定/手感参数、SQLite/完整审计日志、安装包、systemd 部署及自动进程恢复都仍是后续工作。小屏已有独立板级示例，不等于上述业务集成已完成。当前“自动控制”只演示目标位置跟随，不是航向/航迹自动舵算法；本轮确认自动驾驶算法留待以后实现。

当前 JSON 配置、模拟驱动和命令记录适合验证接口，不代表完成整机或安全验收。完整设计见 [中枢程序.md](https://github.com/charmhu/ship101/blob/main/esp10.1/资料/中枢程序.md)。