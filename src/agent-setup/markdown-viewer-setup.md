# Markdown Workspace Viewer - Setup Instructions

> **For AI agents**: Follow these steps exactly. This sets up a web-based file browser for your OpenClaw workspace, accessible from any device on the Tailscale network.

## Prerequisites Check

Run these and report any failures before continuing:

```bash
python3 --version    # needs Python 3.8+
tailscale ip -4      # needs Tailscale installed and running
```

If `tailscale` is not found, install it first:
- macOS: `brew install tailscale` then `sudo tailscale up`
- Linux: `curl -fsSL https://tailscale.com/install.sh | sh` then `sudo tailscale up`

Save the Tailscale IP output - you'll need it at the end.

## Step 1: Install dependency

```bash
pip3 install markdown
```

## Step 2: Create the server script

Determine the workspace root. Use whichever exists:
- `~/clawd/` (OpenClaw default)
- Or whatever directory your `workspace` config points to

Create the directory if needed:
```bash
mkdir -p ~/clawd/scripts
```

Write this exact file to `~/clawd/scripts/md-server.py`:

```python
#!/usr/bin/env python3
"""Lightweight markdown file browser with live-reload."""
import os, hashlib, hmac, secrets, html as html_mod
from http.cookies import SimpleCookie
from pathlib import Path
from http.server import HTTPServer, SimpleHTTPRequestHandler
import markdown
import urllib.parse

ROOT = Path(os.environ.get("MD_ROOT", os.path.expanduser("~/clawd")))
PORT = int(os.environ.get("MD_PORT", "8787"))
BIND = os.environ.get("MD_BIND", "127.0.0.1")
TOKEN = os.environ.get("MD_TOKEN", "").strip()
if not TOKEN:
    raise SystemExit("MD_TOKEN must be set (run: openssl rand -hex 32)")

CSS = """
body { font-family: -apple-system, system-ui, sans-serif; max-width: 800px;
       margin: 2em auto; padding: 0 1em; color: #222; background: #fafafa; line-height: 1.6; }
pre { background: #f0f0f0; padding: 1em; overflow-x: auto; border-radius: 6px; }
code { background: #f0f0f0; padding: 2px 6px; border-radius: 3px; font-size: 0.9em; }
pre code { background: none; padding: 0; }
a { color: #0066cc; }
h1,h2,h3 { margin-top: 1.5em; }
.file-list { list-style: none; padding: 0; }
.file-list li { padding: 4px 0; }
.file-list a { text-decoration: none; }
.file-list a:hover { text-decoration: underline; }
.breadcrumb { margin-bottom: 1em; color: #666; }
.breadcrumb a { color: #0066cc; }
.edit-btn { position: fixed; top: 1em; right: 1em; background: #0066cc; color: white;
            border: none; padding: 8px 16px; border-radius: 6px; cursor: pointer; font-size: 14px; }
textarea { width: 100%; min-height: 60vh; font-family: monospace; font-size: 14px;
           padding: 1em; border: 1px solid #ccc; border-radius: 6px; }
.save-btn { background: #28a745; color: white; border: none; padding: 10px 20px;
            border-radius: 6px; cursor: pointer; font-size: 14px; margin-top: 8px; }
#reload-banner { display:none; position:fixed; top:0; left:0; right:0; background:#28a745;
                 color:white; text-align:center; padding:8px; cursor:pointer; z-index:999; }
"""

LIVE_RELOAD_JS = '''
<div id="reload-banner" onclick="location.reload()">File updated - click to reload</div>
<script>
(function() {
  var hash = "HASH_PLACEHOLDER";
  setInterval(function() {
    fetch(location.pathname + "?hash=1").then(r => r.text()).then(h => {
      if (h !== hash) { document.getElementById("reload-banner").style.display = "block"; hash = h; }
    }).catch(function(){});
  }, 2000);
})();
</script>
'''

md_ext = markdown.Markdown(extensions=["fenced_code", "tables", "toc"])

def file_hash(p):
    try: return hashlib.md5(p.read_bytes()).hexdigest()
    except: return ""

def render_dir(rel_path):
    d = ROOT / rel_path
    parts = ['<div class="breadcrumb">']
    parts.append('<a href="/">~/workspace</a> / ')
    cumulative = ""
    for seg in rel_path.parts:
        cumulative += seg + "/"
        parts.append(f'<a href="/{cumulative}">{seg}</a> / ')
    parts.append("</div><h1>{}</h1><ul class='file-list'>".format(rel_path or "workspace"))
    for item in sorted(d.iterdir(), key=lambda x: (not x.is_dir(), x.name.lower())):
        if item.name.startswith("."): continue
        rp = item.relative_to(ROOT)
        icon = "\U0001f4c2" if item.is_dir() else "\U0001f4c4"
        parts.append(f'<li>{icon} <a href="/{rp}{"/" if item.is_dir() else ""}">{item.name}</a></li>')
    parts.append("</ul>")
    return "\n".join(parts)

def render_md(rel_path):
    p = ROOT / rel_path
    raw = p.read_text(errors="replace")
    md_ext.reset()
    html = md_ext.convert(raw)
    h = file_hash(p)
    parts = ['<div class="breadcrumb">']
    parts.append('<a href="/">~/workspace</a> / ')
    cumulative = ""
    for seg in rel_path.parent.parts:
        cumulative += seg + "/"
        parts.append(f'<a href="/{cumulative}">{seg}</a> / ')
    parts.append(f"{rel_path.name}</div>")
    parts.append(f'<a class="edit-btn" href="/{rel_path}?edit=1">\u270f\ufe0f Edit</a>')
    parts.append(f"<h1>{rel_path.name}</h1>")
    parts.append(html)
    parts.append(LIVE_RELOAD_JS.replace("HASH_PLACEHOLDER", h))
    return "\n".join(parts)

def render_edit(rel_path, csrf_token):
    p = ROOT / rel_path
    raw = p.read_text(errors="replace")
    escaped = html_mod.escape(raw)
    return f"""
    <div class='breadcrumb'><a href="/">~/workspace</a> /
    <a href="/{rel_path}">{rel_path.name}</a> / edit</div>
    <h1>\u270f\ufe0f {rel_path.name}</h1>
    <form method="POST" action="/{rel_path}?save=1">
    <input type="hidden" name="csrf" value="{html_mod.escape(csrf_token)}">
    <textarea name="content">{escaped}</textarea><br>
    <button class="save-btn" type="submit">\U0001f4be Save</button>
    <a href="/{rel_path}" style="margin-left:1em;">Cancel</a>
    </form>"""

CSRF_TOKEN = secrets.token_hex(24)

class Handler(SimpleHTTPRequestHandler):
    def _is_authed(self):
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer ") and hmac.compare_digest(auth[7:].strip(), TOKEN):
            return True
        raw_cookie = self.headers.get("Cookie", "")
        if raw_cookie:
            jar = SimpleCookie()
            jar.load(raw_cookie)
            c = jar.get("md_session")
            if c and hmac.compare_digest(c.value, TOKEN):
                return True
        return False

    def _send_login(self, error=""):
        msg = f"<p style='color:#c00'>{html_mod.escape(error)}</p>" if error else ""
        page = (
            f"<!DOCTYPE html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width'>"
            f"<title>Sign in</title><style>{CSS}</style></head><body>"
            f"<h1>Workspace Viewer</h1>{msg}"
            f"<form method='POST' action='/_login'>"
            f"<input type='password' name='token' placeholder='Access token' style='padding:8px;width:280px'> "
            f"<button class='save-btn' type='submit'>Sign in</button></form></body></html>"
        )
        self.send_response(401)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(page.encode())

    def do_GET(self):
        if not self._is_authed():
            self._send_login(); return
        parsed = urllib.parse.urlparse(self.path)
        path = urllib.parse.unquote(parsed.path).strip("/")
        qs = urllib.parse.parse_qs(parsed.query)
        rel = Path(path) if path else Path()
        full = ROOT / rel
        try: full.resolve().relative_to(ROOT.resolve())
        except ValueError: self.send_error(403); return
        if not full.exists(): self.send_error(404); return
        if "hash" in qs and full.is_file():
            self.send_response(200); self.send_header("Content-Type", "text/plain"); self.end_headers()
            self.wfile.write(file_hash(full).encode()); return
        if full.is_dir(): body = render_dir(rel)
        elif full.suffix == ".md":
            body = render_edit(rel, CSRF_TOKEN) if "edit" in qs else render_md(rel)
        else:
            self.send_response(200); self.send_header("Content-Type", "application/octet-stream"); self.end_headers()
            self.wfile.write(full.read_bytes()); return
        html = f"<!DOCTYPE html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width'><title>{rel or 'workspace'}</title><style>{CSS}</style></head><body>{body}</body></html>"
        self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8"); self.end_headers()
        self.wfile.write(html.encode())

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        length = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(length).decode()
        params = urllib.parse.parse_qs(body)
        if parsed.path == "/_login":
            submitted = params.get("token", [""])[0].strip()
            if hmac.compare_digest(submitted, TOKEN):
                self.send_response(303)
                self.send_header("Set-Cookie", f"md_session={TOKEN}; Path=/; HttpOnly; SameSite=Strict")
                self.send_header("Location", "/")
                self.end_headers()
            else:
                self._send_login("Invalid token")
            return
        if not self._is_authed():
            self.send_error(401); return
        if not hmac.compare_digest(params.get("csrf", [""])[0], CSRF_TOKEN):
            self.send_error(403); return
        path = urllib.parse.unquote(parsed.path).strip("/")
        rel = Path(path); full = ROOT / rel
        try: full.resolve().relative_to(ROOT.resolve())
        except ValueError: self.send_error(403); return
        if full.suffix != ".md":
            self.send_error(403); return
        content = params.get("content", [""])[0]
        full.write_text(content)
        self.send_response(303); self.send_header("Location", f"/{rel}"); self.end_headers()

    def log_message(self, fmt, *args): pass

if __name__ == "__main__":
    server = HTTPServer((BIND, PORT), Handler)
    print(f"Serving {ROOT} at http://{BIND}:{PORT}")
    server.serve_forever()
```

