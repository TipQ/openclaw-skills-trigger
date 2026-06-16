/**
 * 技能匹配器
 * 处理技能对象的路径匹配逻辑
 */

import { getGlobalCache } from './pattern-cache.js';
import { normalizeFilePath } from './path-normalizer.js';

/**
 * 技能对象结构
 * @typedef {Object} SkillEntry
 * @property {Object} skill - 技能信息
 * @property {string} skill.name - 技能名称
 * @property {string} skill.description - 技能描述
 * @property {string} skill.filePath - 技能文件路径
 * @property {string} skill.baseDir - 技能基础目录
 * @property {Object} frontmatter - frontmatter数据
 * @property {string[]} frontmatter.paths - 路径匹配规则
 */

/**
 * 创建技能匹配器
 * @param {Object} options - 配置选项
 * @returns {Object} 技能匹配器实例
 */
export function createSkillMatcher(options = {}) {
  const cache = getGlobalCache(options.cacheOptions);
  const debug = options.debug || false;
  
  return {
    /**
     * 检查技能是否应该激活
     * @param {SkillEntry} skillEntry - 技能条目
     * @param {string} filePath - 当前操作的文件路径
     * @returns {boolean} 是否激活
     */
    shouldActivate(skillEntry, filePath) {
      if (!skillEntry || !filePath) {
        return false;
      }
      
      const paths = skillEntry.frontmatter?.paths;
      if (!paths || !Array.isArray(paths) || paths.length === 0) {
        // 没有paths字段：无条件技能
        return true;
      }
      
      const normalizedPath = normalizeFilePath(filePath);
      const result = cache.anyMatch(normalizedPath, paths);
      
      if (debug) {
        console.log(`Skill matching: ${skillEntry.skill.name} vs ${normalizedPath}`);
        console.log(`  Paths: ${paths.join(', ')}`);
        console.log(`  Result: ${result}`);
      }
      
      return result;
    },
    
    /**
     * 查找匹配当前文件路径的技能
     * @param {SkillEntry[]} skillEntries - 技能条目数组
     * @param {string} filePath - 当前操作的文件路径
     * @returns {SkillEntry[]} 匹配的技能
     */
    findMatchingSkills(skillEntries, filePath) {
      if (!skillEntries || !filePath || skillEntries.length === 0) {
        return [];
      }
      
      const normalizedPath = normalizeFilePath(filePath);
      const matches = [];
      
      for (const skillEntry of skillEntries) {
        const paths = skillEntry.frontmatter?.paths;
        
        if (!paths || !Array.isArray(paths) || paths.length === 0) {
          // 无条件技能：总是包含
          matches.push({
            skillEntry,
            reason: 'unconditional',
            matchedPatterns: []
          });
          continue;
        }
        
        const matchedPatterns = cache.findMatchingPatterns(normalizedPath, paths);
        if (matchedPatterns.length > 0) {
          matches.push({
            skillEntry,
            reason: 'path-match',
            matchedPatterns
          });
        }
      }
      
      if (debug) {
        console.log(`Found ${matches.length} matching skills for ${normalizedPath}:`);
        matches.forEach(match => {
          console.log(`  - ${match.skillEntry.skill.name}: ${match.reason}`);
          if (match.matchedPatterns.length > 0) {
            console.log(`    Patterns: ${match.matchedPatterns.join(', ')}`);
          }
        });
      }
      
      return matches.map(match => match.skillEntry);
    },
    
    /**
     * 按优先级排序技能
     * @param {SkillEntry[]} skills - 技能数组
     * @returns {SkillEntry[]} 排序后的技能
     */
    sortSkillsByPriority(skills) {
      return [...skills].sort((a, b) => {
        // 优先级规则：
        // 1. 有条件技能 > 无条件技能
        // 2. 更多匹配pattern > 较少匹配pattern
        // 3. 按名称字母顺序
        
        const aHasPaths = a.frontmatter?.paths && a.frontmatter.paths.length > 0;
        const bHasPaths = b.frontmatter?.paths && b.frontmatter.paths.length > 0;
        
        if (aHasPaths && !bHasPaths) return -1;
        if (!aHasPaths && bHasPaths) return 1;
        
        // 都有paths时，按匹配pattern数量排序（这里需要上下文信息，暂不实现）
        // 暂时按名称排序
        return a.skill.name.localeCompare(b.skill.name);
      });
    },
    
    /**
     * 过滤技能，只保留应该激活的
     * @param {SkillEntry[]} skillEntries - 技能条目数组
     * @param {string} activeFilePath - 当前活动文件路径
     * @returns {SkillEntry[]} 过滤后的技能
     */
    filterActiveSkills(skillEntries, activeFilePath) {
      if (!activeFilePath) {
        // 没有活动文件：返回所有无条件技能
        return skillEntries.filter(entry => {
          const paths = entry.frontmatter?.paths;
          return !paths || !Array.isArray(paths) || paths.length === 0;
        });
      }
      
      return this.findMatchingSkills(skillEntries, activeFilePath);
    },
    
    /**
     * 分组技能
     * @param {SkillEntry[]} skillEntries - 技能条目数组
     * @returns {Object} 分组后的技能
     */
    groupSkills(skillEntries) {
      const groups = {
        unconditional: [],  // 无条件技能
        conditional: [],    // 有条件技能
        byPattern: new Map() // 按pattern分组
      };
      
      for (const entry of skillEntries) {
        const paths = entry.frontmatter?.paths;
        
        if (!paths || !Array.isArray(paths) || paths.length === 0) {
          groups.unconditional.push(entry);
        } else {
          groups.conditional.push(entry);
          
          // 按pattern分组
          for (const pattern of paths) {
            if (!groups.byPattern.has(pattern)) {
              groups.byPattern.set(pattern, []);
            }
            groups.byPattern.get(pattern).push(entry);
          }
        }
      }
      
      return groups;
    },
    
    /**
     * 验证技能paths字段
     * @param {SkillEntry} skillEntry - 技能条目
     * @returns {Object} 验证结果
     */
    validateSkillPaths(skillEntry) {
      const paths = skillEntry.frontmatter?.paths;
      const result = {
        valid: true,
        errors: [],
        warnings: [],
        patterns: []
      };
      
      if (!paths) {
        result.warnings.push('No paths field - skill will always be active');
        return result;
      }
      
      if (!Array.isArray(paths)) {
        result.valid = false;
        result.errors.push('Paths field must be an array');
        return result;
      }
      
      for (let i = 0; i < paths.length; i++) {
        const pattern = paths[i];
        
        if (typeof pattern !== 'string') {
          result.valid = false;
          result.errors.push(`Pattern at index ${i} must be a string, got ${typeof pattern}`);
          continue;
        }
        
        const trimmed = pattern.trim();
        if (!trimmed) {
          result.warnings.push(`Empty pattern at index ${i} will be ignored`);
          continue;
        }
        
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
          result.warnings.push(`Pattern "${trimmed}" is too broad and may match too many files`);
        }
        
        // 检查路径遍历
        if (trimmed.includes('..') && !trimmed.startsWith('!')) {
          if (trimmed.match(/\.\.(\/|$)/)) {
            result.warnings.push(`Pattern "${trimmed}" contains path traversal which may be unsafe`);
          }
        }
        
        result.patterns.push(trimmed);
      }
      
      if (paths.length > 10) {
        result.warnings.push(`Skill has ${paths.length} patterns, consider reducing for performance`);
      }
      
      return result;
    },
    
    /**
     * 获取缓存统计信息
     * @returns {Object} 统计信息
     */
    getCacheStats() {
      return cache.getStats();
    },
    
    /**
     * 清空缓存
     */
    clearCache() {
      cache.clear();
    },
    
    /**
     * 启用/禁用调试模式
     * @param {boolean} enabled - 是否启用调试
     */
    setDebug(enabled) {
      this.debug = enabled;
    }
  };
}

