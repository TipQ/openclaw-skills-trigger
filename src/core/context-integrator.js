/**
 * 上下文集成器 v2.0
 * 
 * 将条件技能系统集成到 OpenClaw 上下文构建流程。
 * 核心机制：在技能激活后，将技能内容注入系统提示。
 * 
 * 集成模式：
 *   - manual:   手动调用 enhanceContext (默认)
 *   - middleware: 作为中间件包装
 *   - auto:     自动检测并包装上下文构建函数 (需要OpenClaw API)
 */

/**
 * 创建上下文集成器
 * @param {Object} options - 配置选项
 * @returns {Object} 上下文集成器实例
 */
export function createContextIntegrator(options = {}) {
  const config = {
    debug: false,
    integrationMode: 'manual',  // manual | middleware | auto
    
    // 技能注入配置
    injection: {
      format: 'detailed',        // detailed | compact | minimal
      maxSkills: 10,
      maxSkillBodyLength: 8000,  // 单技能最大长度
      maxTotalLength: 30000,     // 技能注入总长上限
      position: 'after-tools',   // after-tools | before-tools | end
      mergeWithExisting: true
    },
    
    // 上下文检测配置
    contextDetection: {
      systemPromptField: 'systemPrompt',
      toolsField: 'tools',
      skillsField: 'skills',
      metadataField: 'metadata'
    },
    
    ...options
  };
  
  // 内部状态
  const state = {
    initialized: false,
    skillInjector: null,
    stats: {
      integrations: 0,
      injections: 0,
      errors: [],
      warnings: []
    }
  };
  
  /**
   * 初始化集成器
   * @param {Object} skillInjector - 技能注入器实例
   */
  function initialize(skillInjector = null) {
    if (state.initialized) {
      return { success: true, reason: 'already-initialized' };
    }
    
    try {
      if (skillInjector) {
        state.skillInjector = skillInjector;
        
        if (config.debug) {
          console.log('[ContextIntegrator] Using provided skill injector');
        }
      }
      
      // 验证模式
      const validModes = ['manual', 'middleware', 'auto'];
      if (!validModes.includes(config.integrationMode)) {
        config.integrationMode = 'manual';
        state.stats.warnings.push({
          type: 'invalid-mode',
          message: `无效的集成模式, 回退到 manual`
        });
      }
      
      state.initialized = true;
      
      if (config.debug) {
        console.log('[ContextIntegrator] Initialized in', config.integrationMode, 'mode');
      }
      
      return { success: true };
    } catch (error) {
      state.stats.errors.push({
        type: 'initialization-error',
        error: error.message,
        timestamp: Date.now()
      });
      
      return { success: false, error: error.message };
    }
  }
  
  /**
   * 增强上下文 - 将技能信息注入上下文
   * @param {Object} context - 原始上下文对象
   * @param {Array} activatedSkills - 激活的技能列表
   * @returns {Object} 增强后的上下文
   */
  function enhanceContext(context, activatedSkills = []) {
    if (!context || typeof context !== 'object') {
      if (config.debug) {
        console.warn('[ContextIntegrator] 无效的上下文对象');
      }
      return context;
    }
    
    if (!activatedSkills || activatedSkills.length === 0) {
      return context;
    }
    
    try {
      // 限制技能数量
      const skills = activatedSkills.slice(0, config.injection.maxSkills);
      
      // 构建注入文本
      let injectionText = '';
      
      switch (config.injection.format) {
        case 'compact':
          injectionText = buildCompactInjection(skills);
          break;
        case 'minimal':
          injectionText = buildMinimalInjection(skills);
          break;
        case 'detailed':
        default:
          injectionText = buildDetailedInjection(skills);
      }
      
      // 注入到上下文
      const enhanced = injectIntoContext(context, injectionText, config.injection.position);
      
      state.stats.injections++;
      
      if (config.debug) {
        console.log('[ContextIntegrator] Injected', skills.length, 'skills into context');
      }
      
      return enhanced;
    } catch (error) {
      state.stats.errors.push({
        type: 'enhance-error',
        error: error.message,
        timestamp: Date.now()
      });
      
      if (config.debug) {
        console.error('[ContextIntegrator] Enhancement failed:', error.message);
      }
      
      // 失败时返回原始上下文
      return context;
    }
  }
  
  /**
   * 详细格式注入
   */
  function buildDetailedInjection(skills) {
    const lines = [];
    lines.push('## 激活的技能');
    lines.push('');
    
    for (const skill of skills) {
      const name = skill.displayName || skill.skillId || skill.name || 'Unknown';
      lines.push(`### ${name}`);
      
      if (skill.description) {
        lines.push(`> ${skill.description}`);
      }
      
      if (skill.relativePath) {
        lines.push(`> 来源: \`${skill.relativePath}\``);
      }
      
      if (skill.paths && skill.paths.length > 0) {
        const shown = skill.paths.slice(0, 5);
        const more = skill.paths.length > 5 ? ` +${skill.paths.length - 5} 更多` : '';
        lines.push(`> 触发: \`${shown.join('`, `')}\`${more}`);
      }
      
      if (skill.body) {
        let body = skill.body;
        // 应用长度限制
        if (body.length > config.injection.maxSkillBodyLength) {
          body = body.slice(0, config.injection.maxSkillBodyLength);
          body += '\n\n[内容已截断]';
        }
        lines.push('');
        lines.push(body);
      }
      
      lines.push('');
      lines.push('---');
      lines.push('');
    }
    
    // 总长限制
    let text = lines.join('\n');
    if (text.length > config.injection.maxTotalLength) {
      text = text.slice(0, config.injection.maxTotalLength);
      text += '\n\n[技能上下文超过最大长度限制, 已截断]';
    }
    
    return text;
  }
  
  /**
   * 精简格式注入
   */
  function buildCompactInjection(skills) {
    const lines = [];
    lines.push('## 激活的技能');
    lines.push('');
    
    for (const skill of skills) {
      const name = skill.displayName || skill.skillId || skill.name || 'Unknown';
      const desc = skill.description ? `: ${skill.description}` : '';
      lines.push(`- **${name}**${desc}`);
      
      // 只显示前200字符的body
      if (skill.body) {
        const preview = skill.body.slice(0, 200).replace(/\n/g, ' ');
        lines.push(`  ${preview}${skill.body.length > 200 ? '...' : ''}`);
      }
    }
    
    return lines.join('\n');
  }
  
  /**
   * 最小格式注入
   */
  function buildMinimalInjection(skills) {
    const names = skills.map(s => s.displayName || s.skillId || s.name || '?');
    return `激活的技能: ${names.join(', ')}`;
  }
  
  /**
   * 将注入文本写入上下文对象
   */
  function injectIntoContext(context, injectionText, position) {
    const enhanced = { ...context };
    
    const promptField = config.contextDetection.systemPromptField;
    
    if (enhanced[promptField]) {
      // 有系统提示字段
      switch (position) {
        case 'before-tools':
          enhanced[promptField] = enhanced[promptField] + '\n\n' + injectionText;
          break;
        case 'end':
          enhanced[promptField] = injectionText + '\n\n' + enhanced[promptField];
          break;
        case 'after-tools':
        default:
          enhanced[promptField] = enhanced[promptField] + '\n\n' + injectionText;
          break;
      }
    } else {
      // 没有系统提示字段，尝试常见命名
      const altFields = ['systemPrompt', 'prompt', 'systemMessage', 'system'];
      let injected = false;
      
      for (const field of altFields) {
        if (enhanced[field] && typeof enhanced[field] === 'string') {
          enhanced[field] = enhanced[field] + '\n\n' + injectionText;
          injected = true;
          break;
        }
      }
      
      if (!injected) {
        // 创建新的字段
        enhanced[promptField] = injectionText;
      }
    }
    
    // 添加技能元数据（不注入到prompt，仅用于追踪）
    const skillsField = config.contextDetection.skillsField;
    if (!enhanced[skillsField]) {
      enhanced[skillsField] = [];
    }
    
    return enhanced;
  }
  
  /**
   * 创建上下文增强中间件
   * @param {Function} skillResolver - 获取激活技能的函数: () => skills[]
   */
  function createMiddleware(skillResolver) {
    if (typeof skillResolver !== 'function') {
      throw new Error('需要提供技能解析函数');
    }
    
    return async function contextEnhancementMiddleware(context, next) {
      try {
        const skills = await skillResolver();
        const enhanced = enhanceContext(context, skills || []);
        
        if (typeof next === 'function') {
          return await next(enhanced);
        }
        
        return enhanced;
      } catch (error) {
        if (config.debug) {
          console.error('[ContextIntegrator] Middleware error:', error.message);
        }
        
        // 继续使用原始上下文
        if (typeof next === 'function') {
          return await next(context);
        }
        
        return context;
      }
    };
  }
  
  /**
   * 直接包装上下文构建函数
   * @param {Function} contextBuilder - 原始上下文构建函数
   * @param {Function} skillResolver - 技能解析函数
   */
  function wrapContextBuilder(contextBuilder, skillResolver) {
    if (typeof contextBuilder !== 'function') {
      throw new Error('contextBuilder必须是函数');
    }
    if (typeof skillResolver !== 'function') {
      throw new Error('skillResolver必须是函数');
    }
    
    return async function wrappedBuilder(...args) {
      const context = await contextBuilder(...args);
      const skills = await skillResolver();
      return enhanceContext(context, skills || []);
    };
  }
  
  /**
   * 获取统计信息
   */
  function getStats() {
    return {
      ...state.stats,
      status: {
        initialized: state.initialized,
        mode: config.integrationMode,
        format: config.injection.format
      }
    };
  }
  
  /**
   * 设置技能注入器
   */
  function setSkillInjector(injector) {
    state.skillInjector = injector;
  }
  
  /**
   * 重置集成器
   */
  function reset() {
    state.stats = {
      integrations: 0,
      injections: 0,
      errors: [],
      warnings: []
    };
    
    if (config.debug) {
      console.log('[ContextIntegrator] Reset');
    }
  }
  
  return {
    initialize,
    enhanceContext,
    createMiddleware,
    wrapContextBuilder,
    setSkillInjector,
    getStats,
    reset,
    
    // 便捷访问
    get isInitialized() { return state.initialized; },
    get stats() { return { ...state.stats }; }
  };
}

