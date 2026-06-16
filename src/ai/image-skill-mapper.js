#!/usr/bin/env node

/**
 * 图像到技能映射器 v2.0 - 深度优化版
 * 
 * 增强:
 * - 15种图像类型支持（v1仅6种）
 * - 基于深度分析的置信度加权
 * - 多维度匹配（视觉特征 + 上下文 + 历史）
 * - 自适应权重调整
 * - 批量缓存优化
 * 
 * 版本: 2.0.0
 */

const ImageAnalyzer = require('./image-analyzer.js');
const fs = require('fs');
const path = require('path');

class ImageSkillMapper {
  constructor(options = {}) {
    this.options = {
      skillMetadataPath: options.skillMetadataPath || './skills-metadata.json',
      mappingRules: options.mappingRules || null,
      analyzerOptions: options.analyzerOptions || { enableDeepAnalysis: true },
      maxRecommendations: options.maxRecommendations || 5,
      minConfidence: options.minConfidence || 0.25,
      enableCaching: options.enableCaching !== false,
      ...options
    };
    
    this.analyzer = new ImageAnalyzer(this.options.analyzerOptions);
    this.skillMetadata = null;
    this.mappingRules = this.options.mappingRules || this.getDefaultMappingRules();
    this.cache = new Map(); // 路径→结果缓存
    this.loadSkillMetadata();
    
    console.log('图像技能映射器 v2.0 初始化完成');
  }
  
  loadSkillMetadata() {
    try {
      const metadataPath = path.resolve(this.options.skillMetadataPath);
      if (fs.existsSync(metadataPath)) {
        const data = fs.readFileSync(metadataPath, 'utf8');
        this.skillMetadata = JSON.parse(data);
        console.log(`加载了 ${this.skillMetadata.total_skills} 个技能的元数据`);
      }
    } catch (error) {
      console.error('加载技能元数据失败:', error.message);
    }
  }
  
