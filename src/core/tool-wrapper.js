/**
 * 工具包装器
 * 包装OpenClaw工具以拦截文件操作
 */

/**
 * 创建工具包装器
 * @param {Object} originalTool - 原始工具对象
 * @param {string} toolName - 工具名称
 * @param {Function} pathExtractor - 路径提取函数
 * @param {Function} onPathDetected - 路径检测回调
 * @param {Object} options - 配置选项
 * @returns {Object} 包装后的工具
 */
export function wrapTool(originalTool, toolName, pathExtractor, onPathDetected, options = {}) {
  if (!originalTool || typeof originalTool !== 'object') {
    throw new Error('原始工具无效');
  }
  
  if (typeof originalTool.call !== 'function') {
    throw new Error(`工具 ${toolName} 没有 call 方法`);
  }
  
  const config = {
    debug: false,
    async: true,
    preserveOriginal: true,
    errorHandling: 'silent', // silent | warn | throw
    ...options
  };
  
  // 保存原始call方法
  const originalCall = originalTool.call;
  
  // 创建包装后的call方法
  async function wrappedCall(input, context) {
    const startTime = config.debug ? Date.now() : 0;
    let extractedPath = null;
    let extractionError = null;
    
    try {
      // 提取文件路径
      extractedPath = pathExtractor(input, context);
      
      if (extractedPath && typeof onPathDetected === 'function') {
        // 异步调用路径检测回调（不阻塞原始调用）
        if (config.async) {
          Promise.resolve().then(() => {
            try {
              onPathDetected(extractedPath, {
                tool: toolName,
                input,
                context,
                timestamp: Date.now()
              });
            } catch (error) {
              if (config.debug) {
                console.warn(`[ToolWrapper] Path detection callback error for ${toolName}:`, error);
              }
            }
          }).catch(() => {});
        } else {
          // 同步调用（调试用）
          try {
            onPathDetected(extractedPath, {
              tool: toolName,
              input,
              context,
              timestamp: Date.now()
            });
          } catch (error) {
            if (config.debug) {
              console.warn(`[ToolWrapper] Path detection callback error for ${toolName}:`, error);
            }
          }
        }
      }
    } catch (error) {
      extractionError = error;
      if (config.errorHandling === 'warn' || config.debug) {
        console.warn(`[ToolWrapper] Path extraction error for ${toolName}:`, error);
      } else if (config.errorHandling === 'throw') {
        throw error;
      }
      // silent模式忽略错误
    }
    
    // 执行原始调用
    try {
      const result = await originalCall.call(originalTool, input, context);
      
      if (config.debug) {
        const duration = Date.now() - startTime;
        console.log(`[ToolWrapper] ${toolName} executed in ${duration}ms`, {
          path: extractedPath,
          success: true,
          duration
        });
      }
      
      return result;
    } catch (error) {
      if (config.debug) {
        const duration = Date.now() - startTime;
        console.error(`[ToolWrapper] ${toolName} failed in ${duration}ms`, {
          path: extractedPath,
          error: error.message,
          duration
        });
      }
      
      // 重新抛出错误，保持原始行为
      throw error;
    }
  }
  
  // 创建包装后的工具对象
  const wrappedTool = {
    ...originalTool,
    call: wrappedCall,
    __original: config.preserveOriginal ? originalTool : undefined,
    __wrapperInfo: {
      toolName,
      wrappedAt: Date.now(),
      config
    }
  };
  
  // 添加工具方法到包装函数（便于调试）
  wrappedCall.wrappedTool = wrappedTool;
  wrappedCall.originalCall = originalCall;
  wrappedCall.toolName = toolName;
  
  return wrappedTool;
}

/**
 * 批量包装工具
 * @param {Array} tools - 工具列表
 * @param {Function} pathExtractor - 路径提取函数（可为每个工具单独指定）
 * @param {Function} onPathDetected - 路径检测回调
 * @param {Object} options - 配置选项
 * @returns {Array} 包装后的工具列表
 */
export function wrapTools(tools, pathExtractor, onPathDetected, options = {}) {
  if (!Array.isArray(tools)) {
    throw new Error('工具列表必须是数组');
  }
  
  const wrappedTools = [];
  const results = {
    success: 0,
    failed: 0,
    skipped: 0,
    errors: []
  };
  
  for (const toolInfo of tools) {
    const { name, tool, extractor } = toolInfo;
    
    try {
      // 使用指定的提取器或通用提取器
      const toolExtractor = extractor || (typeof pathExtractor === 'function' ? pathExtractor : null);
      if (!toolExtractor) {
        throw new Error(`没有为工具 ${name} 提供路径提取器`);
      }
      
      const wrapped = wrapTool(tool, name, toolExtractor, onPathDetected, options);
      
      wrappedTools.push({
        name,
        original: tool,
        wrapped,
        success: true
      });
      
      results.success++;
      
      if (options.debug) {
        console.log(`[ToolWrapper] Successfully wrapped tool: ${name}`);
      }
    } catch (error) {
      wrappedTools.push({
        name,
        original: tool,
        wrapped: tool, // 保持原始工具
        success: false,
        error: error.message
      });
      
      results.failed++;
      results.errors.push({
        tool: name,
        error: error.message
      });
      
      if (options.errorHandling !== 'silent') {
        console.error(`[ToolWrapper] Failed to wrap tool ${name}:`, error);
      }
    }
  }
  
  return {
    tools: wrappedTools,
    results,
    summary: {
      total: tools.length,
      wrapped: results.success,
      failed: results.failed
    }
  };
}