/**
 * 创建简化的上下文集成助手
 */
export function createSimpleContextIntegrator(skillResolver, options = {}) {
  const integrator = createContextIntegrator({
    integrationMode: 'manual',
    debug: options.debug || false,
    ...options
  });
  
  integrator.initialize();
  
  return {
    enhance(context) {
      const skills = typeof skillResolver === 'function' ? skillResolver() : [];
      return integrator.enhanceContext(context, skills);
    },
    
    createMiddleware() {
      return integrator.createMiddleware(skillResolver);
    },
    
    wrapBuilder(builderFunction) {
      return integrator.wrapContextBuilder(builderFunction, skillResolver);
    },
    
    getStatus() {
      return integrator.getStats();
    }
  };
}

/**
 * 上下文预算管理器
 * 跟踪上下文使用，防止溢出
 */
export function createContextBudgetManager(options = {}) {
  const config = {
    totalBudget: options.totalBudget || 1000000,     // 总token预算 (1M for deepseek-v4)
    systemReserve: options.systemReserve || 50000,    // 系统保留
    toolOutputReserve: options.toolOutputReserve || 100000,
    replyReserve: options.replyReserve || 20000,
    skillBudget: options.skillBudget || 50000,        // 技能注入预算
    bootstrapBudget: options.bootstrapBudget || 60000, // bootstrap文件预算
    historyBudget: options.historyBudget || 400000,   // 历史对话预算
    debug: options.debug || false,
    ...options
  };
  
  const state = {
    currentUsage: {
      system: 0,
      bootstrap: 0,
      skills: 0,
      history: 0,
      toolOutput: 0,
      total: 0
    },
    history: []
  };
  
  function getEffectiveBudget() {
    return config.totalBudget - config.systemReserve - config.replyReserve;
  }
  
  function getAvailableBudget() {
    const effective = getEffectiveBudget();
    const used = state.currentUsage.bootstrap + 
                 state.currentUsage.skills + 
                 state.currentUsage.history + 
                 state.currentUsage.toolOutput;
    return effective - used;
  }
  
  function track(category, tokens) {
    if (state.currentUsage[category] !== undefined) {
      state.currentUsage[category] += tokens;
    }
    recalculateTotal();
    
    if (config.debug) {
      console.log('[BudgetManager] Tracked', category, '+', tokens, 'tokens');
    }
  }
  
  function recalculateTotal() {
    state.currentUsage.total = 
      state.currentUsage.system +
      state.currentUsage.bootstrap +
      state.currentUsage.skills +
      state.currentUsage.history +
      state.currentUsage.toolOutput;
  }
  
  function checkBudget(category, requestedTokens) {
    const available = getAvailableBudget();
    // 处理类别名变体: 'skills' -> 'skillBudget', 'histories' -> 'historyBudget'
    const budgetKey = category.replace(/s$/, '') + 'Budget';
    const categoryLimit = config[budgetKey] || config[category + 'Budget'];
    
    if (categoryLimit && requestedTokens > categoryLimit) {
      return {
        allowed: false,
        reason: 'category-over-limit',
        limit: categoryLimit,
        requested: requestedTokens
      };
    }
    
    if (requestedTokens > available) {
      return {
        allowed: false,
        reason: 'insufficient-budget',
        available,
        requested: requestedTokens
      };
    }
    
    return { allowed: true };
  }
  
  function getReport() {
    const effective = getEffectiveBudget();
    const used = state.currentUsage.total - state.currentUsage.system;
    const available = getAvailableBudget();
    const usagePercent = effective > 0 ? ((used / effective) * 100).toFixed(1) : 0;
    
    return {
      budget: {
        total: config.totalBudget,
        effective,
        available,
        systemReserve: config.systemReserve,
        replyReserve: config.replyReserve
      },
      usage: { ...state.currentUsage },
      percentUsed: usagePercent + '%',
      categories: {
        bootstrap: {
          used: state.currentUsage.bootstrap,
          budget: config.bootstrapBudget,
          percent: config.bootstrapBudget > 0 ? 
            ((state.currentUsage.bootstrap / config.bootstrapBudget) * 100).toFixed(1) + '%' : 'N/A'
        },
        skills: {
          used: state.currentUsage.skills,
          budget: config.skillBudget,
          percent: config.skillBudget > 0 ? 
            ((state.currentUsage.skills / config.skillBudget) * 100).toFixed(1) + '%' : 'N/A'
        },
        history: {
          used: state.currentUsage.history,
          budget: config.historyBudget,
          percent: config.historyBudget > 0 ? 
            ((state.currentUsage.history / config.historyBudget) * 100).toFixed(1) + '%' : 'N/A'
        },
        toolOutput: {
          used: state.currentUsage.toolOutput,
          budget: config.toolOutputReserve,
          percent: config.toolOutputReserve > 0 ? 
            ((state.currentUsage.toolOutput / config.toolOutputReserve) * 100).toFixed(1) + '%' : 'N/A'
        }
      }
    };
  }
  
  function reset(category = null) {
    if (category && state.currentUsage[category] !== undefined) {
      state.currentUsage[category] = 0;
    } else {
      state.currentUsage = {
        system: 0, bootstrap: 0, skills: 0,
        history: 0, toolOutput: 0, total: 0
      };
    }
    recalculateTotal();
  }
  
  return {
    track,
    checkBudget,
    getReport,
    getAvailableBudget,
    reset,
    get config() { return { ...config }; }
  };
}

export default {
  createContextIntegrator,
  createSimpleContextIntegrator,
  createContextBudgetManager
};
