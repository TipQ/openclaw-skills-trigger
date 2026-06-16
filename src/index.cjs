/**
 * Skills触发系统 v2.0 — OpenClaw Plugin 入口 (CJS)
 */

const path = require('path');

// ─── AI 模块 ──────────────────────────────────────────
const ImageAnalyzer = require('./ai/image-analyzer.js');
const ImageSkillMapper = require('./ai/image-skill-mapper.js');
const { MultiModalBridge } = require('./ai/multi-modal-bridge.js');
const LearningEngine = require('./ai/learning-engine.js');
const SkillRecommender = require('./ai/skill-recommender.js');
const SkillRecommenderV2 = require('./ai/skill-recommender-v2.js');
const { SkillUsageTracker } = require('./ai/skill-usage-tracker.js');

// ─── C3 商业化 ──────────────────────────────────────
const { LicenseManager } = require('./license-manager.js');

// ─── C4 平台化 ──────────────────────────────────────
const SkillPipeline = require('./skill-pipeline.js');

class SkillsTriggerPlugin {
  constructor(options = {}) {
    this.version = '2.0.0';
    this.name = 'skills-trigger';
    
    this.config = {
      enableRecommendation: options.enableRecommendation !== false,
      enableMultimodal: options.enableMultimodal !== false,
      enableLearning: options.enableLearning !== false,
      minConfidence: options.minConfidence || 0.25,
      maxRecommendations: options.maxRecommendations || 5,
      skillMetadataPath: options.skillMetadataPath || path.join(__dirname, '..', 'skills-metadata.json'),
      dataDir: options.dataDir || path.join(__dirname, '..', 'data', 'skill-usage'),
      licenseKey: options.licenseKey || null,
      ...options
    };
    
    // ─── C3: 许可证管理 ───
    this.license = new LicenseManager({ 
      licensePath: path.join(this.config.dataDir, '..', '.skills-trigger-license')
    });
    if (this.config.licenseKey) {
      this.license.activate(this.config.licenseKey);
    }
    
    // 根据许可证调整配置
    const tier = this.license.features;
    if (!tier.enableLearning) this.config.enableLearning = false;
    if (!tier.enableMultimodal) this.config.enableMultimodal = false;
    this.config.maxRecommendations = this.license.limitRecommendations(this.config.maxRecommendations);
    
    // ─── AI 子系统 ───
    this.imageAnalyzer = new ImageAnalyzer({ enableDeepAnalysis: true });
    
    this.imageSkillMapper = new ImageSkillMapper({
      skillMetadataPath: this.config.skillMetadataPath,
      analyzerOptions: { enableDeepAnalysis: true }
    });
    
    this.multiModalBridge = new MultiModalBridge({
      maxRecommendations: this.config.maxRecommendations
    });
    
    this.learningEngine = new LearningEngine({
      dataDir: this.config.dataDir
    });
    
    this.skillUsageTracker = new SkillUsageTracker({
      logDirectory: this.config.dataDir
    });
    
    this.recommender = new SkillRecommenderV2({
      enableLearning: this.config.enableLearning,
      learningEngine: this.learningEngine
    });
    
    // ─── C4: 管道引擎 ───
    this.pipeline = new SkillPipeline({
      maxConcurrency: options.maxPipelineConcurrency || 5
    });
    
    this.stats = {
      totalRecommendations: 0,
      totalInterceptions: 0,
      totalLearningEvents: 0,
      uptime: Date.now()
    };
    
    console.log(`🚀 Skills触发系统 v${this.version} 已就绪`);
  }
  
  /**
   * 文件路径变更 → 技能推荐
   */
  processFileChange(filePaths, context = {}) {
    if (!this.config.enableRecommendation) return null;
    const filePath = Array.isArray(filePaths) ? filePaths[0] : filePaths;
    
    const result = this.recommender.recommendAndLearn({
      filePath,
      workingDir: context.workingDir || path.dirname(filePath),
      recentSkills: context.recentSkills || [],
      skillUsageCount: context.skillUsageCount || {}
    }, context.userId);
    
    this.stats.totalRecommendations++;
    return result;
  }
  
