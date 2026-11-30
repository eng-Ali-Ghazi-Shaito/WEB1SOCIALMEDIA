import { describe, expect, it, vi } from "vitest";
import { ImageStorageService, type ImageBucket } from "./image-storage.service";

const config = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_SECRET_KEY: "test-secret",
  SUPABASE_BUCKET: "posts",
};

function fakeBucket(overrides: Partial<ImageBucket> = {}): ImageBucket {
  return {
    upload: vi.fn().mockResolvedValue({ error: null }),
    remove: vi.fn().mockResolvedValue({ error: null }),
    getPublicUrl: vi.fn().mockReturnValue({
      data: { publicUrl: "https://test.supabase.co/storage/v1/object/public/posts/key.jpg" },
    }),
    ...overrides,
  };
}

describe("ImageStorageService", () => {
  it("uploads the bytes and returns the public URL", async () => {
    const bucket = fakeBucket();
    const bytes = new Uint8Array([1, 2, 3]);

    const stored = await new ImageStorageService(config, bucket).uploadImage(
      "user/key.jpg",
      bytes,
      "image/jpeg",
    );

    expect(bucket.upload).toHaveBeenCalledWith("user/key.jpg", bytes, {
      contentType: "image/jpeg",
      upsert: false,
    });
    expect(stored).toEqual({
      imageKey: "user/key.jpg",
      imageUrl: "https://test.supabase.co/storage/v1/object/public/posts/key.jpg",
    });
  });

  it("fails when the upload is rejected", async () => {
    const bucket = fakeBucket({ upload: vi.fn().mockResolvedValue({ error: { message: "nope" } }) });

    await expect(
      new ImageStorageService(config, bucket).uploadImage("k", new Uint8Array([1]), "image/png"),
    ).rejects.toThrow("Image upload failed: nope");
  });

  it("deletes by the stored key", async () => {
    const bucket = fakeBucket();
    await new ImageStorageService(config, bucket).deleteImage("user/key.jpg");
    expect(bucket.remove).toHaveBeenCalledWith(["user/key.jpg"]);
  });

  it("fails when storage is not configured", async () => {
    const empty = { SUPABASE_URL: undefined, SUPABASE_SECRET_KEY: undefined, SUPABASE_BUCKET: undefined };
    await expect(new ImageStorageService(empty).deleteImage("k")).rejects.toThrow(
      "Supabase storage is not configured",
    );
  });
});
