// Vitest global setup: creates the test database when it is missing and
// brings it to the latest migration. vitest.config.mts sets the URL.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

export default async function setup() {
    const url = new URL(process.env.TEST_DATABASE_URL!);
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
