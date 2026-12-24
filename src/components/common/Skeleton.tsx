import type { HTMLAttributes } from "react";
import { cn } from "@/utils/cn";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  rounded?: "sm" | "md" | "lg" | "full";
}

const ROUNDED_MAP = {
  sm: "rounded-[4px]",
  md: "rounded-md",
  lg: "rounded-xl",
  full: "rounded-full",
};

export function Skeleton({ rounded = "md", className, ...rest }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn("skeleton-shimmer", ROUNDED_MAP[rounded], className)}
      {...rest}
    />
  );
}

export function SkeletonRows({ count = 6 }: { count?: number }) {
  return (
    <div className="space-y-2.5" aria-busy="true" aria-label="正在加载数据">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3"
        >
          <Skeleton className="h-4 w-20 shrink-0" />
          <Skeleton className="h-4 flex-1 max-w-[220px]" />
          <Skeleton className="h-4 w-12 shrink-0" />
          <Skeleton className="h-4 w-28 shrink-0 hidden sm:block" />
          <Skeleton className="h-7 w-20 shrink-0 ml-auto" />
        </div>
      ))}
    </div>
  );
}
