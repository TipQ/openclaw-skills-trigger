"""
Skills Trigger Python SDK v1.0
OpenClaw技能触发系统 Python客户端

安装: pip install skills-trigger
用法:
    from skills_trigger import SkillsTriggerClient
    client = SkillsTriggerClient()
    result = client.recommend(file_path="/project/main.py")
"""

import requests
import json
from typing import Optional, Dict, List, Any


class SkillsTriggerClient:
    """Skills Trigger API 客户端"""
    
    def __init__(self, base_url: str = "http://127.0.0.1:3456", api_key: Optional[str] = None):
        """
        初始化客户端
        
        Args:
            base_url: API服务器地址
            api_key: API密钥 (Pro/Enterprise)
        """
        self.base_url = base_url.rstrip('/')
        self.api_key = api_key
        self.session = requests.Session()
        if api_key:
            self.session.headers['Authorization'] = f'Bearer {api_key}'
        self.session.headers['Content-Type'] = 'application/json'
    
    def _get(self, path: str) -> dict:
        resp = self.session.get(f"{self.base_url}{path}")
        resp.raise_for_status()
        return resp.json()
    
    def _post(self, path: str, data: dict = None) -> dict:
        resp = self.session.post(f"{self.base_url}{path}", json=data or {})
        resp.raise_for_status()
        return resp.json()
    
    # ─── 核心API ─────────────────────────────────
    
    def status(self) -> dict:
        """获取系统状态"""
        return self._get('/api/status')
    
    def health(self) -> dict:
        """健康检查"""
        return self._get('/api/health')
    
    def recommend(self, file_path: str, working_dir: str = None,
                  recent_skills: List[str] = None, user_id: str = None) -> dict:
        """
        路径感知技能推荐
        
        Args:
            file_path: 文件路径
            working_dir: 工作目录
            recent_skills: 最近使用的技能列表
            user_id: 用户ID
        
        Returns:
            推荐结果字典
        """
        return self._post('/api/recommend', {
            'filePaths': [file_path],
            'workingDir': working_dir,
            'recentSkills': recent_skills or [],
            'userId': user_id
        })
    
    def recommend_from_image(self, image_path: str, 
                             recent_skills: List[str] = None,
                             user_id: str = None) -> dict:
        """图像分析推荐"""
        return self._post('/api/recommend/image', {
            'imagePath': image_path,
            'recentSkills': recent_skills or [],
            'userId': user_id
        })
    
    def recommend_from_voice(self, command: str,
                             recent_skills: List[str] = None,
                             user_id: str = None) -> dict:
        """语音推荐"""
        return self._post('/api/recommend/voice', {
            'command': command,
            'recentSkills': recent_skills or [],
            'userId': user_id
        })
    
    def recommend_fusion(self, image_path: str, voice_command: str,
                         recent_skills: List[str] = None,
                         user_id: str = None) -> dict:
        """融合推荐"""
        return self._post('/api/recommend/fusion', {
            'imagePath': image_path,
            'voiceCommand': voice_command,
            'recentSkills': recent_skills or [],
            'userId': user_id
        })
    
    def feedback(self, skill_id: str, user_id: str, 
                 was_helpful: bool, rating: int = None) -> dict:
        """记录反馈"""
        return self._post('/api/feedback', {
            'skillId': skill_id,
            'userId': user_id,
            'wasHelpful': was_helpful,
            'rating': rating or (5 if was_helpful else 1)
        })
    
    def insights(self) -> dict:
        """学习洞察"""
        return self._get('/api/insights')
    
    def learning_report(self) -> dict:
        """学习报告"""
        return self._get('/api/learning-report')
    
    # ─── 许可证 ───────────────────────────────────
    
    def license_status(self) -> dict:
        """许可证状态"""
        return self._get('/api/license')
    
    def activate_license(self, license_key: str) -> dict:
        """激活许可证"""
        return self._post('/api/license/activate', {'licenseKey': license_key})
    
    # ─── 管道 ─────────────────────────────────────
    
    def list_pipelines(self) -> dict:
        """列出管道"""
        return self._get('/api/pipelines')
    
    def run_pipeline(self, pipeline_id: str, input_data: dict = None,
                     executors: dict = None) -> dict:
        """执行管道"""
        return self._post('/api/pipelines/run', {
            'pipelineId': pipeline_id,
            'input': input_data or {},
            'executors': executors or {}
        })


class SkillsTriggerSDK:
    """高级SDK - 带缓存和重试"""
    
    def __init__(self, base_url: str = "http://127.0.0.1:3456", 
                 api_key: str = None, cache_ttl: int = 30):
        self.client = SkillsTriggerClient(base_url, api_key)
        self._cache = {}
        self.cache_ttl = cache_ttl
    
    def smart_recommend(self, file_path: str, user_id: str = None, 
                        context: dict = None) -> dict:
        """智能推荐 - 自动选择最佳模态"""
        ext = file_path.split('.')[-1].lower() if '.' in file_path else ''
        
        if ext in ('png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'):
            return self.client.recommend_from_image(
                file_path, 
                recent_skills=context.get('recentSkills') if context else None,
                user_id=user_id
            )
        else:
            return self.client.recommend(
                file_path,
                working_dir=context.get('workingDir') if context else None,
                recent_skills=context.get('recentSkills') if context else None,
                user_id=user_id
            )
    
    def quick_start(self, license_key: str = None) -> dict:
        """快速开始 - 一键初始化和验证"""
        health = self.client.health()
        
        if license_key:
            self.client.activate_license(license_key)
        
        status = self.client.status()
        
        return {
            'healthy': health.get('ok', False),
            'version': status.get('version'),
            'license': status.get('license', {}).get('tierName'),
            'ready': health.get('ok', False)
        }