  /**
   * 获取v2.0默认映射规则（15种图像类型）
   */
  getDefaultMappingRules() {
    return [
      // === 截图类 ===
      {
        name: 'code_screenshot',
        description: '代码/IDE截图',
        image_types: ['code'],
        skills: ['python-helper', 'web-helper', 'config-helper', 'cli-anything'],
        base_confidence: 0.85,
        feature_weights: {
          text_density: 0.3,
          contrast: 0.2,
          brightness: 0.1,
          complexity: 0.15,
          sharpness: 0.1,
          saturation: 0.05,
          hue: 0.1
        },
        feature_rules: {
          text_density: { min: 0.15, weight: 1.5 },
          brightness: { level: ['medium', 'bright', 'very_bright'], weight: 1.2 },
          contrast: { level: ['high', 'very_high'], weight: 1.3 }
        }
      },
      {
        name: 'ui_screenshot',
        description: 'UI界面截图',
        image_types: ['ui_design', 'screenshot'],
        skills: ['frontend-design-pro', 'web-helper', 'agent-browser-clawdbot'],
        base_confidence: 0.8,
        feature_weights: {
          brightness: 0.3,
          complexity: 0.2,
          text_density: 0.2,
          saturation: 0.15,
          hue: 0.15
        },
        feature_rules: {
          brightness: { min_mean: 100, weight: 1.2 },
          complexity: { min_score: 20, max_score: 70, weight: 1.2 }
        }
      },
      {
        name: 'terminal_screenshot',
        description: '终端/命令行截图',
        image_types: ['terminal'],
        skills: ['cli-anything', 'config-helper', 'python-helper'],
        base_confidence: 0.85,
        feature_weights: {
          brightness: 0.4,
          text_density: 0.3,
          saturation: 0.15,
          hue: 0.15
        },
        feature_rules: {
          brightness: { level: ['dark', 'very_dark'], weight: 1.4 },
          text_density: { min: 0.1, weight: 1.3 },
          saturation: { level: ['grayscale', 'low_saturation'], weight: 1.2 }
        }
      },
      {
        name: 'error_screenshot',
        description: '错误信息截图',
        image_types: ['error'],
        skills: ['cli-anything', 'python-helper', 'config-helper', 'self-improving-agent'],
        base_confidence: 0.8,
        feature_weights: {
          brightness: 0.3,
          text_density: 0.3,
          contrast: 0.2,
          hue: 0.2
        },
        feature_rules: {
          brightness: { level: ['dark', 'medium'], weight: 1.2 },
          text_density: { min: 0.1, weight: 1.3 }
        }
      },
      {
        name: 'document_screenshot',
        description: '文档截图',
        image_types: ['document'],
        skills: ['personal-assistant', 'self-improving-agent', 'ship-learn-next', 'humanizer-zh'],
        base_confidence: 0.75,
        feature_weights: {
          brightness: 0.3,
          text_density: 0.35,
          contrast: 0.15,
          complexity: 0.1,
          hue: 0.1
        },
        feature_rules: {
          brightness: { level: ['bright', 'very_bright'], weight: 1.3 },
          text_density: { min: 0.1, weight: 1.4 }
        }
      },
      
      // === 图表/数据类 ===
      {
        name: 'chart_data',
        description: '数据图表/可视化',
        image_types: ['chart'],
        skills: ['pptx', 'excel-xlsx', 'stocks-query-base-skill', 'humanizer'],
        base_confidence: 0.75,
        feature_weights: {
          saturation: 0.25,
          contrast: 0.2,
          complexity: 0.2,
          brightness: 0.15,
          hue: 0.2
        },
        feature_rules: {
          saturation: { min_mean: 0.2, weight: 1.3 },
          contrast: { level: ['medium', 'high'], weight: 1.2 }
        }
      },
      {
        name: 'architecture_diagram',
        description: '架构图/流程图/UML',
        image_types: ['diagram'],
        skills: ['diagram-maker', 'web-helper', 'pptx', 'pdf-generator'],
        base_confidence: 0.8,
        feature_weights: {
          saturation: 0.25,
          complexity: 0.25,
          text_density: 0.2,
          contrast: 0.15,
          hue: 0.15
        },
        feature_rules: {
          saturation: { level: ['low_saturation', 'grayscale'], weight: 1.3 },
          complexity: { min_score: 15, max_score: 55, weight: 1.2 },
          text_density: { min: 0.05, weight: 1.2 }
        }
      },
      
      // === 设计类 ===
      {
        name: 'design_mockup',
        description: '设计稿/原型图',
        image_types: ['ui_design'],
        skills: ['frontend-design-pro', 'web-helper', 'pptx', 'image_generate'],
        base_confidence: 0.8,
        feature_weights: {
          complexity: 0.3,
          saturation: 0.2,
          brightness: 0.2,
          hue: 0.2,
          text_density: 0.1
        },
        feature_rules: {
          complexity: { min_score: 15, max_score: 65, weight: 1.3 },
          saturation: { min_mean: 0.1, weight: 1.2 }
        }
      },
      {
        name: 'logo_icon_design',
        description: 'Logo或图标设计',
        image_types: ['logo_icon'],
        skills: ['frontend-design-pro', 'image_generate', 'web-helper'],
        base_confidence: 0.7,
        feature_weights: {
          saturation: 0.25,
          complexity: 0.25,
          brightness: 0.2,
          hue: 0.3
        },
        feature_rules: {
          complexity: { max_score: 40, weight: 1.3 }
        }
      },
      {
        name: 'banner_header',
        description: '横幅/封面图',
        image_types: ['banner'],
        skills: ['frontend-design-pro', 'image_generate', 'web-helper', 'pptx'],
        base_confidence: 0.7,
        feature_weights: {
          saturation: 0.3,
          complexity: 0.25,
          brightness: 0.2,
          hue: 0.25
        },
        feature_rules: {
          saturation: { min_mean: 0.15, weight: 1.2 }
        }
      },
      
      // === 照片类 ===
      {
        name: 'photograph',
        description: '照片',
        image_types: ['photograph'],
        skills: ['personal-assistant', 'memory-manager', 'image_generate'],
        base_confidence: 0.5,
        feature_weights: {
          complexity: 0.3,
          saturation: 0.25,
          brightness: 0.2,
          sharpness: 0.15,
          hue: 0.1
        },
        feature_rules: {
          complexity: { min_score: 30, weight: 1.2 },
          saturation: { min_mean: 0.1, weight: 1.2 }
        }
      },
      {
        name: 'meme_image',
        description: '表情包/搞笑图片',
        image_types: ['meme'],
        skills: ['meme-maker', 'image_generate', 'frontend-design-pro'],
        base_confidence: 0.75,
        feature_weights: {
          text_density: 0.3,
          saturation: 0.25,
          contrast: 0.2,
          brightness: 0.15,
          hue: 0.1
        },
        feature_rules: {
          text_density: { min: 0.05, weight: 1.3 }
        }
      },
      
      // === 通用 ===
      {
        name: 'general_with_text',
        description: '含文字的通用图像',
        image_types: ['general_image'],
        skills: ['personal-assistant', 'self-improving-agent', 'humanizer-zh'],
        base_confidence: 0.4,
        feature_weights: {
          text_density: 0.4,
          brightness: 0.2,
          contrast: 0.2,
          saturation: 0.1,
          hue: 0.1
        },
        feature_rules: {
          text_density: { min: 0.08, weight: 1.5 }
        }
      },
      {
        name: 'general',
        description: '通用图像',
        image_types: ['general_image'],
        skills: ['personal-assistant', 'memory-manager', 'self-improving-agent'],
        base_confidence: 0.35,
        feature_weights: {
          complexity: 0.3,
          saturation: 0.25,
          brightness: 0.2,
          hue: 0.25
        },
        feature_rules: {}
      }
    ];
  }
  
