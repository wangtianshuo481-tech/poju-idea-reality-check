# 原文件与本地实现的关系

完整固定版本feedparser API及jGrants MCP核心保留在upstream，原始许可分别为BSD-2-Clause和MIT；清单记录原commit、blob与SHA256。原文件为技术参考，未装完整依赖，未连接任何API；.py.txt不会作为本包程序自动运行。

feedparser当前固定main的parse签名没有旧etag/modified参数。HTTP读取、重试、缓存由宿主按现行接口做；内容用BytesIO/StringIO输入，不把任意外部字符串当URL或本地路径执行读取。jGrants只用于检索/详情/附件，不是资格裁定或提交申请。

signals.py是结合本项目目标、资格、容量、暂停与回执边界独立写的本地归并和选择参考，没有复制这两个库的实现。公开机会与真正取得分开。使用前按当前包和接口再核所需版本，保留原作者许可。
