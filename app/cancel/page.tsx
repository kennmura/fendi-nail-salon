import type { Metadata } from "next";
import { CancellationPage } from "@/components/CancellationPage";
import PreviewBanner from "@/components/PreviewBanner";
import { site } from "@/lib/site-data";

export const metadata: Metadata = {title:`Cancel appointment | ${site.name}`,robots:{index:false,follow:false}};
export default function Page() { return <><PreviewBanner /><CancellationPage /></>; }
