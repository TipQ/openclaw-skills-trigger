/**
 * Pattern缓存系统
 * 优化重复pattern的编译和匹配性能
 */

import { compilePattern } from './glob-matcher.js';

/**
 * LRU缓存实现
 */
class LRUCache {
  constructor(maxSize = 100) {
    this.maxSize = maxSize;
    this.cache = new Map();
  }

  get(key) {
    if (!this.cache.has(key)) {
      return null;
    }
    
    // 移动到最近使用
    const value = this.cache.get(key);
    this.cache.delete(key);
    this.cache.set(key, value);
    
    return value;
  }

  set(key, value) {
    if (this.cache.has(key)) {
      // 更新现有值
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      // 移除最旧的条目（第一个）
      const firstKey = this.cache.keys().next().value;
      this.cache.delete(firstKey);
    }
    
    this.cache.set(key, value);
  }

  has(key) {
    return this.cache.has(key);
  }

  delete(key) {
    this.cache.delete(key);
  }

  clear() {
    this.cache.clear();
  }

  size() {
    return this.cache.size;
  }

  keys() {
    return Array.from(this.cache.keys());
  }
}

/**
 * Pattern缓存管理器
 */
class PatternCache {
  constructor(options = {}) {
    this.maxPatterns = options.maxPatterns || 100;
    this.maxResults = options.maxResults || 1000;
    this.ttl = options.ttl || 300000; // 5分钟
    
    this.patternCache = new LRUCache(this.maxPatterns);
    this.resultCache = new LRUCache(this.maxResults);
    this.stats = {
      patternHits: 0,
      patternMisses: 0,
      resultHits: 0,
      resultMisses: 0,
      compilations: 0,
      matches: 0
    };
  }

  /**
   * 获取编译后的pattern
   * @param {string} pattern - glob pattern
   * @returns {object} 编译后的pattern
   */
  getCompiledPattern(pattern) {
    const cached = this.patternCache.get(pattern);
    
    if (cached) {
      this.stats.patternHits++;
      return cached;
    }
    
    this.stats.patternMisses++;
    this.stats.compilations++;
    
    const compiled = compilePattern(pattern);
    this.patternCache.set(pattern, compiled);
    
    return compiled;
  }

  /**
   * 缓存匹配结果
   * @param {string} key - 缓存键 (filePath + pattern)
   * @param {boolean} result - 匹配结果
   */
  setResult(key, result) {
    this.resultCache.set(key, {
      result,
      timestamp: Date.now()
    });
  }

  /**
   * 获取缓存的匹配结果
   * @param {string} key - 缓存键 (filePath + pattern)
   * @returns {boolean|null} 缓存结果或null
   */
  getResult(key) {
    const cached = this.resultCache.get(key);
    
    if (!cached) {
      this.stats.resultMisses++;
      return null;
    }
    
    // 检查TTL
    if (Date.now() - cached.timestamp > this.ttl) {
      this.resultCache.delete(key);
      this.stats.resultMisses++;
      return null;
    }
    
    this.stats.resultHits++;
    return cached.result;
  }

  /**
   * 检查文件路径是否匹配pattern（带缓存）
   * @param {string} filePath - 文件路径
   * @param {string} pattern - glob pattern
   * @returns {boolean} 是否匹配
   */
  matchWithCache(filePath, pattern) {
    this.stats.matches++;
    
    // 生成缓存键
    const cacheKey = `${filePath}:${pattern}`;
    
    // 检查结果缓存
    const cachedResult = this.getResult(cacheKey);
    if (cachedResult !== null) {
      return cachedResult;
    }
    
    // 获取编译后的pattern（带缓存）
    const compiled = this.getCompiledPattern(pattern);
    
    // 执行匹配
    const result = this._matchWithCompiled(filePath, compiled);
    
    // 缓存结果
    this.setResult(cacheKey, result);
    
    return result;
  }

  /**
   * 使用编译后的pattern进行匹配
   * @param {string} filePath - 文件路径
   * @param {object} compiledPattern - 编译后的pattern
   * @returns {boolean} 是否匹配
   */
  _matchWithCompiled(filePath, compiledPattern) {
    // 简化匹配逻辑，实际使用glob-matcher中的matchesPattern
    const normalizedPath = filePath.replace(/\\/g, '/');
    
    if (compiledPattern.matchesAll) {
      return !compiledPattern.isExclude;
    }
    
    const matches = compiledPattern.regex.test(normalizedPath);
    return compiledPattern.isExclude ? !matches : matches;
  }

  /**
   * 批量匹配（优化性能）
   * @param {string} filePath - 文件路径
   * @param {string[]} patterns - pattern数组
   * @returns {boolean} 是否有匹配
   */
  anyMatch(filePath, patterns) {
    const normalizedPath = filePath.replace(/\\/g, '/');
    
    for (const pattern of patterns) {
      if (this.matchWithCache(normalizedPath, pattern)) {
        return true;
      }
    }
    
    return false;
  }

  /**
   * 获取所有匹配的patterns
   * @param {string} filePath - 文件路径
   * @param {string[]} patterns - pattern数组
   * @returns {string[]} 匹配的patterns
   */
  findMatchingPatterns(filePath, patterns) {
    const normalizedPath = filePath.replace(/\\/g, '/');
    const matches = [];
    
    for (const pattern of patterns) {
      if (this.matchWithCache(normalizedPath, pattern)) {
        matches.push(pattern);
      }
    }
    
    return matches;
  }

  /**
   * 清空缓存
   */
  clear() {
    this.patternCache.clear();
    this.resultCache.clear();
    this.stats = {
      patternHits: 0,
      patternMisses: 0,
      resultHits: 0,
      resultMisses: 0,
      compilations: 0,
      matches: 0
    };
  }

  /**
   * 获取统计信息
   * @returns {object} 统计信息
   */
  getStats() {
    const totalPatternRequests = this.stats.patternHits + this.stats.patternMisses;
    const totalResultRequests = this.stats.resultHits + this.stats.resultMisses;
    
    return {
      ...this.stats,
      patternCacheSize: this.patternCache.size(),
      resultCacheSize: this.resultCache.size(),
      patternHitRate: totalPatternRequests > 0 ? (this.stats.patternHits / totalPatternRequests * 100).toFixed(2) + '%' : '0%',
      resultHitRate: totalResultRequests > 0 ? (this.stats.resultHits / totalResultRequests * 100).toFixed(2) + '%' : '0%',
      cacheEfficiency: this.stats.matches > 0 ? ((this.stats.patternHits + this.stats.resultHits) / (this.stats.matches * 2) * 100).toFixed(2) + '%' : '0%'
    };
  }

  /**
   * 导出缓存数据（用于调试）
   * @returns {object} 缓存数据
   */
  exportData() {
    return {
      patterns: this.patternCache.keys(),
      results: Array.from(this.resultCache.cache.entries()).slice(0, 10), // 前10个结果
      stats: this.getStats()
    };
  }
}

// 单例实例
let globalCache = null;

/**
 * 获取全局缓存实例
 * @param {object} options - 配置选项
 * @returns {PatternCache} 缓存实例
 */
export function getGlobalCache(options = {}) {
  if (!globalCache) {
    globalCache = new PatternCache(options);
  }
  return globalCache;
}

/**
 * 创建新的缓存实例
 * @param {object} options - 配置选项
 * @returns {PatternCache} 缓存实例
 */
export function createCache(options = {}) {
  return new PatternCache(options);
}

// 所有类和函数都已通过命名导出，无需默认导出