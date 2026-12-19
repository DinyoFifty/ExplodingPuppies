declare namespace Cloudflare {
  interface Env {
    GAME_DRAIN?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
  }
}
