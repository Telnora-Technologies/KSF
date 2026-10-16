#!/bin/bash
set -e

echo "📥 Syncing latest changes..."
git fetch origin
# priver is this project's real, current branch (confirmed against the
# remote's own default branch, 2026-09-24) - deploying from "master" here
# used to ship a version of the app that was 42 real commits out of date
# (tracker item R5).
git reset --hard origin/priver

echo "🔨 Building new image..."
# Built BEFORE anything old is touched (R5): if the build fails, `set -e`
# stops the script right here and the old container is still running,
# untouched - the app never goes offline just because a new build failed.
sudo docker build -t ksfgeneral .

echo "🛑 Stopping old container..."
sudo docker stop ksfgeneral || true
sudo docker rm ksfgeneral || true

echo "🚀 Starting new container..."
# Real secrets are no longer baked into the image (R4) - supplied here at
# container-start time instead, from the real .env file already on this
# server. Nothing else about how the app runs changes.
# Docker's own --env-file reader doesn't strip quotes or inline "# comments"
# the way a shell does, and this .env relies on both - feeding it directly
# silently corrupted values (e.g. REDIS_ADDR came through as the literal
# text "127.0.0.1:6379" with the quote marks baked in) and once crashed the
# app outright on a bad DB_PASSWORD. Sourcing it in bash first and writing
# back out with `env` guarantees Docker only ever sees plain, already-parsed
# KEY=VALUE lines.
set -a
source .env
set +a
env | grep -E '^(ENVIRONMENT|PORT|DB_|REDIS_|S3_|AWS_|AI_|CORS_|SMTP_|FINANCE_)' > /tmp/ksf-clean.env
# --restart unless-stopped (R5): if the server itself ever reboots or the
# container crashes, Docker brings the app back up on its own instead of
# leaving it offline until someone notices and restarts it by hand.
#
# Web push notifications: if the Firebase service-account file has been put on
# this server at ~/ksf-secrets/firebase.json (outside the repo and the image,
# never committed), mount it read-only into the container and point the app at
# it. Without the file the app starts exactly as before, web push just stays off.
EXTRA_ARGS=()
if [ -f "$HOME/ksf-secrets/firebase.json" ]; then
  echo "FIREBASE_SERVICE_ACCOUNT_PATH=/secrets/firebase.json" >> /tmp/ksf-clean.env
  EXTRA_ARGS+=(-v "$HOME/ksf-secrets/firebase.json:/secrets/firebase.json:ro")
fi
sudo docker run -d --name ksfgeneral --network host --env-file /tmp/ksf-clean.env "${EXTRA_ARGS[@]}" --restart unless-stopped ksfgeneral

echo "✅ Deployment complete!"
sudo docker ps | grep ksfgeneral
sudo docker logs ksfgeneral --tail 10
