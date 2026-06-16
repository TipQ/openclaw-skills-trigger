/**
 * 路径监听器
 * 监听文件路径变化并管理技能激活状态
 */

import { createSkillMatcher } from './skill-matcher.js';
import { normalizeFilePath } from './path-normalizer.js';

/**
 * 创建路径监听器
 * @param {Object} skillsManager - 技能管理器
 * @param {Object} options - 配置选项
 * @returns {Object} 路径监听器
 */
export function createPathMonitor(skillsManager, options = {}) {
  const config = {
    debug: false,
    historySize: 50,
    dedupeWindow: 1000, // 毫秒
    maxPathLength: 1024,
    validation: {
      allowAbsolute: true,
      allowRelative: true,
      allowNetworkPaths: false,
      blockedPatterns: ['..', '../', '~/..']
    },
    ...options
  };
  
  const state = {
    currentPath: null,
    previousPath: null,
    history: [],
    stats: {
      pathChanges: 0,
      validPaths: 0,
      invalidPaths: 0,
      skillActivations: 0,
      deduplicated: 0,
      errors: []
    },
    listeners: {
      onPathChange: new Set(),
      onSkillsUpdated: new Set(),
      onError: new Set()
    },
    dedupeCache: new Map(),
    lastUpdateTime: 0
  };
  
  /**
   * 更新当前路径
   */
  function updatePath(filePath, metadata = {}) {
    const timestamp = Date.now();
    
    // 检查去重
    if (config.dedupeWindow > 0) {
      const cacheKey = `${filePath}:${timestamp}`;
      const lastTime = state.dedupeCache.get(filePath);
      
      if (lastTime && timestamp - lastTime < config.dedupeWindow) {
        state.stats.deduplicated++;
        
        if (config.debug) {
          console.log(`[PathMonitor] Duplicate path detected within dedupe window: ${filePath}`);
        }
        
        return {
          changed: false,
          reason: 'deduplicated',
          path: filePath,
          timestamp
        };
      }
      
      // 更新去重缓存
      state.dedupeCache.set(filePath, timestamp);
      
      // 清理过期缓存
      if (state.dedupeCache.size > 100) {
        const now = Date.now();
        for (const [cachedPath, cachedTime] of state.dedupeCache.entries()) {
          if (now - cachedTime > config.dedupeWindow * 10) {
            state.dedupeCache.delete(cachedPath);
          }
        }
      }
    }
    
    // 验证路径
    const validation = validatePath(filePath);
    if (!validation.valid) {
      state.stats.invalidPaths++;
      
      const error = new Error(`Invalid path: ${validation.reason}`);
      
      // 通知错误监听者
      for (const listener of state.listeners.onError) {
        try {
          listener(error, {
            path: filePath,
            metadata,
            validation
          });
        } catch (listenerError) {
          // 忽略监听器错误
        }
      }
      
      if (config.debug) {
        console.warn(`[PathMonitor] Invalid path rejected: ${filePath}`, validation);
      }
      
      return {
        changed: false,
        reason: 'invalid',
        validation,
        path: filePath,
        timestamp
      };
    }
    
    state.stats.validPaths++;
    
    const normalizedPath = validation.normalized;
    const pathChanged = normalizedPath !== state.currentPath;
    
    // 保存历史
    if (pathChanged) {
      state.previousPath = state.currentPath;
      state.currentPath = normalizedPath;
      state.stats.pathChanges++;
      
      // 添加到历史记录
      const historyEntry = {
        path: normalizedPath,
        previous: state.previousPath,
        timestamp,
        metadata: {
          ...metadata,
          tool: metadata.tool || 'unknown',
          validated: true
        }
      };
      
      state.history.push(historyEntry);
      
      // 限制历史记录大小
      if (state.history.length > config.historySize) {
        state.history = state.history.slice(-config.historySize);
      }
      
      // 更新技能激活状态
      updateSkillsForPath(normalizedPath, metadata);
      
      // 通知路径变化监听者
      for (const listener of state.listeners.onPathChange) {
        try {
          listener({
            current: normalizedPath,
            previous: state.previousPath,
            timestamp,
            metadata,
            historyEntry
          });
        } catch (error) {
          state.stats.errors.push({
            type: 'listener-error',
            listener: 'onPathChange',
            error: error.message,
            timestamp
          });
          
          if (config.debug) {
            console.warn(`[PathMonitor] Path change listener error:`, error);
          }
        }
      }
      
      if (config.debug) {
        console.log(`[PathMonitor] Path changed: ${state.previousPath || '(none)'} -> ${normalizedPath}`);
      }
    } else {
      // 路径未变化，但仍然更新技能（可能技能有变化）
      updateSkillsForPath(normalizedPath, metadata);
      
      if (config.debug) {
        console.log(`[PathMonitor] Same path, updating skills: ${normalizedPath}`);
      }
    }
    
    state.lastUpdateTime = timestamp;
    
    return {
      changed: pathChanged,
      path: normalizedPath,
      previous: state.previousPath,
      timestamp,
      validation
    };
  }
  
  /**
   * 更新路径对应的技能
   */
  function updateSkillsForPath(filePath, metadata) {
    if (!skillsManager || typeof skillsManager.setActiveFilePath !== 'function') {
      if (config.debug) {
        console.warn('[PathMonitor] Skills manager not available or invalid');
      }
      return;
    }
    
    try {
      // 设置活动路径
      skillsManager.setActiveFilePath(filePath);
      
      // 获取激活的技能
      const activeSkills = skillsManager.getActiveSkills();
      state.stats.skillActivations = activeSkills.length;
      
      // 通知技能更新监听者
      for (const listener of state.listeners.onSkillsUpdated) {
        try {
          listener({
            path: filePath,
            activeSkills,
            timestamp: Date.now(),
            metadata,
            stats: skillsManager.getStats ? skillsManager.getStats() : null
          });
        } catch (error) {
          state.stats.errors.push({
            type: 'listener-error',
            listener: 'onSkillsUpdated',
            error: error.message,
            timestamp: Date.now()
          });
        }
      }
      
      if (config.debug && activeSkills.length > 0) {
        console.log(`[PathMonitor] Activated ${activeSkills.length} skills for path: ${filePath}`);
        activeSkills.forEach(skill => {
          console.log(`  - ${skill.skill.name}`);
        });
      }
    } catch (error) {
      state.stats.errors.push({
        type: 'skill-update-error',
        path: filePath,
        error: error.message,
        timestamp: Date.now()
      });
      
      // 通知错误监听者
      for (const listener of state.listeners.onError) {
        try {
          listener(error, {
            path: filePath,
            metadata,
            context: 'skill-update'
          });
        } catch {
          // 忽略监听器错误
        }
      }
      
      if (config.debug) {
        console.error(`[PathMonitor] Failed to update skills for path ${filePath}:`, error);
      }
    }
  }
  
  /**
   * 验证路径
   */
  function validatePath(filePath) {
    if (!filePath || typeof filePath !== 'string') {
      return { valid: false, reason: '路径为空或不是字符串' };
    }
    
    // 检查长度
    if (filePath.length > config.maxPathLength) {
      return { valid: false, reason: `路径过长 (${filePath.length} > ${config.maxPathLength})` };
    }
    
    // 检查路径遍历
    for (const pattern of config.validation.blockedPatterns) {
      if (filePath.includes(pattern)) {
        return { valid: false, reason: `路径包含被阻止的模式: ${pattern}` };
      }
    }
    
    // 检查绝对路径
    const isAbsolute = filePath.startsWith('/') || /^[a-z]:[\\/]/i.test(filePath);
    if (isAbsolute && !config.validation.allowAbsolute) {
      return { valid: false, reason: '不允许绝对路径' };
    }
    
    // 检查相对路径
    const isRelative = !isAbsolute && (filePath.startsWith('./') || filePath.startsWith('../'));
    if (isRelative && !config.validation.allowRelative) {
      return { valid: false, reason: '不允许相对路径' };
    }
    
    // 检查网络路径
    const isNetwork = filePath.startsWith('//') || filePath.startsWith('\\\\');
    if (isNetwork && !config.validation.allowNetworkPaths) {
      return { valid: false, reason: '不允许网络路径' };
    }
    
    // 检查危险字符
    const dangerousChars = [';', '|', '&', '`', '$', '(', ')', '{', '}', '[', ']'];
    for (const char of dangerousChars) {
      if (filePath.includes(char)) {
        return { valid: false, reason: `路径包含危险字符: ${char}` };
      }
    }
    
    // 规范化路径
    const normalized = normalizeFilePath(filePath);
    
    return {
      valid: true,
      normalized,
      properties: {
        isAbsolute,
        isRelative,
        isNetwork,
        length: normalized.length,
        extension: getFileExtension(normalized)
      }
    };
  }
  
  /**
   * 获取文件扩展名
   */
  function getFileExtension(filePath) {
    const match = filePath.match(/\.([a-z0-9]+)$/i);
    return match ? match[1].toLowerCase() : null;
  }
  
  /**
   * 获取当前状态
   */
  function getState() {
    return {
      currentPath: state.currentPath,
      previousPath: state.previousPath,
      historySize: state.history.length,
      lastUpdate: state.lastUpdateTime,
      stats: { ...state.stats },
      config
    };
  }
  
  /**
   * 获取历史记录
   */
  function getHistory(limit = 10) {
    return state.history.slice(-Math.min(limit, state.history.length));
  }
  
  /**
   * 获取当前激活的技能
   */
  function getActiveSkills() {
    if (!skillsManager || typeof skillsManager.getActiveSkills !== 'function') {
      return [];
    }
    
    return skillsManager.getActiveSkills();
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
   * 手动触发路径检查
   */
  function checkCurrentPath() {
    if (!state.currentPath) {
      return null;
    }
    
    return updateSkillsForPath(state.currentPath, {
      source: 'manual-check',
      timestamp: Date.now()
    });
  }
  
  /**
   * 清空状态
   */
  function clear() {
    const oldPath = state.currentPath;
    
    state.currentPath = null;
    state.previousPath = null;
    state.history = [];
    state.dedupeCache.clear();
    state.stats = {
      pathChanges: 0,
      validPaths: 0,
      invalidPaths: 0,
      skillActivations: 0,
      deduplicated: 0,
      errors: []
    };
    
    // 通知路径变化（清除）
    if (oldPath) {
      for (const listener of state.listeners.onPathChange) {
        try {
          listener({
            current: null,
            previous: oldPath,
            timestamp: Date.now(),
            metadata: { source: 'clear' }
          });
        } catch (error) {
          // 忽略监听器错误
        }
      }
    }
    
    if (config.debug) {
      console.log('[PathMonitor] State cleared');
    }
  }
  
  /**
   * 销毁监听器
   */
  function destroy() {
    clear();
    state.listeners.onPathChange.clear();
    state.listeners.onSkillsUpdated.clear();
    state.listeners.onError.clear();
    
    if (config.debug) {
      console.log('[PathMonitor] Destroyed');
    }
  }
  
  // 初始化
  if (config.debug) {
    console.log('[PathMonitor] Initialized with config:', {
      historySize: config.historySize,
      dedupeWindow: config.dedupeWindow,
      validation: config.validation
    });
  }
  
  return {
    updatePath,
    getState,
    getHistory,
    getActiveSkills,
    addListener,
    checkCurrentPath,
    clear,
    destroy,
    
    // 状态访问器
    get currentPath() { return state.currentPath; },
    get previousPath() { return state.previousPath; },
    get stats() { return { ...state.stats }; }
  };
}

/**
 * 创建路径监控管理器
 * @param {Object} options - 配置选项
 * @returns {Object} 路径监控管理器
 */
export function createPathMonitorManager(options = {}) {
  const monitors = new Map();
  const defaultOptions = {
    debug: false,
    autoCreate: true,
    ...options
  };
  
  /**
   * 获取或创建路径监听器
   */
  function getOrCreateMonitor(monitorId, skillsManager, monitorOptions = {}) {
    if (monitors.has(monitorId)) {
      return monitors.get(monitorId);
    }
    
    if (!defaultOptions.autoCreate) {
      throw new Error(`Monitor ${monitorId} not found and autoCreate is disabled`);
    }
    
    const mergedOptions = {
      ...defaultOptions,
      ...monitorOptions
    };
    
    const monitor = createPathMonitor(skillsManager, mergedOptions);
    monitors.set(monitorId, monitor);
    
    if (defaultOptions.debug) {
      console.log(`[PathMonitorManager] Created monitor: ${monitorId}`);
    }
    
    return monitor;
  }
  
  /**
   * 获取监控器
   */
  function getMonitor(monitorId) {
    return monitors.get(monitorId);
  }
  
  /**
   * 删除监控器
   */
  function removeMonitor(monitorId) {
    const monitor = monitors.get(monitorId);
    if (monitor) {
      monitor.destroy();
      monitors.delete(monitorId);
      
      if (defaultOptions.debug) {
        console.log(`[PathMonitorManager] Removed monitor: ${monitorId}`);
      }
    }
    
    return monitor !== undefined;
  }
  
  /**
   * 获取所有监控器
   */
  function getAllMonitors() {
    return Array.from(monitors.entries()).map(([id, monitor]) => ({
      id,
      state: monitor.getState(),
      active: monitor.currentPath !== null
    }));
  }
  
  /**
   * 获取统计信息
   */
  function getStats() {
    const allStats = Array.from(monitors.values()).map(m => m.stats);
    
    const totals = {
      monitors: monitors.size,
      pathChanges: 0,
      validPaths: 0,
      invalidPaths: 0,
      skillActivations: 0,
      errors: 0
    };
    
    for (const stats of allStats) {
      totals.pathChanges += stats.pathChanges || 0;
      totals.validPaths += stats.validPaths || 0;
      totals.invalidPaths += stats.invalidPaths || 0;
      totals.skillActivations += stats.skillActivations || 0;
      totals.errors += (stats.errors && stats.errors.length) || 0;
    }
    
    return totals;
  }
  
  /**
   * 清空所有监控器
   */
  function clearAll() {
    for (const monitor of monitors.values()) {
      monitor.clear();
    }
    
    if (defaultOptions.debug) {
      console.log('[PathMonitorManager] All monitors cleared');
    }
  }
  
  /**
   * 销毁所有监控器
   */
  function destroyAll() {
    for (const monitor of monitors.values()) {
      monitor.destroy();
    }
    
    monitors.clear();
    
    if (defaultOptions.debug) {
      console.log('[PathMonitorManager] All monitors destroyed');
    }
  }
  
  return {
    getOrCreateMonitor,
    getMonitor,
    removeMonitor,
    getAllMonitors,
    getStats,
    clearAll,
    destroyAll,
    
    // 访问器
    get monitorCount() { return monitors.size; }
  };
}

export default {
  createPathMonitor,
  createPathMonitorManager
};