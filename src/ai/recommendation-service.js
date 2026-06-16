#!/usr/bin/env node

/**
 * 技能推荐集成层
 * 
 * 连接推荐引擎 + 使用跟踪 + 数据持久化
 * 提供统一API给UI面板和CLI工具
 */

const path = require('path');
const fs = require('fs');
const SkillRecommender = require('./skill-recommender.js');
const { SkillUsageTracker } = require('./skill-usage-tracker.js');

class RecommendationService {
  constructor(options = {}) {
    this.recommender = new SkillRecommender({ silent: true });
    this.tracker = new SkillUsageTracker({
      logDirectory: options.logDir || path.join(__dirname, 'data', 'skill-usage'),
      anonymizeData: false,
      ...options
    });
    this.sessionId = `session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.ready = true;
  }

  /**
   * 获取推荐并记录日志
   */
  recommend(context, options = {}) {
    const result = this.recommender.getRecommendations(context, options);
    
    // 记录推荐展示
    try {
      this.tracker.trackRecommendationShown(result.recommendation_id, result.recommended_skills.map(s => s.skill_id));
    } catch (e) {
      // 跟踪失败不影响推荐
    }

    return result;
  }

  /**
   * 记录技能被使用
   */
  logSkillUsage(skillId, context, action = 'triggered') {
    try {
      this.tracker.trackSkillTriggered(skillId);
    } catch (e) {
      // 跟踪失败不影响使用
    }
  }

  /**
   * 记录推荐被点击/接受
   */
  logRecommendationAccepted(recId, skillId) {
    try {
      this.tracker.trackRecommendationAccepted(recId, skillId);
    } catch (e) {
      // 跟踪失败不影响接受
    }
  }

  /**
   * 获取使用统计数据
   */
  getStats() {
    try {
      const raw = this.tracker.getEventStats();
      return {
        recommendations_shown: raw.recommendation_stats?.shown || 0,
        recommendations_accepted: raw.recommendation_stats?.accepted || 0,
        skills_triggered: Object.keys(raw.skill_usage || {}).length,
        total_events: raw.total_events || 0,
        log_directory: this.tracker.options.logDirectory
      };
    } catch (e) {
      return { recommendations_shown: 0, recommendations_accepted: 0, skills_triggered: 0, total_events: 0 };
    }
  }

  /**
   * 获取所有推荐场景概览
   */
  getAllScenarios() {
    const scenarios = [
      { name: 'PowerShell',   icon: '🖥️',  fileExt: '.ps1',  projectType: 'scripts' },
      { name: 'Python',       icon: '🐍',  fileExt: '.py',   projectType: 'python' },
      { name: 'Markdown',     icon: '📝',  fileExt: '.md',   projectType: 'docs' },
      { name: 'HTML/CSS',     icon: '🌐',  fileExt: '.html', projectType: 'web-frontend' },
      { name: 'JSON Config',  icon: '⚙️',  fileExt: '.json', projectType: 'config' },
      { name: 'Shell Script', icon: '📜',  fileExt: '.sh',   projectType: 'scripts' },
      { name: 'JavaScript',   icon: '🟨',  fileExt: '.js',   projectType: 'nodejs' },
      { name: 'Cold Start',   icon: '🆕',  fileExt: null,    projectType: 'general' },
    ];

    return scenarios.map(s => {
      const ctx = {
        filePath: s.fileExt ? `/project/file${s.fileExt}` : undefined,
        workingDir: `/project/${s.projectType}`,
        recentSkills: [],
        skillUsageCount: {}
      };
      const result = this.recommend(ctx, { topN: 3 });
      return {
        name: s.name,
        icon: s.icon,
        context: result.context_summary,
        recommendations: result.recommended_skills.map(rs => ({
          rank: rs.rank,
          name: rs.display_name,
          score: Math.round(rs.score * 100),
          reason: rs.reason,
          skill_id: rs.skill_id,
        }))
      };
    });
  }
}

// ─── CLI 模式 ───────────────────────────────────────────
function main() {
  const service = new RecommendationService();
  const args = process.argv.slice(2);

  if (args.includes('--scenarios')) {
    const scenarios = service.getAllScenarios();
    console.log(JSON.stringify({ scenarios, skillCount: service.recommender.metadata.total_skills }, null, 2));
    return;
  }

  if (args.includes('--stats')) {
    const stats = service.getStats();
    console.log(JSON.stringify(stats, null, 2));
    return;
  }

  // 单次推荐
  const fileExt = args.find(a => a.startsWith('.')) || null;
  const projectType = args.filter(a => !a.startsWith('-') && !a.startsWith('.'))[0] || 'general';
  
  const result = service.recommend({
    filePath: fileExt ? `/current/file${fileExt}` : undefined,
    workingDir: `/project/${projectType}`,
    recentSkills: [],
    skillUsageCount: {}
  });

  console.log('=== 推荐结果 ===');
  result.recommended_skills.forEach(s => {
    console.log(`  #${s.rank} ${s.display_name} (${Math.round(s.score * 100)}%)`);
    console.log(`     理由: ${s.reason}`);
  });
  console.log(`\n统计数据: ${JSON.stringify(service.getStats().total_events)} 条事件已记录`);
}

if (require.main === module) {
  main();
}

module.exports = { RecommendationService };
