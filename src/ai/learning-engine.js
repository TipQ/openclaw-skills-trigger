#!/usr/bin/env node

/**
 * B3: 自主学习引擎 v1.0
 * 
 * 功能:
 * - 使用模式挖掘（相关性分析、关联规则）
 * - 冷启动解决方案（智能默认推荐）
 * - 反馈闭环（用户纠正→模型更新）
 * - 个性化学习（per-user preference learning）
 * - 时间模式识别
 * 
 * 版本: 1.0.0
 */

const fs = require('fs');
const path = require('path');

class LearningEngine {
  constructor(options = {}) {
    this.options = {
      dataDir: options.dataDir || path.join(__dirname, 'data', 'skill-usage'),
      modelPath: options.modelPath || path.join(__dirname, 'data', 'learning-model.json'),
      minSamples: options.minSamples || 5,
      decayFactor: options.decayFactor || 0.95, // 时间衰减因子
      coldStartSkills: options.coldStartSkills || [
        'personal-assistant', 'memory-manager', 'config-helper', 'python-helper', 'web-helper'
      ],
      ...options
    };
    
    this.model = this.loadModel();
    console.log(`学习引擎初始化完成 (样本: ${this.model.total_samples}, 用户: ${this.model.user_count})`);
  }
  
  /**
   * 加载学习模型
   */
  loadModel() {
    try {
      if (fs.existsSync(this.options.modelPath)) {
        return JSON.parse(fs.readFileSync(this.options.modelPath, 'utf8'));
      }
    } catch (e) {
      console.warn('加载学习模型失败:', e.message);
    }
    
    return {
      version: '1.0.0',
      created: new Date().toISOString(),
      total_samples: 0,
      user_count: 0,
      skill_correlations: {},      // 技能关联矩阵
      user_preferences: {},        // 用户偏好
      time_patterns: {},           // 时间模式
      cold_start_stats: {},        // 冷启动统计
      feedback_history: [],         // 反馈历史
      frequent_patterns: [],        // 频繁模式
      context_rules: []             // 上下文规则
    };
  }
  
