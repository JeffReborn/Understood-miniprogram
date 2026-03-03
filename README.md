# 懂了又没懂 · 潜台词解读

一款轻量微信小程序，帮助用户从**职场、社交、情感**等场景下的对话中理解语气与潜台词，结果仅供娱乐与参考。

## 功能

- 支持**文字输入**或**上传聊天截图**（图片识别提取对话）
- 选择场景：职场 / 社交 / 情感
- 基于 AI 对对话进行语气与潜台词分析，生成解读报告
- 含隐私政策与使用说明页

## 技术栈

- 微信小程序 + 微信云开发
- 云函数：Node.js，调用腾讯混元大模型（图文识别 + 文本分析）

## 项目结构

```
├── app.js / app.json / app.wxss     # 小程序入口与全局配置
├── pages/
│   ├── home/                         # 首页：输入/上传、选场景、发起分析
│   ├── report/                       # 报告页：展示解读结果
│   └── privacy/                      # 隐私政策
├── cloudfunctions/
│   └── generateAnalysis/             # 云函数：OCR/分析
├── project.config.example.json      # 项目配置示例（不含 AppID）
└── project.config.json              # 本地配置（由示例复制并填写 AppID，已加入 .gitignore）
```

## 本地运行

1. 安装 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)
2. 克隆本仓库，用开发者工具打开项目目录
3. 将 `project.config.example.json` **复制为** `project.config.json`，在 `appid` 处填入你的小程序 AppID
4. 云函数需在微信云开发控制台开通并部署 `generateAnalysis`
5. 编译运行即可

## 说明

- 本小程序需**企业主体**并满足深度合成类目资质方可正式上架
- 请勿上传涉密、违法或他人隐私内容

---

*结果仅供娱乐与参考，不构成任何专业建议。*