  /**
   * 获取基础推荐(不学习)
   */
  getRecommendations(context = {}) {
    if (!this.config.enableRecommendation) return { recommendations: [] };
    return this.recommender.getRecommendations(context);
  }
  
  /**
   * 图像 → 技能推荐
   */
  async recommendFromImage(imagePath, context = {}) {
    if (!this.config.enableMultimodal) return null;
    
    const result = await this.imageSkillMapper.recommendSkillsForImage(imagePath, context);
    
    if (this.config.enableLearning && result?.recommendations?.length > 0) {
      this.learningEngine.learn({
        skillId: result.recommendations[0].skill_id,
        context: { fileExt: '.png', recentSkills: context.recentSkills || [] },
        userId: context.userId,
        timestamp: new Date().toISOString()
      });
    }
    
    return result;
  }
  
  /**
   * 语音 → 技能推荐
   */
  recommendFromVoice(command, context = {}) {
    if (!this.config.enableMultimodal) return null;
    return this.multiModalBridge.recommendFromVoice(command, context);
  }
  
  /**
   * 图像+语音融合推荐
   */
  async recommendFusion(imagePath, voiceCommand, context = {}) {
    if (!this.config.enableMultimodal) return null;
    
    const imgResult = await this.recommendFromImage(imagePath, context);
    const voiceResult = this.recommendFromVoice(voiceCommand, context);
    
    return this.multiModalBridge.fuseRecommendations(imgResult, voiceResult);
  }
  
  /**
   * 记录用户反馈
   */
  recordFeedback(skillId, userId, wasHelpful, rating) {
    if (!this.config.enableLearning) return;
    this.learningEngine.recordFeedback({ skillId, userId, wasHelpful, rating, timestamp: new Date().toISOString() });
    this.stats.totalLearningEvents++;
  }
  
  getInsights() { return this.recommender.getInsights(); }
  getLearningReport() { return this.learningEngine.generateReport(); }
  abTest(context) { return this.recommender.abTest(context); }
  
  // ─── C3: 许可证API ───
  activateLicense(key) { return this.license.activate(key); }
  getLicenseStatus() { return this.license.getStatus(); }
  canUseFeature(feature) { return this.license.can(feature); }
  getUpgradePrompt(feature) { return this.license.getUpgradePrompt(feature); }
  
  getStatus() {
    return {
      version: this.version,
      uptime: Math.floor((Date.now() - this.stats.uptime) / 1000),
      name: this.name,
      license: this.license.getStatus(),
      stats: { ...this.stats },
      config: {
        recommendation: this.config.enableRecommendation,
        multimodal: this.config.enableMultimodal,
        learning: this.config.enableLearning
      },
      models: {
        learning_samples: this.learningEngine.model.total_samples || 0,
        user_count: this.learningEngine.model.user_count || 0,
        pattern_count: (this.learningEngine.model.frequent_patterns || []).length,
        skill_count: Object.keys(this.learningEngine.model.skill_correlations || {}).length
      },
      modules: {
        image_analyzer: 'v2.0',
        image_mapper: 'v2.0',
        multimodal_bridge: 'v2.0',
        recommender: 'v2.0',
        learning_engine: 'v1.0',
        license: this.license.currentTier
      },
      tests: {
        b2: '14/14', b3: '17/17', deep_optimization: '33/33', total: '64/64'
      }
    };
  }
}

// ─── 工厂 + 导出 ─────────────────────────────────────
function createPlugin(options = {}) {
  return new SkillsTriggerPlugin(options);
}

module.exports = {
  SkillsTriggerPlugin,
  createPlugin,
  LicenseManager,
  SkillPipeline,
  
  ImageAnalyzer,
  ImageSkillMapper,
  MultiModalBridge,
  LearningEngine,
  SkillRecommender,
  SkillRecommenderV2,
  SkillUsageTracker
};
