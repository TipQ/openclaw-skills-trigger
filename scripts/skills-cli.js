#!/usr/bin/env node
/**
 * Skills CLI — 技能脚手架工具
 * 
 * 快速创建、验证、发布OpenClaw技能
 * 
 * 用法:
 *   node skills-cli.js create <name>
 *   node skills-cli.js validate <path>
 *   node skills-cli.js publish
 *   node skills-cli.js list
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const TEMPLATE_SKILL_MD = `# {DISPLAY_NAME}

## 触发条件
- 文件路径: {PATHS}
- 语音关键词: {VOICE_KEYWORDS}
- 图像类型: {IMAGE_TYPES}

## 能力描述
{SKILL_NAME} 是一个 {DESCRIPTION}

## 触发规则
\`\`\`yaml
paths:
{PATH_LIST}
voice_keywords:
{VOICE_LIST}
image_types:
{IMAGE_LIST}
\`\`\`

## 使用示例

### 场景1: {SCENARIO_1}
\`\`\`
用户操作: {TRIGGER_1}
→ 激活 {SKILL_NAME}
→ {RESULT_1}
\`\`\`

### 场景2: {SCENARIO_2}
\`\`\`
用户操作: {TRIGGER_2}
→ 激活 {SKILL_NAME}
→ {RESULT_2}
\`\`\`

## 相关技能
- {RELATED_1}
- {RELATED_2}

## 版本历史
- v1.0.0 - 初始版本
`;

const TEMPLATE_SKILL_JSON = `{
  "name": "{SKILL_ID}",
  "displayName": "{DISPLAY_NAME}",
  "version": "1.0.0",
  "description": "{DESCRIPTION}",
  "author": "{AUTHOR}",
  "keywords": ["openclaw", "skill", "{SKILL_ID}"],
  "openclaw": {
    "type": "skill",
    "triggers": {
      "paths": {PATHS},
      "voice": {VOICE_KEYWORDS},
      "image": {IMAGE_TYPES}
    },
    "requires": ["node"],
    "skillFile": "SKILL.md",
    "category": "{CATEGORY}"
  }
}
`;

// ═══════════════════════════════════════════
// create
// ═══════════════════════════════════════════
function create(args) {
  const name = args[0];
  if (!name) {
    console.log('用法: node skills-cli.js create <skill-name>');
    console.log('示例: node skills-cli.js create my-excel-helper');
    return;
  }
  
  const dir = path.join(process.cwd(), name);
  if (fs.existsSync(dir)) {
    console.error(`❌ 目录已存在: ${dir}`);
    process.exit(1);
  }
  
  fs.mkdirSync(dir, { recursive: true });
  
  const skillId = name.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const displayName = name.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  
  // SKILL.md
  const skillMd = TEMPLATE_SKILL_MD
    .replace(/{DISPLAY_NAME}/g, displayName)
    .replace(/{SKILL_NAME}/g, name)
    .replace(/{DESCRIPTION}/g, '一个强大的技能')
    .replace(/{PATHS}/g, '*.js, *.ts')
    .replace(/{VOICE_KEYWORDS}/g, '开发, 编程')
    .replace(/{IMAGE_TYPES}/g, 'code, screenshot')
    .replace(/{PATH_LIST}/g, '  - *.js\n  - *.ts')
    .replace(/{VOICE_LIST}/g, '  - 开发\n  - 编程')
    .replace(/{IMAGE_LIST}/g, '  - code\n  - screenshot')
    .replace(/{SCENARIO_1}/g, '日常开发')
    .replace(/{TRIGGER_1}/g, '打开 .js 文件')
    .replace(/{RESULT_1}/g, '提供开发辅助')
    .replace(/{SCENARIO_2}/g, '代码审查')
    .replace(/{TRIGGER_2}/g, '语音说"帮我审查代码"')
    .replace(/{RESULT_2}/g, '执行代码分析')
    .replace(/{RELATED_1}/g, 'web-helper')
    .replace(/{RELATED_2}/g, 'config-helper');
  
  fs.writeFileSync(path.join(dir, 'SKILL.md'), skillMd);
  
  // skill.json
  const skillJson = TEMPLATE_SKILL_JSON
    .replace(/{SKILL_ID}/g, skillId)
    .replace(/{DISPLAY_NAME}/g, displayName)
    .replace(/{DESCRIPTION}/g, '一个强大的技能')
    .replace(/{AUTHOR}/g, process.env.USER || process.env.USERNAME || 'unknown')
    .replace('{PATHS}', '["*.js", "*.ts"]')
    .replace('{VOICE_KEYWORDS}', '["开发", "编程"]')
    .replace('{IMAGE_TYPES}', '["code", "screenshot"]')
    .replace(/{CATEGORY}/g, 'development');
  
  fs.writeFileSync(path.join(dir, 'skill.json'), skillJson);
  
  // README.md
  fs.writeFileSync(path.join(dir, 'README.md'), `# ${displayName}\n\n## 安装\n\n\`\`\`bash\nnpm install ${skillId}\n\`\`\`\n\n## 使用\n\n编辑相关文件时自动激活。\n`);
  
  console.log(`✅ 技能 "${displayName}" 已创建`);
  console.log(`   目录: ${dir}`);
  console.log(`   文件: SKILL.md, skill.json, README.md`);
  console.log(`\n   下一步:`);
  console.log(`   cd ${name}`);
  console.log(`   node ../skills-cli.js validate .`);
  console.log(`   node ../skills-cli.js publish`);
}

// ═══════════════════════════════════════════
// validate
// ═══════════════════════════════════════════
function validate(args) {
  const target = args[0] || '.';
  const dir = path.resolve(target);
  
  console.log(`🔍 验证技能: ${dir}`);
  
  const errors = [];
  const warnings = [];
  
  // 检查 SKILL.md
  const skillPath = path.join(dir, 'SKILL.md');
  if (!fs.existsSync(skillPath)) {
    errors.push('缺少 SKILL.md');
  } else {
    const content = fs.readFileSync(skillPath, 'utf8');
    if (content.length < 100) errors.push('SKILL.md 内容过短 (<100字符)');
    if (!content.includes('##')) errors.push('SKILL.md 缺少章节标题');
    if (content.length > 50000) warnings.push('SKILL.md 过大 (>50KB)');
  }
  
  // 检查 skill.json
  const jsonPath = path.join(dir, 'skill.json');
  if (!fs.existsSync(jsonPath)) {
    errors.push('缺少 skill.json');
  } else {
    try {
      const skill = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      if (!skill.name) errors.push('skill.json 缺少 name 字段');
      if (!skill.version) errors.push('skill.json 缺少 version 字段');
      if (!skill.openclaw) errors.push('skill.json 缺少 openclaw 配置');
      if (skill.openclaw && !skill.openclaw.triggers) {
        warnings.push('skill.json 缺少 triggers 配置（将全局激活）');
      }
    } catch (e) {
      errors.push(`skill.json 解析失败: ${e.message}`);
    }
  }
  
  // 报告
  if (errors.length > 0) {
    console.log(`\n❌ ${errors.length} 个错误:`);
    errors.forEach(e => console.log(`   - ${e}`));
    process.exit(1);
  }
  
  if (warnings.length > 0) {
    console.log(`\n⚠️ ${warnings.length} 个警告:`);
    warnings.forEach(w => console.log(`   - ${w}`));
  }
  
  console.log('✅ 技能验证通过');
}

// ═══════════════════════════════════════════
// publish
// ═══════════════════════════════════════════
function publish(args) {
  const dir = args[0] || '.';
  const target = path.resolve(dir);
  
  if (!fs.existsSync(path.join(target, 'skill.json'))) {
    console.error('❌ 当前目录不是有效的技能目录（缺少 skill.json）');
    process.exit(1);
  }
  
  console.log('📦 发布技能...');
  
  try {
    // 先验证
    validate([]);
    
    // npm publish
    execSync('npm publish --access public', { cwd: target, stdio: 'inherit' });
    console.log('✅ 发布成功');
  } catch (e) {
    console.error('❌ 发布失败:', e.message);
    process.exit(1);
  }
}

// ═══════════════════════════════════════════
// list
// ═══════════════════════════════════════════
function list() {
  const skillsDir = path.join(__dirname, '..', 'skills');
  
  if (!fs.existsSync(skillsDir)) {
    console.log('技能目录不存在');
    return;
  }
  
  const dirs = fs.readdirSync(skillsDir).filter(d => {
    const stat = fs.statSync(path.join(skillsDir, d));
    return stat.isDirectory() && !d.startsWith('.');
  });
  
  console.log(`找到 ${dirs.length} 个已安装技能:\n`);
  
  dirs.forEach((d, i) => {
    const skillPath = path.join(skillsDir, d, 'SKILL.md');
    const hasSkillMd = fs.existsSync(skillPath);
    
    let desc = '';
    if (hasSkillMd) {
      const content = fs.readFileSync(skillPath, 'utf8');
      const match = content.match(/^# (.+)$/m);
      if (match) desc = match[1];
    }
    
    console.log(`  ${i+1}. ${d} ${hasSkillMd ? '✅' : '⚠️'} ${desc}`);
  });
}

// ═══════════════════════════════════════════
// main
// ═══════════════════════════════════════════
const args = process.argv.slice(2);
const cmd = args[0];
const cmdArgs = args.slice(1);

switch (cmd) {
  case 'create':
    create(cmdArgs);
    break;
  case 'validate':
    validate(cmdArgs);
    break;
  case 'publish':
    publish(cmdArgs);
    break;
  case 'list':
    list();
    break;
  default:
    console.log('Skills CLI — OpenClaw 技能脚手架');
    console.log('');
    console.log('用法:');
    console.log('  node skills-cli.js create <name>   创建新技能');
    console.log('  node skills-cli.js validate <path> 验证技能结构');
    console.log('  node skills-cli.js publish         发布技能到npm');
    console.log('  node skills-cli.js list            列出已安装技能');
    console.log('');
    console.log('示例:');
    console.log('  node skills-cli.js create my-excel-helper');
    console.log('  node skills-cli.js validate ./my-excel-helper');
    break;
}
