"""Deterministic official-site/CDN fixtures; no external network or credentials."""
import io
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from PIL import Image

def png(size, color):
    buffer = io.BytesIO()
    Image.new('RGB', (size, size), color).save(buffer, format='PNG')
    return buffer.getvalue()

class FixtureServer:
    def __enter__(self):
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args): pass
            def do_GET(self):
                port = self.server.server_address[1]
                path = self.path.split('?')[0]
                mime, data, status = 'text/html', b'', 200
                if path in ['/', '/slow']:
                    if path == '/slow': time.sleep(1.5)
                    data = f'''<html><head><base href="/assets/">
                    <link rel="icon" href="small.png"><link rel="icon" href="small.png">
                    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
                    <link rel="icon" type="image/svg+xml" href="http://localhost:{port}/vector.svg">
                    <link rel="manifest" href="/manifest.json">
                    <link rel="icon" href="bad.png">
                    <link rel="icon" href="javascript:alert(1)"></head></html>'''.encode()
                elif path == '/expanded':
                    data = b'''<html><head><meta name="msapplication-TileImage" content="/apple-touch-icon.png"><script type="application/ld+json">{"@type":"Organization","logo":{"url":"/vector.svg"}}</script></head><body><header><img alt="brand logo" src="/manifest-icon.png"></header></body></html>'''
                elif path == '/manifest.json':
                    mime, data = 'application/manifest+json', json.dumps({'icons':[{'src':'manifest-icon.png','sizes':'192x192'}]}).encode()
                elif path == '/vector.svg':
                    mime, data = 'image/svg+xml', b'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" rx="45" fill="#2563eb"/><circle cx="150" cy="150" r="70" fill="white"/></svg>'
                elif path in ['/assets/small.png','/apple-touch-icon.png','/manifest-icon.png','/favicon.ico','/wallpaper.png']:
                    size, color = {'/assets/small.png':(32,'red'),'/apple-touch-icon.png':(180,'green'),'/manifest-icon.png':(192,'blue'),'/favicon.ico':(16,'gray'),'/wallpaper.png':(800,'#c2410c')}[path]
                    mime, data = 'image/png', png(size,color)
                elif path == '/redirect':
                    self.send_response(302); self.send_header('Location','/'); self.send_header('Access-Control-Allow-Origin','*');self.end_headers();return
                else: status, data = 404, b'not an image'
                self.send_response(status)
                self.send_header('Content-Type',mime)
                self.send_header('Access-Control-Allow-Origin','*')
                self.send_header('Content-Length',str(len(data)))
                self.end_headers()
                try: self.wfile.write(data)
                except (BrokenPipeError, ConnectionResetError): pass
        self.server = ThreadingHTTPServer(('0.0.0.0',0),Handler)
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
        self.origin=f'http://127.0.0.1:{self.server.server_address[1]}'
        return self
    def __exit__(self,*args):
        self.server.shutdown();self.server.server_close();self.thread.join()