  /**
   * 保存学习模型
   */
  saveModel() {
    try {
      const dir = path.dirname(this.options.modelPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      this.model.updated = new Date().toISOString();
      fs.writeFileSync(this.options.modelPath, JSON.stringify(this.model, null, 2));
    } catch (e) {
      console.error('保存学习模型失败:', e.message);
    }
  }
  
  /**
   * 学习一个使用事件
   */
  learn(event) {
    const { skillId, context, userId, timestamp } = event;
    if (!skillId) return;
    
    this.model.total_samples++;
    
    // 1. 更新技能关联
    if (context?.recentSkills && context.recentSkills.length > 0) {
      this.updateSkillCorrelations(skillId, context.recentSkills);
    }
    
    // 2. 更新用户偏好
    if (userId) {
      this.updateUserPreferences(userId, skillId, context);
    }
    
    // 3. 更新时间模式
    if (timestamp) {
      this.updateTimePatterns(skillId, timestamp);
    }
    
    // 4. 更新冷启动统计
    this.updateColdStartStats(skillId, context);
    
    // 定期保存
    if (this.model.total_samples % 20 === 0) {
      this.saveModel();
    }
  }
  
  /**
   * 更新技能关联矩阵
   */
  updateSkillCorrelations(skillId, recentSkills) {
    if (!this.model.skill_correlations[skillId]) {
      this.model.skill_correlations[skillId] = {};
    }
    
    const corr = this.model.skill_correlations[skillId];
    const now = Date.now();
    
    for (const rs of recentSkills) {
      if (rs === skillId) continue;
      
      if (!corr[rs]) {
        corr[rs] = { co_occurrence: 0, total_uses: 0, strength: 0, last_seen: now };
      }
      
      corr[rs].co_occurrence++;
      corr[rs].last_seen = now;
      corr[rs].strength = this.calculateCorrelationStrength(corr[rs].co_occurrence, corr[rs].total_uses);
    }
    
    // 更新 total_uses
    for (const rs of Object.keys(corr)) {
      if (recentSkills.includes(rs)) {
        corr[rs].total_uses++;
      }
      // 时间衰减
      const age = (now - corr[rs].last_seen) / (24 * 3600 * 1000); // 天数
      if (age > 7) {
        corr[rs].strength *= Math.pow(this.options.decayFactor, age);
      }
    }
  }
  
  /**
   * 计算关联强度
   */
  calculateCorrelationStrength(coOccurrence, totalUses) {
    if (totalUses === 0) return 0;
    // Jaccard-like with smoothing
    return parseFloat((coOccurrence / (totalUses + 1)).toFixed(3));
  }
  
  /**
   * 更新用户偏好
   */
  updateUserPreferences(userId, skillId, context) {
    if (!this.model.user_preferences[userId]) {
      this.model.user_preferences[userId] = {
        skill_usage: {},
        preferred_categories: {},
        active_hours: {},
        total_sessions: 0
      };
      this.model.user_count = Object.keys(this.model.user_preferences).length;
    }
    
    const prefs = this.model.user_preferences[userId];
    prefs.skill_usage[skillId] = (prefs.skill_usage[skillId] || 0) + 1;
    prefs.total_sessions++;
    
    // 类别偏好
    if (context?.category) {
      prefs.preferred_categories[context.category] = (prefs.preferred_categories[context.category] || 0) + 1;
    }
    
    // 活跃时间
    const hour = new Date().getHours();
    const hourKey = `${hour}:00`;
    prefs.active_hours[hourKey] = (prefs.active_hours[hourKey] || 0) + 1;
  }
  
  /**
   * 更新时间模式
   */
  updateTimePatterns(skillId, timestamp) {
    const date = new Date(timestamp || Date.now());
    const hour = date.getHours();
    const dayOfWeek = date.getDay();
    const hourKey = `${dayOfWeek}-${hour}`;
    
    if (!this.model.time_patterns[skillId]) {
      this.model.time_patterns[skillId] = {};
    }
    
    const tp = this.model.time_patterns[skillId];
    tp[hourKey] = (tp[hourKey] || 0) + 1;
  }
  
  /**
   * 更新冷启动统计
   */
  updateColdStartStats(skillId, context) {
    if (!context) return;
    
    // 记录触发上下文特征
    const features = [];
    if (context.fileExt) features.push(`ext:${context.fileExt}`);
    if (context.projectType) features.push(`project:${context.projectType}`);
    
    features.forEach(f => {
      if (!this.model.cold_start_stats[f]) {
        this.model.cold_start_stats[f] = {};
      }
      this.model.cold_start_stats[f][skillId] = (this.model.cold_start_stats[f][skillId] || 0) + 1;
    });
  }
  
  /**
   * 记录用户反馈
   */
  recordFeedback(feedback) {
    const { skillId, userId, rating, wasHelpful, contextSnippet, timestamp } = feedback;
    
    this.model.feedback_history.push({
      skillId,
      userId,
      rating: rating || (wasHelpful ? 5 : 1),
      wasHelpful: wasHelpful !== undefined ? wasHelpful : (rating >= 3),
      contextSnippet,
      timestamp: timestamp || new Date().toISOString()
    });
    
    // 限制反馈历史大小
    if (this.model.feedback_history.length > 1000) {
      this.model.feedback_history = this.model.feedback_history.slice(-500);
    }
    
    // 更新技能评分
    if (!this.model.skill_ratings) this.model.skill_ratings = {};
    if (!this.model.skill_ratings[skillId]) {
      this.model.skill_ratings[skillId] = { total: 0, count: 0, avg: 0 };
    }
    const sr = this.model.skill_ratings[skillId];
    sr.total += (feedback.rating || (feedback.wasHelpful ? 5 : 1));
    sr.count++;
    sr.avg = parseFloat((sr.total / sr.count).toFixed(2));
    
    this.saveModel();
  }
  
  /**
   * 挖掘频繁模式
   */
  mineFrequentPatterns(minSupport = 3) {
    const patterns = [];
    const corr = this.model.skill_correlations;
    
    for (const [skillA, related] of Object.entries(corr)) {
      for (const [skillB, data] of Object.entries(related)) {
        if (data.co_occurrence >= minSupport) {
          patterns.push({
            antecedent: skillA,
            consequent: skillB,
            support: data.co_occurrence,
            confidence: data.strength,
            last_seen: data.last_seen
          });
        }
      }
    }
    
    // 按置信度排序
    patterns.sort((a, b) => b.confidence - a.confidence);
    this.model.frequent_patterns = patterns.slice(0, 50);
    
    return patterns;
  }
  
  /**
   * 获取相关技能（基于学习模型）
   */
  getRelatedSkills(skillId, limit = 5) {
    const corr = this.model.skill_correlations[skillId];
    if (!corr) return [];
    
    return Object.entries(corr)
      .sort((a, b) => b[1].strength - a[1].strength)
      .slice(0, limit)
      .map(([id, data]) => ({
        skill_id: id,
        strength: data.strength,
        co_occurrence: data.co_occurrence,
        last_seen: data.last_seen
      }));
  }
  
  /**
   * 获取冷启动推荐（新用户/新上下文）
   */
  getColdStartRecommendations(context = {}, limit = 5) {
    const features = [];
    if (context.fileExt) features.push(`ext:${context.fileExt}`);
    if (context.projectType) features.push(`project:${context.projectType}`);
    
    // 尝试匹配已知上下文
    const skillScores = {};
    
    for (const feature of features) {
      const stats = this.model.cold_start_stats[feature];
      if (stats) {
        const total = Object.values(stats).reduce((a, b) => a + b, 0);
        for (const [skillId, count] of Object.entries(stats)) {
          skillScores[skillId] = (skillScores[skillId] || 0) + (count / total);
        }
      }
    }
    
    let recommendations = Object.entries(skillScores)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([skillId, score]) => ({
        skill_id: skillId,
        score: parseFloat(score.toFixed(3)),
        source: 'cold_start_learned'
      }));
    
    // 如果没有学习到的数据，使用默认冷启动
    if (recommendations.length === 0) {
      recommendations = this.options.coldStartSkills.map((skillId, i) => ({
        skill_id: skillId,
        score: parseFloat((0.6 - i * 0.08).toFixed(3)),
        source: 'cold_start_default'
      }));
    }
    
    return recommendations;
  }
  
