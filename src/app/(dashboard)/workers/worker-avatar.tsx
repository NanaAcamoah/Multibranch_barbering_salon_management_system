import { UserRound } from "lucide-react";
import Image from "next/image";

export function WorkerAvatar({ src, size = 40 }: { src?: string; size?: 40 | 64 }) {
  const sizeClass = size === 64 ? "size-16" : "size-10";
  return (
    <span
      className={`bg-muted text-muted-foreground inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${sizeClass}`}
    >
      {src ? (
        <Image
          alt=""
          src={src}
          width={size}
          height={size}
          unoptimized
          className="size-full object-cover"
        />
      ) : (
        <UserRound className="size-5" aria-hidden="true" />
      )}
    </span>
  );
}
