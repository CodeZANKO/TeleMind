set -eu
cd "$(dirname "$0")"
ESBUILD=./node_modules/.bin/esbuild
[ -x "$ESBUILD" ] || ESBUILD=../node_modules/.bin/esbuild
"$ESBUILD" frontend.js --bundle --minify --outfile=frontend.bundle.txt
"$ESBUILD" server.js --loader:.html=text --loader:.css=text --loader:.txt=text --platform=node --format=esm --bundle --minify --banner:js="import{createRequire}from'node:module';const __filename='/worker.js',__dirname='/',require=createRequire(import.meta.url);" --outfile=out.mjs
