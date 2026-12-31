# Obsidian 发版规则

- 已登记的插件 ID 为 `yigao-chengkan`。改显示名、项目名或英文名时保留此 ID。手动安装目录和压缩包内的根目录必须与 ID 相同。
- 确认版本文件一致、严格扫描通过、本地构建和全套测试通过。等 main 对应提交的 CI 通过后，才能推送带完整说明的 x.y.z 注释标签。不得擅自移动或覆盖公开标签。
- GitHub 自动生成的源码包不能用于安装。Release 必须有正文，并单独附上 main.js、manifest.json、styles.css。禁止提交构建生成的 main.js。
- 核对 Release 工作流的最终状态、公开下载链接、文件摘要和清单 ID、版本。仅有标签、草稿或 main CI 成功时不能报告发布完成。
