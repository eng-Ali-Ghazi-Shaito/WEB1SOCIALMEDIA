import type { z } from "zod";

import type { createdAtPageQuerySchema } from "@/validations/common";

export type CreatedAtPageQuery = z.infer<typeof createdAtPageQuerySchema>;
export type CreatedAtCursor = NonNullable<CreatedAtPageQuery["cursor"]>;
