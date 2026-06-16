#!/usr/bin/env node

/**
 * B3: 自主学习机制
 * 
 * 从推荐反馈中自动学习，优化推荐策略
 * 连接自我改进技能 + 推荐系统 + 使用跟踪
 */

const fs = require('fs');
const path = require('path');
const { RecommendationService } = require('./recommendation-service.js');

class AutoLearning {
  constructor(options = {}) {
    this.srv = new RecommendationService();
    this.dataDir = options.dataDir || path.join(__dirname, 'data', 'learning');
    this.ensureDir();
    
    // 加载历史学习数据
    this.history = this.loadHistory();
    this.corrections = this.loadCorrections();
  }

  ensureDir() {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
  }

  /**
   * 加载推荐历史
   */
  loadHistory() {
    try {
      const f = path.join(this.dataDir, 'recommendation-history.json');
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch { return [] }
  }

  saveHistory() {
    this.ensureDir();
    fs.writeFileSync(
      path.join(this.dataDir, 'recommendation-history.json'),
      JSON.stringify(this.history.slice(-500), null, 2)
    );
  }

  /**
   * 加载用户修正记录
   */
  loadCorrections() {
    try {
      const f = path.join(this.dataDir, 'corrections.json');
      return JSON.parse(fs.readFileSync(f, 'utf8'));
    } catch { return [] }
  }

  saveCorrections() {
    this.ensureDir();
    fs.writeFileSync(
      path.join(this.dataDir, 'corrections.json'),
      JSON.stringify(this.corrections.slice(-200), null, 2)
    );
  }

  /**
   * 记录一次推荐 + 用户行为
   */
  recordInteraction(context, recommendation, userAction) {
    if (!context || typeof context !== 'object') context = {};
    if (!recommendation || !Array.isArray(recommendation)) recommendation = [];
    if (!userAction || typeof userAction !== 'object') userAction = {};
    const interaction = {
      timestamp: new Date().toISOString(),
      context: {
        fileExt: context.fileExt || null,
        projectType: context.projectType || null,
        recentSkills: context.recentSkills || []
      },
      recommended: recommendation.map(s => ({
        skill_id: s.skill_id,
        rank: s.rank,
        score: s.score
      })),
      userAction: {
        type: userAction.type, // 'accepted' | 'rejected' | 'ignored' | 'used_other'
        selectedSkill: userAction.skillId || null,
        alternative: userAction.alternative || null,
        feedback: userAction.feedback || null
      }
    };

    this.history.push(interaction);

    // 记录修正
    if (userAction.type === 'rejected' || userAction.type === 'used_other') {
      this.corrections.push({
        timestamp: interaction.timestamp,
        context: interaction.context,
        recommendedTop: recommendation[0]?.skill_id,
        userChose: userAction.skillId || userAction.alternative,
        feedback: userAction.feedback
      });
    }

    this.saveHistory();
    this.saveCorrections();
    
    return interaction;
  }

  /**
   * 分析修正模式，生成学习建议
   */
  analyzePatterns() {
    if (this.corrections.length < 3) {
      return { canLearn: false, message: '需要至少3次修正记录才能分析模式', count: this.corrections.length };
    }

    // 按上下文分组
    const byFileExt = {};
    const byProject = {};
    const correctionMap = {};

    this.corrections.forEach(c => {
      const ext = c.context?.fileExt || 'unknown';
      const proj = c.context?.projectType || 'unknown';
      
      if (!byFileExt[ext]) byFileExt[ext] = { total: 0, corrections: [] };
      byFileExt[ext].total++;
      byFileExt[ext].corrections.push(c);

      if (!byProject[proj]) byProject[proj] = { total: 0, corrections: [] };
      byProject[proj].total++;
      byProject[proj].corrections.push(c);

      const key = `${c.recommendedTop}→${c.userChose}`;
      correctionMap[key] = (correctionMap[key] || 0) + 1;
    });

    // 识别最常见的修正模式
    const topPatterns = Object.entries(correctionMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([pattern, count]) => {
        const [from, to] = pattern.split('→');
        return { from, to, count, suggestion: `当推荐${from}时，用户更倾向使用${to}` };
      });

    // 生成调整建议
    const suggestions = [];
    if (topPatterns.length > 0) {
      topPatterns.forEach(p => {
        suggestions.push({
          type: 'correction_pattern',
          confidence: Math.min(1, p.count / this.corrections.length * 2),
          suggestion: p.suggestion,
          count: p.count
        });
      });
    }

    return {
      canLearn: true,
      totalInteractions: this.history.length,
      totalCorrections: this.corrections.length,
      correctionRate: (this.corrections.length / Math.max(1, this.history.length) * 100).toFixed(1) + '%',
      topPatterns,
      suggestions,
      byFileExt: Object.entries(byFileExt).map(([ext, data]) => ({
        extension: ext,
        corrections: data.total,
        rate: (data.total / this.corrections.length * 100).toFixed(0) + '%'
      })),
      byProject: Object.entries(byProject).map(([proj, data]) => ({
        project: proj,
        corrections: data.total,
        rate: (data.total / this.corrections.length * 100).toFixed(0) + '%'
      }))
    };
  }

  /**
   * 生成学习报告（可输出到自我改进文件）
   */
  generateLearningReport() {
    const patterns = this.analyzePatterns();
    
    let report = `# 自主学习报告\n`;
    report += `**生成时间**: ${new Date().toISOString()}\n\n`;
    report += `## 总览\n`;
    report += `- 总交互次数: ${this.history.length}\n`;
    report += `- 用户修正次数: ${this.corrections.length}\n`;
    report += `- 修正率: ${patterns.correctionRate || 'N/A'}\n\n`;

    if (patterns.canLearn) {
      report += `## 修正模式\n\n`;
      report += `| 原始推荐 | 用户选择 | 次数 | 建议 |\n`;
      report += `|----------|----------|------|------|\n`;
      patterns.topPatterns.forEach(p => {
        report += `| ${p.from} | ${p.to} | ${p.count} | ${p.suggestion} |\n`;
      });

      report += `\n## 按上下文分析\n\n`;
      report += `### 按文件类型\n`;
      patterns.byFileExt.forEach(b => {
        report += `- ${b.extension}: ${b.corrections} 次修正 (${b.rate})\n`;
      });
      report += `\n### 按项目类型\n`;
      patterns.byProject.forEach(b => {
        report += `- ${b.project}: ${b.corrections} 次修正 (${b.rate})\n`;
      });
    }

    return report;
  }

  /**
   * 模拟交互用于测试（生产环境用真实数据）
   */
  simulateInteraction(context, recommended, chosen) {
    return this.recordInteraction(context, recommended, {
      type: chosen === recommended[0]?.skill_id ? 'accepted' : 'used_other',
      skillId: chosen,
      feedback: chosen !== recommended[0]?.skill_id ? `用户选择了 ${chosen} 而非 ${recommended[0]?.skill_id}` : null
    });
  }
}

// ─── CLI ───────────────────────────────────────────────
function main() {
  const learner = new AutoLearning();
  const args = process.argv.slice(2);

  if (args[0] === '--simulate') {
    // 模拟交互数据用于测试
    const testScenarios = [
      { ctx: { fileExt: '.py', projectType: 'python' }, chosen: 'python-helper' },
      { ctx: { fileExt: '.html', projectType: 'web' }, chosen: 'web-helper' },
      { ctx: { fileExt: '.json', projectType: 'config' }, chosen: 'config-helper' },
      { ctx: { fileExt: '.ps1', projectType: 'scripts' }, chosen: 'config-helper' },
      { ctx: { fileExt: '.py', projectType: 'python' }, chosen: 'python-helper' },
    ];

    testScenarios.forEach(s => {
      const ctx = { ...s.ctx, recentSkills: [] };
      const result = learner.srv.recommend({
        filePath: ctx.fileExt ? `/file${ctx.fileExt}` : undefined,
        workingDir: `/project/${ctx.projectType}`,
        recentSkills: [],
        skillUsageCount: {}
      });
      learner.simulateInteraction(ctx, result.recommended_skills, s.chosen);
    });
    console.log('✅ 已生成模拟交互数据\n');
  }

  const patterns = learner.analyzePatterns();
  console.log('=== B3: 自主学习机制 ===\n');
  console.log(`总交互: ${patterns.totalInteractions || learner.history.length}`);
  console.log(`修正次数: ${patterns.totalCorrections || learner.corrections.length}`);
  console.log(`修正率: ${patterns.correctionRate || '0%'}`);

  if (patterns.canLearn) {
    console.log('\n【学习模式检测】');
    patterns.topPatterns.forEach(p => {
      console.log(`  ${p.from} → ${p.to} (${p.count}次): ${p.suggestion}`);
    });
    
    console.log('\n【调整建议】');
    patterns.suggestions.forEach(s => {
      console.log(`  [${(s.confidence * 100).toFixed(0)}%] ${s.suggestion}`);
    });
  } else {
    console.log(`\n⚠️ ${patterns.message}`);
  }

  // 保存学习报告
  const report = learner.generateLearningReport();
  fs.writeFileSync(path.join(learner.dataDir, 'learning-report.md'), report);
  console.log(`\n✅ 学习报告已保存: data/learning/learning-report.md`);
}

if (require.main === module) main();

module.exports = { AutoLearning };
