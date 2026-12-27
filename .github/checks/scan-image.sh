#!/bin/bash
# 本番用のイメージに、修正版のある重大な脆弱性がないかを調べる
set -euo pipefail

status=0
for image in "$@"; do
  echo "== $image"
  # Dockerを操作する権限を渡さないように、イメージの中身だけを渡す
  docker save "$image" | docker run --rm -i -v trivy-cache:/root/.cache --entrypoint sh \
    aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36 -c '
    cat > /tmp/image.tar
    trivy image --input /tmp/image.tar --scanners vuln --ignore-unfixed \
      --severity HIGH,CRITICAL --exit-code 1 --no-progress --table-mode detailed' || status=1
done
exit "$status"
