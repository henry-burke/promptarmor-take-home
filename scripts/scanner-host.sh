#!/bin/bash
# Injected into a new Ubuntu ARM VM. No GitHub or Vercel credentials.
set -euo pipefail
umask 077
install -d -m 700 /etc/clearpath
printf 'SCANNER_TOKEN=%s\n' '__TOKEN__' >/etc/clearpath/secret
base64 -d >/opt/scanner.mjs <<'JS'
__SCANNER__
JS
chmod 644 /opt/scanner.mjs
cat >/usr/local/sbin/install-scanner <<'INSTALL'
#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get -o Acquire::Retries=3 update
apt-get -o Acquire::Retries=3 -y --no-install-recommends install clamav-daemon clamav-freshclam nodejs nginx openssl iptables-persistent
systemctl enable --now clamav-freshclam
# Never accept requests with an empty signature database.
until compgen -G '/var/lib/clamav/daily.c[vl]d' >/dev/null; do sleep 10; done
systemctl enable --now clamav-daemon
if ! id clearpath >/dev/null 2>&1; then useradd --system --no-create-home --shell /usr/sbin/nologin clearpath; fi
cat >/etc/systemd/system/clearpath.service <<'UNIT'
[Unit]
After=clamav-daemon.service
Wants=clamav-daemon.service
[Service]
User=clearpath
SupplementaryGroups=clamav
EnvironmentFile=/etc/clearpath/secret
ExecStart=/usr/bin/node /opt/scanner.mjs
Restart=always
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
IPAddressDeny=any
IPAddressAllow=localhost
MemoryMax=384M
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now clearpath
cd /etc/clearpath
if ! test -s cert.pem; then
  openssl req -x509 -newkey rsa:3072 -nodes -days 730 -keyout key.pem -out cert.pem -subj /CN=scanner.invalid -addext subjectAltName=DNS:scanner.invalid
fi
# Only the public certificate and its authentication tag are served here.
install -d -m 755 /var/www/scanner
node <<'NODE'
const fs = require('fs'), crypto = require('crypto');
const certificate=fs.readFileSync('cert.pem','utf8');
const token=fs.readFileSync('secret','utf8').trim().split('=')[1];
const proof=crypto.createHmac('sha256',token).update(certificate).digest('hex');
fs.writeFileSync('/var/www/scanner/identity',JSON.stringify({certificate,proof}),{mode:0o644});
NODE
chmod 644 /var/www/scanner/identity
unlink /etc/nginx/sites-enabled/default 2>/dev/null || true
cat >/etc/nginx/conf.d/scanner.conf <<'NGINX'
limit_req_zone $binary_remote_addr zone=scans:1m rate=3r/s;
limit_conn_zone $server_name zone=total:1m;
server {
  listen 443 ssl;
  server_name scanner.invalid;
  ssl_certificate /etc/clearpath/cert.pem;
  ssl_certificate_key /etc/clearpath/key.pem;
  access_log off;
  client_max_body_size 5m;
  client_body_timeout 10s;
  limit_req zone=scans burst=8 nodelay;
  limit_conn total 12;
  location = /identity { root /var/www/scanner; }
  location = /scan {
    proxy_request_buffering off;
    proxy_http_version 1.1;
    proxy_pass http://127.0.0.1:8787;
  }
  location / { return 404; }
}
NGINX
nginx -t
systemctl enable nginx
systemctl restart nginx
iptables -C INPUT -p tcp --dport 443 -j ACCEPT || iptables -I INPUT -p tcp --dport 443 -j ACCEPT
# Keep instance metadata (including cloud-init data) away from service users.
iptables -C OUTPUT -d 169.254.169.254 -p tcp --dport 80 -m owner ! --uid-owner 0 -j REJECT || iptables -I OUTPUT -d 169.254.169.254 -p tcp --dport 80 -m owner ! --uid-owner 0 -j REJECT
netfilter-persistent save
touch /etc/clearpath/ready
INSTALL
chmod 700 /usr/local/sbin/install-scanner
cat >/etc/systemd/system/install-scanner.service <<'UNIT'
[Unit]
After=network-online.target
Wants=network-online.target
ConditionPathExists=!/etc/clearpath/ready
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/install-scanner
Restart=on-failure
RestartSec=180
TimeoutStartSec=1200
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now --no-block install-scanner.service
