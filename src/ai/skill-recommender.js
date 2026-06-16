#!/usr/bin/env node

/**
 * 技能推荐引擎 - 原型版本
 * 
 * 基于当前上下文（文件类型、项目类型等）推荐相关技能
 * 版本: 1.0 原型
 */

const fs = require('fs');
const path = require('path');

// 配置文件路径
const METADATA_FILE = path.join(__dirname, 'skills-metadata.json');

/**
 * 技能推荐引擎类
 */
class SkillRecommender {
  constructor(options = {}) {
    this.metadata = null;
    this.categories = null;
    this.fileTypeMappings = null;
    this.silent = options.silent || false;
    this.loadMetadata();
    
    // 推荐缓存 (LRU, max 256 entries, TTL 5s)
    this._cache = new Map();
    this._cacheMax = 256;
    this._cacheTTL = 5000;
    this._cacheHits = 0;
    this._cacheMisses = 0;
    
    // 算法权重配置
    this.weights = {
      fileExtension: 0.8,      // 文件扩展名匹配权重
      projectType: 0.7,        // 项目类型匹配权重
      category: 0.6,           // 技能类别匹配权重
      frequency: 0.3,          // 使用频率权重
      priority: 0.4,           // 技能优先级权重
      timeOfDay: 0.2,          // 时间模式权重
      relatedSkills: 0.5       // 相关技能权重
    };
    
    // 项目类型推断规则
    this.projectTypeRules = [
      {
        name: 'nodejs',
        indicators: ['package.json', 'node_modules/', 'package-lock.json'],
        weight: 1.0
      },
      {
        name: 'python',
        indicators: ['pyproject.toml', 'requirements.txt', 'setup.py', 'Pipfile'],
        weight: 1.0
      },
      {
        name: 'web-frontend',
        indicators: ['index.html', 'src/', 'public/', 'vite.config.', 'webpack.config.'],
        weight: 0.9
      },
      {
        name: 'web-backend',
        indicators: ['server.js', 'app.js', 'index.js', 'routes/', 'controllers/'],
        weight: 0.8
      },
      {
        name: 'go',
        indicators: ['go.mod', 'go.sum', 'main.go'],
        weight: 1.0
      },
      {
        name: 'rust',
        indicators: ['Cargo.toml', 'Cargo.lock', 'src/main.rs'],
        weight: 1.0
      },
      {
        name: 'docker',
        indicators: ['Dockerfile', 'docker-compose.yml', '.dockerignore'],
        weight: 0.7
      },
      {
        name: 'config',
        indicators: ['config/', 'config.json', 'config.yaml', '.env'],
        weight: 0.8
      }
    ];
  }
  
  /**
   * 加载技能元数据
   */
  loadMetadata() {
    try {
      // 支持多路径查找
      const searchPaths = [
        METADATA_FILE,
        path.join(__dirname, '..', '..', 'skills-metadata.json'),
        path.join(process.cwd(), 'skills-metadata.json')
      ];
      let data = null;
      for (const p of searchPaths) {
        if (fs.existsSync(p)) { data = fs.readFileSync(p, 'utf8'); break; }
      }
      if (!data) {
        console.warn('技能元数据文件未找到，将使用空元数据');
        this.metadata = { total_skills: 0, skills: [], categories: {}, file_type_mappings: {} };
        return;
      }
      const metadata = JSON.parse(data);
      this.metadata = metadata;
      this.categories = metadata.categories;
      this.fileTypeMappings = metadata.file_type_mappings;
      if (!this.silent) console.log(`加载了 ${metadata.total_skills} 个技能的元数据`);
    } catch (error) {
      console.warn('加载技能元数据失败:', error.message);
      this.metadata = { total_skills: 0, skills: [], categories: {}, file_type_mappings: {} };
    }
  }
  
  /**
   * 分析当前上下文
   */
  analyzeContext(context) {
    if (!context || typeof context !== 'object') {
      context = {};
    }
    const ctx = {
      timestamp: new Date().toISOString(),
      user_id: context.userId || 'default-user',
      environment: {}
    };
    
    // 文件信息
    if (context.filePath) {
      const ext = path.extname(context.filePath).toLowerCase();
      const fileName = path.basename(context.filePath);
      const dir = path.dirname(context.filePath);
      
      ctx.environment.current_file = context.filePath;
      ctx.environment.file_extension = ext;
      ctx.environment.file_name = fileName;
      ctx.environment.directory = dir;
      ctx.environment.working_directory = dir;
      
      // 推断项目类型
      ctx.environment.project_type = this.inferProjectType(dir, context.projectFiles || []);
    } else {
      ctx.environment.current_file = null;
      ctx.environment.file_extension = null;
      ctx.environment.working_directory = context.workingDir || process.cwd();
      ctx.environment.project_type = this.inferProjectType(ctx.environment.working_directory, []);
    }
    
    // 时间信息
    const now = new Date();
    const hour = now.getHours();
    ctx.environment.time_of_day = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
    ctx.environment.day_of_week = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][now.getDay()];
    
