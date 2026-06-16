# 贡献指南

感谢你对Skills触发系统的兴趣！

## 🚀 快速开始

### 1. 创建你的第一个技能
```bash
node scripts/skills-cli.js create my-awesome-skill
cd my-awesome-skill
# 编辑 SKILL.md 描述你的技能能力
node scripts/skills-cli.js validate .
```

### 2. 发布到市场
```bash
# npm发布
npm publish --access public

# 或 GitHub发布
git init && git add . && git commit -m "Initial skill"
git remote add origin https://github.com/YOU/my-awesome-skill.git
git push -u origin main
# 添加 GitHub Topic: openclaw-skill
```

## 📋 技能结构要求

每个技能目录必须包含:
```
my-skill/
├── SKILL.md       # 技能定义文件 (必需)
├── skill.json     # 技能元数据 (必需)
├── README.md      # 使用说明 (推荐)
└── assets/        # 资源文件 (可选)
```

## 🏆 每月技能大赛

### 规则
1. 每月1号公布主题
2. 月底截止提交
3. 社区投票 + 专家评审
4. 前三名获得奖励

### 评分维度
- 创新性 (25%)
- 实用性 (25%)
- 文档质量 (20%)
- 社区投票 (20%)
- 代码质量 (10%)

### 本月主题
🎯 **6月主题**: "开发者效率工具"
提交截止: 6月30日 23:59

### 奖励
- 🥇 第一名: $100 + 技能市场首页推荐1个月
- 🥈 第二名: $50 + 技能市场推荐2周
- 🥉 第三名: $25 + 技能市场推荐1周

## 👥 贡献者级别

| 级别 | 条件 | 权益 |
|------|------|------|
| 🌱 新手 | 提交1个技能 | 贡献者徽章 |
| 🌿 进阶 | 提交3个技能 | 技能审核权 |
| 🌳 专家 | 提交10个技能+每月活跃 | 市场管理权 |
| 🏆 大师 | 30个技能+社区认可 | 核心维护者 |

## 📝 行为准则

1. 尊重他人，友好交流
2. 技能不得包含恶意代码
3. 不得抄袭他人技能
4. 保持文档更新
5. 及时响应issue和PR

## 🔗 链接

- 技能注册中心: https://github.com/TipQ/openclaw-skill-registry
- 讨论区: https://github.com/TipQ/openclaw-skills-trigger/discussions
- 问题追踪: https://github.com/TipQ/openclaw-skills-trigger/issues
