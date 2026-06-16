/**
 * C3: 许可证管理器
 * 
 * 功能分级: free / pro / enterprise
 * License key验证 + 特性开关
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const TIERS = {
  free: {
    name: 'Free',
    maxRecommendations: 3,
    maxCustomSkills: 5,
    enableLearning: false,
    enableMultimodal: false,
    enableTeamSharing: false,
    enableAuditLog: false,
    enablePrioritySupport: false,
    dashboardBranding: 'Skills Trigger Free'
  },
  pro: {
    name: 'Pro',
    maxRecommendations: 10,
    maxCustomSkills: Infinity,
    enableLearning: true,
    enableMultimodal: true,
    enableTeamSharing: false,
    enableAuditLog: false,
    enablePrioritySupport: true,
    dashboardBranding: 'Skills Trigger Pro'
  },
  enterprise: {
    name: 'Enterprise',
    maxRecommendations: Infinity,
    maxCustomSkills: Infinity,
    enableLearning: true,
    enableMultimodal: true,
    enableTeamSharing: true,
    enableAuditLog: true,
    enablePrioritySupport: true,
    enableSSO: true,
    enableSLA: true,
    dashboardBranding: 'Skills Trigger Enterprise'
  }
};

class LicenseManager {
  constructor(options = {}) {
    this.licensePath = options.licensePath || path.join(process.cwd(), '.skills-trigger-license');
    this.currentTier = 'free';
    this.license = null;
    this.features = { ...TIERS.free };
    
    this._loadLicense();
  }
  
  /**
   * 加载许可证
   */
  _loadLicense() {
    try {
      // 检查环境变量
      const envKey = process.env.SKILLS_TRIGGER_LICENSE;
      if (envKey) {
        this._validateAndApply(envKey);
        return;
      }
      
      // 检查文件
      if (fs.existsSync(this.licensePath)) {
        const key = fs.readFileSync(this.licensePath, 'utf8').trim();
        this._validateAndApply(key);
        return;
      }
      
      console.log('许可证: 未找到，使用 Free 版');
    } catch (e) {
      console.warn('许可证加载失败:', e.message);
    }
  }
  
  /**
   * 验证并应用许可证
   */
  _validateAndApply(key) {
    // 开发/测试用许可证
    const devKeys = {
      'SKILLS-FREE-DEV-0000': 'free',
      'SKILLS-PRO-DEV-1111': 'pro',
      'SKILLS-ENT-DEV-2222': 'enterprise'
    };
    
    if (devKeys[key]) {
      this.currentTier = devKeys[key];
      this.features = { ...TIERS[this.currentTier] };
      console.log(`✅ 许可证验证通过: ${this.features.name}`);
      return;
    }
    
    // 正式许可证验证
    try {
      const [prefix, tier, hash] = key.split('-');
      
      if (prefix !== 'SKILLS') throw new Error('无效许可证前缀');
      
      const validTiers = ['FREE', 'PRO', 'ENT'];
      if (!validTiers.includes(tier)) throw new Error('无效许可证层级');
      
      // HMAC验证
      const secret = process.env.SKILLS_LICENSE_SECRET || 'skills-trigger-default-secret';
      const expectedHash = crypto
        .createHmac('sha256', secret)
        .update(`${prefix}-${tier}`)
        .digest('hex')
        .substring(0, 8)
        .toUpperCase();
      
      if (hash !== expectedHash) {
        throw new Error('许可证签名无效');
      }
      
      this.currentTier = tier.toLowerCase();
      this.features = { ...TIERS[this.currentTier] };
      this.license = { key, tier: this.currentTier, validatedAt: new Date().toISOString() };
      
      console.log(`✅ 许可证验证通过: ${this.features.name}`);
    } catch (e) {
      console.warn(`⚠️ 许可证无效: ${e.message}，使用 Free 版`);
      this.currentTier = 'free';
      this.features = { ...TIERS.free };
    }
  }
  
  /**
   * 激活许可证
   */
  activate(key) {
    this._validateAndApply(key);
    
    if (this.currentTier !== 'free') {
      fs.writeFileSync(this.licensePath, key);
    }
    
    return {
      tier: this.currentTier,
      tierName: this.features.name,
      features: this.features
    };
  }
  
  /**
   * 检查特性是否可用
   */
  can(feature) {
    return this.features[feature] === true;
  }
  
  /**
   * 检查是否需要升级
   */
  requiresUpgrade(feature) {
    return !this.can(feature);
  }
  
  /**
   * 限制推荐数量
   */
  limitRecommendations(count) {
    if (this.features.maxRecommendations === Infinity) return count;
    return Math.min(count, this.features.maxRecommendations);
  }
  
  /**
   * 获取当前状态
   */
  getStatus() {
    return {
      tier: this.currentTier,
      tierName: this.features.name,
      features: this.features,
      licensed: this.currentTier !== 'free',
      validatedAt: this.license?.validatedAt || null
    };
  }
  
  /**
   * 生成升级提示
   */
  getUpgradePrompt(feature) {
    const prompts = {
      enableLearning: '升级到 Pro 版解锁自主学习引擎 → https://skills-trigger.dev/pricing',
      enableMultimodal: '升级到 Pro 版解锁图像/语音多模态推荐 → https://skills-trigger.dev/pricing',
      enableTeamSharing: '升级到 Enterprise 版解锁团队技能共享 → https://skills-trigger.dev/enterprise',
      enableAuditLog: '升级到 Enterprise 版解锁审计日志 → https://skills-trigger.dev/enterprise',
      enableSSO: '升级到 Enterprise 版解锁 SSO 单点登录 → https://skills-trigger.dev/enterprise'
    };
    return prompts[feature] || `升级以解锁此功能 → https://skills-trigger.dev/pricing`;
  }
}

module.exports = { LicenseManager, TIERS };
