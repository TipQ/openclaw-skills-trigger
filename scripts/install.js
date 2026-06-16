#!/usr/bin/env node
/**
 * Skills触发系统 — 一键安装脚本
 * 用法: npx @openclaw/skills-trigger-plugin install
 *       node install.js
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const PLUGIN_NAME = 'skills-trigger-plugin';
const PACKAGE_NAME = '@openclaw/skills-trigger-plugin';

// 颜色
const colors = { green: '\x1b[32m', yellow: '\x1b[33m', red: '\x1b[31m', cyan: '\x1b[36m', reset: '\x1b[0m' };
function log(msg, color = 'reset') { console.log(`${colors[color]}${msg}${colors.reset}`); }

async function install() {
  log('\n╔══════════════════════════════════════════╗', 'cyan');
  log('║   🔧 Skills触发系统 v2.0 安装程序      ║', 'cyan');
  log('╚══════════════════════════════════════════╝\n', 'cyan');
  
  const pluginDir = __dirname;
  const openclawDir = process.env.OPENCLAW_HOME || 
    path.join(process.env.HOME || process.env.USERPROFILE, '.openclaw');
  const pluginTarget = path.join(openclawDir, 'plugins', PLUGIN_NAME);
  
  // 1. 检查 Node.js
  log('📋 [1/6] 检查 Node.js 版本...', 'yellow');
  const nodeVersion = process.version;
  const majorVersion = parseInt(nodeVersion.slice(1));
  if (majorVersion < 18) {
    log(`❌ Node.js >= 18 需要，当前: ${nodeVersion}`, 'red');
    process.exit(1);
  }
  log(`   ✅ Node.js ${nodeVersion}`, 'green');
  
  // 2. 安装依赖
  log('📦 [2/6] 安装依赖包...', 'yellow');
  try {
    execSync('npm install --production', { cwd: pluginDir, stdio: 'pipe' });
    log('   ✅ 依赖安装完成', 'green');
  } catch (e) {
    log(`   ⚠️ 依赖安装出错: ${e.message}`, 'yellow');
    log('   尝试继续...', 'yellow');
  }
  
  // 3. 复制到 OpenClaw plugins 目录
  log('📁 [3/6] 安装到 OpenClaw...', 'yellow');
  try {
    if (!fs.existsSync(pluginTarget)) {
      fs.mkdirSync(pluginTarget, { recursive: true });
    }
    
    // 复制核心文件
    const filesToCopy = [
      'package.json', 'src', 'skills-metadata.json'
    ];
    
    for (const file of filesToCopy) {
      const src = path.join(pluginDir, file);
      const dest = path.join(pluginTarget, file);
      
      if (fs.existsSync(src)) {
        if (fs.statSync(src).isDirectory()) {
          execSync(`xcopy "${src}" "${dest}" /E /I /Y /Q`, { stdio: 'pipe' });
        } else {
          fs.copyFileSync(src, dest);
        }
      }
    }
    
    log(`   ✅ 已安装到: ${pluginTarget}`, 'green');
  } catch (e) {
    log(`   ❌ 安装失败: ${e.message}`, 'red');
    log('   你可以手动复制此目录到 ~/.openclaw/plugins/', 'yellow');
  }
  
  // 4. 生成配置
  log('⚙️  [4/6] 生成配置文件...', 'yellow');
  const configTemplate = {
    plugins: {
      'skills-trigger': {
        enabled: true,
        enableRecommendation: true,
        enableMultimodal: true,
        enableLearning: true,
        minConfidence: 0.25,
        maxRecommendations: 5
      }
    }
  };
  
  const configPath = path.join(pluginTarget, 'plugin-config.json');
  fs.writeFileSync(configPath, JSON.stringify(configTemplate, null, 2));
  log(`   ✅ 配置已保存: ${configPath}`, 'green');
  
  // 5. 验证
  log('🔍 [5/6] 验证安装...', 'yellow');
  try {
    require(path.join(pluginDir, 'src', 'index.js'));
    log('   ✅ 模块加载成功', 'green');
  } catch (e) {
    log(`   ⚠️ 验证警告: ${e.message}`, 'yellow');
  }
  
  // 6. 完成
  log('🎉 [6/6] 安装完成!', 'cyan');
  log(`\n   插件目录: ${pluginTarget}`, 'cyan');
  log('   重启 OpenClaw 后生效。', 'cyan');
  log('   配置文件: plugin-config.json', 'cyan');
  log('\n   快速测试:', 'cyan');
  log('   node -e "const p = require(\'./src/index.js\').createPlugin(); console.log(p.getStatus())"', 'cyan');
  log('');
}

install().catch(e => {
  log(`❌ 安装失败: ${e.message}`, 'red');
  process.exit(1);
});
