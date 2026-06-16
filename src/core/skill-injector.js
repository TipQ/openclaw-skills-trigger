/**
 * 技能注入器
 * 将条件技能动态注入到OpenClaw上下文
 */

import { isConditionalSkill, getSkillMatchDescription } from './skill-matcher.js';

/**
 * 创建技能注入器
 * @param {Object} options - 配置选项
 * @returns {Object} 技能注入器
 */
export function createSkillInjector(options = {}) {
  const config = {
    debug: false,
    format: 'detailed', // detailed | compact | minimal
    maxSkillsToInject: 10,
    includeUnconditional: true,
    sortByPriority: true,
    
    // 提示格式配置
    promptFormats: {
      detailed: {
        header: '## Conditionally Active Skills',
        introduction: 'The following skills are active based on the current file context:',
        skillTemplate: (skill, isConditional) => {
          const lines = [];
          lines.push(`- **${skill.skill.name}**: ${skill.skill.description}`);
          if (isConditional) {
            lines.push(`  *Activation: ${getSkillMatchDescription(skill)}*`);
          }
          return lines.join('\n');
        },
        footer: ''
      },
      
      compact: {
        header: '## Active Skills (Conditional)',
        introduction: 'Skills active for current file:',
        skillTemplate: (skill, isConditional) => {
          const marker = isConditional ? '[C]' : '[A]';
          return `- ${marker} **${skill.skill.name}**: ${skill.skill.description.substring(0, 80)}...`;
        },
        footer: ''
      },
      
      minimal: {
        header: 'Active Skills:',
        introduction: '',
        skillTemplate: (skill) => `- ${skill.skill.name}`,
        footer: ''
      }
    },
    
    // 上下文注入配置
    contextInjection: {
      addToSystemPrompt: true,
      addToContextObject: true,
      contextFieldName: 'conditionalSkills',
      mergeWithExisting: true
    },
    
    ...options
  };
  
  // 验证配置
  if (!config.promptFormats[config.format]) {
    throw new Error(`未知的提示格式: ${config.format}`);
  }
  
  const state = {
    lastInjection: null,
    stats: {
      injections: 0,
      skillsInjected: 0,
      errors: [],
      warnings: []
    }
  };
  
  /**
   * 生成技能提示文本
   */
  function generateSkillsPrompt(skills, activeFilePath = null) {
    if (!skills || !Array.isArray(skills) || skills.length === 0) {
      return '';
    }
    
    const formatConfig = config.promptFormats[config.format];
    const lines = [];
    
    // 添加标题和介绍
    if (formatConfig.header) {
      lines.push(formatConfig.header);
    }
    
    if (formatConfig.introduction) {
      lines.push(formatConfig.introduction);
    }
    
    lines.push(''); // 空行
    
    // 筛选和排序技能
    let skillsToShow = skills;
    
    // 限制数量
    if (config.maxSkillsToInject > 0 && skillsToShow.length > config.maxSkillsToInject) {
      skillsToShow = skillsToShow.slice(0, config.maxSkillsToInject);
      state.stats.warnings.push(`技能数量超过限制 (${skills.length} > ${config.maxSkillsToInject})`);
    }
    
    // 排除无条件技能（如果配置）
    if (!config.includeUnconditional) {
      skillsToShow = skillsToShow.filter(isConditionalSkill);
    }
    
    // 按优先级排序
    if (config.sortByPriority) {
      skillsToShow = sortSkillsByPriority(skillsToShow);
    }
    
    if (skillsToShow.length === 0) {
      return '';
    }
    
    // 添加技能列表
    for (const skill of skillsToShow) {
      const isConditional = isConditionalSkill(skill);
      const skillText = formatConfig.skillTemplate(skill, isConditional);
      lines.push(skillText);
      
      // 添加空行（详细格式）
      if (config.format === 'detailed') {
        lines.push('');
      }
    }
    
    // 添加页脚
    if (formatConfig.footer) {
      lines.push(formatConfig.footer);
    }
    
    // 添加文件路径信息（调试）
    if (config.debug && activeFilePath) {
      lines.push('');
      lines.push(`*Based on active file: ${activeFilePath}*`);
    }
    
    const promptText = lines.join('\n').trim();
    
    if (config.debug) {
      console.log('[SkillInjector] Generated skills prompt:', {
        skillCount: skillsToShow.length,
        format: config.format,
        length: promptText.length
      });
    }
    
    return promptText;
  }
  
  /**
   * 按优先级排序技能
   */
  function sortSkillsByPriority(skills) {
    return [...skills].sort((a, b) => {
      // 优先级规则：
      // 1. 条件技能 > 无条件技能
      // 2. 更多匹配pattern > 较少匹配pattern
      // 3. 名称字母顺序
      
      const aIsConditional = isConditionalSkill(a);
      const bIsConditional = isConditionalSkill(b);
      
      if (aIsConditional && !bIsConditional) return -1;
      if (!aIsConditional && bIsConditional) return 1;
      
      // 如果都是条件技能，按路径匹配数量排序（需要额外信息）
      // 暂时按名称排序
      return a.skill.name.localeCompare(b.skill.name);
    });
  }
  
  /**
   * 注入技能到系统提示
   */
  function injectToSystemPrompt(systemPrompt, skillsPrompt) {
    if (!systemPrompt || typeof systemPrompt !== 'string') {
      return skillsPrompt;
    }
    
    if (!skillsPrompt) {
      return systemPrompt;
    }
    
    // 检查是否已经包含技能部分
    if (systemPrompt.includes('## Conditionally Active Skills') ||
        systemPrompt.includes('## Active Skills')) {
      
      if (config.debug) {
        console.log('[SkillInjector] System prompt already contains skills section');
      }
      
      // 简单替换现有的技能部分
      const updatedPrompt = systemPrompt.replace(
        /## (Conditionally )?Active Skills[\s\S]*?(?=\n## |\n---|\n$)/,
        skillsPrompt
      );
      
      return updatedPrompt || systemPrompt;
    }
    
    // 在适当位置插入技能提示
    // 通常在工具描述之后，其他部分之前
    const sections = systemPrompt.split(/\n## /);
    
    if (sections.length > 1) {
      // 找到工具部分之后的位置
      let insertIndex = -1;
      for (let i = 0; i < sections.length; i++) {
        if (sections[i].startsWith('Available Tools') || 
            sections[i].includes('<available_tools>')) {
          insertIndex = i + 1;
          break;
        }
      }
      
      if (insertIndex > 0) {
        // 在指定位置插入
        sections.splice(insertIndex, 0, skillsPrompt);
        return '## ' + sections.join('\n## ');
      }
    }
    
    // 默认添加到末尾
    return systemPrompt + '\n\n' + skillsPrompt;
  }
  
  /**
   * 注入技能到上下文对象
   */
  function injectToContextObject(context, skills, skillsPrompt) {
    if (!context || typeof context !== 'object') {
      return context;
    }
    
    const fieldName = config.contextInjection.contextFieldName;
    
    // 创建新的上下文对象（避免修改原始对象）
    const enhancedContext = { ...context };
    
    // 添加到上下文对象
    if (config.contextInjection.addToContextObject) {
      if (config.contextInjection.mergeWithExisting && enhancedContext[fieldName]) {
        // 合并现有的技能
        const existing = Array.isArray(enhancedContext[fieldName]) 
          ? enhancedContext[fieldName] 
          : [];
        
        enhancedContext[fieldName] = [...existing, ...skills];
      } else {
        enhancedContext[fieldName] = skills;
      }
      
      // 添加入射元数据
      enhancedContext[`${fieldName}Metadata`] = {
        injectedAt: Date.now(),
        count: skills.length,
        format: config.format,
        source: 'conditional-skills'
      };
    }
    
    // 添加到系统提示
    if (config.contextInjection.addToSystemPrompt && skillsPrompt) {
      if (enhancedContext.systemPrompt) {
        enhancedContext.systemPrompt = injectToSystemPrompt(
          enhancedContext.systemPrompt,
          skillsPrompt
        );
      } else {
        enhancedContext.systemPrompt = skillsPrompt;
      }
    }
    
    return enhancedContext;
  }
  
  /**
   * 注入技能到OpenClaw上下文
   */
  function injectSkills(skills, context, activeFilePath = null) {
    if (!skills || !Array.isArray(skills) || skills.length === 0) {
      return {
        success: false,
        reason: 'no-skills-to-inject',
        context: context
      };
    }
    
    const startTime = Date.now();
    
    try {
      // 生成技能提示
      const skillsPrompt = generateSkillsPrompt(skills, activeFilePath);
      
      if (!skillsPrompt) {
        return {
          success: false,
          reason: 'no-prompt-generated',
          context: context
        };
      }
      
      // 注入到上下文
      const enhancedContext = injectToContextObject(context, skills, skillsPrompt);
      
      // 更新状态
      state.lastInjection = {
        timestamp: Date.now(),
        skillCount: skills.length,
        activeFilePath,
        contextKeys: Object.keys(enhancedContext)
      };
      
      state.stats.injections++;
      state.stats.skillsInjected += skills.length;
      
      if (config.debug) {
        const duration = Date.now() - startTime;
        console.log(`[SkillInjector] Injected ${skills.length} skills in ${duration}ms`, {
          format: config.format,
          promptLength: skillsPrompt.length
        });
      }
      
      return {
        success: true,
        context: enhancedContext,
        injection: {
          skills: skills.map(s => s.skill.name),
          skillCount: skills.length,
          promptLength: skillsPrompt.length,
          activeFilePath,
          timestamp: Date.now()
        }
      };
    } catch (error) {
      const errorInfo = {
        type: 'injection-error',
        error: error.message,
        stack: error.stack,
        timestamp: Date.now()
      };
      
      state.stats.errors.push(errorInfo);
      
      if (config.debug) {
        console.error('[SkillInjector] Injection failed:', error);
      }
      
      return {
        success: false,
        error: error.message,
        context: context,
        details: errorInfo
      };
    }
  }
  
  /**
   * 创建上下文增强函数
   */
  function createContextEnhancer(getActiveSkillsFunc, getActiveFilePathFunc = null) {
    if (typeof getActiveSkillsFunc !== 'function') {
      throw new Error('getActiveSkillsFunc must be a function');
    }
    
    return function enhanceContext(context) {
      try {
        // 获取活动文件路径
        const activeFilePath = getActiveFilePathFunc ? 
          getActiveFilePathFunc() : null;
        
        // 获取激活的技能
        const activeSkills = getActiveSkillsFunc(activeFilePath);
        
        if (!activeSkills || activeSkills.length === 0) {
          return context;
        }
        
        // 注入技能
        const result = injectSkills(activeSkills, context, activeFilePath);
        
        return result.context;
      } catch (error) {
        if (config.debug) {
          console.error('[SkillInjector] Context enhancement failed:', error);
        }
        
        // 返回原始上下文（错误时不注入）
        return context;
      }
    };
  }
  
  /**
   * 获取统计信息
   */
  function getStats() {
    return {
      ...state.stats,
      lastInjection: state.lastInjection,
      config: {
        format: config.format,
        maxSkillsToInject: config.maxSkillsToInject
      }
    };
  }
  
  /**
   * 重置状态
   */
  function reset() {
    state.lastInjection = null;
    state.stats = {
      injections: 0,
      skillsInjected: 0,
      errors: [],
      warnings: []
    };
    
    if (config.debug) {
      console.log('[SkillInjector] Reset');
    }
  }
  
  return {
    injectSkills,
    createContextEnhancer,
    generateSkillsPrompt,
    getStats,
    reset,
    
    // 配置访问器
    get config() { return { ...config }; },
    
    // 状态访问器
    get lastInjection() { return state.lastInjection; }
  };
}

/**
 * 创建简化的技能注入助手
 */
export function createSimpleSkillInjector(getActiveSkillsFunc, options = {}) {
  const injector = createSkillInjector(options);
  const enhancer = injector.createContextEnhancer(getActiveSkillsFunc);
  
  return {
    /**
     * 增强上下文
     */
    enhance(context) {
      return enhancer(context);
    },
    
    /**
     * 手动注入技能
     */
    inject(skills, context, filePath = null) {
      return injector.injectSkills(skills, context, filePath);
    },
    
    /**
     * 获取统计信息
     */
    getStats() {
      return injector.getStats();
    },
    
    /**
     * 重置
     */
    reset() {
      injector.reset();
    },
    
    // 底层注入器访问
    get injector() { return injector; }
  };
}

export default {
  createSkillInjector,
  createSimpleSkillInjector
};