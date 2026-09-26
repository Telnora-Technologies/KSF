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
# --restart unless-stopped (R5): if the server itself ever reboots or the
# container crashes, Docker brings the app back up on its own instead of
# leaving it offline until someone notices and restarts it by hand.
sudo docker run -d --name ksfgeneral --network host --env-file .env --restart unless-stopped ksfgeneral

echo "✅ Deployment complete!"
sudo docker ps | grep ksfgeneral
sudo docker logs ksfgeneral --tail 10