  /**
   * 分析图像并推荐技能 (v2)
   */
  async recommendSkillsForImage(imagePath, context = {}) {
    try {
      // 检查缓存
      const cacheKey = `${imagePath}:${JSON.stringify(context)}`;
      if (this.options.enableCaching && this.cache.has(cacheKey)) {
        const cached = this.cache.get(cacheKey);
        if (Date.now() - cached.timestamp < 30000) return cached.result;
      }
      
      // 深度分析图像
      const analysis = await this.analyzer.analyzeImage(imagePath);
      
      // 应用映射规则（v2加权）
      const recommendations = this.applyMappingRulesV2(analysis, context);
      
      // 丰富技能详情
      const enriched = this.enrichWithSkillDetails(recommendations);
      
      // 排序、过滤、去重
      const finalRecommendations = this.sortAndFilterRecommendations(enriched);
      
      const result = {
        success: true,
        image_analysis: analysis,
        recommendations: finalRecommendations,
        context: context,
        timestamp: new Date().toISOString()
      };
      
      // 写入缓存
      if (this.options.enableCaching) {
        this.cache.set(cacheKey, { result, timestamp: Date.now() });
        if (this.cache.size > 500) {
          const firstKey = this.cache.keys().next().value;
          this.cache.delete(firstKey);
        }
      }
      
      return result;
      
    } catch (error) {
      console.error('技能推荐失败:', error.message);
      return {
        success: false,
        error: error.message,
        image_path: imagePath,
        timestamp: new Date().toISOString()
      };
    }
  }
  
  /**
   * 应用映射规则 v2 - 加权多维度匹配
   */
  applyMappingRulesV2(analysis, context) {
    const recommendations = [];
    const imageType = analysis.analysis.estimated_type;
    const deep = analysis.analysis;
    
    for (const rule of this.mappingRules) {
      if (!rule.image_types.includes(imageType)) continue;
      
      // 计算加权置信度
      let confidence = rule.base_confidence;
      const matchDetails = [];
      
      // 特征加权打分
      if (rule.feature_rules && deep) {
        confidence = this.calculateWeightedConfidence(rule, deep, confidence, matchDetails);
      }
      
      // 上下文加成
      confidence = this.applyContextBonuses(rule, context, confidence, matchDetails);
      
      // 为规则中的每个技能创建推荐
      for (const skillId of rule.skills) {
        recommendations.push({
          skill_id: skillId,
          rule_name: rule.name,
          rule_description: rule.description,
          confidence: parseFloat(Math.min(confidence, 1.0).toFixed(3)),
          match_reasons: [
            `图像类型: ${imageType}`,
            ...matchDetails.map(d => d.reason)
          ],
          image_type: imageType,
          priority: this.calculatePriorityV2(rule, analysis, context, confidence)
        });
      }
    }
    
    if (recommendations.length === 0) {
      return this.getFallbackRecommendations(analysis, context);
    }
    
    return recommendations;
  }
  
