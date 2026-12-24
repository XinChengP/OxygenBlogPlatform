---
title: "如何导出QQ的聊天气泡样式"
date: "2026-12-24"
updatedAt: "2026-12-24"
author: 歆橙
category: "技术"
tags: ["腾讯", "qq", "气泡", "css", "border-image", "教程"]
excerpt: "这气泡样式肥肠滴美味"
#图先欠着coverImage: "/Blogabout/qq-bubble-extract-tutorial/cover.webp"
---

> 宇宙安全声明：仅用于学习研究，不涉及任何商业用途。

# 从本机 QQ 数据目录提取并还原聊天气泡样式

适用环境：Windows + QQ NT（实测版本 9.9.37-54395）  
操作原则：只读取 QQ 数据目录，不修改任何 QQ 原始文件。

---

## 1. 找到气泡资源目录

QQ NT 的聊天气泡、主题等装扮资源统一放在**全局数据目录**，不在账号个人数据目录里。

找到自己的 QQ 数据目录（我的在D盘里）：


```
D:\Document\Tencent Files\Tencent Files\nt_qq\global\nt_data\VasUpdateSystem\bubble\
```

目录中的每一个气泡对应 `<id>` 的一组文件：

```
bubble.ios.<id>.config.json          # 气泡配置
bubble.ios.<id>.static.zip/          # 静态素材（已解压）
    aio_user_bg_nor@2x.png           # 气泡背景，128×112
    aio_user_pic_nor@2x.png          # 简单气泡底，128×112
    chat_bubble_thumbnail@2x.png     # 商城缩略图，70×70
bubble.ios.<id>.other.zip/           # 动态素材（已解压）
    bubbleframe/0001@2x.png ...      # 装饰动画帧
    voice/                           # 语音资源（部分气泡为空）
    shootAnim/                       # 动效资源（部分气泡为空）
    config.json
bubble.ios.<id>.static.zip.sge       # 原始静态资源包
bubble.ios.<id>.other.zip.sge        # 原始动态资源包
```

`.sge` 文件本质是 zip 压缩包，改后缀为 `.zip` 即可解压。如果目录中已经存在解压好的文件夹，直接复制所需素材即可。

---

## 2. 确定目标气泡

每个气泡的 `bubble.ios.<id>.config.json` 记录了名称、颜色和动画参数。打开候选配置，与聊天窗口中的实际效果对照：

```json
{
  "name": "洛天依",
  "color": "0xFFbddeff",
  "link_color": "0xFFf5f77e",
  "id": 2124966,
  "transparentStyle": { "color": "#1E72A6", "alpha": 1 },
  "animation_sets": {
    "bubbleframe_anim": {
      "zip_name": "bubbleframe",
      "count": 30,
      "time": 100
    }
  }
}
```

配置字段说明：

| 字段 | 含义 |
| --- | --- |
| `id` / `name` | 气泡编号与名称 |
| `color` | 文字颜色（ARGB，`0xFFbddeff` → `#BDDEFF`） |
| `link_color` | 链接颜色（ARGB，`0xFFf5f77e` → `#F5F77E`） |
| `transparentStyle.color` | 透明底样式颜色 |
| `animation_sets.bubbleframe_anim.count` | 装饰动画帧数 |
| `animation_sets.bubbleframe_anim.time` | 每帧持续时间（毫秒） |

确认方式：

1. 对比聊天气泡的文字颜色与配置里的 `color`。
2. 打开 `static.zip/chat_bubble_thumbnail@2x.png` 或 `static.zip/aio_user_bg_nor@2x.png`，与气泡背景、四角装饰对照。
3. 打开 `other.zip/bubbleframe/0001@2x.png`，确认四角装饰样式一致。

以 id `2124966`「洛天依」为例：一眼流光协奏秒了（bushi

---

## 3. 导出素材

在独立目录中整理出需要使用的文件，不要改动 QQ 原目录：

```
qq-bubble-<id>/
├─ static/
│  ├─ aio_user_bg_nor@2x.png
│  ├─ aio_user_pic_nor@2x.png
│  └─ chat_bubble_thumbnail@2x.png
├─ bubbleframe/
│  ├─ 0001@2x.png
│  └─ ...
├─ bubble.ios.<id>.config.json
└─ source/
   ├─ bubble.ios.<id>.static.zip.sge
   └─ bubble.ios.<id>.other.zip.sge
```

