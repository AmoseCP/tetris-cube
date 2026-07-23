# Tetris Cube — 经典俄罗斯方块（HTML5）

一款基于 **HTML5 Canvas + CreateJS** 的经典俄罗斯方块网页游戏。项目最初写于 2016 年，
2026 年在**保持原有架构不变**的前提下完成了一次全面的现代化重构：移除 jQuery、
用 ES2022 语法重写全部游戏代码、修复了一批影响可玩性的 bug。

无需构建、无需安装依赖 —— 一个静态服务器即可运行。

![game](sprites/logo_menu.png)

## 在线试玩

启用 GitHub Pages 后即可通过 `https://<用户名>.github.io/<仓库名>/` 直接游玩。

## 玩法

- 方块从顶部落下，移动 / 旋转方块使其填满一行，填满的行会被消除并得分；
- 每消除 10 行升一级，等级越高下落越快；
- 方块堆到顶部时游戏结束。

**计分规则**：一次消除 1 / 2 / 3 / 4 行分别获得 40 / 100 / 300 / 1200 分，再乘以当前等级。

## 操作

| 平台 | 操作 |
| --- | --- |
| 桌面 | `←` `→` 左右移动 · `↑` 旋转 · `↓` 加速下落（软降） |
| 移动端 | 屏幕底部虚拟按键：左移 / 右移 / 下落 / 旋转 |

## 本地运行

浏览器出于安全限制不允许 `file://` 页面加载音频/字体资源，需要用一个静态服务器：

```bash
# 任选其一
python3 -m http.server 8080
npx serve .
```

然后打开 `http://localhost:8080`。

## 项目结构

```
├── index.html                  # 入口页面 + 游戏参数配置
├── css/
│   ├── reset.css               # 极简现代 CSS Reset
│   ├── main.css                # 页面样式 + @font-face（仅 woff2）
│   └── cosmic-cube-webfont.woff2
├── js/
│   ├── createjs-2015.11.26.min.js  # 渲染/音频/补间引擎（EaselJS + SoundJS + TweenJS）
│   └── main.js                 # 全部游戏代码（ES2022 重写）
├── sounds/                     # 背景音乐与音效（mp3）
└── sprites/                    # 全部美术资源
```

### 代码架构（与原版一致）

游戏采用单文件多类结构，按职责划分：

| 类 | 职责 |
| --- | --- |
| `CMain` | 入口：初始化舞台、资源加载、状态机（加载/菜单/游戏）、主循环 |
| `CPreloader` / `CSpriteLibrary` | 加载进度条与图片资源库 |
| `CMenu` | 主菜单（Logo 动画、开始、音效开关、制作信息） |
| `CGame` | 游戏主逻辑：方块生成、键盘输入、下落节奏、计分、升级 |
| `CGameField` | 10×20 棋盘：碰撞检测、旋转合法性、消行与重力下落 |
| `CBlock` / `CCell` | 当前方块（矩阵旋转、逐格渲染）与单元格精灵 |
| `CInterface` | 游戏内 HUD：NEXT 预览、等级/行数/分数面板、按钮 |
| `CController` | 移动端虚拟按键 |
| `CPause` / `CGameOver` / `CHelpPanel` / `CAreYouSurePanel` / `CCreditsPanel` | 各弹窗面板 |

`index.html` 中可调整游戏参数（升级所需行数、计分表、七种方块的出现权重、
初始/最快下落速度等）。

## 2026 现代化改造内容

**架构不变**（仍是 CreateJS 引擎 + 相同的类结构与游戏流程），代码全面翻新：