  /**
   * 基于深度分析特征的加权置信度
   */
  calculateWeightedConfidence(rule, deep, baseConfidence, matchDetails) {
    let adjustedConfidence = baseConfidence;
    const rules = rule.feature_rules;
    const weights = rule.feature_weights || {};
    
    for (const [feature, fr] of Object.entries(rules)) {
      const featureData = deep[feature];
      if (!featureData) continue;
      
      let featureScore = 0;
      const weight = weights[feature] || 0.15;
      
      // 检查数值范围
      if (fr.min !== undefined && featureData.density !== undefined) {
        if (featureData.density >= fr.min) featureScore += 0.8;
        else featureScore -= 0.2;
      }
      if (fr.max !== undefined && featureData.density !== undefined) {
        if (featureData.density <= fr.max) featureScore += 0.5;
      }
      if (fr.min_score !== undefined && featureData.score !== undefined) {
        if (featureData.score >= fr.min_score) featureScore += 0.8;
        else featureScore -= 0.2;
      }
      if (fr.max_score !== undefined && featureData.score !== undefined) {
        if (featureData.score <= fr.max_score) featureScore += 0.5;
      }
      if (fr.min_mean !== undefined && featureData.mean !== undefined) {
        if (featureData.mean >= fr.min_mean) featureScore += 0.8;
      }
      
      // 检查级别匹配
      if (fr.level && featureData.level) {
        const levels = Array.isArray(fr.level) ? fr.level : [fr.level];
        if (levels.includes(featureData.level)) featureScore += 0.7;
      }
      
      if (featureScore > 0) {
        adjustedConfidence += featureScore * weight * (fr.weight || 1.0);
        matchDetails.push({ feature, score: featureScore, reason: `${feature}: ${featureData.level || featureData.score || featureData.mean}` });
      }
    }
    
    return Math.max(0.15, Math.min(1.0, adjustedConfidence));
  }
  
  /**
   * 上下文加成
   */
  applyContextBonuses(rule, context, confidence, matchDetails) {
    // 最近使用技能加成
    if (context.recentSkills && context.recentSkills.length > 0) {
      const matchedSkills = rule.skills.filter(s => context.recentSkills.includes(s));
      if (matchedSkills.length > 0) {
        confidence += 0.12;
        matchDetails.push({ feature: 'context', score: 0.12, reason: `最近使用: ${matchedSkills.join(', ')}` });
      }
    }
    
    // 项目类型加成
    if (context.projectType && rule.project_types) {
      if (rule.project_types.includes(context.projectType)) {
        confidence += 0.1;
        matchDetails.push({ feature: 'context', score: 0.1, reason: `项目类型: ${context.projectType}` });
      }
    }
    
    // 使用频率加成
    if (context.skillUsageCount) {
      const totalUsage = Object.values(context.skillUsageCount).reduce((a, b) => a + b, 0);
      if (totalUsage > 0) {
        const ruleSkillUsage = rule.skills.reduce((sum, sid) => sum + (context.skillUsageCount[sid] || 0), 0);
        if (ruleSkillUsage > 0) {
          confidence += Math.min(0.1, (ruleSkillUsage / totalUsage) * 0.2);
          matchDetails.push({ feature: 'context', score: 0.05, reason: `使用频率加成` });
        }
      }
    }
    
    return Math.min(1.0, confidence);
  }
  
  /**
   * 计算优先级 v2
   */
  calculatePriorityV2(rule, analysis, context, confidence) {
    let priority = confidence * 100;
    
    // 质量指标加成
    const qi = analysis.analysis.quality_indicators;
    if (qi.resolution_adequate) priority += 5;
    if (qi.high_resolution) priority += 5;
    
    // 深度分析质量加成
    const deep = analysis.analysis;
    if (deep.sharpness?.level === 'sharp' || deep.sharpness?.level === 'very_sharp') priority += 5;
    if (deep.brightness?.level === 'medium') priority += 3; // 中等亮度通常质量最好
    
    // 上下文加成
    if (context.recentSkills?.some(s => rule.skills.includes(s))) priority += 10;
    if (context.urgent) priority += 15;
    
    return Math.min(100, Math.round(priority));
  }
  
  /**
   * 备用推荐
   */
  getFallbackRecommendations(analysis, context) {
    const deep = analysis.analysis;
    let fallbackSkills = ['personal-assistant', 'memory-manager', 'self-improving-agent'];
    
    // 智能备用：根据深度分析特征调整（条件叠加，不互相覆盖）
    if (deep.brightness?.level === 'very_dark' || deep.brightness?.level === 'dark') {
      fallbackSkills.unshift('cli-anything', 'python-helper');
    }
    if (deep.text_density?.is_likely_text) {
      if (!fallbackSkills.includes('humanizer-zh')) fallbackSkills.unshift('humanizer-zh');
      if (!fallbackSkills.includes('personal-assistant')) fallbackSkills.unshift('personal-assistant');
    }
    if (deep.saturation?.level === 'vivid' || deep.saturation?.level === 'high_saturation') {
      if (!fallbackSkills.includes('image_generate')) fallbackSkills.unshift('image_generate');
      if (!fallbackSkills.includes('frontend-design-pro')) fallbackSkills.unshift('frontend-design-pro');
    }
    
    return fallbackSkills.slice(0, 5).map(skillId => ({
      skill_id: skillId,
      rule_name: 'smart_fallback',
      rule_description: '智能备用推荐',
      confidence: 0.35,
      match_reasons: ['无精确匹配规则', '基于视觉特征的智能备用'],
      image_type: analysis.analysis.estimated_type,
      priority: 35
    }));
  }
  
