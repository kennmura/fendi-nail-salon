"use client";

import { SiteImage } from "@/components/SiteImage";
import { useEffect, useState } from "react";

type BrandProps = {
  name?: string;
  logoUrl?: string;
  fallback?: string;
  className?: string;
};

export function BusinessBrand({ name, logoUrl, fallback = "Booking", className = "" }: BrandProps) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const label = name?.trim() || fallback;
  return <span className={`business-brand ${className}`}>
    {logoUrl && logoUrl !== failedUrl
      ? <SiteImage loading="eager" key={logoUrl} className="business-logo" src={logoUrl} alt={label} onError={() => setFailedUrl(logoUrl)} />
      : <span className="business-name">{label}</span>}
  </span>;
}

export function useBusinessTitle(page: string, name?: string) {
  useEffect(() => {
    document.title = name?.trim() ? `${page} · ${name.trim()}` : page;
  }, [page, name]);
}
