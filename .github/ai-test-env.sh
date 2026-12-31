#!/bin/bash
# 共通ハーネスの自動実装が、AIの動く前に呼ぶ。出力が .github/ai-compose.yaml の AI_TEST_ENV に入る
set -euo pipefail
node --input-type=module -e '
  import { fetchTestEnv } from "./scripts/test-env.mts";
  console.log(JSON.stringify(fetchTestEnv()));
'
