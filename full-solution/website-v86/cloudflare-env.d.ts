declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    /** Comma-separated account IDs or emails allowed in. Empty = nobody (production). */
    ISLAND_ALLOWED_ACCOUNTS?: string;
  }
}