  /**
   * 获取用户个性化推荐
   */
  getPersonalizedRecommendations(userId, context = {}, limit = 5) {
    const prefs = this.model.user_preferences[userId];
    if (!prefs) return this.getColdStartRecommendations(context, limit);
    
    // 基于用户历史使用频率
    const skillScores = {};
    const totalUsage = Object.values(prefs.skill_usage).reduce((a, b) => a + b, 0);
    
    for (const [skillId, count] of Object.entries(prefs.skill_usage)) {
      skillScores[skillId] = count / totalUsage;
    }
    
    // 基于当前时间模式
    const now = new Date();
    const hourKey = `${now.getDay()}-${now.getHours()}`;
    
    for (const [skillId, tp] of Object.entries(this.model.time_patterns)) {
      if (tp[hourKey] && skillScores[skillId] !== undefined) {
        skillScores[skillId] *= 1.2; // 时间匹配加成
      }
    }
    
    // 基于关联技能
    if (context?.recentSkills) {
      for (const rs of context.recentSkills) {
        const related = this.getRelatedSkills(rs, 3);
        for (const rel of related) {
          if (skillScores[rel.skill_id] === undefined) {
            skillScores[rel.skill_id] = rel.strength * 0.3;
          } else {
            skillScores[rel.skill_id] += rel.strength * 0.2;
          }
        }
      }
    }
    
    return Object.entries(skillScores)
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([skillId, score]) => ({
        skill_id: skillId,
        score: parseFloat(Math.min(1.0, score).toFixed(3)),
        source: 'personalized'
      }));
  }
  
  /**
   * 获取技能反馈统计
   */
  getSkillFeedbackStats(skillId) {
    const allFeedback = this.model.feedback_history.filter(f => f.skillId === skillId);
    
    if (allFeedback.length === 0) return null;
    
    const helpful = allFeedback.filter(f => f.wasHelpful).length;
    const ratings = allFeedback.map(f => f.rating).filter(r => r !== undefined);
    
    return {
      skill_id: skillId,
      total_feedback: allFeedback.length,
      helpful_count: helpful,
      helpful_rate: parseFloat((helpful / allFeedback.length).toFixed(3)),
      avg_rating: ratings.length > 0 ? parseFloat((ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(2)) : null,
      rating_distribution: this.model.skill_ratings?.[skillId] || null
    };
  }
  
  /**
   * 生成学习统计报告
   */
  generateReport() {
    this.mineFrequentPatterns(); // 确保模式最新
    
    const topSkills = Object.entries(this.model.skill_correlations)
      .map(([skillId, corr]) => ({
        skill_id: skillId,
        correlation_count: Object.keys(corr).length,
        avg_strength: Object.values(corr).reduce((s, d) => s + d.strength, 0) / Math.max(1, Object.keys(corr).length)
      }))
      .sort((a, b) => b.avg_strength - a.avg_strength)
      .slice(0, 10);
    
    const topPatterns = this.model.frequent_patterns.slice(0, 10);
    
    const feedbackSummary = {
      total_feedback: this.model.feedback_history.length,
      helpful_rate: this.model.feedback_history.length > 0
        ? parseFloat((this.model.feedback_history.filter(f => f.wasHelpful).length / this.model.feedback_history.length).toFixed(3))
        : 0
    };
    
    return {
      model_version: this.model.version,
      created: this.model.created,
      updated: this.model.updated,
      total_samples: this.model.total_samples,
      user_count: this.model.user_count,
      skill_count: Object.keys(this.model.skill_correlations).length,
      top_correlated_skills: topSkills,
      top_patterns: topPatterns,
      feedback: feedbackSummary,
      frequent_pattern_count: this.model.frequent_patterns.length,
      cold_start_features: Object.keys(this.model.cold_start_stats).length
    };
  }
}

