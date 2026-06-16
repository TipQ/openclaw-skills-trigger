#!/usr/bin/env node

/**
 * 技能推荐引擎 v2.0 — 集成学习引擎
 * 
 * 增强:
 * - 集成LearningEngine进行模式挖掘
 * - 基于用户个性化的推荐
 * - 冷启动解决方案
 * - 关联技能推荐
 * - 反馈闭环
 * - A/B测试框架
 * 
 * 版本: 2.0.0
 */

const SkillRecommenderV1 = require('./skill-recommender.js');
const LearningEngine = require('./learning-engine.js');

class SkillRecommenderV2 extends SkillRecommenderV1 {
  constructor(options = {}) {
    super(options);
    
    // 学习引擎集成
    this.learningEngine = options.learningEngine || new LearningEngine({
      dataDir: options.dataDir || undefined,
      modelPath: options.modelPath || undefined
    });
    
    // v2 特有配置
    this.v2Options = {
      enableLearning: options.enableLearning !== false,
      enablePersonalization: options.enablePersonalization !== false,
      enableColdStart: options.enableColdStart !== false,
      learningWeight: options.learningWeight || 0.3,    // 学习推荐权重
      baseWeight: options.baseWeight || 0.7,              // 基础算法权重
      minFeedbackConfidence: options.minFeedbackConfidence || 0.3,
      abTestMode: options.abTestMode || false,            // A/B测试模式
      ...options
    };
    
    console.log(`技能推荐引擎 v2.0 初始化完成 (学习: ${this.v2Options.enableLearning ? 'ON' : 'OFF'})`);
  }
  
  /**
   * 获取推荐 (v2 - 融合学习引擎)
   */
  getRecommendations(context) {
    // 基础推荐（v1算法）
    const baseResult = super.getRecommendations(context);
    
    // 如果未启用学习，直接返回基础结果
    if (!this.v2Options.enableLearning) {
      return baseResult;
    }
    
    // 学习增强的推荐
    const enhancedRecs = this.enhanceWithLearning(baseResult, context);
    
    return enhancedRecs;
  }
  
  /**
   * 用学习模型增强推荐
   */
  enhanceWithLearning(baseResult, context) {
    const baseSkills = baseResult.recommended_skills || [];
    const mergedMap = new Map();
    
    // 1. 保留基础推荐分数
    for (const rec of baseSkills) {
      mergedMap.set(rec.skill_id, {
        ...rec,
        base_score: rec.score,
        learning_score: 0,
        source: 'base'
      });
    }
    
    // 2. 添加个性化推荐
    if (this.v2Options.enablePersonalization && context.userId) {
      const personalized = this.learningEngine.getPersonalizedRecommendations(
        context.userId, context, 5
      );
      
      for (const pr of personalized) {
        if (mergedMap.has(pr.skill_id)) {
          const existing = mergedMap.get(pr.skill_id);
          existing.learning_score = pr.score;
          existing.source = 'fused';
        } else {
          mergedMap.set(pr.skill_id, {
            skill_id: pr.skill_id,
            display_name: this._getSkillName(pr.skill_id),
            base_score: 0,
            learning_score: pr.score,
            source: 'personalized',
            score: 0,
            reason: '基于个人使用模式推荐'
          });
        }
      }
    }
    
    // 3. 添加冷启动推荐
    if (this.v2Options.enableColdStart) {
      const coldStart = this.learningEngine.getColdStartRecommendations(context, 3);
      
      for (const cs of coldStart) {
        if (!mergedMap.has(cs.skill_id)) {
          mergedMap.set(cs.skill_id, {
            skill_id: cs.skill_id,
            display_name: this._getSkillName(cs.skill_id),
            base_score: 0,
            learning_score: cs.score * 0.5, // 冷启动权重降低
            source: 'cold_start',
            score: 0,
            reason: '冷启动推荐'
          });
        }
      }
    }
    
    // 4. 添加关联技能
    if (context.recentSkills?.length > 0) {
      for (const rs of context.recentSkills) {
        const related = this.learningEngine.getRelatedSkills(rs, 3);
        for (const rel of related) {
          if (!mergedMap.has(rel.skill_id)) {
            mergedMap.set(rel.skill_id, {
              skill_id: rel.skill_id,
              display_name: this._getSkillName(rel.skill_id),
              base_score: 0,
              learning_score: rel.strength * 0.4,
              source: 'related',
              score: 0,
              reason: `与最近使用的技能相关 (强度: ${rel.strength})`
            });
          }
        }
      }
    }
    
    // 5. 融合分数 (基础 : 学习权重)
    const baseWeight = this.v2Options.baseWeight;
    const learningWeight = this.v2Options.learningWeight;
    
    // 6. 基于反馈调整
    const skillRatings = this.learningEngine.model.skill_ratings || {};
    
    for (const [skillId, rec] of mergedMap) {
      const baseScore = (rec.base_score || 0) * baseWeight;
      const learnScore = (rec.learning_score || 0) * learningWeight;
      rec.score = parseFloat(Math.min(1.0, baseScore + learnScore).toFixed(3));
      
      // 反馈调整
      const rating = skillRatings[skillId];
      if (rating && rating.avg >= 4.5) {
        rec.score = Math.min(1.0, rec.score * 1.1); // 高评分加成
        rec.score = parseFloat(rec.score.toFixed(3));
      } else if (rating && rating.avg < 2.5 && rating.count >= 3) {
        rec.score *= 0.7; // 低评分惩罚
        rec.score = parseFloat(rec.score.toFixed(3));
      }
    }
    
    // 7. 排序
    const sorted = [...mergedMap.values()]
      .sort((a, b) => b.score - a.score)
      .map((rec, index) => ({
        ...rec,
        rank: index + 1
      }));
    
    return {
      ...baseResult,
      recommended_skills: sorted,
      learning_enhanced: true,
      learning_stats: {
        learning_samples: this.learningEngine.model.total_samples,
        pattern_count: this.learningEngine.model.frequent_patterns.length,
        user_personalized: this.v2Options.enablePersonalization && !!context.userId,
        cold_start_used: this.v2Options.enableColdStart
      }
    };
  }
  
