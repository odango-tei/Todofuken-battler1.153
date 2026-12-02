# serve.py — キャッシュ無効の静的サーバー（プレビュー用）
# 修正が即座に反映されるよう、すべての応答に no-store を付ける。
import http.server
import socketserver

PORT = 8000

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):
        pass  # ログ省略

class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True

if __name__ == '__main__':
    import os
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    with Server(('0.0.0.0', PORT), Handler) as httpd:
        print(f'serving on 0.0.0.0:{PORT} (no-store)')
        httpd.serve_forever()