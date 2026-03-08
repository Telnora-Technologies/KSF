#!/bin/bash
set -e

echo "📥 Syncing latest changes..."
git fetch origin
git reset --hard origin/master

echo "🛑 Stopping old container..."
sudo docker stop ksfgeneral || true
sudo docker rm ksfgeneral || true

echo "🔨 Building new image..."
sudo docker build -t ksfgeneral .

echo "🚀 Starting new container..."
sudo docker run -d --name ksfgeneral --network host ksfgeneral

echo "✅ Deployment complete!"
sudo docker ps | grep ksfgeneral
sudo docker logs ksfgeneral --tail 10