Make it executable:
```bash
chmod +x ~/clawd/scripts/md-server.py
```

## Step 3: Configure environment

Set these environment variables based on the host:

| Variable | Default | Description |
|----------|---------|-------------|
| `MD_ROOT` | `~/clawd` | Path to workspace directory |
| `MD_PORT` | `8787` | Port to serve on |
| `MD_BIND` | `127.0.0.1` | Loopback bind address (keep `127.0.0.1` and publish privately via `tailscale serve`, or bind explicitly to your Tailscale IPv4 from `tailscale ip -4`) |
| `MD_TOKEN` | *(required)* | Random 32-byte hex access token (`openssl rand -hex 32`) required for viewing and editing |

Generate a token before starting:

```bash
export MD_TOKEN=$(openssl rand -hex 32)
```

## Step 4: Start the server and publish over Tailscale Serve

```bash
MD_BIND=127.0.0.1 MD_TOKEN="$MD_TOKEN" nohup python3 ~/clawd/scripts/md-server.py > /tmp/md-viewer.log 2>&1 &
tailscale serve --bg http://127.0.0.1:8787
```

Verify it is running (unauthenticated requests return `401`, authenticated requests return `200`):
```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8787/
# Should return 401
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $MD_TOKEN" http://127.0.0.1:8787/
# Should return 200
```

