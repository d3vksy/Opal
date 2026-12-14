// Creates a test database when it is missing and brings it to the latest
// migration. The Vitest global setup (URL from vitest.config.mts) and the
// Playwright one (e2e/global-setup.ts) both use it.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

export async function prepareDatabase(databaseUrl: string) {
    const url = new URL(databaseUrl);
    const name = url.pathname.slice(1);
    const server = new URL(url);
    server.pathname = "/postgres";
    const admin = postgres(server.href, { max: 1, onnotice: () => {} });
    try {
        const [found] =
            await admin`select 1 from pg_database where datname = ${name}`;
        if (!found) await admin.unsafe(`create database "${name}"`);
    } finally {
        await admin.end();
    }
    const client = postgres(url.href, { max: 1, onnotice: () => {} });
    try {
        await migrate(drizzle(client), { migrationsFolder: "drizzle" });
    } finally {
        await client.end();
    }
}

export default function setup() {
    return prepareDatabase(process.env.TEST_DATABASE_URL!);
}
