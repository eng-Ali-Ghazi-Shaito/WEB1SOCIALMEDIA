import type { CreatedAtPageQuery } from "@/types/pagination.types";
import { BadRequestException } from "@/util/exceptions/http/BadRequestException";
import { createdAtPageQuerySchema, toFieldErrors } from "@/validations/common";

export function readPageQuery(searchParams: URLSearchParams): CreatedAtPageQuery {
  if (searchParams.getAll("cursor").length > 1) {
    throw new BadRequestException("Invalid pagination query", { cursor: ["Supply only one cursor"] });
  }

  const parsed = createdAtPageQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!parsed.success) {
    throw new BadRequestException("Invalid pagination query", toFieldErrors(parsed.error));
  }
  return parsed.data;
}
