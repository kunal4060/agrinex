#!/usr/bin/env python3
"""One-command AgriNex backend deploy to Cloudflare Workers.
Token via custom.cloudflare-deploy surrogate; never printed."""
import json, os, secrets, subprocess, sys, urllib.request, urllib.error
sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, dynamic_credential_entry, read_json_response

ACCOUNT = "e7b215db56dd2ac44004263af943d437"
HERE = os.path.dirname(os.path.abspath(__file__))
WRANGLER = "/home/hatch/workspace/shinjuku-yakitori-review/noren-logo/full-site/node_modules/wrangler/bin/wrangler.js"

def api(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request("https://api.cloudflare.com/client/v4" + path, data=data, method=method)
    if data: req.add_header("Content-Type", "application/json")
    add_surrogate_to_request(req, "custom.cloudflare-deploy", allowed_hosts=["api.cloudflare.com"])
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, read_json_response(r)
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try: return e.code, json.loads(raw)
        except Exception: return e.code, {"raw": raw[:400]}

# 1. KV namespace agrinex-db (create or reuse; existing data never touched)
st, r = api("GET", f"/accounts/{ACCOUNT}/storage/kv/namespaces?per_page=100")
nss = r.get("result", []) if st == 200 else []
ns = next((n for n in nss if n.get("title") == "agrinex-db"), None)
if not ns:
    st, r = api("POST", f"/accounts/{ACCOUNT}/storage/kv/namespaces", {"title": "agrinex-db"})
    print("kv create", st)
    if st not in (200, 201):
        print(json.dumps(r)[:400]); sys.exit(1)
    ns = r["result"]
print("kv", ns["title"], ns["id"])
kv_id = ns["id"]

# 2. wrangler.toml
toml = f'''name = "agrinex"
main = "dist/worker.js"
compatibility_date = "2025-09-01"
compatibility_flags = ["nodejs_compat"]

[assets]
directory = "../AgriNex/public"
binding = "ASSETS"
run_worker_first = true

[[kv_namespaces]]
binding = "KV"
id = "{kv_id}"


[[durable_objects.bindings]]
name = "DB_DO"
class_name = "AgriNexDB"

[[migrations]]
tag = "v1"
new_sqlite_classes = ["AgriNexDB"]

[vars]
NODE_ENV = "production"
SEED_DEMO = "1"
ALLOW_DEMO_PAYMENT = "0"
AGRINEX_UPI_ID = "9422403885@fam"
GEMINI_MODEL = "gemini-3.5-flash-lite"
'''
open(os.path.join(HERE, "wrangler.toml"), "w").write(toml)

# 4. Build bundle
subprocess.run(["node", os.path.join(HERE, "build.cjs")], check=True)

env = dict(os.environ)
env["CLOUDFLARE_API_TOKEN"] = dynamic_credential_entry("custom.cloudflare-deploy")["surrogate"]
env["CLOUDFLARE_ACCOUNT_ID"] = ACCOUNT

# 5. Deploy (one wrangler command)
res = subprocess.run(["node", WRANGLER, "deploy", "--config", os.path.join(HERE, "wrangler.toml")],
                     env=env, cwd=HERE)
if res.returncode != 0:
    sys.exit(res.returncode)

# 6. Secrets (generated here, values never printed; set only if missing
#    so redeploys never invalidate existing logins)
res = subprocess.run(["node", WRANGLER, "secret", "list", "--config", os.path.join(HERE, "wrangler.toml")],
                     env=env, cwd=HERE, capture_output=True)
existing = res.stdout.decode()
for name in ["JWT_SECRET", "ADMIN_BOOTSTRAP_KEY"]:
    if name in existing:
        print("secret", name, "already set, kept")
        continue
    value = secrets.token_hex(48)
    res = subprocess.run(["node", WRANGLER, "secret", "put", name, "--config", os.path.join(HERE, "wrangler.toml")],
                         env=env, cwd=HERE, input=value.encode(), capture_output=True)
    print("secret", name, "ok" if res.returncode == 0 else "FAIL")
    if res.returncode != 0:
        print(res.stdout.decode()[-300:], res.stderr.decode()[-300:]); sys.exit(1)
print("deploy done")
