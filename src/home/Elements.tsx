import { CalendarDays } from "lucide-react";
import { site } from "../config/site";

export function Spark() {
  return <svg aria-hidden="true" className="fn-spark" viewBox="0 0 32 32" fill="currentColor">
    <path d="M16 0C17.7 12.3 19.7 14.3 32 16C19.7 17.7 17.7 19.7 16 32C14.3 19.7 12.3 17.7 0 16C12.3 14.3 14.3 12.3 16 0Z"/>
  </svg>;
}

export function BookingLink({ outline = false }) {
  return <a className={"fn-button" + (outline ? " fn-outline" : "")} href={site.booking.href}>
    <CalendarDays aria-hidden size={19} />{site.booking.label}
  </a>;
}

export function Heading({data}:{data:{heading:string; emphasis:string}}) {
  return <h2>{data.heading} <em>{data.emphasis}</em></h2>;
}

export function SectionLabel({ index, children }: { index:number; children:string }) {
  return <div className="fn-label"><span>0{index}/06</span><span aria-hidden>—</span>{children}<i/><Spark/></div>;
}

export function Wordmark({ compact = false }) {
  return <a href="#home" className="fn-wordmark" aria-label={site.name + " home"}>
    {site.wordmark}{!compact && <span>{site.tagline}</span>}
  </a>;
}
