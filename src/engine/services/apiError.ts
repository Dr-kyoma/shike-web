import type { ImportStatusData } from "@/api/types";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail?: Record<string, unknown> | null;
  readonly data?: Record<string, unknown> | null;
  readonly importStatus?: ImportStatusData | null;

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    extra?: {
      detail?: Record<string, unknown> | null;
      data?: Record<string, unknown> | null;
      status?: ImportStatusData | null;
    },
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.detail = extra?.detail;
    this.data = extra?.data;
    this.importStatus = extra?.status;
  }

  get isNeedsOverwrite(): boolean {
    return (
      this.status === 409 ||
      this.code === "NEEDS_OVERWRITE" ||
      Boolean(this.data && this.data.needs_overwrite)
    );
  }
}

export interface RequestOptions {
  signal?: AbortSignal;
}

export function checkAborted(opts?: RequestOptions): void {
  if (opts?.signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }
}