---

## 4. 测量九宫格切片

气泡素材尺寸为 128×112（@2x）。直接按内容宽高拉伸整张图会导致四角装饰变形，因此需要使用 CSS `border-image` 九宫格：四角固定，四边和中心随内容伸缩。

切片位置由动画帧中的**全透明通道**决定：

1. 叠加所有装饰帧（`bubbleframe/*.png`），逐列、逐行检查 alpha 通道。
2. 找出所有帧都完全透明的连续列和连续行。
3. 取所有帧透明通道的**交集**作为空白带——任意一帧有像素的列/行都不能放进拉伸区域，否则播放动画时会拉出拖影和接缝。

id `2124966` 的测量结果（@2x 源图像素数）：

- 全透明列：`57..66`（10 px）
- 全透明行：`50..56`（7 px）

换算成九宫格切片：

| 位置 | @2x 源图切片 | CSS 逻辑像素（源图 ÷ 2） |
| --- | --- | --- |
| 左 | 57 | 28.5px |
| 右 | 61 | 30.5px |
| 上 | 50 | 25px |
| 下 | 55 | 27.5px |

对应的 `border-image-slice`（顺序为上、右、下、左）：

```css
border-image-slice: 50 61 55 57 fill;
border-image-width: 25px 30.5px 27.5px 28.5px;
```

---

## 5. 还原气泡样式

最简结构如下：

```html
<div class="qq-bubble">
  <span class="qq-bubble__bg"></span>
  <span class="qq-bubble__frame"></span>
  消息内容
</div>
```

```css
.qq-bubble {
  position: relative;
  display: inline-block;
  min-width: 64px;
  min-height: 56px;
  padding: 14px 22px;
  color: #bddeff;
  font: 300 20px/27px "Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", sans-serif;
  isolation: isolate;
}

.qq-bubble > .qq-bubble__bg,
.qq-bubble > .qq-bubble__frame {
  content: "";
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  border-style: solid;
  border-color: transparent;
  border-width: 25px 30.5px 27.5px 28.5px;
  border-image-slice: 50 61 55 57 fill;
  border-image-width: 25px 30.5px 27.5px 28.5px;
  border-image-repeat: stretch;
  pointer-events: none;
}

.qq-bubble > .qq-bubble__bg {
  z-index: -2;
  border-image-source: url("static/aio_user_bg_nor@2x.png");
}

.qq-bubble > .qq-bubble__frame {
  z-index: -1;
  border-image-source: url("bubbleframe/0001@2x.png");
}
```

注意：

- 背景层与装饰层使用完全相同的九宫格参数，保证两层对齐。
- 气泡宽高由内容自动撑开，四角装饰保持不变。
- 文字放在 `.qq-bubble` 中，背景和装饰层用绝对定位置于文字下方。
- 不同的气泡九宫格参数不同，要根据实际情况进行调整。

---

## 6. 播放装饰动画

按配置中的帧数和间隔，循环替换装饰层的 `borderImageSource`：

```js
const TOTAL = 30;
const INTERVAL = 100;
let frame = 0;

setInterval(() => {
  frame = (frame % TOTAL) + 1;
  const file = String(frame).padStart(4, "0");
  document.querySelectorAll(".qq-bubble__frame").forEach((el) => {
    el.style.borderImageSource = `url("bubbleframe/${file}@2x.png")`;
  });
}, INTERVAL);
```

---

## 7. 套用到其他气泡

