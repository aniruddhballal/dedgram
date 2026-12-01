"""Serve the built site locally, selecting an available preview port."""
import errno
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

handler = partial(SimpleHTTPRequestHandler, directory=str(Path(__file__).resolve().parent.parent / 'dist'))
for port in range(3000, 3101):
    try:
        server = ThreadingHTTPServer(('127.0.0.1', port), handler)
        break
    except OSError as error:
        if error.errno != errno.EADDRINUSE:
            raise
else:
    raise SystemExit('No preview port available between 3000 and 3100.')

print(f'dedgram preview: http://localhost:{server.server_port}', flush=True)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
finally:
    server.server_close()
