#!/bin/sh
# Vercel's build command (vercel.json): migrate the database, then build.
# Production uses the main Neon branch. Each preview gets its own Neon
# branch from the Neon integration, which replaces the DATABASE_URL*
# variables for that deployment, so previews never touch production data.
set -e

case "$VERCEL_ENV" in
production | preview)
    DATABASE_URL="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}" pnpm db:migrate
    ;;
esac

pnpm build