1. 在 `VasUpdateSystem\bubble\` 中找到目标 `id`。
2. 读取其 `config.json`，确认 `name`、`color`、`animation_sets`。
3. 复制对应的静态素材与动画帧。
4. 重新扫描所有帧的透明列和透明行，更新 `border-image-slice`、`border-image-width` 和四边 `border-width`。
5. 按配置修改文字颜色、字体大小与动画帧数、帧间隔。

---

## 8. 效果展示


<div class="qc-window">
  <div class="qc-titlebar">
    <span class="qc-title">效果展示</span>
    <span class="qc-sub">出自歌曲《纸片人》</span>
  </div>
  <div class="qc-body">
    <div class="qc-msg">
      <div class="qc-avatar">
        <img src="/Blogabout/blogs-crash-diary/touxiang1.jpg" alt="Q" data-no-lightbox data-no-webp loading="lazy" decoding="async">
      </div>
      <div class="qc-main">
        <div class="qc-bubble qc-bubble--luotianyi-2117762">佬啊，佬啊</div>
      </div>
    </div>
    <div class="qc-msg qc-msg-self">
      <div class="qc-main">
        <div class="qc-bubble qc-bubble--tianyi">怎么是纸片啊</div>
      </div>
      <div class="qc-avatar">
        <img src="/Blogabout/blogs-crash-diary/touxiang3.jpg" alt="A" data-no-lightbox data-no-webp loading="lazy" decoding="async">
      </div>
    </div>
    <div class="qc-msg">
      <div class="qc-avatar">
        <img src="/Blogabout/blogs-crash-diary/touxiang4.png" alt="Q" data-no-lightbox data-no-webp loading="lazy" decoding="async">
      </div>
      <div class="qc-main">
        <div class="qc-bubble qc-bubble--luotianyi-2124719">调啊，调啊</div>
      </div>
    </div>
    <div class="qc-msg qc-msg-self">
      <div class="qc-main">
        <div class="qc-bubble qc-bubble--tianyi">调得我心动啊</div>
      </div>
      <div class="qc-avatar">
        <img src="/Blogabout/blogs-crash-diary/touxiang3.jpg" alt="A" data-no-lightbox data-no-webp loading="lazy" decoding="async">
      </div>
    </div>
    <div class="qc-msg">
      <div class="qc-avatar">
        <img src="/Blogabout/blogs-crash-diary/touxiang2.png" alt="Q" data-no-lightbox data-no-webp loading="lazy" decoding="async">
      </div>
      <div class="qc-main">
        <div class="qc-bubble qc-bubble--luotianyi-2136099">佬啊，佬啊</div>
      </div>
    </div>
    <div class="qc-msg qc-msg-self">
      <div class="qc-main">
        <div class="qc-bubble qc-bubble--tianyi">怎么是纸片呐</div>
      </div>
      <div class="qc-avatar">
        <img src="/Blogabout/blogs-crash-diary/touxiang3.jpg" alt="A" data-no-lightbox data-no-webp loading="lazy" decoding="async">
      </div>
    </div>
    <div class="qc-msg">
      <div class="qc-avatar">
        <img src="/Blogabout/blogs-crash-diary/touxiang3.jpg" alt="Q" data-no-lightbox data-no-webp loading="lazy" decoding="async">
      </div>
      <div class="qc-main">
        <div class="qc-bubble qc-bubble--tianyi">调啊，调啊</div>
      </div>
    </div>
    <div class="qc-msg qc-msg-self">
      <div class="qc-main">
        <div class="qc-bubble qc-bubble--tianyi">我和我自个玩呐</div>
      </div>
      <div class="qc-avatar">
        <img src="/Blogabout/blogs-crash-diary/touxiang3.jpg" alt="A" data-no-lightbox data-no-webp loading="lazy" decoding="async">
      </div>
    </div>
    <div class="qc-msg">
      <div class="qc-avatar">
        <img src="/Blogabout/blogs-crash-diary/touxiang5.png" alt="A" data-no-lightbox data-no-webp loading="lazy" decoding="async">
      </div>
      <div class="qc-main">
        <div class="qc-bubble qc-voice qc-bubble--luotianyi-2162785" data-source="netease" data-id="2074846547" data-duration="243">语音消息</div>
      </div>
    </div>
  </div>
</div>

## 9. 碎碎念（？）

&emsp;&emsp;现在ai发展是真的快啊，以上皆是由ai大人完成的，吓哭了（

&emsp;&emsp;十一期间和[@alimey](https://www.alimeylab.com/)交流的时候，提到了他博客里的气泡框，当时我便萌生出把QQ气泡框扒出来的想法，至于为啥现在才实施。。。绝不是因为懒（什