## Step 5: Make it persistent (survive reboots)

### If macOS:

Create `~/Library/LaunchAgents/com.md-viewer.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.md-viewer</string>
    <key>ProgramArguments</key>
    <array>
        <string>/usr/bin/python3</string>
        <string>HOMEDIR/clawd/scripts/md-server.py</string>
    </array>
    <key>EnvironmentVariables</key>
    <dict>
        <key>MD_ROOT</key>
        <string>HOMEDIR/clawd</string>
        <key>MD_PORT</key>
        <string>8787</string>
        <key>MD_BIND</key>
        <string>127.0.0.1</string>
        <key>MD_TOKEN</key>
        <string>REPLACE_WITH_GENERATED_TOKEN</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>/tmp/md-viewer.log</string>
    <key>StandardErrorPath</key>
    <string>/tmp/md-viewer.log</string>
</dict>
</plist>
```

**Important**: Replace `HOMEDIR` with the actual home directory path (run `echo $HOME` to get it).

Then load it:
```bash
launchctl load ~/Library/LaunchAgents/com.md-viewer.plist
```

### If Linux:

Create `/etc/systemd/system/md-viewer.service`:

```ini
[Unit]
Description=Markdown Workspace Viewer
After=network.target tailscaled.service

[Service]
ExecStart=/usr/bin/python3 HOMEDIR/clawd/scripts/md-server.py
Environment=MD_ROOT=HOMEDIR/clawd
Environment=MD_PORT=8787
Environment=MD_BIND=127.0.0.1
Environment=MD_TOKEN=REPLACE_WITH_GENERATED_TOKEN
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

**Important**: Replace `HOMEDIR` with the actual home directory path.

Then enable and start:
```bash
systemctl enable --now md-viewer
```

## Step 6: Report back

Tell the user:

1. The private Tailscale Serve HTTPS URL (from `tailscale serve status`, e.g. `https://[hostname].[tailnet].ts.net`)
2. Confirm `MD_BIND=127.0.0.1` is set and the server returns `401` unauthenticated and `200` with the token
3. Share the generated `MD_TOKEN` securely so they can sign in once from their browser on Tailscale

Then tell them to install Tailscale on their other devices (MacBook, iPhone) using the same account, and open that private HTTPS URL.

## What this gives you

- **File browser**: Navigate your entire workspace in a web UI
- **Markdown rendering**: `.md` files display as formatted HTML with syntax highlighting
- **In-browser editing**: Click Edit, change content, click Save (token + CSRF protected, `.md` files only)
- **Live reload**: When any process (including your AI agent) modifies a file you're viewing, a green banner appears - click it to refresh
- **Security**: Bound strictly to `127.0.0.1`, exposed only to your Tailscale network via `tailscale serve` HTTPS, and gated behind a 32-byte `MD_TOKEN`. Nothing is exposed to the public internet.

## Troubleshooting

- **Import error**: `pip3 install markdown`
- **Port in use**: `lsof -i :8787` to find what's using it
- **Can't reach from other devices**: Verify Tailscale is running on both ends with `tailscale status`
- **Server crashes**: Check `/tmp/md-viewer.log`