  /**
   * 推荐并学习（原子操作）
   */
  recommendAndLearn(context, userId) {
    const result = this.getRecommendations({
      ...context,
      userId: userId || context.userId
    });
    
    // 记录最高的推荐作为学习数据
    if (result.recommended_skills?.length > 0) {
      const topSkill = result.recommended_skills[0];
      this.learningEngine.learn({
        skillId: topSkill.skill_id,
        context: {
          fileExt: context.filePath ? require('path').extname(context.filePath) : undefined,
          recentSkills: context.recentSkills || []
        },
        userId: userId || context.userId,
        timestamp: new Date().toISOString()
      });
    }
    
    return result;
  }
  
  /**
   * 记录用户反馈
   */
  recordFeedback(skillId, userId, wasHelpful, rating, contextSnippet) {
    this.learningEngine.recordFeedback({
      skillId,
      userId,
      wasHelpful,
      rating,
      contextSnippet,
      timestamp: new Date().toISOString()
    });
    
    console.log(`反馈已记录: ${skillId} - ${wasHelpful ? '有帮助' : '无帮助'}`);
  }
  
  /**
   * A/B测试：对比基础算法 vs 学习增强
   */
  abTest(context) {
    const baseResult = super.getRecommendations(context);
    const enhancedResult = this.getRecommendations(context);
    
    return {
      bucket_a: {
        name: '基础算法',
        recommendations: baseResult.recommended_skills.map(r => ({
          skill_id: r.skill_id,
          score: r.score,
          reason: r.reason
        }))
      },
      bucket_b: {
        name: '学习增强',
        recommendations: enhancedResult.recommended_skills.map(r => ({
          skill_id: r.skill_id,
          score: r.score,
          reason: r.reason || r.display_name,
          source: r.source
        }))
      },
      recommendation: '请选择你更喜欢的推荐结果来帮助优化算法'
    };
  }
  
  /**
   * 获取学习统计
   */
  getLearningStats() {
    return this.learningEngine.generateReport();
  }
  
  /**
   * 挖掘频繁模式并生成洞察
   */
  getInsights() {
    const patterns = this.learningEngine.mineFrequentPatterns(3);
    const report = this.learningEngine.generateReport();
    
    return {
      frequent_patterns: patterns.slice(0, 10).map(p => ({
        pattern: `${p.antecedent} → ${p.consequent}`,
        confidence: p.confidence,
        support: p.support
      })),
      top_correlated: report.top_correlated_skills || [],
      feedback_summary: report.feedback,
      sample_count: report.total_samples,
      recommendation: patterns.length >= 3 
        ? '学习数据充足，推荐算法已成熟' 
        : '需要更多使用数据来优化推荐'
    };
  }
  