/**
 * 从技能条目中提取paths字段
 * @param {SkillEntry} skillEntry - 技能条目
 * @returns {string[]} paths数组
 */
export function extractPaths(skillEntry) {
  const paths = skillEntry.frontmatter?.paths;
  
  if (!paths) {
    return [];
  }
  
  if (Array.isArray(paths)) {
    return paths
      .map(p => (typeof p === 'string' ? p.trim() : ''))
      .filter(p => p.length > 0);
  }
  
  if (typeof paths === 'string') {
    // 支持逗号分隔的字符串格式
    return paths
      .split(',')
      .map(p => p.trim())
      .filter(p => p.length > 0);
  }
  
  return [];
}

/**
 * 检查技能是否为条件技能
 * @param {SkillEntry} skillEntry - 技能条目
 * @returns {boolean} 是否为条件技能
 */
export function isConditionalSkill(skillEntry) {
  const paths = extractPaths(skillEntry);
  return paths.length > 0;
}

/**
 * 获取技能匹配描述
 * @param {SkillEntry} skillEntry - 技能条目
 * @returns {string} 描述文本
 */
export function getSkillMatchDescription(skillEntry) {
  const paths = extractPaths(skillEntry);
  
  if (paths.length === 0) {
    return 'Always active (unconditional)';
  }
  
  if (paths.length === 1) {
    return `Active when working with: ${paths[0]}`;
  }
  
  if (paths.length <= 3) {
    return `Active when working with: ${paths.join(', ')}`;
  }
  
  return `Active when working with ${paths.length} file patterns`;
}

// 已通过命名导出，无需默认导出