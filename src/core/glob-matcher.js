/**
 * 简化glob匹配器
 * 支持基本通配符：*, **, ?, [abc], [^abc], [a-z]
 * 不支持：{}, ! (排除模式在高层处理)
 */

import { normalizeFilePath, normalizePattern } from './path-normalizer.js';

/**
 * 将glob pattern转换为正则表达式
 * @param {string} pattern - glob pattern
 * @returns {RegExp} 正则表达式
 */
function patternToRegex(pattern) {
  if (!pattern || pattern === '**') {
    // 匹配所有
    return /^/;
  }
  
  // 转义正则特殊字符，除了我们处理的通配符
  let regexStr = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '[^/]*')       // * 匹配除/外的任意字符
    .replace(/\*\*/g, '.*')         // ** 匹配任意字符包括/
    .replace(/\?/g, '[^/]')         // ? 匹配单个除/外的字符
    .replace(/\[!(.*?)\]/g, '[^$1]') // [!abc] -> [^abc]
    .replace(/\[(.*?)\]/g, '[$1]');  // [abc] -> [abc]
  
  // 确保匹配整个字符串
  regexStr = '^' + regexStr + '$';
  
  return new RegExp(regexStr, 'i'); // 不区分大小写
}

/**
 * 编译glob pattern
 * @param {string} pattern - glob pattern
 * @returns {object} 编译后的pattern对象
 */
export function compilePattern(pattern) {
  const normalized = normalizePattern(pattern);
  const regex = patternToRegex(normalized);
  const isExclude = pattern.startsWith('!');
  const basePattern = isExclude ? pattern.slice(1) : pattern;
  
  return {
    original: pattern,
    normalized,
    regex,
    isExclude,
    basePattern,
    // 预计算一些属性以优化匹配
    matchesAll: normalized === '**' || normalized === '*',
    isDirectoryPattern: normalized.endsWith('/') || normalized.includes('**/'),
    isFileNamePattern: !normalized.includes('/') || normalized.startsWith('*/')
  };
}

/**
 * 检查文件路径是否匹配pattern
 * @param {string} filePath - 文件路径
 * @param {object} compiledPattern - 编译后的pattern
 * @returns {boolean} 是否匹配
 */
function matchesPattern(filePath, compiledPattern) {
  const normalizedPath = normalizeFilePath(filePath);
  
  if (compiledPattern.matchesAll) {
    return true;
  }
  
  // 对于文件名pattern，只匹配文件名部分
  if (compiledPattern.isFileNamePattern && !compiledPattern.isDirectoryPattern) {
    const lastSlash = normalizedPath.lastIndexOf('/');
    const fileName = lastSlash === -1 ? normalizedPath : normalizedPath.slice(lastSlash + 1);
    return compiledPattern.regex.test(fileName);
  }
  
  // 完整路径匹配
  return compiledPattern.regex.test(normalizedPath);
}

/**
 * 检查pattern是否有效
 * @param {string} pattern - glob pattern
 * @returns {boolean} 是否有效
 */
function isValidPattern(pattern) {
  if (typeof pattern !== 'string' || !pattern.trim()) {
    return false;
  }
  
  const trimmed = pattern.trim();
  
  // 检查危险pattern
  const dangerousPatterns = [
    '/**/*',
    '**/*',
    '*',
    '/*',
    '/',
    'C:\\*',
    'C:/*',
    '//*'
  ];
  
  if (dangerousPatterns.includes(trimmed)) {
    return false;
  }
  
  // 防止路径遍历攻击
  if (trimmed.includes('..') && !trimmed.startsWith('!')) {
    // 允许有限的相对路径，但禁止危险的..
    if (trimmed.match(/\.\.(\/|$)/)) {
      return false;
    }
  }
  
  // 检查基本语法
  try {
    compilePattern(trimmed);
    return true;
  } catch {
    return false;
  }
}

/**
 * 检查pattern是否匹配特定路径
 * @param {string} filePath - 文件路径
 * @param {string} pattern - glob pattern
 * @returns {boolean} 是否匹配
 */
export function match(filePath, pattern) {
  if (!isValidPattern(pattern)) {
    return false;
  }
  
  const compiled = compilePattern(pattern);
  
  if (compiled.isExclude) {
    // 排除模式：不匹配
    return false;
  }
  
  return matchesPattern(filePath, compiled);
}

/**
 * 查找匹配的patterns
 * @param {string} filePath - 文件路径
 * @param {string[]} patterns - pattern数组
 * @returns {string[]} 匹配的patterns
 */
export function findMatchingPatterns(filePath, patterns) {
  const normalizedPath = normalizeFilePath(filePath);
  const matches = [];
  
  for (const pattern of patterns) {
    if (match(normalizedPath, pattern)) {
      matches.push(pattern);
    }
  }
  
  return matches;
}

/**
 * 检查是否有任何pattern匹配
 * @param {string} filePath - 文件路径
 * @param {string[]} patterns - pattern数组
 * @returns {boolean} 是否有匹配
 */
export function anyMatch(filePath, patterns) {
  const normalizedPath = normalizeFilePath(filePath);
  
  for (const pattern of patterns) {
    if (match(normalizedPath, pattern)) {
      return true;
    }
  }
  
  return false;
}

/**
 * 创建pattern匹配器
 * @param {string[]} patterns - pattern数组
 * @returns {object} 匹配器对象
 */
export function createMatcher(patterns) {
  const validPatterns = patterns.filter(isValidPattern);
  const compiledPatterns = validPatterns.map(compilePattern);
  
  return {
    /**
     * 检查是否匹配
     * @param {string} filePath - 文件路径
     * @returns {boolean} 是否匹配
     */
    matches(filePath) {
      const normalizedPath = normalizeFilePath(filePath);
      
      for (const compiled of compiledPatterns) {
        if (compiled.isExclude) {
          // 排除模式：如果匹配则返回false
          if (matchesPattern(normalizedPath, compiled)) {
            return false;
          }
        } else if (matchesPattern(normalizedPath, compiled)) {
          return true;
        }
      }
      
      return false;
    },
    
    /**
     * 获取匹配的patterns
     * @param {string} filePath - 文件路径
     * @returns {string[]} 匹配的patterns
     */
    getMatchingPatterns(filePath) {
      const normalizedPath = normalizeFilePath(filePath);
      const matches = [];
      
      for (const compiled of compiledPatterns) {
        if (!compiled.isExclude && matchesPattern(normalizedPath, compiled)) {
          matches.push(compiled.original);
        }
      }
      
      return matches;
    },
    
    /**
     * 获取排除的patterns
     * @param {string} filePath - 文件路径
     * @returns {string[]} 排除的patterns
     */
    getExcludingPatterns(filePath) {
      const normalizedPath = normalizeFilePath(filePath);
      const excludes = [];
      
      for (const compiled of compiledPatterns) {
        if (compiled.isExclude && matchesPattern(normalizedPath, compiled)) {
          excludes.push(compiled.original);
        }
      }
      
      return excludes;
    }
  };
}

// 函数已经单独导出，无需重复导出