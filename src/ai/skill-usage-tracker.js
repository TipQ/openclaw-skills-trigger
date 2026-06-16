#!/usr/bin/env node

/**
 * 技能使用跟踪器
 * 
 * 负责记录技能使用事件、推荐展示、用户反馈等数据
 * 支持匿名化处理和隐私保护
 * 版本: 1.0
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class SkillUsageTracker {
  constructor(options = {}) {
    // 配置选项
    this.options = {
      logDirectory: options.logDirectory || path.join(__dirname, 'data', 'skill-usage'),
      anonymizeData: options.anonymizeData !== false, // 默认启用匿名化
      maxLogSizeMB: options.maxLogSizeMB || 100, // 最大日志大小
      retentionDays: options.retentionDays || 30, // 保留天数
      enableCompression: options.enableCompression || false,
      ...options
    };
    
    // 内部状态
    this.isInitialized = false;
    this.currentLogFile = null;
    this.anonymizationSalt = this.generateAnonymizationSalt();
    
    // 确保日志目录存在
    this.ensureLogDirectory();
    
    // 初始化完成
    this.isInitialized = true;
    console.log(`技能使用跟踪器已初始化，日志目录: ${this.options.logDirectory}`);
  }
  
  /**
   * 生成匿名化盐值
   */
  generateAnonymizationSalt() {
    // 尝试从环境变量或配置文件获取盐值
    const envSalt = process.env.SKILL_TRACKER_SALT;
    if (envSalt) {
      return envSalt;
    }
    
    // 尝试从文件读取盐值
    const saltFile = path.join(__dirname, '.skill-tracker-salt');
    try {
      if (fs.existsSync(saltFile)) {
        return fs.readFileSync(saltFile, 'utf8').trim();
      }
    } catch (error) {
      // 文件读取失败，继续生成新盐值
    }
    
    // 生成新盐值
    const newSalt = crypto.randomBytes(32).toString('hex');
    try {
      fs.writeFileSync(saltFile, newSalt, { mode: 0o600 }); // 只允许所有者读写
      console.log(`已生成新的匿名化盐值并保存到: ${saltFile}`);
    } catch (error) {
      console.warn(`无法保存匿名化盐值文件: ${error.message}`);
    }
    
    return newSalt;
  }
  
  /**
   * 确保日志目录存在
   */
  ensureLogDirectory() {
    const logDir = this.options.logDirectory;
    
    if (!fs.existsSync(logDir)) {
      try {
        fs.mkdirSync(logDir, { recursive: true });
        console.log(`创建日志目录: ${logDir}`);
      } catch (error) {
        console.error(`无法创建日志目录 ${logDir}: ${error.message}`);
        throw error;
      }
    }
    
    // 创建子目录结构
    const subDirs = ['raw', 'processed', 'analytics', 'backup'];
    subDirs.forEach(subDir => {
      const fullPath = path.join(logDir, subDir);
      if (!fs.existsSync(fullPath)) {
        fs.mkdirSync(fullPath, { recursive: true });
      }
    });
  }
  
  /**
   * 匿名化处理
   */
  anonymizeData(data) {
    if (!this.options.anonymizeData) {
      return data;
    }
    
    const anonymized = { ...data };
    
    // 匿名化用户ID
    if (anonymized.user_id && anonymized.user_id !== 'anonymous') {
      anonymized.user_id = this.hashString(anonymized.user_id);
    }
    
    // 匿名化文件路径（只保留扩展名和基本目录结构）
    if (anonymized.context && anonymized.context.current_file) {
      const filePath = anonymized.context.current_file;
      const fileName = path.basename(filePath);
      const fileExt = path.extname(filePath);
      const dirHash = this.hashString(path.dirname(filePath));
      
      anonymized.context.current_file = `[${dirHash.substring(0, 8)}]/${fileName}`;
      
      // 确保扩展名存在
      if (!anonymized.context.file_extension && fileExt) {
        anonymized.context.file_extension = fileExt;
      }
    }
    
    // 匿名化工作目录
    if (anonymized.context && anonymized.context.working_directory) {
      anonymized.context.working_directory_hash = this.hashString(anonymized.context.working_directory);
      delete anonymized.context.working_directory;
    }
    
    // 移除可能包含个人信息的字段
    const sensitiveFields = ['username', 'email', 'ip_address', 'hostname'];
    sensitiveFields.forEach(field => {
      if (anonymized[field]) delete anonymized[field];
      if (anonymized.context && anonymized.context[field]) delete anonymized.context[field];
    });
    
    return anonymized;
  }
  
  /**
   * 字符串哈希函数
   */
  hashString(str) {
    return crypto
      .createHash('sha256')
      .update(this.anonymizationSalt + str)
      .digest('hex')
      .substring(0, 16); // 取前16位，平衡唯一性和隐私
  }
  
  /**
   * 获取当前日志文件路径
   */
  getCurrentLogFile() {
    if (this.currentLogFile) {
      // 检查文件大小
      try {
        const stats = fs.statSync(this.currentLogFile);
        const sizeMB = stats.size / (1024 * 1024);
        
        if (sizeMB < this.options.maxLogSizeMB) {
          return this.currentLogFile;
        }
      } catch (error) {
        // 文件可能不存在，继续创建新文件
      }
    }
    
    // 创建新的日志文件
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0]; // YYYY-MM-DD
    const hourStr = now.getHours().toString().padStart(2, '0');
    
    const logFile = path.join(
      this.options.logDirectory,
      'raw',
      `skill-usage-${dateStr}-${hourStr}.ndjson`
    );
    
    this.currentLogFile = logFile;
    return logFile;
  }
  
  /**
   * 记录事件
   */
  track(eventType, data) {
    if (!this.isInitialized) {
      console.error('技能使用跟踪器未初始化');
      return false;
    }
    
    // 构建事件对象
    const event = {
      event_id: `evt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      event_type: eventType,
      timestamp: new Date().toISOString(),
      ...data
    };
    
    // 设置默认用户ID（匿名）
    if (!event.user_id) {
      event.user_id = 'anonymous_default';
    }
    
    // 匿名化处理
    const anonymizedEvent = this.anonymizeData(event);
    
    // 获取日志文件
    const logFile = this.getCurrentLogFile();
    
    // 写入日志
    try {
      const logLine = JSON.stringify(anonymizedEvent) + '\n';
      fs.appendFileSync(logFile, logLine, 'utf8');
      
      // 输出调试信息（生产环境可关闭）
      if (process.env.DEBUG_SKILL_TRACKER) {
        console.log(`记录事件: ${eventType} -> ${logFile}`);
      }
      
      return true;
    } catch (error) {
      console.error(`记录事件失败: ${error.message}`);
      return false;
    }
  }
  
  /**
   * 记录技能触发事件
   */
  trackSkillTriggered(skillId, context = {}) {
    return this.track('skill_triggered', {
      skill_id: skillId,
      context: context,
      trigger_type: 'auto|manual' // 可扩展为auto或manual
    });
  }
  
  /**
   * 记录推荐展示事件
   */
  trackRecommendationShown(recommendationId, recommendations, context = {}) {
    return this.track('recommendation_shown', {
      recommendation_id: recommendationId,
      recommendations: recommendations.map(rec => ({
        skill_id: rec.skill_id,
        rank: rec.rank,
        score: rec.score
      })),
      context: context
    });
  }
  
  /**
   * 记录推荐接受事件
   */
  trackRecommendationAccepted(recommendationId, skillId, context = {}, feedback = {}) {
    return this.track('recommendation_accepted', {
      recommendation_id: recommendationId,
      skill_id: skillId,
      context: context,
      feedback: feedback
    });
  }
  
  /**
   * 记录推荐忽略事件
   */
  trackRecommendationIgnored(recommendationId, skillId, context = {}, reason = '') {
    return this.track('recommendation_ignored', {
      recommendation_id: recommendationId,
      skill_id: skillId,
      context: context,
      ignore_reason: reason
    });
  }
  
  /**
   * 记录用户反馈
   */
  trackUserFeedback(recommendationId, rating, comments = '', context = {}) {
    return this.track('user_feedback', {
      recommendation_id: recommendationId,
      feedback: {
        rating: rating, // 1-5
        comments: comments,
        timestamp: new Date().toISOString()
      },
      context: context
    });
  }
  
  /**
   * 批量记录事件（性能优化）
   */
  trackBatch(events) {
    if (!Array.isArray(events) || events.length === 0) {
      return false;
    }
    
    const logFile = this.getCurrentLogFile();
    const logLines = [];
    
    events.forEach(eventData => {
      const { eventType, data } = eventData;
      
      const event = {
        event_id: `evt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        event_type: eventType,
        timestamp: new Date().toISOString(),
        ...data
      };
      
      // 设置默认用户ID
      if (!event.user_id) {
        event.user_id = 'anonymous_default';
      }
      
      // 匿名化处理
      const anonymizedEvent = this.anonymizeData(event);
      logLines.push(JSON.stringify(anonymizedEvent));
    });
    
    try {
      fs.appendFileSync(logFile, logLines.join('\n') + '\n', 'utf8');
      return true;
    } catch (error) {
      console.error(`批量记录事件失败: ${error.message}`);
      return false;
    }
  }
  
  /**
   * 获取事件统计
   */
  getEventStats(timeRange = 'today') {
    const statsDir = path.join(this.options.logDirectory, 'analytics');
    const statsFile = path.join(statsDir, `stats-${timeRange}.json`);
    
    try {
      if (fs.existsSync(statsFile)) {
        const data = fs.readFileSync(statsFile, 'utf8');
        return JSON.parse(data);
      }
    } catch (error) {
      console.error(`读取统计文件失败: ${error.message}`);
    }
    
    // 返回默认统计
    return {
      total_events: 0,
      event_types: {},
      skill_usage: {},
      recommendation_stats: {
        shown: 0,
        accepted: 0,
        ignored: 0,
        acceptance_rate: 0
      },
      time_range: timeRange,
      generated_at: new Date().toISOString()
    };
  }
  
  /**
   * 清理旧日志文件
   */
  cleanupOldLogs() {
    const retentionMs = this.options.retentionDays * 24 * 60 * 60 * 1000;
    const cutoffTime = Date.now() - retentionMs;
    
    const rawDir = path.join(this.options.logDirectory, 'raw');
    
    try {
      const files = fs.readdirSync(rawDir);
      let deletedCount = 0;
      
      files.forEach(file => {
        const filePath = path.join(rawDir, file);
        const stats = fs.statSync(filePath);
        
        if (stats.mtimeMs < cutoffTime) {
          fs.unlinkSync(filePath);
          deletedCount++;
          console.log(`删除旧日志文件: ${file}`);
        }
      });
      
      if (deletedCount > 0) {
        console.log(`清理完成，删除了 ${deletedCount} 个旧日志文件`);
      }
      
      return deletedCount;
    } catch (error) {
      console.error(`清理旧日志失败: ${error.message}`);
      return 0;
    }
  }
  
  /**
   * 导出数据（用于分析或备份）
   */
  exportData(format = 'ndjson', startDate = null, endDate = null) {
    const exportDir = path.join(this.options.logDirectory, 'backup');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const exportFile = path.join(exportDir, `export-${timestamp}.${format}`);
    
    // 这里实现数据导出逻辑
    // 简化版：返回导出文件路径
    console.log(`数据导出到: ${exportFile}`);
    return exportFile;
  }
  
  /**
   * 获取跟踪器状态
   */
  getStatus() {
    const logDir = this.options.logDirectory;
    let logFileCount = 0;
    let totalSizeMB = 0;
    
    try {
      const rawDir = path.join(logDir, 'raw');
      if (fs.existsSync(rawDir)) {
        const files = fs.readdirSync(rawDir);
        logFileCount = files.length;
        
        files.forEach(file => {
          const filePath = path.join(rawDir, file);
          const stats = fs.statSync(filePath);
          totalSizeMB += stats.size / (1024 * 1024);
        });
      }
    } catch (error) {
      // 忽略错误
    }
    
    return {
      initialized: this.isInitialized,
      anonymization_enabled: this.options.anonymizeData,
      log_directory: this.options.logDirectory,
      log_file_count: logFileCount,
      total_log_size_mb: totalSizeMB.toFixed(2),
      current_log_file: this.currentLogFile,
      retention_days: this.options.retentionDays,
      max_log_size_mb: this.options.maxLogSizeMB
    };
  }
}

