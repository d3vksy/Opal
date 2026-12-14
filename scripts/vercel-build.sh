#!/bin/sh
# Vercel's build command (vercel.json). Production migrates its database
# before building. Previews get their own Neon branch from the Neon
# integration; for now they only log which Neon endpoint they use (the full host is redacted).
set -e

if [ "$VERCEL_ENV" = preview ]; then
    node -e 'for (const k of ["DATABASE_URL", "DATABASE_URL_UNPOOLED"]) console.log(k, process.env[k] ? new URL(process.env[k]).hostname.split(".")[0] : "unset")'
fi

if [ "$VERCEL_ENV" = production ]; then
    DATABASE_URL="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}" pnpm db:migrate
fi

pnpm build