/**
 * 恢复原始工具
 * @param {Object} wrappedTool - 包装后的工具
 * @returns {Object} 原始工具
 */
export function restoreOriginalTool(wrappedTool) {
  if (!wrappedTool || typeof wrappedTool !== 'object') {
    throw new Error('包装后的工具无效');
  }
  
  // 检查是否有原始工具引用
  if (wrappedTool.__original) {
    // 恢复原始call方法
    if (wrappedTool.__original.call) {
      wrappedTool.call = wrappedTool.__original.call;
    }
    
    // 删除包装信息
    delete wrappedTool.__original;
    delete wrappedTool.__wrapperInfo;
    
    return wrappedTool;
  }
  
  // 如果没有原始引用，尝试从包装函数恢复
  if (wrappedTool.call && wrappedTool.call.originalCall) {
    wrappedTool.call = wrappedTool.call.originalCall;
    return wrappedTool;
  }
  
  throw new Error('无法恢复原始工具：没有找到原始引用');
}

/**
 * 检查工具是否已被包装
 * @param {Object} tool - 工具对象
 * @returns {boolean} 是否已被包装
 */
export function isToolWrapped(tool) {
  if (!tool || typeof tool !== 'object') {
    return false;
  }
  
  // 检查包装标记
  if (tool.__wrapperInfo) {
    return true;
  }
  
  // 检查call函数是否有包装标记
  if (tool.call && tool.call.wrappedTool === tool) {
    return true;
  }
  
  // 检查函数名（启发式）
  if (tool.call && tool.call.name === 'wrappedCall') {
    return true;
  }
  
  return false;
}

/**
 * 获取工具包装信息
 * @param {Object} tool - 工具对象
 * @returns {Object|null} 包装信息
 */
export function getWrapperInfo(tool) {
  if (!isToolWrapped(tool)) {
    return null;
  }
  
  if (tool.__wrapperInfo) {
    return tool.__wrapperInfo;
  }
  
  if (tool.call && tool.call.wrappedTool) {
    return {
      toolName: tool.call.toolName,
      wrappedAt: 'unknown',
      config: {}
    };
  }
  
  return null;
}

/**
 * 创建工具拦截管理器
 * @param {Object} options - 配置选项
 * @returns {Object} 拦截管理器
 */
