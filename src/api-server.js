#!/usr/bin/env node
/**
 * C4: Skills Trigger REST API 服务器
 * 
 * 端点:
 *   GET  /api/status          系统状态
 *   POST /api/recommend        技能推荐
 *   POST /api/recommend/image  图像推荐
 *   POST /api/recommend/voice  语音推荐
 *   POST /api/recommend/fusion 融合推荐
 *   POST /api/feedback         用户反馈
 *   GET  /api/insights         学习洞察
 *   GET  /api/pipelines        管道列表
 *   POST /api/pipelines/run   执行管道
 *   GET  /api/license          许可证状态
 *   POST /api/license/activate 激活许可证
 *   WS   /ws                   实时事件流
 */

const http = require('http');
const url = require('url');
const { createPlugin } = require('./index.cjs');

class APIServer {
  constructor(options = {}) {
    this.port = options.port || 3456;
    this.host = options.host || '127.0.0.1';
    this.plugin = options.plugin || createPlugin(options);
    this.wsClients = new Set();
    this.server = null;
  }
  
  start() {
    this.server = http.createServer((req, res) => {
      // CORS
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
      
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      
      // WebSocket 升级
      if (req.headers.upgrade === 'websocket') {
        this._handleWebSocket(req, res);
        return;
      }
      
      const parsed = url.parse(req.url, true);
      const pathname = parsed.pathname;
      
      // 路由
      this._route(req, res, pathname, parsed.query);
    });
    
    this.server.on('upgrade', (req, socket, head) => {
      this._handleWebSocketUpgrade(req, socket, head);
    });
    
    this.server.listen(this.port, this.host, () => {
      console.log(`🌐 API 服务器已启动: http://${this.host}:${this.port}`);
      console.log(`   WebSocket: ws://${this.host}:${this.port}/ws`);
      this._broadcast({ event: 'server:started', port: this.port });
    });
  }
  
  stop() {
    if (this.server) {
      this.server.close();
      console.log('API 服务器已停止');
    }
  }
  
  _route(req, res, pathname, query) {
    const json = (data, code = 200) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    
    const error = (msg, code = 400) => json({ error: msg }, code);
    
    const getBody = () => new Promise((resolve) => {
      let body = '';
      req.on('data', c => body += c);
      req.on('end', () => {
        try { resolve(JSON.parse(body)); } 
        catch { resolve({ raw: body }); }
      });
    });
    
    const routes = {
      'GET:/api/status': () => json(this.plugin.getStatus()),
      'GET:/api/health': () => json({ ok: true, version: this.plugin.version }),
      
      'POST:/api/recommend': async () => {
        const body = await getBody();
        const result = this.plugin.processFileChange(body.filePaths || body.filePath, body);
        this._broadcast({ event: 'recommendation', result });
        json(result);
      },
      
      'POST:/api/recommend/image': async () => {
        const body = await getBody();
        const result = await this.plugin.recommendFromImage(body.imagePath, body);
        json(result);
      },
      
      'POST:/api/recommend/voice': async () => {
        const body = await getBody();
        const result = this.plugin.recommendFromVoice(body.command, body);
        json(result);
      },
      
      'POST:/api/recommend/fusion': async () => {
        const body = await getBody();
        const result = await this.plugin.recommendFusion(body.imagePath, body.voiceCommand, body);
        json(result);
      },
      
      'POST:/api/feedback': async () => {
        const body = await getBody();
        this.plugin.recordFeedback(body.skillId, body.userId, body.wasHelpful, body.rating);
        json({ ok: true });
      },
      
      'GET:/api/insights': () => json(this.plugin.getInsights()),
      'GET:/api/learning-report': () => json(this.plugin.getLearningReport()),
      
      'GET:/api/license': () => json(this.plugin.getLicenseStatus()),
      'POST:/api/license/activate': async () => {
        const body = await getBody();
        const result = this.plugin.activateLicense(body.licenseKey);
        json(result);
      },
      
      'GET:/api/pipelines': () => {
        if (this.plugin.pipeline) {
          json(this.plugin.pipeline.listPipelines());
        } else {
          json({ pipelines: [] });
        }
      },
      
      'POST:/api/pipelines/run': async () => {
        const body = await getBody();
        if (!this.plugin.pipeline) {
          return error('管道引擎未注册');
        }
        try {
          const result = await this.plugin.pipeline.execute(
            body.pipelineId, body.input, body.executors || {}
          );
          json(result);
        } catch (e) {
          error(e.message, 500);
        }
      },
      
      'GET:/api/docs': () => {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(API_DOCS_HTML);
      }
    };
    
    const key = `${req.method}:${pathname}`;
    const handler = routes[key];
    
    if (handler) {
      Promise.resolve(handler()).catch(e => error(e.message, 500));
    } else {
      error(`未找到: ${req.method} ${pathname}`, 404);
    }
  }
  
