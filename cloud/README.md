# Lab Manager Fdu 云端版

[打开共享台账](https://lab-manager-fdu.auburnmonk4.chatgpt.site/)

共享台账通过云端 Worker 处理登录、授权、版本冲突和库存变更，D1 保存结构化记录，R2 保存标签图片。浏览器端使用 Tesseract.js 识别标签、ExcelJS 处理工作簿。识别可能出错，务必对照原图复核。上传照片会存入云端，只应上传获准共享的内容。

管理员首次设置需要站点所有者持有的设置码。管理员可在个人菜单中创建成员和只读账号。每个人使用独立账号。登录会话有效期 8 小时。通过刷新台账获取其他人的最新变更，遇到冲突时核对最新库存再录入。

## 自行部署

此目录提供独立 Worker 入口。线上托管使用 Sites 的 Cloudflare Worker 入口，业务代码与界面位于 worker 和 public/ui。自托管需自行配置云资源。

1. 复制 wrangler.example.toml 为 wrangler.toml，配置自己的 D1 库和 R2 桶，绑定名为 DB 和 BUCKET。在新库中执行本目录 SQL 迁移一次。
2. 生成独立、高强度随机设置码，私下保存，将设置码原文的 SHA-256 小写十六进制摘要设为 Worker 密钥 SETUP_SHA256。请勿把设置码或密钥提交到代码仓库。
3. 使用 Wrangler 部署，启用 HTTPS。首次打开输入设置码并设置首位管理员的账号密码。已有管理员后设置码不再生效。正式使用前验证访问权限及存储备份，遵守所在实验室数据管理要求。

不包含本机账号、正式库存或任何真实标签照片。网页版与 Python 单机版使用不同的数据存储。Excel 仅用于受控的初始建账和报表导出，无法迁移账号、照片、历史流水或借出状态。

界面资源与单机版相同。OCR 字库来自 @tesseract.js-data/chi_sim 和 @tesseract.js-data/eng 1.0.0，采用 4.0.0_best_int，另见 [Tesseract 字库许可](https://github.com/tesseract-ocr/tessdata_fast/blob/main/LICENSE)。各库许可随 public/ui 提供。
