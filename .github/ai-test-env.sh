#!/bin/bash
# 共通ハーネスの自動実装が、AIの動く前に呼ぶ。引数は、認証情報のファイル。出力が .github/ai-compose.yaml の AI_TEST_ENV に入る
set -euo pipefail
[ -z "${1:-}" ] || . "$1"
node --input-type=module -e '
  import { fetchTestEnv } from "./scripts/test-env.mts";
  console.log(JSON.stringify(fetchTestEnv()));
'