  _handleWebSocket(req, res) {
    // HTTP upgrade handling
  }
  
  _handleWebSocketUpgrade(req, socket, head) {
    const key = req.headers['sec-websocket-key'];
    const acceptKey = require('crypto')
      .createHash('sha1')
      .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64');
    
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${acceptKey}\r\n\r\n`
    );
    
    this.wsClients.add(socket);
    
    socket.on('close', () => this.wsClients.delete(socket));
    socket.on('error', () => this.wsClients.delete(socket));
    
    this._wsSend(socket, JSON.stringify({ event: 'connected', message: 'Skills Trigger WebSocket' }));
  }
  
  _broadcast(data) {
    const msg = JSON.stringify(data);
    for (const client of this.wsClients) {
      this._wsSend(client, msg);
    }
  }
  
  _wsSend(socket, data) {
    const payload = Buffer.from(data, 'utf8');
    const frame = Buffer.alloc(2 + payload.length);
    frame[0] = 0x81; // FIN + text
    frame[1] = payload.length < 126 ? payload.length : 126;
    payload.copy(frame, 2);
    try { socket.write(frame); } catch {}
  }
}

const API_DOCS_HTML = `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="UTF-8"><title>Skills Trigger API</title>
<style>
body{font-family:system-ui;background:#0f1117;color:#e1e4e8;padding:40px;max-width:900px;margin:0 auto}
h1{background:linear-gradient(135deg,#58a6ff,#bc8cff);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
.endpoint{background:#161b22;border:1px solid#21262d;border-radius:8px;padding:16px;margin:12px 0}
.method{display:inline-block;padding:2px 8px;border-radius:4px;font-weight:700;font-size:12px;margin-right:8px}
.get{background:#238636}.post{background:#1f6feb}
.path{color:#58a6ff;font-family:monospace}
.desc{color:#8b949e;font-size:13px;margin-top:4px}
</style></head>
<body>
<h1>⚡ Skills Trigger API v2.0</h1>
<div class="endpoint"><span class="method get">GET</span><span class="path">/api/status</span><div class="desc">系统状态 (版本/统计/模块/许可证)</div></div>
<div class="endpoint"><span class="method post">POST</span><span class="path">/api/recommend</span><div class="desc">路径感知技能推荐</div></div>
<div class="endpoint"><span class="method post">POST</span><span class="path">/api/recommend/image</span><div class="desc">图像分析推荐</div></div>
<div class="endpoint"><span class="method post">POST</span><span class="path">/api/recommend/voice</span><div class="desc">语音NLP推荐</div></div>
<div class="endpoint"><span class="method post">POST</span><span class="path">/api/recommend/fusion</span><div class="desc">图像+语音融合推荐</div></div>
<div class="endpoint"><span class="method post">POST</span><span class="path">/api/feedback</span><div class="desc">记录用户反馈</div></div>
<div class="endpoint"><span class="method get">GET</span><span class="path">/api/insights</span><div class="desc">学习洞察</div></div>
<div class="endpoint"><span class="method get">GET</span><span class="path">/api/license</span><div class="desc">许可证状态</div></div>
<div class="endpoint"><span class="method post">POST</span><span class="path">/api/license/activate</span><div class="desc">激活许可证</div></div>
<div class="endpoint"><span class="method get">GET</span><span class="path">/api/pipelines</span><div class="desc">管道列表</div></div>
<div class="endpoint"><span class="method post">POST</span><span class="path">/api/pipelines/run</span><div class="desc">执行技能管道</div></div>
<div class="endpoint"><span class="method get">GET</span><span class="path">/ws</span><div class="desc">WebSocket实时事件流</div></div>
</body></html>`;

if (require.main === module) {
  const server = new APIServer({ port: 3456 });
  server.start();
}

module.exports = APIServer;
