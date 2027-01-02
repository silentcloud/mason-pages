# PinFrame 贴图

给 iPhone 用的 [jinsb](https://github.com/34306/jinsb) 截图插件。截屏后拖出选区，松手还能移动、缩放。可以把选区贴在其他 App 上方，也可以直接复制、保存到相册、提取文字、翻译或识别二维码。

[复制插件源地址](https://silentcloud.github.io/mason-pages/pinframe/) · [使用与排错](docs/guide.md) · [源码](source/tweaks/PinFrame/tweak.js) · [MIT 许可](LICENSE)

## 安装

需要已能正常运行 [jinsb 2.6.0](https://github.com/34306/jinsb/releases/tag/2.6.0) 的单屏 iPhone。使用独立安装的 jinsb，在 **Log → ⚙︎ → Stay without jinsb** 中确认已开启驻留。安装、更新都通过 GitHub 完成，无需电脑或自建服务。

1. 在 iPhone 上打开 [添加源页面](https://silentcloud.github.io/mason-pages/pinframe/)，点 **复制源地址**。也可以复制下方整行。
2. 打开 **jinsb → Sources → ＋**，粘贴后点 **Add**。进入 **PinFrame · 截图贴图**，选择 **PinFrame 贴图 → GET**。
3. 在 **Tweaks** 中确认 PinFrame 已启用。若插件尚未运行，按 jinsb 提示点 **Inject**。

```text
https://silentcloud.github.io/mason-pages/pinframe/
```

**已经安装？** 在 **Sources** 下拉刷新，进原来的源点 **PinFrame 贴图 → UPDATE**。已添加的 GitHub Raw 源可以继续用，无需重复添加。保存过的开关沿用原值。之前用过截屏自动化的用户请先暂停自动化，避免它继续覆盖剪贴板。

## 第一次框选

解锁 iPhone，同时短按**音量上键和侧边键**。看到画面变暗后，拖出一个框。松开手指，拖四角改变宽高，拖边只调一个方向，拖框内移动，拖框外重选。

试着框住一句英文，点 **翻译**。PinFrame 在后台识别文字，直接打开 iOS 翻译面板。收起面板就能继续调整原选区。想先看原文或只翻其中一句，再点 **OCR** 并选中文字。

如果系统全屏预览挡住了选框，到 **Settings → General → Screen Capture** 关闭 **Full-Screen Previews**。习惯轻点背面的用户，把 **Settings → Accessibility → Touch → Back Tap** 中的双击或三击设为 **Screenshot** 即可。

| 工具 | 用法 |
| --- | --- |
| 贴图 | 把选区悬浮在屏幕上，最多 3 张。单指拖动，双指缩放，双击收起，长按打开菜单。 |
| 复制 | 复制选区图片，成功后退出框选。 |
| 保存 | 在系统面板点 **存储图像 / Save Image**，把选区存入相册。 |
| OCR | 查看或复制识别出的原文。下拉结果面板回到选区。 |
| 翻译 | 直接翻译选区。画框前可点 **整屏翻译**，已有贴图也可以单独翻译。 |
| QR | 查看二维码内容，链接由你决定是否打开。 |

## 0.6.0 的默认设置

在 **Tweaks → PinFrame 贴图** 中修改。新安装和未单独保存的设置使用以下默认值。

- **截屏后框选、支持轻点背面截屏、横屏跟随** 默认开启。只用实体按键时，可以关闭轻点背面支持。
- **识别语言** 默认简中和英文，**翻译方向** 默认中英互译。系统翻译面板决定最终可用语种。
- **显示剪贴板贴图按钮** 默认关闭，平时屏幕边缘不留浮钮。想导入其他图片时可以打开。
- 旧版的松手立即贴图、手动贴图宽度和自动化原尺寸开关已移除。松手后统一保留选区，贴图大小可用双指调整，自动化导入会根据图片比例选择编辑方式。

## 隐私与兼容性

**iOS 仍可能保存整屏原图。** 取消框选不会删除相册里的截图。插件不持续读取剪贴板，不主动上传截图。OCR 和 QR 由设备上的 Vision 处理。点翻译后，识别出的文字会交给系统翻译，可能联网。[离线翻译与隐私说明](docs/guide.md#翻译与隐私)

插件在 SpringBoard 中运行，使用的系统内部接口可能随 iOS 变化，异常时桌面可能重载。0.6.0 已通过模拟测试，尚未在 iOS 27 真机验证。首次使用建议先用一段普通文字试截。

## 开发

在 `pinframe/` 目录使用 Node.js 24 即可构建和测试，无需安装依赖。

```sh
node build.mjs
node --test tests/test.mjs
```

修改 [插件脚本](source/tweaks/PinFrame/tweak.js)、[设置与版本](source/tweaks/PinFrame/package.json) 或 [源信息](source/source.json) 后重新构建，并一并提交生成的 [repo.json](repo.json)。测试用例模拟系统接口，覆盖选区、裁剪、贴图、识别和翻译交互。[真机检查与反馈](docs/guide.md#真机检查与反馈)

## 许可

Copyright © 2027 silentcloud。MIT 许可仅适用于本仓库的 `pinframe/` 目录。分发时请保留[版权与许可声明](LICENSE)。jinsb 等外部项目沿用各自的许可证。
