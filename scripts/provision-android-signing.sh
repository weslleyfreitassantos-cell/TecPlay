#!/bin/sh
# Run on the Docker host. Creates a new identity for new applications only.
set -eu
dir=/srv/grupotec/techplay/signing
image=${1:?Provide the Android worker image}
backup_cert=/srv/grupotec/techplay/releases/tecplay-996ab0c/backup-public.pem
test -f "$backup_cert"
if [ -e "$dir" ]; then
  echo "Signing directory already exists; refusing to replace it." >&2
  exit 1
fi
install -d -m 700 "$dir"
docker run --rm -i --user 0 --mount "type=bind,source=$dir,target=/signing" "$image" sh -s <<'INNER'
set -eu
umask 077
TP_PASS="$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")"
export TP_PASS
keytool -genkeypair -alias tecplay-release -keyalg RSA -keysize 3072 -validity 10000 \
  -dname "CN=TecPlay Android Release" -keystore /signing/release.jks \
  -storepass:env TP_PASS -keypass:env TP_PASS >/dev/null 2>&1
printf 'storeFile=/run/tecplay-signing/release.jks\nstorePassword=%s\nkeyAlias=tecplay-release\nkeyPassword=%s\n' "$TP_PASS" "$TP_PASS" > /signing/signing.properties
keytool -exportcert -alias tecplay-release -keystore /signing/release.jks -storepass:env TP_PASS 2>/dev/null | sha256sum | cut -d ' ' -f 1 > /signing/certificate.sha256
unset TP_PASS
chown root:1000 /signing /signing/*
chmod 750 /signing
chmod 640 /signing/*
INNER
backup=/srv/grupotec/techplay/backups/android-signing
install -d -m 700 "$backup"
tar -czf - -C "$dir" . | openssl cms -encrypt -binary -aes256 -recip "$backup_cert" -outform DER -out "$backup/signing.cms"
chmod 600 "$backup/signing.cms"
sha256sum "$backup/signing.cms" > "$backup/SHA256SUMS"
echo "New signing identity provisioned and encrypted backup created."
