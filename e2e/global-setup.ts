import { prepareDatabase } from "../src/test/db-setup";
import { e2eDatabaseUrl } from "./env";

export default function globalSetup() {
    return prepareDatabase(e2eDatabaseUrl);
}
