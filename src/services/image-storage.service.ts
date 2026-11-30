import { createClient } from "@supabase/supabase-js";

import { env } from "@/config/env";
import { ServiceException } from "@/util/exceptions/ServiceException";

export interface StoredImage {
  imageUrl: string;
  imageKey: string;
}

// The slice of the Supabase storage client this service uses, so tests can pass a fake.
export interface ImageBucket {
  upload(
    path: string,
    body: Uint8Array,
    options: { contentType: string; upsert: boolean },
  ): Promise<{ error: { message: string } | null }>;
  remove(paths: string[]): Promise<{ error: { message: string } | null }>;
  getPublicUrl(path: string): { data: { publicUrl: string } };
}

type SupabaseConfig = Pick<typeof env, "SUPABASE_URL" | "SUPABASE_SECRET_KEY" | "SUPABASE_BUCKET">;

export class ImageStorageService {
  constructor(
    private readonly config: SupabaseConfig = {
      SUPABASE_URL: env.SUPABASE_URL,
      SUPABASE_SECRET_KEY: env.SUPABASE_SECRET_KEY,
      SUPABASE_BUCKET: env.SUPABASE_BUCKET,
    },
    private readonly injectedBucket?: ImageBucket,
  ) {}

  async uploadImage(key: string, body: Uint8Array, contentType: string): Promise<StoredImage> {
    const bucket = this.bucket();
    // upsert false: a key is a fresh UUID, so a collision means something is wrong, not a retry.
    const { error } = await bucket.upload(key, body, { contentType, upsert: false });
    if (error) throw new ServiceException(`Image upload failed: ${error.message}`);

    // The bucket is public, so this URL is permanent and goes straight into the database.
    return { imageKey: key, imageUrl: bucket.getPublicUrl(key).data.publicUrl };
  }

  async deleteImage(imageKey: string): Promise<void> {
    const { error } = await this.bucket().remove([imageKey]);
    if (error) throw new ServiceException(`Image deletion failed: ${error.message}`);
  }

  private bucket(): ImageBucket {
    if (this.injectedBucket) return this.injectedBucket;

    const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_BUCKET } = this.config;
    if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !SUPABASE_BUCKET) {
      throw new ServiceException("Supabase storage is not configured");
    }
    // persistSession off: this runs on the server, where there is no browser session to keep.
    const client = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
      auth: { persistSession: false },
    });
    return client.storage.from(SUPABASE_BUCKET) as unknown as ImageBucket;
  }
}

export const imageStorageService = new ImageStorageService();