  /**
   * 丰富技能详细信息
   */
  enrichWithSkillDetails(recommendations) {
    if (!this.skillMetadata) return recommendations;
    
    return recommendations.map(rec => {
      const skill = this.skillMetadata.skills?.find(s => 
        s.skill_id === rec.skill_id || s.id === rec.skill_id
      );
      
      if (skill) {
        return {
          ...rec,
          skill_details: {
            display_name: skill.display_name || skill.name,
            description: skill.description,
            category: skill.category,
            tags: skill.tags || [],
            estimated_frequency: skill.estimated_frequency,
            priority: skill.priority
          }
        };
      }
      return rec;
    });
  }
  
  /**
   * 排序和过滤
   */
  sortAndFilterRecommendations(recommendations, options = {}) {
    const {
      maxRecommendations = this.options.maxRecommendations,
      minConfidence = this.options.minConfidence,
      deduplicate = true
    } = options;
    
    let sorted = [...recommendations].sort((a, b) => b.priority - a.priority);
    
    // 过滤
    sorted = sorted.filter(rec => rec.confidence >= minConfidence);
    
    // 去重（保留最高优先级）
    if (deduplicate) {
      const seen = new Map();
      sorted = sorted.filter(rec => {
        if (seen.has(rec.skill_id)) {
          const existing = seen.get(rec.skill_id);
          if (rec.priority > existing.priority) {
            seen.set(rec.skill_id, rec);
            return true;
          }
          return false;
        }
        seen.set(rec.skill_id, rec);
        return true;
      });
    }
    
    return sorted.slice(0, maxRecommendations).map((rec, index) => ({
      ...rec,
      rank: index + 1
    }));
  }
  
  /**
   * 批量分析
   */
  async batchRecommendSkills(imagePaths, context = {}) {
    const results = [];
    for (const imagePath of imagePaths) {
      try {
        const result = await this.recommendSkillsForImage(imagePath, context);
        results.push(result);
      } catch (error) {
        results.push({
          success: false,
          error: error.message,
          image_path: imagePath,
          timestamp: new Date().toISOString()
        });
      }
    }
    return results;
  }
  
  /**
   * 生成推荐报告 v2
   */
  generateRecommendationReport(results) {
    const successful = results.filter(r => r.success);
    const failed = results.filter(r => !r.success);
    
    const skillCounts = {};
    const ruleCounts = {};
    const typeCounts = {};
    let totalConfidence = 0;
    let confCount = 0;
    
    successful.forEach(result => {
      if (result.image_analysis) {
        const it = result.image_analysis.analysis.estimated_type;
        typeCounts[it] = (typeCounts[it] || 0) + 1;
      }
      result.recommendations.forEach(rec => {
        skillCounts[rec.skill_id] = (skillCounts[rec.skill_id] || 0) + 1;
        ruleCounts[rec.rule_name] = (ruleCounts[rec.rule_name] || 0) + 1;
        totalConfidence += rec.confidence;
        confCount++;
      });
    });
    
    const topSkills = Object.entries(skillCounts)
      .sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([id, count]) => ({ skill_id: id, count }));
    
    const topRules = Object.entries(ruleCounts)
      .sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([name, count]) => ({ rule_name: name, count }));
    
    return {
      summary: {
        total_images: results.length,
        successful_analyses: successful.length,
        failed_analyses: failed.length,
        success_rate: results.length > 0 ? (successful.length / results.length * 100).toFixed(1) + '%' : '0%',
        total_recommendations: successful.reduce((s, r) => s + r.recommendations.length, 0),
        avg_confidence: confCount > 0 ? parseFloat((totalConfidence / confCount).toFixed(3)) : 0
      },
      top_skills: topSkills,
      top_rules: topRules,
      image_types: typeCounts,
      failed_images: failed.map(f => ({ path: f.image_path, error: f.error }))
    };
  }
  
  /**
   * 清除缓存
   */
  clearCache() {
    this.cache.clear();
    console.log('映射器缓存已清除');
  }
}

module.exports = ImageSkillMapper;
