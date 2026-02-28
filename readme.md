# OpenCode Provider Manager

一个面向 OpenCode 用户的桌面小工具，用来在**项目级**快速管理 `opencode.json`，实现第三方 Provider 与模型的可视化添加、编辑与导入。

> 项目地址：`https://github.com/WEP-56/opencode-provider-manager`

## 为什么做这个工具


很多用户一开始会尝试改全局配置（如 `opencode.jsonc` / `auth.json`），但实际项目协作里，最稳妥的方式是直接在项目根目录维护 `opencode.json`。
同时，opencode缺少从第三方服务批量导入模型的功能。但在本工具，输入baseurl和key然后点击点击“扫描模型”，即可快速获取提供商的模型列表，并自动写入到项目的opencode.json中。

本工具专注这一点：

- 项目里有 `opencode.json`：读取并增量修改
- 项目里没有 `opencode.json`：自动创建并写入

## 核心功能

- **翻页引导式导入向导**（6 步）
  - 选择项目目录
  - 输入 Base URL / API Key / Provider 信息
  - 扫描模型（支持手动补充）
  - JSON 预览与可选编辑
  - 导入写入
  - 成功提示（重启 OpenCode）

- **配置管理区（右侧）**
  - 选择已有 `opencode.json` 进行管理
  - 可视化查看 Provider 列表
  - 编辑 Provider 名称、Base URL、API Key、模型列表
  - 删除指定 Provider
  - 会话内配置列表支持“关闭显示”（不删除实际文件）

- **冲突处理策略**（同名 Provider）
  - 覆盖已有
  - 自动追加编号后缀新增（如 `provider-2`）
  - 导入时询问

- **内置帮助文档弹层**
  - 顶部 `?` 按钮打开
  - 包含使用文档、QA、GitHub 外链（系统浏览器打开）

## 使用方法

1. 启动工具。
2. 在左侧导入向导中选择项目目录。
3. 填写 Provider 参数并扫描/补充模型。
4. 检查 JSON 预览（可编辑）。
5. 导入后重启 OpenCode，或重新进入该项目会话。

## 关于release

- 安装包：
  - `OpenCode Provider Manager_0.1.0_x64-setup.exe`
- 免安装绿色版：
  - `opencode-provider-manager.exe`

## 本地开发

```bash
npm install
npm run tauri dev
```

## 构建发布

```bash
npm run tauri build
```

构建产物位于：

- `src-tauri/target/release/opencode-provider-manager.exe`
- `src-tauri/target/release/bundle/`

## 常见问题

### 1) 导入后在 OpenCode 中看不到新模型

请重启 OpenCode，或重新进入目标项目会话，让项目级 `opencode.json` 重新加载。

### 2) 扫描模型失败

优先检查：

- `Base URL` 是否正确（是否应带 `/v1`）
- `API Key` 是否可用
- 服务端是否开放 `GET /v1/models`

如果对方不开放模型列表接口，可直接手动添加模型再导入。

### 3) 关闭“当前会话已管理配置”会不会删除文件

不会。只是从当前会话列表中移除显示，不影响磁盘上的配置文件。

## License

MIT
