# Lab Manager Fdu · Android 0.3.4

[下载签名 APK](https://github.com/Taotaq/Lab-Manager-Fdu/releases/download/android-v0.3.4/Lab-Manager-Fdu-0.3.4.apk) · [校验文件](https://github.com/Taotaq/Lab-Manager-Fdu/releases/download/android-v0.3.4/Lab-Manager-Fdu-0.3.4.apk.sha256) · [网页版](https://lab-manager-fdu.auburnmonk4.chatgpt.site/)

支持 Android 8.0 及以上版本，建议使用新版系统 WebView。APK 使用项目独立签名，未通过应用商店分发。使用系统浏览器下载并通过系统安装界面安装。如设备由机构管理，请按设备管理要求操作。

## 本次更新

「我的 → 整理标签文字」新增一键导入。管理员整理单瓶标签后，点「一键导入」可把候选值带入新增试剂表单。对照标签，填写位置并确认入库。实际余量留空会标为待核实，遇到同名或同 CAS 会提示确认是否为另一瓶。修改原文后需重新整理。成员及只读账号仍可整理文字。

## 个人大模型 API

登录后在「我的 → 个人大模型 API」填写自己的密钥。默认选择复旦 CFFF 的 DeepSeek，安卓内置页面从设备直接访问校内 HTTPS 接口，需要校园网和有效证书，尚未在校内实测。支持测试连接、粘贴文字整理和管理员拍照复核。刷新或退出后需重新输入。商业服务使用独立密钥，经台账服务端转发，可能计费。[使用和隐私说明](https://github.com/Taotaq/Lab-Manager-Fdu#个人大模型-api)

## 联网使用

客户端复用云端台账的账号、权限和数据接口。网页和安卓应用分别登录。前台每 35 秒检查更新，回到应用时也会检查。编辑、拍照复核与 Excel 导入期间暂停此检查。遇到版本冲突时，刷新后核对再提交。

安卓 15 模拟器访问正式站点时曾遇到托管平台拒绝 WebView 请求（HTTP 403）。若遇到连接提示，可点“在系统浏览器登录”，或直接打开网页版。不同网络和设备的可用性可能不同。浏览器模式与应用里的登录状态独立。

## 离线拍照制表

1. 选择“离线拍照制表”，拍摄一瓶标签或选择照片，核对名称、CAS、规格和单位，填写房间、柜号及层位。
2. 点“核对并加入清单”。完成一批后点“保存 Excel”，选择保存位置。临时清单仅保存在内存中，退出、系统回收应用或切换到登录页会清空。请及时保存。
3. 联网后由管理员在共享台账中选择“Excel 导入”，核对预览和重复项，再确认入库。离线清单不自动上传，不包含照片或实际余量，也不支持离线借还。

只有使用拍照功能时才申请摄像头权限。选择照片和打开 Excel 使用安卓系统文件选择器。离线模式在设备上识别，在线“拍照建账”会把照片和草稿保存到云端。请遵守实验室的数据管理要求。

## 构建

使用 Python 3.11、JDK 17、Android SDK Platform 35 和 Build Tools 35.0.0。设置 JAVA_HOME 和 ANDROID_HOME 后在本目录运行构建。可通过 LAB_BUILD_TOOLS 和 LAB_ANDROID_JAR 指定独立的工具目录及 android.jar。

- 首次构建自有版本使用 `python build.py --new-key`，生成签名材料后请妥善保管。
- 后续运行 `python build.py` 使用已有签名。默认密钥目录为用户主目录下的 `.lab-manager-fdu-signing`，可用 LAB_ANDROID_SIGNING 覆盖。密钥和密码禁止提交。
- 输出为 build 目录中的 APK 和 SHA-256 校验文件。构建脚本将仓库 cloud 目录中的前端、Excel 库和 OCR 字库打入 APK。网页界面变更需要重新构建，台账数据走同一云端 API。
