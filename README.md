# Lab Manager Fdu

实验室试剂台账、单瓶标签识别、库存查询、借还记录和 Excel 报表。课题组独立项目，非学校官方服务。

## 安卓客户端

[下载 Android 0.3.2 APK](https://github.com/Taotaq/Lab-Manager-Fdu/releases/download/android-v0.3.2/Lab-Manager-Fdu-0.3.2.apk) · [版本与校验文件](https://github.com/Taotaq/Lab-Manager-Fdu/releases/tag/android-v0.3.2) · [使用及构建说明](android/README.md)

支持手机拍照、离线制表和 Excel 导出。内置 WebView 如无法连接云端，可在系统浏览器中登录共享台账。离线清单请及时保存，联网后由管理员核对导入。

## 共享台账

[进入云端登录页](https://lab-manager-fdu.auburnmonk4.chatgpt.site/) · [GitHub Pages 入口](https://taotaq.github.io/Lab-Manager-Fdu/) · [云端版与部署说明](cloud/README.md)

登录页公开，库存与照片需要实验室账号和相应权限。GitHub Pages 仅提供入口，登录和台账操作在独立云端完成。

## 个人大模型 API

1. 登录后进入「我的实验室 → 个人大模型 API」。每位成员使用自己的密钥，无密钥可继续使用原有台账和 OCR。
2. 默认选择「复旦 CFFF · 校内」和 `deepseek-v4-flash`。在校园网打开 [CFFF](https://cfff.fudan.edu.cn/)，进入「统一控制台 → 模型服务 → 我的模型」申请个人 API Key。[学校说明](https://newsroom.fudan.edu.cn/_s3/2026/1127/c596a151298/page.psp)
3. 填写密钥后可先「测试连接」，只发一条测试短句。点「本页启用」后可粘贴单瓶标签原文，管理员还可在拍照复核时点「AI 整理文字」。结果需要对照实物点选确认。模型不决定库存余量、化学性质和危险性。
4. 在个人设置里可清除密钥。密钥只保留在当前页面内存中，刷新、退出或关闭页面后重新填写。切换平台请重新输入对应密钥，切勿混用校园密钥和商业密钥。

### 网络与数据

- CFFF 使用设备访问 `https://console.cfff.fudan.edu.cn/token/v1/chat/completions`，需要有效 HTTPS 证书和校园网访问权限。公开资料中的校内接口有 HTTP 版本，当前只支持 HTTPS，尚未在校内实测。网页直连还需要服务端允许跨域。如遇跨域限制，可在同一台电脑上启动本项目 Windows 版，勾选「通过本机 Windows 版连接校园网」，并允许浏览器访问本地网络。该本机接口只接受正式站点的指定请求，使用固定校内地址。安卓内置页面通过原生 HTTPS 访问。不会自动降级至明文或替换成商业接口。
- 使用 CFFF 时，个人密钥由设备发送到校内模型。共享台账的原有照片和 OCR 草稿仍保存在台账云端。请勿向不符合实验室规定的系统上传敏感资料。
- DeepSeek 官方与通义千问百炼使用各自的商业密钥，测试与识别可能计费。使用这两个平台时，密钥和请求经所在版本的服务端转发，不写入数据库。DeepSeek 仅处理文字，千问在照片复核时可发送当前压缩照片。每次发送前均提示确认。
- 校内接口和安卓设备均需现场验证。回归测试使用模拟响应，不需要真实密钥。Windows 运行 `python 开发/v03/test_llm.py`，Node 运行 `node --test cloud/tests/llm.test.mjs`。

## 本地运行

Windows 安装 Python 3.11 后双击「启动 Lab Manager Fdu V0.3.cmd」。首次启动会在项目目录创建虚拟环境、安装依赖。仅在本机地址 127.0.0.1:18742 提供服务。

- [拍照建账与测试](V0.3%20使用说明.md)
- [台账与借还](V0.2%20使用说明.md)

本地数据库、账号、照片和真实库存不在版本库中。标签识别结果需要人工核对。登记化学性质请核对对应产品的资料和版本。

界面使用 Lucide 图标和 Noto Serif SC 字体，许可见开发目录。学校标识权利归原权利人。