- 移除 jQuery（原为 2.0.3，存在已知 XSS 漏洞），事件系统改用原生 `EventTarget` + `CustomEvent`；
- 全部代码从压缩混淆的 ES5 重写为可读的 ES2022：`class`、`const/let`、箭头函数、模板字符串、`URLSearchParams`、`performance.now()` 等；
- 严格模式，消除所有隐式全局变量；
- 键盘事件从废弃的 `keyCode` 迁移到 `event.key`，且只拦截方向键（不再吞掉 F5 等所有按键）；
- 移动端检测从 1500 字符的 UA 正则改为 `matchMedia("(hover: none) and (pointer: coarse)")`；
- 适配现代浏览器自动播放策略：背景音乐在首次用户交互时解锁播放；
- 字体通过 `document.fonts.load()` 预加载，`@font-face` 只保留 woff2（原引用的 eot/ttf/svg 文件并不存在，全是 404）；
- HTML 语义化：`lang`、`charset`、现代 viewport；脚本 `defer` 加载；
- CSS 现代化：修复无效的 `root {}` 选择器（应为 `:root`）、`touch-action: none`、`font-display: swap`、`inset` 等；
- 删除大量死代码（引用不存在精灵图的 `CNumToggle`、调用不存在方法的 `showLevelNum`、以及 `CTextButton`、`NoClickDelay` 等从未使用的类和工具函数）。

## 修复的 Bug

1. **竖直 I 形方块贴右墙旋转导致游戏卡死**：原墙踢（wall kick)逻辑用旋转前的宽度回退列号，竖 I 宽度为 1，回退后位置不变 → `setOrientation` 无限递归栈溢出。现按旋转后宽度回退，并用有限次数循环替代递归。
2. **方块出现权重配置完全失效**：原代码构建权重池的循环里内外层共用同一个循环变量，导致每种方块只进池一次，`blocks_occurence` 配置形同虚设。已修复为真正的加权随机。
3. **消行后精灵泄漏**：被消除的方块精灵只是缩放到 0，从未从显示列表移除，长局游戏会累积成百上千个死精灵。现于消除动画结束后正确销毁。
4. **Opera 浏览器加载永久卡死**：原代码为 Opera 注册 `.ogg` 音频，但项目中根本没有 ogg 文件，加载计数永远到不了 100%。现统一使用 mp3。
5. **资源加载无错误处理**：任何一张图片加载失败都会让进度条永远停住，现在会报错并继续。
6. **暂停面板淡入缓动写错**：`createjs.quartOut` 不存在（应为 `createjs.Ease.quartOut`），动画实际退化为线性。
7. **游戏内 Logo 位置赋值错误**：把坐标对象整个赋给了 `x`（`w.x = k`），产生 NaN 定位，靠后续 resize 侥幸纠正。
8. **Game Over 面板的重开按钮从不清理**：事件监听器泄漏；同时补发了缺失的 `restart_level` 事件。
9. **多个事件解绑无效**：`off("click", function(){})` 传入新匿名函数等于没解绑，现统一保存引用或用 `removeAllEventListeners`。
10. **重开一局后升级降速步长不重置**：`STEP_DECREASE` 全局衰减会带入下一局，越玩加速曲线越平。
11. **暂停期间松开按键导致按键锁死**：原 keyup 在暂停时被忽略，恢复后需要重新按一次才有反应。
12. **越界防护**：碰撞检测补充了列越界保护，废弃的 `Ticker.setFPS()` 迁移为 `Ticker.framerate`。

## 技术说明

- 画布逻辑尺寸 960×1440，`sizeHandler()` 按 cover 模式缩放适配窗口，
  允许边缘裁剪各 50/130 逻辑像素，并将裁剪偏移量传给 UI 使按钮始终可见；
- 保留了 CTL-Arcade 门户 iframe API（`?ctl-arcade=true` 时通过 `parent.__ctlArcade*` 回调），
  事件由 `CMain`（继承 `EventTarget`）派发。

## 许可证

本项目采用 [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/deed.zh-hans)
（署名 — 非商业性使用 — 禁止演绎）许可：

- ✅ 允许：复制、分享本项目（需署名）；
- ❌ 禁止：任何**商业用途**；
- ❌ 禁止：**修改源码后再分发**（演绎作品）。

详见 [LICENSE](LICENSE)。