  /**
   * 获取技能名称
   */
  _getSkillName(skillId) {
    if (this.metadata?.skills) {
      const skill = this.metadata.skills.find(s => s.skill_id === skillId || s.id === skillId);
      if (skill) return skill.display_name || skill.name || skillId;
    }
    return skillId;
  }
}

module.exports = SkillRecommenderV2;

// ─── CLI ───────────────────────────────────────────────
function main() {
  const recommender = new SkillRecommenderV2({ enableLearning: true });
  const args = process.argv.slice(2);
  
  if (args.length === 0 || args[0] === '--help') {
    console.log('技能推荐引擎 v2.0');
    console.log('  node skill-recommender.js test            运行基础测试');
    console.log('  node skill-recommender.js ab              运行A/B测试');
    console.log('  node skill-recommender.js insights        学习洞察');
    console.log('  node skill-recommender.js recommend <ext> 推荐测试');
    return;
  }
  
  if (args[0] === 'test') {
    console.log('=== 基础推荐测试 ===');
    const testContexts = [
      { filePath: '/project/config.json', workingDir: '/project', recentSkills: ['web-helper'], skillUsageCount: {} },
      { filePath: '/project/main.py', workingDir: '/project', recentSkills: ['config-helper'], skillUsageCount: {} },
      { filePath: '/project/index.html', workingDir: '/project', recentSkills: [], skillUsageCount: {} },
      { filePath: null, workingDir: '/project', recentSkills: ['personal-assistant'], skillUsageCount: {} }
    ];
    
    testContexts.forEach((ctx, i) => {
      const result = recommender.getRecommendations(ctx);
      console.log(`\n测试 ${i+1}: ${ctx.filePath || '无文件'}`);
      result.recommended_skills.forEach(r => {
        console.log(`  ${r.rank}. ${r.display_name || r.skill_id} (${r.score}) [${r.source || 'base'}] - ${r.reason}`);
      });
    });
    return;
  }
  
  if (args[0] === 'ab') {
    console.log('=== A/B测试 ===');
    const result = recommender.abTest({
      filePath: '/project/main.py',
      recentSkills: ['config-helper'],
      skillUsageCount: { 'config-helper': 2, 'python-helper': 1 }
    });
    
    console.log('Bucket A (基础算法):');
    result.bucket_a.recommendations.forEach(r => {
      console.log(`  ${r.skill_id} (${r.score}) - ${r.reason}`);
    });
    console.log('Bucket B (学习增强):');
    result.bucket_b.recommendations.forEach(r => {
      console.log(`  ${r.skill_id} (${r.score}) [${r.source}] - ${r.reason}`);
    });
    return;
  }
  
  if (args[0] === 'insights') {
    console.log('=== 学习洞察 ===');
    const insights = recommender.getInsights();
    console.log(`样本数: ${insights.sample_count}`);
    console.log(`模式数: ${insights.frequent_patterns.length}`);
    console.log(`反馈汇总: ${JSON.stringify(insights.feedback_summary)}`);
    console.log(`建议: ${insights.recommendation}`);
    
    if (insights.frequent_patterns.length > 0) {
      console.log('\n频繁模式:');
      insights.frequent_patterns.forEach(p => {
        console.log(`  ${p.pattern} (置信度: ${p.confidence}, 支持度: ${p.support})`);
      });
    }
    return;
  }
  
  if (args[0] === 'recommend' && args[1]) {
    const ext = args[1].startsWith('.') ? args[1] : `.${args[1]}`;
    const result = recommender.getRecommendations({
      filePath: `/test/file${ext}`,
      recentSkills: [],
      skillUsageCount: {}
    });
    console.log(`\n文件类型 ${ext} 的推荐:`);
    result.recommended_skills.forEach(r => {
      console.log(`  ${r.rank}. ${r.display_name || r.skill_id} (${r.score}) [${r.source || 'base'}]`);
    });
    return;
  }
  
  console.log('未知命令。使用 --help 查看帮助');
}

if (require.main === module) main();