    // 会话状态（模拟）
    ctx.session_state = {
      active_tools: [],
      recent_skills: context.recentSkills || [],
      skill_usage_count: context.skillUsageCount || {}
    };
    
    return ctx;
  }
  
  /**
   * 推断项目类型
   */
  inferProjectType(directory, files) {
    // 如果提供了文件列表，使用文件列表
    let fileList = files;
    
    // 否则尝试读取目录（简化版，实际实现可能需要异步）
    if (fileList.length === 0 && directory) {
      try {
        // 这里简化处理，实际应该递归读取
        fileList = fs.readdirSync(directory).slice(0, 20); // 只检查前20个文件
      } catch (error) {
        // 目录不可读，返回通用类型
        return 'general';
      }
    }
    
    // 检查每个项目类型规则
    const scores = {};
    
    this.projectTypeRules.forEach(rule => {
      let score = 0;
      
      rule.indicators.forEach(indicator => {
        // 检查文件或目录
        if (indicator.endsWith('/')) {
          // 目录指示器
          const dirName = indicator.slice(0, -1);
          if (fileList.some(file => file.includes(dirName))) {
            score += rule.weight;
          }
        } else {
          // 文件指示器
          if (fileList.includes(indicator)) {
            score += rule.weight;
          }
        }
      });
      
      if (score > 0) {
        scores[rule.name] = score;
      }
    });
    
    // 返回得分最高的项目类型
    if (Object.keys(scores).length > 0) {
      const bestMatch = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
      return bestMatch[0];
    }
    
    return 'general';
  }
  
  /**
   * 计算技能与上下文的匹配分数
   */
  calculateSkillScore(skill, context) {
    let totalScore = 0;
    const matchFactors = [];
    
    // 1. 文件扩展名匹配
    if (context.environment.file_extension && skill.file_types) {
      const fileExt = context.environment.file_extension;
      if (skill.file_types.includes(fileExt)) {
        const factorScore = this.weights.fileExtension;
        totalScore += factorScore;
        matchFactors.push({
          factor: 'file_extension',
          value: fileExt,
          weight: this.weights.fileExtension,
          score: factorScore
        });
      }
    }
    
    // 2. 项目类型匹配（简化版）
    if (context.environment.project_type) {
      const projectType = context.environment.project_type;
      
      // 根据项目类型推断需要的技能类别
      const neededCategories = this.getCategoriesForProjectType(projectType);
      if (neededCategories.includes(skill.category)) {
        const factorScore = this.weights.projectType * 0.8;
        totalScore += factorScore;
        matchFactors.push({
          factor: 'project_type',
          value: projectType,
          weight: this.weights.projectType,
          score: factorScore
        });
      }
    }
    
    // 3. 技能类别匹配（基于当前上下文）
    const contextCategory = this.inferCategoryFromContext(context);
    if (contextCategory === skill.category) {
      const factorScore = this.weights.category;
      totalScore += factorScore;
      matchFactors.push({
        factor: 'category',
        value: contextCategory,
        weight: this.weights.category,
        score: factorScore
      });
    }
    
    // 4. 使用频率调整
    if (skill.estimated_frequency === 'high') {
      const factorScore = this.weights.frequency * 0.5;
      totalScore += factorScore;
      matchFactors.push({
        factor: 'frequency',
        value: 'high',
        weight: this.weights.frequency,
        score: factorScore
      });
    } else if (skill.estimated_frequency === 'medium') {
      const factorScore = this.weights.frequency * 0.3;
      totalScore += factorScore;
      matchFactors.push({
        factor: 'frequency',
        value: 'medium',
        weight: this.weights.frequency,
        score: factorScore
      });
    }
    
    // 5. 技能优先级调整
    const priorityFactor = skill.priority / 10; // 转换为0-1范围
    const priorityScore = this.weights.priority * priorityFactor;
    totalScore += priorityScore;
    matchFactors.push({
      factor: 'priority',
      value: skill.priority,
      weight: this.weights.priority,
      score: priorityScore
    });
    
    // 6. 时间模式匹配（简化版）
    const timeOfDay = context.environment.time_of_day;
    if (this.isSkillTimeRelevant(skill, timeOfDay)) {
      const factorScore = this.weights.timeOfDay * 0.5;
      totalScore += factorScore;
      matchFactors.push({
        factor: 'time_of_day',
        value: timeOfDay,
        weight: this.weights.timeOfDay,
        score: factorScore
      });
    }
    
    // 7. 相关技能匹配
    const recentSkills = context.session_state.recent_skills;
    if (recentSkills.length > 0 && skill.related_skills) {
      const relatedMatches = recentSkills.filter(rs => skill.related_skills.includes(rs)).length;
      if (relatedMatches > 0) {
        const factorScore = this.weights.relatedSkills * (relatedMatches / recentSkills.length);
        totalScore += factorScore;
        matchFactors.push({
          factor: 'related_skills',
          value: `${relatedMatches}个相关`,
          weight: this.weights.relatedSkills,
          score: factorScore
        });
      }
    }
    
    // 8. 最近使用频率加分（直接基于使用计数）
    const usageCount = context.session_state.skill_usage_count;
    if (usageCount && usageCount[skill.skill_id] !== undefined) {
      const count = usageCount[skill.skill_id];
      const frequencyBonus = Math.min(0.6, 0.15 * Math.log2(count + 1));
      totalScore += frequencyBonus;
      matchFactors.push({
        factor: 'recent_usage',
        value: `使用${count}次`,
        weight: 0.6,
        score: Math.round(frequencyBonus * 100) / 100
      });
    }
    
    // 标准化分数到0-1范围（除以理论最大权重和，约3.07）
    const maxScore = 3.07;
    const finalScore = Math.min(1.0, totalScore / maxScore);
    
    return {
      score: finalScore,
      matchFactors: matchFactors
    };
  }
  
  /**
   * 根据项目类型推断需要的技能类别
   */
  getCategoriesForProjectType(projectType) {
    const mapping = {
      'nodejs': ['development', 'configuration'],
      'python': ['development', 'configuration'],
      'web-frontend': ['development', 'document'],
      'web-backend': ['development', 'configuration'],
      'go': ['development'],
      'rust': ['development'],
      'docker': ['configuration', 'automation'],
      'config': ['configuration'],
      'general': ['development', 'configuration', 'automation']
    };
    
    return mapping[projectType] || ['development', 'configuration'];
  }
  
  /**
   * 从上下文推断技能类别
   */
  inferCategoryFromContext(context) {
    const env = context.environment;
    
    // 基于文件扩展名
    if (env.file_extension) {
      const ext = env.file_extension;
      if (['.json', '.yaml', '.yml', '.toml', '.ini', '.env'].includes(ext)) {
        return 'configuration';
      } else if (['.py', '.js', '.ts', '.java', '.cpp'].includes(ext)) {
        return 'development';
      } else if (['.html', '.css', '.vue', '.jsx'].includes(ext)) {
        return 'development'; // web开发
      } else if (['.pptx', '.ppt', '.docx', '.pdf'].includes(ext)) {
        return 'document';
      }
    }
    
    // 基于项目类型
    if (env.project_type) {
      if (['nodejs', 'python', 'web-frontend', 'web-backend', 'go', 'rust'].includes(env.project_type)) {
        return 'development';
      } else if (env.project_type === 'docker' || env.project_type === 'config') {
        return 'configuration';
      }
    }
    
    // 默认
    return 'development';
  }
  
  /**
   * 检查技能是否与时间相关
   */
  isSkillTimeRelevant(skill, timeOfDay) {
    // 简化实现：某些技能在特定时间更相关
    const timeRelevantSkills = {
      'morning': ['personal-assistant', 'memory-manager'],
      'afternoon': ['python-helper', 'web-helper', 'config-helper'],
      'evening': ['self-improving', 'elite-longterm-memory', 'ship-learn-next']
    };
    
    return timeRelevantSkills[timeOfDay]?.includes(skill.skill_id) || false;
  }
  
  /**
   * 获取缓存统计
   */
  getCacheStats() {
    return { hits: this._cacheHits, misses: this._cacheMisses, size: this._cache.size, max: this._cacheMax, ttl: this._cacheTTL };
  }

  /**
   * 清空缓存
   */
  clearCache() {
    this._cache.clear();
    this._cacheHits = 0;
    this._cacheMisses = 0;
  }

  /**
   * 生成缓存键
   */
  _cacheKey(context) {
    if (!context || typeof context !== 'object') return '__null';
    // Support both formats: direct fields (extension/fileName) and filePath-based
    const ext = context.extension || (context.filePath ? path.extname(context.filePath).toLowerCase() : '');
    const name = context.fileName || (context.filePath ? path.basename(context.filePath) : '');
    const proj = context.projectType || '';
    const op = context.operation || '';
    const wd = context.workingDir || '';
    const parts = [ext, name.substring(0, 200), proj, op, wd];
    return parts.join('|');
  }

  /**
   * 生成推荐（带缓存）
   */
  getRecommendations(context, options = {}) {
    const key = this._cacheKey(context);
    const cached = this._cache.get(key);
    if (cached && Date.now() - cached.ts < this._cacheTTL) {
      this._cacheHits++;
      return cached.result;
    }
    this._cacheMisses++;

    const result = this._computeRecommendations(context, options);

    if (this._cache.size >= this._cacheMax) {
      const oldest = this._cache.keys().next().value;
      this._cache.delete(oldest);
    }
    this._cache.set(key, { ts: Date.now(), result });

    return result;
  }

  /**
   * 原始推荐计算（无缓存）
   */
  _computeRecommendations(context, options = {}) {
    const {
      topN = 3,
      minScore = 0.1,
      ensureDiversity = true
    } = options;
    
    // 分析上下文
    const analyzedContext = this.analyzeContext(context);
    
    if (!this.silent) {
      console.log(`上下文分析结果:`);
      console.log(`  当前文件: ${analyzedContext.environment.current_file || '无'}`);
      console.log(`  文件扩展名: ${analyzedContext.environment.file_extension || '无'}`);
      console.log(`  项目类型: ${analyzedContext.environment.project_type}`);
      console.log(`  时间: ${analyzedContext.environment.time_of_day}`);
    }
    
    // 计算每个技能的分数
    const skillScores = [];
    
    this.metadata.skills.forEach(skill => {
      const { score, matchFactors } = this.calculateSkillScore(skill, analyzedContext);
      
      if (score >= minScore) {
        skillScores.push({
          skill: skill,
          score: score,
          matchFactors: matchFactors
        });
      }
    });
    
    // 按分数降序排序
    skillScores.sort((a, b) => b.score - a.score);
    
    // 确保多样性（防止同一类别占据所有推荐位）
    let finalRecommendations = [];
    if (ensureDiversity) {
      const categoriesSeen = new Set();
      
      for (const item of skillScores) {
        if (finalRecommendations.length >= topN) break;
        
        const category = item.skill.category;
        
        // 如果还没见过这个类别，或者已经见过至少2个类别
        if (!categoriesSeen.has(category) || categoriesSeen.size >= 2) {
          finalRecommendations.push(item);
          categoriesSeen.add(category);
        }
      }
      
      // 如果多样性导致推荐不足，补充其他高分技能
      if (finalRecommendations.length < topN) {
        for (const item of skillScores) {
          if (finalRecommendations.length >= topN) break;
          if (!finalRecommendations.some(rec => rec.skill.skill_id === item.skill.skill_id)) {
            finalRecommendations.push(item);
          }
        }
      }
    } else {
      finalRecommendations = skillScores.slice(0, topN);
    }
    
    // 构建推荐结果
    const recommendation = {
      recommendation_id: `rec_${Date.now()}`,
      timestamp: new Date().toISOString(),
      context_id: analyzedContext.timestamp,
      recommended_skills: finalRecommendations.map((item, index) => ({
        rank: index + 1,
        skill_id: item.skill.skill_id,
        display_name: item.skill.display_name,
        score: item.score,
        confidence: this.calculateConfidence(item.score, item.matchFactors.length),
        reason: this.generateReason(item.skill, item.matchFactors, analyzedContext),
        match_factors: item.matchFactors.map(factor => ({
          factor: factor.factor,
          value: factor.value,
          contribution: factor.score
        }))
      })),
      context_summary: {
        file_extension: analyzedContext.environment.file_extension,
        project_type: analyzedContext.environment.project_type,
        time_of_day: analyzedContext.environment.time_of_day
      }
    };
    
    return recommendation;
  }
  
  /**
   * 计算推荐置信度
   */
  calculateConfidence(score, factorCount) {
    // 基础置信度基于分数
    let confidence = score;
    
    // 匹配因子数量越多，置信度越高
    if (factorCount > 0) {
      confidence += Math.min(0.3, factorCount * 0.1);
    }
    
    return Math.min(1.0, confidence);
  }
  
  /**
   * 生成推荐理由
   */
  generateReason(skill, matchFactors, context) {
    const factors = matchFactors
      .sort((a, b) => b.score - a.score)
      .slice(0, 2); // 取最重要的两个因子
    
    const reasons = [];
    
    factors.forEach(factor => {
      switch (factor.factor) {
        case 'file_extension':
          reasons.push(`正在编辑${factor.value}文件`);
          break;
        case 'project_type':
          reasons.push(`当前是${factor.value}项目`);
          break;
        case 'category':
          reasons.push(`属于${factor.value}类别`);
          break;
        case 'frequency':
          reasons.push(`高频使用技能`);
          break;
        case 'related_skills':
          reasons.push(`与最近使用的技能相关`);
          break;
      }
    });
    
    if (reasons.length === 0) {
      return `基于通用模式推荐${skill.display_name}`;
    }
    
    return `${skill.display_name}: ${reasons.join('，')}`;
  }
  
  /**
   * 记录技能使用（简化版）
   */
  recordSkillUsage(skillId, context, action = 'triggered') {
    const logEntry = {
      event_id: `event_${Date.now()}`,
      skill_id: skillId,
      action: action,
      timestamp: new Date().toISOString(),
      context: {
        file_extension: context.environment?.file_extension,
        project_type: context.environment?.project_type,
        time_of_day: context.environment?.time_of_day
      }
    };
    
    // 这里简化处理，实际应该写入文件或数据库
    console.log(`记录技能使用: ${skillId} (${action})`);
    
    return logEntry;
  }
}

