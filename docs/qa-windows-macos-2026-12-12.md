# CC GUI SVN 0.2.1 跨平台逐项验收

- 基准为 `68bb01a5312bb63aec2af7450306a968f2aec502`，开发分支为 `fix/bugs-and-improvements`。
- macOS 本机使用 CC GUI 1.2.8、macOS 27.2.1、SVN 1.14.5。已安装的 `main.js` 和 `manifest.json` 与受测版本的 SHA-256 一致。真实宿主使用独立临时 SVN 仓库。
- Windows 本轮使用 GitHub Actions 的 Windows Server 2025 和 SlikSVN 1.14.5，执行实际 Windows 文件系统和 svn.exe 操作，界面由测试宿主渲染。Windows 11 桌面宿主验收仍待完成。
- 回归流水线的 macOS 两轮各 8 通过，Windows 两轮各 7 通过、1 个中文参数用例失败并标为 TODO。另跑全量套件 58 项，56 通过、2 项测试装置失败，边界套件 24 项全通过。[跨平台运行](https://github.com/sheldon0112/plugin-svn/actions/runs/48980729732) · [Windows 路径取证](https://github.com/sheldon0112/plugin-svn/actions/runs/48980734321)

## 确认问题

| 编号 | 平台与影响 | 实际复现 |
| --- | --- | --- |
| BUG-01 | macOS 原生确认。路径校验误拦截以 ASCII 字母加冒号开头的工作副本内路径，导致差异打不开，也影响复用此校验的操作。 | 创建并纳入 `a:b.txt`，真实 CC GUI 更改列表能显示该文件，点击差异报「请输入工作副本内的相对路径」。终端对同一绝对路径执行 SVN diff 可见内容。[路径校验](../main.js#L576) |
| BUG-02 | macOS 原生确认。查询仍在本地、但已从仓库 HEAD 删除的文件历史会失败。Windows 共用查询逻辑，尚无此场景的 Windows 实测。 | 本地保留并修改 `example.txt`，另一工作副本提交删除。原生「对比服务器」显示远端删除，右键「查看文件历史」得到 `E160013`。`svn log <本地文件>@BASE` 返回 r1。插件历史 URL 固定使用 `@HEAD`。[历史查询](../main.js#L806) |
| COMPAT-01 | Windows SlikSVN 1.14.5 在 ACP 1252 环境中无法检出至中文目录。 | Windows 专项中控制台代码页已为 65001。继承环境和显式设置 `LC_ALL=en_US.UTF-8` 均将「中文目录」变成 `????`，报 `E720123`。同一探针的 Node 子进程收到完整中文参数。macOS 同类中文操作通过。 |
| QA-01 | 全量测试装置落后于已发布版本。 | QA-029、QA-058 均硬编码期望 `0.2.0`，基准实际为 `0.2.1`，断言提前终止。默认套件中的模拟安装和卸载用例通过。[旧版本断言](../test/full-coverage.mjs#L180) |
| DOC-01 | 中英文 README 仍显示旧版本和旧支持描述，且功能表未列齐新增功能。 | 比对 [中文 README](../README.md)、[英文 README](../README.en.md) 与 [manifest](../manifest.json)。检出、属性编辑、创建分支或标签、合并、连接诊断和操作日志均已有实现。 |

## 功能核实矩阵

「原生」表示在 CC GUI 桌面实际操作。「SVN」表示使用该操作系统上的真实 SVN、临时仓库及模拟宿主。「模拟」表示输入、宿主或 SVN 响应由测试控制。Windows 全量路径模拟另由 macOS SVN 执行，单独注明。

| 功能 | macOS | Windows |
| --- | --- | --- |
| 启动注册、侧栏、中心页签 | 原生通过，侧栏可打开 SVN 页签 | 模拟宿主通过 |
| 安装、升级、卸载 | 原生确认当前已安装版本可加载；模拟安装及卸载通过；原生热重载及卸载未重测 | 模拟安装及卸载通过；原生未测 |
| 工作区列表、选择、无效工作区、根路径 | 原生能切换并读取 r1；旧失效登记项显示 SVN 错误及重试 | 模拟 UI 及根路径表示断言通过；盘符、UNC、大小写、分隔符为路径单测 |
| 检出及登记，URL、修订和目标校验 | 原生检出登记通过；校验用例通过；中文、空格及 @ 用例通过 | SVN 普通与空格 @ 用例通过；SlikSVN 中文目录失败 |
| 本地状态、筛选、勾选、隐藏选项、远端对比 | 原生显示新增、本地修改和远端删除；模拟 UI 筛选及选择通过 | Windows 回归通过模拟 UI 和真实 SVN 状态用例 |
| 更新和工作副本清理 | SVN 更新拉取内容、清理完成 | 基础回归覆盖更新流程；清理的独立用例使用 Windows 路径模拟 |
| 工作副本差异、未纳入文件、二进制、CRLF | SVN 文本、合成差异、二进制提示、CRLF 通过；冒号路径见 BUG-01 | 基础差异在 Windows 回归通过；NUL 合成差异、二进制和 CRLF 组合另用路径模拟 |
| 历史及筛选、分页 | SVN 作者、关键词、路径和日期过滤、20 条翻页通过；远端删除场景见 BUG-02 | Windows 基础历史交互通过；逐过滤条件及分页主要使用路径模拟 |
| 修订详情、整版和单文件差异 | SVN 通过 | Windows 基础回归及路径模拟覆盖；详细断言见全量证据 |
| 逐行溯源、修订跳转及 5000 行上限 | SVN 溯源通过；跳转和边界由测试宿主覆盖 | 主要使用路径或响应模拟，原生未测 |
| 纳入、还原、删除、提交、范围隔离 | SVN 通过；中文及特殊路径通过常规用例，冒号路径见 BUG-01 | SVN 实际提交、纳入、还原、删除及范围隔离通过；中文失败见 COMPAT-01 |
| 文本冲突、传入差异、解决 | SVN 通过 | 基础冲突流程在 Windows 回归通过，完整传入对比另用路径模拟 |
| 属性冲突和树冲突 | SVN 各自通过，`working` 模式可处理 | 完整独立场景以路径模拟为主 |
| 属性读取、设置、删除与提交 | SVN 通过；二进制编码标记经响应模拟覆盖 | SVN 扩展回归通过；中文限制见 COMPAT-01 |
| 忽略规则、追加、去重、显示 | SVN 通过 | SVN 普通规则通过；显示忽略项和去重的组合另用路径模拟 |
| 文件锁查询、加锁和解锁 | SVN 通过，重复加锁和无有效锁解锁被拒绝 | SVN 获取和释放文件锁通过；界面仍待桌面验收 |
| 分支和标签创建、切换 | SVN 创建分支、拒绝同名、切换、脏工作区保护通过；标签与分支共享复制入口 | SVN 分支创建与切换通过；独立标签和桌面入口仍待验收 |
| 合并预演、实际合并和脏工作区保护 | SVN 通过；插件明确拒绝工作副本根路径包含 @ 的合并 | SVN 常规合并通过；脏工作区与界面保护另有路径模拟 |
| 连接诊断、缺依赖、认证、代理、证书、超时和只读 | SVN 本地连接通过；失败类型主要经注入验证，另有本地只读测试 | 失败类型经模拟覆盖；真实 Windows 域、代理及证书环境未测 |
| 命令输出上限、操作记录、脱敏与写操作互斥 | 注入验证 64 KiB、100 条上限、错误脱敏和失败解锁 | Windows 默认扩展回归及响应模拟覆盖 |
| 剪贴板、失败提示、重试 | 三处入口的失败反馈、回退和重试经测试宿主覆盖 | 同步在 Windows Runner 的测试宿主通过；实际系统剪贴板策略未测 |
| 中英文、主题、键盘 | 中英文提示和主题 CSS 经模拟检查；原生仅观察默认语言和主题 | 中英文提示用例通过；主题切换、DPI、键盘及原生绘制未测 |

补测范围包括 Windows 11 桌面安装及热重载、系统剪贴板策略、键盘、DPI、多显示器、真实 UNC 共享和 NTFS ACL、实际长路径 I/O，以及带真实 HTTPS 认证、证书或代理的 SVN 服务。macOS 原生检查使用临时本地仓库，保留了本次登记的 `host-ui-wc` 供复查。此次交付仅增加验收报告。

## 自动化逐例结果

| 编号 | 环境 | 用例 | 结果 |
| --- | --- | --- | --- |
| QA-001 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 检出并登记工作区 | 通过 |
| QA-002 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 拒绝无效目标、凭据 URL 与修订 | 通过 |
| QA-003 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 中文空格与 @ 文件真实提交 | 通过 |
| QA-004 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 仅提交所选文件 | 通过 |
| QA-005 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 远端变更查询不写本地；更新后写入 | 通过 |
| QA-006 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 属性读写、删除与提交 | 通过 |
| QA-007 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 保留旧规则、追加及去重、显示忽略项 | 通过 |
| QA-008 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 查询、加锁、拒绝重复加锁、解锁 | 通过 |
| QA-009 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 20 条分页及作者、关键词、路径、日期过滤 | 通过 |
| QA-010 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 读取改动路径、整版和仓库文件差异、逐行溯源 | 通过 |
| QA-011 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 创建、重复检查、脏工作区拒绝、干净切换 | 通过 |
| QA-012 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 预演不修改，正式合并写入，脏工作区保护 | 通过 |
| QA-013 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 真实文本冲突及传入版本比较 | 通过 |
| QA-014 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 真实property冲突与 working 解决 | 通过 |
| QA-015 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 真实tree冲突与 working 解决 | 通过 |
| QA-016 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 未纳入文件合成差异、二进制提示和 CRLF 解析 | 通过 |
| QA-017 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 目录删除提交与 svn cleanup | 通过 |
| QA-018 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 真实本地仓库连接 | 通过 |
| QA-019 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 依赖缺失 | 通过 |
| QA-020 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 认证失败 | 通过 |
| QA-021 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 代理失败 | 通过 |
| QA-022 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 证书失败 | 通过 |
| QA-023 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 超时 | 通过 |
| QA-024 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 权限只读 | 通过 |
| QA-025 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 64 KiB 拒绝、日志脱敏与 100 条上限 | 通过 |
| QA-026 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 相对路径越界、盘符、UNC、大小写与长路径字符串 | 通过 |
| QA-027 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 现代接口及回退分支 | 通过 |
| QA-028 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 真实中文 CRLF 文件及只读写入拒绝 | 通过 |
| QA-029 | macOS 真实 SVN/文件系统；API 使用 SDK 测试适配器 | 目录安装、同 ID 覆盖升级、清理 | 失败 |
| QA-030 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 检出并登记工作区 | 通过 |
| QA-031 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 拒绝无效目标、凭据 URL 与修订 | 通过 |
| QA-032 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 中文空格与 @ 文件真实提交 | 通过 |
| QA-033 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 仅提交所选文件 | 通过 |
| QA-034 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 远端变更查询不写本地；更新后写入 | 通过 |
| QA-035 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 属性读写、删除与提交 | 通过 |
| QA-036 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 保留旧规则、追加及去重、显示忽略项 | 通过 |
| QA-037 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 查询、加锁、拒绝重复加锁、解锁 | 通过 |
| QA-038 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 20 条分页及作者、关键词、路径、日期过滤 | 通过 |
| QA-039 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 读取改动路径、整版和仓库文件差异、逐行溯源 | 通过 |
| QA-040 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 创建、重复检查、脏工作区拒绝、干净切换 | 通过 |
| QA-041 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 预演不修改，正式合并写入，脏工作区保护 | 通过 |
| QA-042 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 真实文本冲突及传入版本比较 | 通过 |
| QA-043 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 真实property冲突与 working 解决 | 通过 |
| QA-044 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 真实tree冲突与 working 解决 | 通过 |
| QA-045 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 未纳入文件合成差异、二进制提示和 CRLF 解析 | 通过 |
| QA-046 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 目录删除提交与 svn cleanup | 通过 |
| QA-047 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 真实本地仓库连接 | 通过 |
| QA-048 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 依赖缺失 | 通过 |
| QA-049 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 认证失败 | 通过 |
| QA-050 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 代理失败 | 通过 |
| QA-051 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 证书失败 | 通过 |
| QA-052 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 超时 | 通过 |
| QA-053 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 权限只读 | 通过 |
| QA-054 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 64 KiB 拒绝、日志脱敏与 100 条上限 | 通过 |
| QA-055 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 相对路径越界、盘符、UNC、大小写与长路径字符串 | 通过 |
| QA-056 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 现代接口及回退分支 | 通过 |
| QA-057 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 模拟 UTF-16 路径、CRLF 与只读拒绝边界 | 通过 |
| QA-058 | Windows 模拟：路径/CRLF/错误注入；SVN 后端为 macOS | 目录安装、同 ID 覆盖升级、清理 | 失败 |
| EDGE-M-1 | macOS/SDK 响应与错误注入 | 无效 XML 不当作成功数据 | 通过 |
| EDGE-M-2 | macOS/SDK 响应与错误注入 | 溯源 5000 行上限 | 通过 |
| EDGE-M-3 | macOS/SDK 响应与错误注入 | 非法溯源格式拒绝 | 通过 |
| EDGE-M-4 | macOS/SDK 响应与错误注入 | 二进制属性编码标识 | 通过 |
| EDGE-M-5 | macOS/SDK 响应与错误注入 | 属性和树冲突汇总 | 通过 |
| EDGE-M-6 | macOS/SDK 响应与错误注入 | 仅属性修改计为本地变更 | 通过 |
| EDGE-M-7 | macOS/SDK 响应与错误注入 | 无文本来源的传入差异拒绝 | 通过 |
| EDGE-M-8 | macOS/SDK 响应与错误注入 | 参数边界与命令超时配置 | 通过 |
| EDGE-M-9 | macOS/SDK 响应与错误注入 | 写操作互斥与失败后解锁 | 通过 |
| EDGE-M-10 | macOS/SDK 响应与错误注入 | 文本/属性/树冲突数量解析 | 通过 |
| EDGE-M-11 | macOS/SDK 响应与错误注入 | 空格 @ 与中文命令保持原参数 | 通过 |
| EDGE-M-12 | macOS/SDK 响应与错误注入 | 剪贴板所有写入方式失败应可观测 | 通过 |
| EDGE-W-13 | Windows 模拟/SDK 响应与错误注入 | 无效 XML 不当作成功数据 | 通过 |
| EDGE-W-14 | Windows 模拟/SDK 响应与错误注入 | 溯源 5000 行上限 | 通过 |
| EDGE-W-15 | Windows 模拟/SDK 响应与错误注入 | 非法溯源格式拒绝 | 通过 |
| EDGE-W-16 | Windows 模拟/SDK 响应与错误注入 | 二进制属性编码标识 | 通过 |
| EDGE-W-17 | Windows 模拟/SDK 响应与错误注入 | 属性和树冲突汇总 | 通过 |
| EDGE-W-18 | Windows 模拟/SDK 响应与错误注入 | 仅属性修改计为本地变更 | 通过 |
| EDGE-W-19 | Windows 模拟/SDK 响应与错误注入 | 无文本来源的传入差异拒绝 | 通过 |
| EDGE-W-20 | Windows 模拟/SDK 响应与错误注入 | 参数边界与命令超时配置 | 通过 |
| EDGE-W-21 | Windows 模拟/SDK 响应与错误注入 | 写操作互斥与失败后解锁 | 通过 |
| EDGE-W-22 | Windows 模拟/SDK 响应与错误注入 | 文本/属性/树冲突数量解析 | 通过 |
| EDGE-W-23 | Windows 模拟/SDK 响应与错误注入 | 空格 @ 与中文命令保持原参数 | 通过 |
| EDGE-W-24 | Windows 模拟/SDK 响应与错误注入 | 剪贴板所有写入方式失败应可观测 | 通过 |
