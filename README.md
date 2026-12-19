# Lab Manager Fdu

实验室试剂台账、单瓶标签识别、库存查询、借还记录和 Excel 报表。课题组独立项目，非学校官方服务。

## 安卓客户端

[下载 Android 0.3.1 APK](https://github.com/Taotaq/Lab-Manager-Fdu/releases/download/android-v0.3.1/Lab-Manager-Fdu-0.3.1.apk) · [版本与校验文件](https://github.com/Taotaq/Lab-Manager-Fdu/releases/tag/android-v0.3.1) · [使用及构建说明](android/README.md)

支持手机拍照、离线制表和 Excel 导出。内置 WebView 如无法连接云端，可在系统浏览器中登录共享台账。离线清单请及时保存，联网后由管理员核对导入。

## 共享台账

[进入云端登录页](https://lab-manager-fdu.auburnmonk4.chatgpt.site/) · [GitHub Pages 入口](https://taotaq.github.io/Lab-Manager-Fdu/) · [云端版与部署说明](cloud/README.md)

登录页公开，库存与照片需要实验室账号和相应权限。GitHub Pages 仅提供入口，登录和台账操作在独立云端完成。

## 本地运行

Windows 安装 Python 3.11 后双击「启动 Lab Manager Fdu V0.3.cmd」。首次启动会在项目目录创建虚拟环境、安装依赖。仅在本机地址 127.0.0.1:18742 提供服务。

- [拍照建账与测试](V0.3%20使用说明.md)
- [台账与借还](V0.2%20使用说明.md)

本地数据库、账号、照片和真实库存不在版本库中。标签识别结果需要人工核对。登记化学性质请核对对应产品的资料和版本。

界面使用 Lucide 图标和 Noto Serif SC 字体，许可见开发目录。学校标识权利归原权利人。

