[English](../DEVELOPING.md) · **简体中文**　/　[回到首页](README.md)

# Melody of Life 开发指南

Melody of Life 用原生 JavaScript 和几个 Node 脚本写成。构建和测试不用安装 npm 依赖，不需要框架，也不用注册账号。你可以在自己的电脑上运行，部署到网上，或直接改造这件乐器。

如果你已经能想象出某种声音，乐器却还奏不出来，就动手改改它。

## 准备环境

- 构建和测试只需 [Node.js](https://nodejs.org) 22.4 或更高版本，以及 Git。
- 如果还想从终端把乐谱渲染成音频，可以用 Chrome、Chromium 或 Edge。没有浏览器时，在 Node 22 或更高版本中运行 `npm install --no-save node-web-audio-api`。精简的 Linux 容器可能还需要 `libpipewire-0.3-0 libasound2 libdbus-1-3`。
- 输出 WAV 不需要其他工具。输出 MP3 需要 [FFmpeg](https://ffmpeg.org)，输出 FLAC 需要 [FLAC 工具](https://xiph.org/flac/)。

## 在自己的电脑上运行

```sh
git clone https://github.com/gg686-jkl/melody-of-life.git
cd melody-of-life
node tools/build.mjs
```

双击 `melody-of-life.html`，用浏览器打开即可。播放器、25 种乐器的录音、五首曲子和手册都在这一个文件里。可以离线使用，也可以复制到其他地方。

要在本地运行网站版，请执行：

```sh
node tools/build.mjs --pages
python3 -m http.server 8000 --directory docs
```

然后打开 <http://localhost:8000>。网站版会单独加载录音文件，需要通过服务器访问。任何静态文件服务器都可以。

## 部署自己的网站

网站由 `docs/` 里的静态文件组成。以 GitHub Pages 为例：

1. Fork 这个仓库。
2. 打开 **Settings → Pages**。在 **Build and deployment** 下选择 **Deploy from a branch**，分支选 `main`，目录选 `/docs`，保存。
3. 等一两分钟，就能访问 `https://<your-name>.github.io/melody-of-life/`。

每次修改后，运行 `node tools/build.mjs --pages`，提交 `docs/` 中的改动并推送。

如果希望下面三处链接指向自己的版本，记得修改：

- `src/prompts.js` 里指向 `LANGUAGE.md` 的链接。用户复制给 AI 的提示词会带上它。
- `src/shell.html` 里的 `og:url` 和 `og:image`。它们用于 X 等平台上的链接预览。

## 项目结构

| 路径 | 用途 |
|---|---|
| `src/language.js` | 把 `.mld` 文本编译成声音时间线。这个过程不依赖页面或音频设备，同一份文本和随机种子会产生同一首曲子。 |
| `src/audio.js` | 用 Web Audio、乐器录音和空间声学效果合成声音。 |
| `src/player.js` | 根据音频时钟提前调度声音，处理跳转、循环和变奏。 |
| `src/picture.js` | 画出作曲者写在谱子里的 `picture:`。 |
| `src/view.js` | 播放时的星空画面。 |
| `src/app.js` | 开场画面、控件、快捷键和「写一首旋律」。 |
| `src/photo.js` | 生成频谱图（**G**）。 |
| `src/ear.js` | 和 `returns.js`、`companion.js` 一起分析实际声音，找出重现的段落（**R**）。不读取乐谱。 |
| `src/prompts.js` | 复制给 AI 的英文提示词。 |
| `src/i18n.js` | 播放器的中文界面文案。 |
| `src/shell.html`、`src/style.css` | 页面模板和样式。 |
| `assets/` | [乐器录音](RECORDINGS.md)（CC0）。 |
| `pieces/` | 五首曲子的乐谱。 |
| `LANGUAGE.md` | 供人和 AI 阅读的[乐谱语言手册](../LANGUAGE.md)，也内置在播放器中。 |
| `tools/` | 构建、测试、渲染和听音工具。 |
| `docs/` | 构建后由 GitHub Pages 托管的网站。 |

`tools/build.mjs` 会把脚本按固定顺序放进 `src/shell.html`，同时加入样式、许可证、`LANGUAGE.md` 和乐谱。离线版还会嵌入全部录音，因此文件约为 20 MB。网站版把录音拆成两份。五首曲子开头需要的录音放在 `docs/opening.json`，其余录音放在 `docs/orchestra.json`。

请勿手动修改 `melody-of-life.html` 或 `docs/index.html`。每次构建都会覆盖它们。

## 修改与测试

1. 修改 `src/` 里的源文件。
2. 运行 `node tools/build.mjs`，重新加载 `melody-of-life.html`。
3. 在播放器中按 **?** 查看快捷键。在浏览器控制台执行 `mol.help()`，可查看渲染片段、单独播放声部、保存音频和读取听音分析结果的接口。

提交前运行全部检查：

```sh
node tools/build.mjs && node tools/build.mjs --pages
node tools/test.mjs
node tools/test-audition.mjs
node tools/test-ear.mjs
node tools/test-prompts.mjs
node tools/test-program.mjs && node tools/test-program.mjs --pages
```

| 脚本 | 检查内容 |
|---|---|
| `test.mjs` | 所有曲子编译时都没有警告。同一文件的同一演奏版本可复现。从时刻 t 开始的变奏不影响此前的声音。更换乐器只改变对应声部。无效输入会触发警告，程序不会崩溃。 |
| `test-audition.mjs` | 检查失败时停止、浏览器失败时切换引擎，以及区分渲染失败与分析失败。 |
| `test-ear.mjs` | 听音分析和对重现乐段的记忆。 |
| `test-prompts.mjs` | 复制给 AI 的提示词，以及所有标记为需要翻译的界面文案是否都有中文译文。 |
| `test-program.mjs` | 构建产物中的乐谱、录音和许可证，以及仓库首页的曲目卡片和短片。 |

## 修改乐谱语言

同时更新 `src/language.js` 和 `LANGUAGE.md`。AI 通过手册了解乐谱语言，手册没写的新功能，它就不知道怎么用。为新功能在 `tools/test.mjs` 里加上测试，确保旧乐谱依然能奏出原来的声音。

## 加入自己的曲子

如果只是想听，点网页上的「载入乐谱」，或直接把 `.mld` 文件拖进去，无需重新构建。

如果想让曲子出现在自己的播放器首页，把文件放进 `pieces/`，然后运行：

```sh
node tools/add-piece.mjs pieces/05-my-piece.mld
```

只有列入 `tools/program.json` 的乐谱才会打包，而且只使用公开版。公开版保留每一个音，移除可能包含个人信息的注释、故事和笔记字段、乐段名以及引号里的旁注。如果检测到这些内容，脚本会先列出相关行，等你加上 `--write` 才会修改。脚本还会允许 Git 跟踪这份乐谱，其余新乐谱默认仍被忽略，以免误提交私人内容。

公开版会移除作曲笔记，所以播放前显示的灵感短句来自 `tools/about.json`。每首曲子可以写一句英文，也可以加上中文。没有对应条目时，播放器会直接开始。

`test-program.mjs` 按本仓库的五首曲子检查首页。每首曲子在 `README.md` 里有一张卡片，在 `docs/clips/` 下有 `<name>.webp` 和 `<name>.mp4`。在自己的版本里可以补齐这些文件，或调整相应测试。

## 在终端渲染和听音

先运行 `node tools/audition.mjs draft.mld`（早期草稿可加 `--quick` 跳过主旋律/伴奏分轨与 `balance`，只做一次主渲染；或加 `--no-stems` 仅跳过分轨、保留 `balance`）。它先严格检查乐谱，再实际尝试浏览器渲染；失败时会尝试 Node 音频引擎。运行期间会实时输出各阶段进度，生成 44.1 kHz 的 `draft.wav` 后并行执行分析与 22.05 kHz 分轨渲染，临时目录路径会打印在终端。退出码 0 表示全部完成，1 表示检查失败，2 表示渲染失败，3 表示已有音频但部分分析失败。工具不会自动安装依赖。需要深入检查时，再用下面的单项命令。

如果检测到旋律再现，先读 `pause.txt`，试着预判下文，再看 `reveal.txt`。核对分析报告、全曲频谱图 `spectrum.png` 和局部频谱图 `closeup.png`。有主旋律和伴奏之分的乐谱还会生成两份分轨音频，用于检查伴奏是否盖过主旋律。改谱后运行 `node tools/audition.mjs draft.mld --compare /path/to/previous/draft.wav`，查看差异图 `diff.png`。

```sh
node tools/inspect.mjs pieces/01-two-floors.mld                        # 查看乐段、警告和开头的音符
node tools/render.mjs pieces/01-two-floors.mld /tmp/two-floors.wav    # 在无界面环境中渲染
node tools/render.mjs pieces/01-two-floors.mld /tmp/lead.wav --mix lead --to 0:30
node tools/feel.mjs /tmp/two-floors.wav                              # 分析呼吸、音色变化和长音
node tools/follow.mjs pieces/01-two-floors.mld                       # 逐个音符检查主旋律实际发出的声音
node tools/photo.mjs /tmp/two-floors.wav /tmp/photo.png              # 把频谱图保存为 PNG
node tools/listen.mjs /tmp/two-floors.wav                            # 找出哪些乐句在何时重现
```

渲染工具通过无界面的 Chrome、Chromium 或 Edge 驱动播放器。如果找不到浏览器，请设置 `CHROME_PATH`。如果 `melody-of-life.html` 不存在或已过期，工具会先构建它。

在没有浏览器的环境里，例如 AI 智能体的云端沙箱，可以通过 [node-web-audio-api](https://github.com/ircam-ismm/node-web-audio-api) 在 Node 中运行同一套引擎。只需执行一次 `npm install --no-save node-web-audio-api`，无需构建。两种引擎在起音很快的音符上略有差异。可用 `--engine chrome` 或 `--engine node` 指定引擎。

渲染工具通过管道控制 Chrome，这条路径支持 Node 18 及以上版本。在容器里如果浏览器沙箱无法启动，工具会关闭沙箱重试。`--balance` 会把每个声部分配到独立声道，渲染一次后按乐段列出各声部的电平。听音工具只读取音频，不读取乐谱。

## 播放器的中文界面

中文文案位于 `src/i18n.js`。新增文案时，在 HTML 中用 `data-i18n` 标记，或在脚本中使用 `tr('…')`，再把译文加入 `ZH`。未标记的内容保留英文。复制给 AI 的提示词始终是英文，用户可以用任何语言讲故事。

## 测试情况

目前只在 Omarchy 上用 Node.js 22.4 和 26 做过实机测试。Windows、macOS、iPhone 和 Android 尚未验证。欢迎反馈问题或提交 PR。请用虚构乐谱复现问题，避免披露私人故事。

## 许可证

[Train Me 许可证](LICENSE.md)允许使用、修改、分享、出售和训练。乐器录音采用 CC0，详见[录音来源](RECORDINGS.md)。
