# Skills触发系统 v2.0

> OpenClaw 智能技能推荐与多模态交互插件

---

## ✨ 功能

- 🎯 **智能推荐**: 基于文件路径自动推荐相关技能，0.10ms响应
- 🖼️ **图像感知**: 7维像素级分析，15种图像类型识别
- 🎤 **语音理解**: 15类NLP关键词字典，自然语言→技能映射
- 🔮 **多模态融合**: 图像+语音联合推荐，双信号加权
- 🧠 **自主学习**: 使用模式挖掘、个性化推荐、反馈闭环
- 📊 **管理面板**: 可视化技能仪表板和使用分析

## 🚀 快速安装

```bash
# 方法1: NPM安装（推荐）
npx @openclaw/skills-trigger-plugin install

# 方法2: 手动安装
git clone https://github.com/TipQ/openclaw-skills-trigger.git
cd openclaw-skills-trigger
node scripts/install.js

# 方法3: OpenClaw CLI
openclaw plugins install skills-trigger
```

## ⚙️ 配置

在 OpenClaw 配置文件中添加:

```json
{
  "plugins": {
    "skills-trigger": {
      "enabled": true,
      "enableRecommendation": true,
      "enableMultimodal": true,
      "enableLearning": true,
      "minConfidence": 0.25,
      "maxRecommendations": 5
    }
  }
}
```

## 📖 使用

### 编程时自动推荐
编辑文件时自动触发推荐:
```javascript
const plugin = require('@openclaw/skills-trigger-plugin').createPlugin();

// .py 文件 → 推荐 python-helper, config-helper, cli-anything
plugin.processFileChange('/project/main.py');
```

### 图像分析推荐
```javascript
// 分析代码截图 → 推荐对应技能
const result = await plugin.recommendFromImage('./screenshot.png');
// result.recommendations: [{skill_id: 'python-helper', confidence: 0.85, ...}]
```

### 语音命令推荐
```javascript
const result = plugin.recommendFromVoice('帮我分析Excel表格数据');
// → 推荐 excel-xlsx, humanizer, stocks-query-base-skill
```

### 融合推荐
```javascript
const result = await plugin.recommendFusion('./chart.png', '生成PPT报告');
// → 图像+语音联合推荐
```

### 反馈学习
```javascript
plugin.recordFeedback('python-helper', 'user1', true, 5);
// → 学习引擎更新模型
```

## 📊 状态面板

```javascript
const status = plugin.getStatus();
console.log(status);
// {
//   version: '2.0.0',
//   uptime: 3600,
//   stats: { totalRecommendations: 42, ... },
//   models: { learning_samples: 150, pattern_count: 12, ... }
// }
```

## 🧪 测试

```bash
npm test
# B2集成: 14/14 ✅
# B3集成: 17/17 ✅
# 深度优化: 33/33 ✅
# 总计: 64/64 = 100%
```

## 🗺️ 路线图

- [x] v1.0: 路径匹配 + 文件拦截 + 技能注入
- [x] v1.5: 智能推荐引擎 + 多模态交互 + 知识中心
- [x] v2.0: 深度学习分析 + 融合推荐 + 自主学习引擎
- [ ] v3.0: 管理面板 + 技能市场 + 企业版

## 📄 许可

MIT
