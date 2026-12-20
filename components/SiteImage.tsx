import type { ComponentPropsWithoutRef } from "react";

type Props = ComponentPropsWithoutRef<"img"> & { alt: string; src: string };

// The booking worker serves validated uploads directly with no-store headers.
// A cached optimizer would keep showing old photos after an admin replacement.
export function SiteImage({ alt, loading = "lazy", ...props }: Props) {
  // eslint-disable-next-line @next/next/no-img-element -- also supports local file previews
  return <img decoding="async" loading={loading} alt={alt} {...props} />;
}
