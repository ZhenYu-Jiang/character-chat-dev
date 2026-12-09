# CharacterChat Dev

本地运行的 AI 角色聊天与小说创作应用。让角色、世界观和故事在同一个空间中延续。

## 功能

- 本机多账号，分别保存创作资料与 API 配置。
- 世界观、角色、场景和关键词世界书。
- 单人聊天、多人群聊及剧情模式。
- 人物状态、剧情记忆、对话分支和历史管理。
- 小说大纲、章节创作与文本导出。
- 本地备份与恢复、深浅主题及手机布局。

## 运行

使用 Node.js 20 或更高版本，并安装 npm。

```sh
npm ci
npm run dev
```

打开 http://localhost:3000，创建自己的本机账号，在设置中填写兼容 OpenAI Chat Completions 的 API 地址、密钥与模型。没有预置账号、角色、聊天记录或密钥。远程模型调用需要网络，并可能产生服务商费用；浏览器直连要求接口支持 CORS。

```sh
npm run typecheck
npm run lint
npm run build
npm start
```

默认监听局域网；仅供本机访问时使用 `npm run dev -- -H 127.0.0.1` 或 `npm start -- -H 127.0.0.1`。这是本地应用，不适合直接作为公开互联网服务部署。

## 数据与隐私

运行时的账号、创作资料及配置存储在 `.local-data/`。该目录、环境文件、数据库、依赖及构建产物已加入 `.gitignore`，请勿强制提交。备份导出可能包含个人资料和 API 配置，应保存在仓库之外。

此源代码发行版不附带开发者的测试素材、评测报告、本地数据库、环境配置或旧 Git 历史。首次启动会创建新的本地数据。模型输出与状态校验不能保证故事事实完全正确，关键内容需要自行检查。

## 技术栈

Next.js、React、TypeScript、Tailwind CSS、Zustand、SQLite。

## 许可证

沿用原项目的 Mulan PSL v2，见 [LICENSE](LICENSE)。
