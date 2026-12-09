import Link from "next/link";

// S13
export default function NotFound() {
    return (
        <main>
            <h1>Page not found</h1>
            <Link href="/login">Go to Opal</Link>
        </main>
    );
}
