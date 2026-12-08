"""Запуск на учебном ноутбуке. Подготовленные инструменты находятся в ~/.cache/web-lab7."""

import os
import shutil
import socket
import subprocess
import time
from pathlib import Path

root = Path(__file__).resolve().parents[1]
cache = Path.home() / ".cache/web-lab7"
native = cache / "native"
run = cache / "run"
run.mkdir(exist_ok=True, mode=0o700)
env = dict(os.environ)
for line in (root / ".env").read_text().splitlines():
    if line.strip() and not line.startswith("#") and "=" in line:
        name, value = line.split("=", 1)
        env[name] = value.strip().strip("\"'")
env.update(
    DB_HOST="127.0.0.1",
    DB_PORT="15437",
    HTTP_PORT="18137",
    BACKEND_URL="http://127.0.0.1:18137",
    REALTIME_URL="http://127.0.0.1:14037",
    FRONTEND_URL="http://127.0.0.1:13037",
    PORT="14037",
    OLLAMA_URL="http://127.0.0.1:11437",
    DATA_DIR=str(run / "data"),
    LISTEN_HOST="127.0.0.1",
    JAVA_HOME=str(next(native.glob("zulu*"))),
    JVM_ARGS="-Xms32m -Xmx360m",
    NEXT_TELEMETRY_DISABLED="1",
)
pg = dict(env, LD_LIBRARY_PATH=str(native / "usr/lib"), PGPASSWORD=env["DB_PASSWORD"])


def listening(port):
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.4):
            return True
    except OSError:
        return False


def launch(name, port, args, cwd, environment):
    if listening(port):
        return
    with (run / (name + ".log")).open("ab") as out:
        process = subprocess.Popen(
            args,
            cwd=cwd,
            env=environment,
            stdin=subprocess.DEVNULL,
            stdout=out,
            stderr=out,
            start_new_session=True,
        )
    (run / (name + ".pid")).write_text(str(process.pid))
    for _ in range(160):
        if listening(port):
            return
        if process.poll() is not None:
            break
        time.sleep(0.25)
    raise RuntimeError(f"Сервис {name} не запустился. Журнал {out.name}")


def invoke(args, environment, **kwargs):
    return subprocess.run(args, env=environment, check=True, **kwargs)


binpg = native / "usr/bin"
dbdir = run / "postgres"
if not (dbdir / "PG_VERSION").exists():
    invoke(
        [
            binpg / "initdb",
            "-D",
            dbdir,
            "-U",
            env["DB_USER"],
            "--pwfile=/dev/stdin",
            "--auth=scram-sha-256",
            "--locale=C",
            "--encoding=UTF8",
        ],
        pg,
        input=env["DB_PASSWORD"] + "\n",
        text=True,
    )
launch(
    "postgres",
    15437,
    [binpg / "postgres", "-D", dbdir, "-h", "127.0.0.1", "-p", "15437", "-k", run],
    native,
    pg,
)
conn = ["-h", "127.0.0.1", "-p", "15437", "-U", env["DB_USER"]]
dbs = invoke(
    [
        binpg / "psql",
        *conn,
        "-d",
        "postgres",
        "-Atc",
        "select datname from pg_database",
    ],
    pg,
    capture_output=True,
    text=True,
)
if env["DB_NAME"] not in dbs.stdout.splitlines():
    invoke([binpg / "createdb", *conn, env["DB_NAME"]], pg)

wlp = native / "liberty26/wlp"
server = wlp / "usr/servers/lab7"
(server / "apps").mkdir(parents=True, exist_ok=True)
(server / "jdbc").mkdir(exist_ok=True)
config = (
    (root / "backend/src/main/liberty/config/server.xml")
    .read_text()
    .replace('host="*"', 'host="127.0.0.1"')
)
config_path = server / "server.xml"
if not config_path.exists() or config_path.read_text() != config:
    config_path.write_text(config)
for src, folder in [(root/"backend/target/web_lab_3.war","apps"),(next((native/"jdbc").glob("postgresql*.jar")),"jdbc")]:
    dst = server / folder / src.name
    if not dst.exists() or dst.stat().st_mtime_ns != src.stat().st_mtime_ns:
        shutil.copy2(src, dst)
launch("java", 18137, [wlp / "bin/server", "run", "lab7"], native, env)
launch(
    "ollama",
    11437,
    [cache / "runtime/usr/bin/ollama", "serve"],
    cache,
    dict(
        env,
        OLLAMA_HOST="127.0.0.1:11437",
        OLLAMA_VULKAN="1",
        GGML_VK_VISIBLE_DEVICES="0",
        OLLAMA_MAX_LOADED_MODELS="2",
        OLLAMA_NUM_PARALLEL="1",
    ),
)
launch("realtime", 14037, ["node", "src/server.js"], root / "realtime", env)
standalone = root / "frontend/.next/standalone"
for target, source in [(standalone/".next/static",root/"frontend/.next/static"),(standalone/"public",root/"frontend/public")]:
    if not target.exists():
        target.symlink_to(source, target_is_directory=True)
launch("next",13037,["node","server.js"],standalone,dict(env,HOSTNAME="127.0.0.1",PORT="13037"))

nginx = run / "nginx.conf"
nginx.write_text("""
worker_processes 1;
error_log stderr warn;
pid nginx.pid;
events { worker_connections 512; }
http {
 access_log off;
 client_body_temp_path body;
 proxy_temp_path proxy;
 fastcgi_temp_path fastcgi;
 scgi_temp_path scgi;
 uwsgi_temp_path uwsgi;
 map $http_upgrade $connection_upgrade { default upgrade; '' close; }
 server {
  listen 127.0.0.1:18770;
  client_max_body_size 512m;
  proxy_http_version 1.1;
  proxy_set_header Host $http_host;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection $connection_upgrade;
  proxy_read_timeout 300s;
  location /internal/ { return 404; }
  location /realtime/ {proxy_request_buffering off; proxy_pass http://127.0.0.1:14037;}
  location /api/ {proxy_pass http://127.0.0.1:18137;}
  absolute_redirect off;
  location / {
   proxy_pass http://127.0.0.1:13037;
   proxy_redirect http://localhost:13037/ /;
   proxy_redirect http://127.0.0.1:13037/ /;
  }
 }
}
""")
launch(
    "nginx",
    18770,
    [
        binpg / "nginx",
        "-p",
        str(run) + "/",
        "-e",
        "stderr",
        "-c",
        nginx,
        "-g",
        "daemon off;",
    ],
    run,
    env,
)
invoke(
    [
        binpg / "nginx",
        "-p",
        str(run) + "/",
        "-e",
        "stderr",
        "-c",
        nginx,
        "-s",
        "reload",
    ],
    env,
)
print("http://127.0.0.1:18770/rag")
