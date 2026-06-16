# 技能市场发布指南

## 📦 发布你的技能到市场

### 前置条件
- Node.js >= 18
- npm 账号
- GitHub 账号

### 方式1: npm 发布 (推荐)

```bash
# 1. 创建技能目录
mkdir my-skill && cd my-skill
npm init -y

# 2. 添加 skill.json 元数据
cat > skill.json << 'EOF'
{
  "name": "my-skill",
  "displayName": "我的技能",
  "version": "1.0.0",
  "description": "技能简短描述",
  "author": "你的名字",
  "keywords": ["openclaw", "skill"],
  "openclaw": {
    "type": "skill",
    "triggers": {
      "paths": ["*.py", "*.js"],
      "voice": ["python", "javascript"],
      "image": ["code", "screenshot"]
    },
    "requires": ["node"],
    "skillFile": "SKILL.md"
  },
  "files": ["SKILL.md", "skill.json", "README.md"]
}
EOF

# 3. 创建 SKILL.md
cat > SKILL.md << 'EOF'
# 我的技能

## 触发条件
- 文件路径: `*.py`, `*.js`
- 语音关键词: python, javascript
- 图像类型: code, screenshot

## 能力
描述这个技能能做什么...

## 使用示例
\`\`\`
用户: "帮我写一个Python脚本"
→ 自动激活此技能
\`\`\`
EOF

# 4. 发布
npm publish --access public
```

### 方式2: GitHub 发布

1. 创建 GitHub 仓库: `https://github.com/<user>/<skill-name>`
2. 在仓库根目录创建 `SKILL.md` 和 `skill.json`
3. 添加 Topic: `openclaw-skill`
4. 在 [skill-registry](https://github.com/TipQ/openclaw-skill-registry) 提交 PR 添加你的技能

### 技能评分标准

| 维度 | 权重 | 说明 |
|------|------|------|
| 功能完整性 | 30% | SKILL.md是否详细描述能力 |
| 触发准确性 | 25% | paths/voice/image触发是否精确 |
| 文档质量 | 20% | README+示例是否清晰 |
| 用户评分 | 15% | 社区用户打分(1-5星) |
| 使用数据 | 10% | 安装量/激活次数 |

### 版本管理

- 遵循 SemVer: `MAJOR.MINOR.PATCH`
- `skill.json` 中声明 `version`
- 每次发布更新 CHANGELOG.md