/**
 * 创建默认跟踪器实例（单例模式）
 */
let defaultTracker = null;

function getDefaultTracker(options = {}) {
  if (!defaultTracker) {
    defaultTracker = new SkillUsageTracker(options);
  }
  return defaultTracker;
}

/**
 * 使用示例
 */
function runExample() {
  console.log('=== 技能使用跟踪器示例 ===\n');
  
  const tracker = new SkillUsageTracker({
    logDirectory: path.join(__dirname, 'test-logs'),
    anonymizeData: true,
    maxLogSizeMB: 10,
    retentionDays: 7
  });
  
  // 示例1: 记录技能触发
  console.log('示例1: 记录技能触发');
  tracker.trackSkillTriggered('config-helper', {
    current_file: '/home/user/project/config.json',
    file_extension: '.json',
    project_type: 'web-development',
    working_directory: '/home/user/project'
  });
  
  // 示例2: 记录推荐展示
  console.log('示例2: 记录推荐展示');
  tracker.trackRecommendationShown('rec_001', [
    { skill_id: 'config-helper', rank: 1, score: 0.92 },
    { skill_id: 'web-helper', rank: 2, score: 0.65 }
  ], {
    current_file: 'config.json',
    file_extension: '.json'
  });
  
  // 示例3: 记录推荐接受
  console.log('示例3: 记录推荐接受');
  tracker.trackRecommendationAccepted('rec_001', 'config-helper', {}, {
    rating: 5,
    time_taken_ms: 1200
  });
  
  // 示例4: 批量记录
  console.log('示例4: 批量记录');
  tracker.trackBatch([
    {
      eventType: 'skill_triggered',
      data: {
        skill_id: 'python-helper',
        context: { file_extension: '.py' }
      }
    },
    {
      eventType: 'skill_triggered',
      data: {
        skill_id: 'web-helper',
        context: { file_extension: '.html' }
      }
    }
  ]);
  
  // 显示状态
  console.log('\n跟踪器状态:');
  console.log(tracker.getStatus());
  
  // 清理测试目录
  const testLogDir = path.join(__dirname, 'test-logs');
  if (fs.existsSync(testLogDir)) {
    try {
      fs.rmSync(testLogDir, { recursive: true });
      console.log('\n清理测试目录完成');
    } catch (error) {
      console.warn(`清理测试目录失败: ${error.message}`);
    }
  }
  
  console.log('\n=== 示例结束 ===');
}

// 主程序
if (require.main === module) {
  // 如果直接运行，执行示例
  runExample();
}

module.exports = {
  SkillUsageTracker,
  getDefaultTracker
};