/**
 * Skills Trigger JavaScript SDK v1.0
 * 
 * 安装: npm install @skills-trigger/sdk
 * 用法:
 *   const { SkillsTriggerClient } = require('@skills-trigger/sdk');
 *   const client = new SkillsTriggerClient();
 *   const result = await client.recommend({ filePath: '/project/main.py' });
 */

class SkillsTriggerClient {
  constructor(options = {}) {
    this.baseUrl = (options.baseUrl || 'http://127.0.0.1:3456').replace(/\/$/, '');
    this.apiKey = options.apiKey || null;
    this.fetch = options.fetch || globalThis.fetch;
  }
  
  _headers() {
    const h = { 'Content-Type': 'application/json' };
    if (this.apiKey) h['Authorization'] = `Bearer ${this.apiKey}`;
    return h;
  }
  
  async _get(path) {
    const res = await this.fetch(`${this.baseUrl}${path}`, { headers: this._headers() });
    if (!res.ok) throw new Error(`API Error: ${res.status} ${res.statusText}`);
    return res.json();
  }
  
  async _post(path, data = {}) {
    const res = await this.fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: this._headers(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error(`API Error: ${res.status} ${res.statusText}`);
    return res.json();
  }
  
  // Core API
  async status() { return this._get('/api/status'); }
  async health() { return this._get('/api/health'); }
  
  async recommend({ filePath, workingDir, recentSkills, userId } = {}) {
    return this._post('/api/recommend', {
      filePaths: [filePath],
      workingDir,
      recentSkills: recentSkills || [],
      userId
    });
  }
  
  async recommendFromImage({ imagePath, recentSkills, userId } = {}) {
    return this._post('/api/recommend/image', {
      imagePath, recentSkills: recentSkills || [], userId
    });
  }
  
  async recommendFromVoice({ command, recentSkills, userId } = {}) {
    return this._post('/api/recommend/voice', {
      command, recentSkills: recentSkills || [], userId
    });
  }
  
  async recommendFusion({ imagePath, voiceCommand, recentSkills, userId } = {}) {
    return this._post('/api/recommend/fusion', {
      imagePath, voiceCommand, recentSkills: recentSkills || [], userId
    });
  }
  
  async feedback({ skillId, userId, wasHelpful, rating } = {}) {
    return this._post('/api/feedback', { skillId, userId, wasHelpful, rating });
  }
  
  async insights() { return this._get('/api/insights'); }
  async learningReport() { return this._get('/api/learning-report'); }
  
  // License
  async licenseStatus() { return this._get('/api/license'); }
  async activateLicense(licenseKey) {
    return this._post('/api/license/activate', { licenseKey });
  }
  
  // Pipelines
  async listPipelines() { return this._get('/api/pipelines'); }
  async runPipeline({ pipelineId, input, executors } = {}) {
    return this._post('/api/pipelines/run', {
      pipelineId, input: input || {}, executors: executors || {}
    });
  }
}

// WebSocket 事件流
class SkillsTriggerWS {
  constructor(url = 'ws://127.0.0.1:3456/ws') {
    this.url = url;
    this.ws = null;
    this.listeners = new Map();
  }
  
  connect() {
    this.ws = new WebSocket(this.url);
    
    this.ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      const listeners = this.listeners.get(data.event) || [];
      listeners.forEach(fn => fn(data));
      
      // 全局监听器
      (this.listeners.get('*') || []).forEach(fn => fn(data));
    };
    
    this.ws.onclose = () => {
      setTimeout(() => this.connect(), 5000); // 自动重连
    };
  }
  
  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(fn);
    return this;
  }
  
  close() { if (this.ws) this.ws.close(); }
}

module.exports = { SkillsTriggerClient, SkillsTriggerWS };