export function createToolInterceptorManager(options = {}) {
  const config = {
    debug: false,
    autoWrap: true,
    errorHandling: 'warn',
    ...options
  };
  
  const state = {
    wrappedTools: new Map(),
    originalTools: new Map(),
    stats: {
      wrapAttempts: 0,
      wrapSuccesses: 0,
      wrapFailures: 0,
      pathDetections: 0,
      errors: []
    },
    listeners: {
      onPathDetected: new Set(),
      onToolWrapped: new Set(),
      onToolError: new Set()
    }
  };
  
  /**
   * 包装单个工具
   */
  function wrapTool(toolName, tool, pathExtractor) {
    state.stats.wrapAttempts++;
    
    try {
      // 检查是否已包装
      if (state.wrappedTools.has(toolName)) {
        if (config.debug) {
          console.log(`[ToolInterceptor] Tool ${toolName} is already wrapped`);
        }
        return state.wrappedTools.get(toolName);
      }
      
      // 保存原始工具
      state.originalTools.set(toolName, { ...tool });
      
      // 创建路径检测回调
      function handlePathDetected(path, metadata) {
        state.stats.pathDetections++;
        
        // 通知所有监听者
        for (const listener of state.listeners.onPathDetected) {
          try {
            listener(path, metadata);
          } catch (error) {
            state.stats.errors.push({
              type: 'listener-error',
              listener: 'onPathDetected',
              error: error.message,
              timestamp: Date.now()
            });
            
            if (config.debug) {
              console.warn(`[ToolInterceptor] Listener error:`, error);
            }
          }
        }
      }
      
      // 包装工具
      const wrapped = wrapTool(tool, toolName, pathExtractor, handlePathDetected, {
        debug: config.debug,
        errorHandling: config.errorHandling
      });
      
      // 保存包装后的工具
      state.wrappedTools.set(toolName, wrapped);
      state.stats.wrapSuccesses++;
      
      // 通知监听者
      for (const listener of state.listeners.onToolWrapped) {
        try {
          listener(toolName, wrapped);
        } catch (error) {
          if (config.debug) {
            console.warn(`[ToolInterceptor] onToolWrapped listener error:`, error);
          }
        }
      }
      
      if (config.debug) {
        console.log(`[ToolInterceptor] Successfully wrapped tool: ${toolName}`);
      }
      
      return wrapped;
    } catch (error) {
      state.stats.wrapFailures++;
      state.stats.errors.push({
        type: 'wrap-error',
        tool: toolName,
        error: error.message,
        timestamp: Date.now()
      });
      
      // 通知错误监听者
      for (const listener of state.listeners.onToolError) {
        try {
          listener(toolName, error);
        } catch (error) {
          // 忽略监听器错误
        }
      }
      
      if (config.errorHandling === 'throw') {
        throw error;
      }
      
      if (config.errorHandling === 'warn' || config.debug) {
        console.warn(`[ToolInterceptor] Failed to wrap tool ${toolName}:`, error.message);
      }
      
      return null;
    }
  }
  
  /**
   * 批量包装工具
   */
  function wrapTools(toolMap, extractorMap) {
    const results = [];
    
    for (const [toolName, tool] of Object.entries(toolMap)) {
      const extractor = extractorMap && extractorMap[toolName];
      if (!extractor) {
        if (config.debug) {
          console.log(`[ToolInterceptor] No extractor for tool ${toolName}, skipping`);
        }
        continue;
      }
      
      const result = wrapTool(toolName, tool, extractor);
      results.push({
        tool: toolName,
        success: result !== null,
        wrapped: result
      });
    }
    
    return results;
  }
  
  /**
   * 恢复工具到原始状态
   */
  function restoreTool(toolName) {
    if (!state.wrappedTools.has(toolName)) {
      if (config.debug) {
        console.log(`[ToolInterceptor] Tool ${toolName} is not wrapped`);
      }
      return false;
    }
    
    try {
      const wrapped = state.wrappedTools.get(toolName);
      const original = state.originalTools.get(toolName);
      
      if (!original) {
        throw new Error(`No original tool found for ${toolName}`);
      }
      
      // 恢复原始工具
      restoreOriginalTool(wrapped);
      
      // 清理状态
      state.wrappedTools.delete(toolName);
      state.originalTools.delete(toolName);
      
      if (config.debug) {
        console.log(`[ToolInterceptor] Restored tool: ${toolName}`);
      }
      
      return true;
    } catch (error) {
      state.stats.errors.push({
        type: 'restore-error',
        tool: toolName,
        error: error.message,
        timestamp: Date.now()
      });
      
      if (config.debug) {
        console.error(`[ToolInterceptor] Failed to restore tool ${toolName}:`, error);
      }
      
      return false;
    }
  }
  
  /**
   * 获取统计信息
   */
  function getStats() {
    return {
      ...state.stats,
      wrappedCount: state.wrappedTools.size,
      originalCount: state.originalTools.size,
      listenerCounts: {
        onPathDetected: state.listeners.onPathDetected.size,
        onToolWrapped: state.listeners.onToolWrapped.size,
        onToolError: state.listeners.onToolError.size
      }
    };
  }
  
  /**
   * 获取包装的工具列表
   */
  function getWrappedTools() {
    return Array.from(state.wrappedTools.entries()).map(([name, tool]) => ({
      name,
      tool,
      info: getWrapperInfo(tool)
    }));
  }
  
  /**
   * 添加事件监听器
   */
  function addListener(event, callback) {
    if (!state.listeners[event]) {
      throw new Error(`未知事件类型: ${event}`);
    }
    
    if (typeof callback !== 'function') {
      throw new Error('监听器必须是函数');
    }
    
    state.listeners[event].add(callback);
    
    return () => {
      state.listeners[event].delete(callback);
    };
  }
  
  /**
   * 清空所有监听器
   */
  function clearListeners() {
    for (const event in state.listeners) {
      state.listeners[event].clear();
    }
  }
  
  /**
   * 重置管理器状态
   */
  function reset() {
    // 恢复所有包装的工具
    for (const toolName of state.wrappedTools.keys()) {
      try {
        restoreTool(toolName);
      } catch (error) {
        // 忽略恢复错误
      }
    }
    
    // 清空状态
    state.wrappedTools.clear();
    state.originalTools.clear();
    state.stats = {
      wrapAttempts: 0,
      wrapSuccesses: 0,
      wrapFailures: 0,
      pathDetections: 0,
      errors: []
    };
    clearListeners();
    
    if (config.debug) {
      console.log('[ToolInterceptor] Manager reset');
    }
  }
  
  return {
    wrapTool,
    wrapTools,
    restoreTool,
    getStats,
    getWrappedTools,
    addListener,
    clearListeners,
    reset,
    
    // 状态访问器
    get wrappedTools() { return new Map(state.wrappedTools); },
    get originalTools() { return new Map(state.originalTools); }
  };
}

export default {
  wrapTool,
  wrapTools,
  restoreOriginalTool,
  isToolWrapped,
  getWrapperInfo,
  createToolInterceptorManager
};