/**
 * 示例使用
 */
function runExample() {
  console.log('=== 技能推荐引擎示例 ===\n');
  
  const recommender = new SkillRecommender();
  
  // 示例1: 编辑JSON配置文件
  console.log('示例1: 编辑 config.json 文件');
  const context1 = {
    filePath: '/path/to/project/config.json',
    workingDir: '/path/to/project',
    recentSkills: ['web-helper'],
    skillUsageCount: {'web-helper': 5, 'config-helper': 3}
  };
  
  const recommendations1 = recommender.getRecommendations(context1);
  console.log('推荐结果:');
  recommendations1.recommended_skills.forEach(rec => {
    console.log(`  ${rec.rank}. ${rec.display_name} (${rec.skill_id}) - 分数: ${rec.score.toFixed(2)}, 理由: ${rec.reason}`);
  });
  console.log();
  
  // 示例2: 编辑Python文件
  console.log('示例2: 编辑 main.py 文件');
  const context2 = {
    filePath: '/path/to/python-project/main.py',
    workingDir: '/path/to/python-project',
    recentSkills: ['config-helper'],
    skillUsageCount: {'config-helper': 2, 'python-helper': 1}
  };
  
  const recommendations2 = recommender.getRecommendations(context2);
  console.log('推荐结果:');
  recommendations2.recommended_skills.forEach(rec => {
    console.log(`  ${rec.rank}. ${rec.display_name} (${rec.skill_id}) - 分数: ${rec.score.toFixed(2)}, 理由: ${rec.reason}`);
  });
  console.log();
  
  // 示例3: 无特定文件（通用上下文）
  console.log('示例3: 通用上下文（无特定文件）');
  const context3 = {
    workingDir: '/path/to/project',
    recentSkills: ['personal-assistant', 'memory-manager'],
    skillUsageCount: {'personal-assistant': 10, 'memory-manager': 5}
  };
  
  const recommendations3 = recommender.getRecommendations(context3);
  console.log('推荐结果:');
  recommendations3.recommended_skills.forEach(rec => {
    console.log(`  ${rec.rank}. ${rec.display_name} (${rec.skill_id}) - 分数: ${rec.score.toFixed(2)}, 理由: ${rec.reason}`);
  });
  console.log();
  
  console.log('=== 示例结束 ===');
}

// 主程序
if (require.main === module) {
  // 如果直接运行，执行示例
  runExample();
}

module.exports = SkillRecommender;