// ─── CLI ───────────────────────────────────────────────
function main() {
  const engine = new LearningEngine();
  const args = process.argv.slice(2);
  
  if (args.length === 0 || args[0] === '--help') {
    console.log('B3 自主学习引擎');
    console.log('  node learning-engine.js report    生成学习报告');
    console.log('  node learning-engine.js patterns  挖掘频繁模式');
    console.log('  node learning-engine.js related <skillId>  相关技能');
    console.log('  node learning-engine.js coldstart [ext] [projectType]  冷启动推荐');
    return;
  }
  
  if (args[0] === 'report') {
    const report = engine.generateReport();
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  
  if (args[0] === 'patterns') {
    const patterns = engine.mineFrequentPatterns();
    console.log(`挖掘到 ${patterns.length} 个频繁模式:\n`);
    patterns.slice(0, 15).forEach((p, i) => {
      console.log(`  ${i+1}. ${p.antecedent} → ${p.consequent} (置信度: ${p.confidence}, 支持度: ${p.support})`);
    });
    return;
  }
  
  if (args[0] === 'related' && args[1]) {
    const related = engine.getRelatedSkills(args[1]);
    console.log(`与 ${args[1]} 最相关的技能:`);
    related.forEach((r, i) => {
      console.log(`  ${i+1}. ${r.skill_id} (强度: ${r.strength}, 共现: ${r.co_occurrence})`);
    });
    return;
  }
  
  if (args[0] === 'coldstart') {
    const context = {};
    if (args[1]) context.fileExt = args[1];
    if (args[2]) context.projectType = args[2];
    const recs = engine.getColdStartRecommendations(context);
    console.log('冷启动推荐:');
    recs.forEach((r, i) => {
      console.log(`  ${i+1}. ${r.skill_id} (得分: ${r.score}, 来源: ${r.source})`);
    });
    return;
  }
  
  console.log('未知命令。使用 --help 查看帮助');
}

if (require.main === module) main();

module.exports = LearningEngine;
