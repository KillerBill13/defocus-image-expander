#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
lcms_root="${1:?Pass a local Little CMS 2 source directory}"
test -f "$lcms_root/include/lcms2.h"
mkdir -p .cache
emcc -O3 -I"$lcms_root/include" -DCMS_NO_REGISTER_KEYWORD -DCMS_NO_PTHREADS -DCMS_NO_FILE \
  scripts/cms-bridge.c "$lcms_root"/src/*.c -sMODULARIZE=1 -sEXPORT_NAME=makeLittleCMS \
  -sENVIRONMENT=worker -sSINGLE_FILE=1 -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=268435456 \
  -sEXPORTED_FUNCTIONS='["_malloc","_free","_df_open","_df_close","_df_buffer","_df_transform"]' \
  -sEXPORTED_RUNTIME_METHODS='["HEAPF64","HEAPU8"]' -sFILESYSTEM=0 -o .cache/lcms.js
cp "$lcms_root/COPYING" .cache/lcms.txt
node scripts/build.mjs --cms
