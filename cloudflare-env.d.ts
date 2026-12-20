declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BOOKING_EMBED_ORIGINS?: string;
    BOOKING_DEMO_DATA?: string;
    BOOKING_FENDI_PREVIEW?: string;
    BUCKET?: R2Bucket;
  }
}
