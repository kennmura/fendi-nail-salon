"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { CalendarDays, CircleCheck, Clock3, UserRound } from "lucide-react";
import { site } from "@/lib/site-data";
import { BusinessBrand } from "./BusinessBrand";
import { forgetAppointments, rememberAppointment } from "@/lib/remembered-appointments";
import "./book.css";

type Appointment = {date:string;start:number;end:number;serviceName:string;staffName:string;status:string;canCancel:boolean};
type Lookup = {appointment:Appointment;timezone:string;preview:boolean};
function time(minutes:number) { return (Math.floor(minutes/60)%12||12)+":"+String(minutes%60).padStart(2,"0")+(minutes>=720?" PM":" AM"); }
async function call(action:"lookup"|"confirm",token:string) {
  const response=await fetch("/api/cancellations/"+action,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),cache:"no-store"});
  const result=await response.json().catch(()=>({})) as {error?:unknown};
  if (!response.ok) throw new Error(typeof result.error==="string"?result.error:"Please try again.");
  return result;
}

function subscribeToHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}
function readToken() {
  if (!window.location.hash && window.history.state?.fendiCancelled) return "cancelled";
  const value = new URLSearchParams(window.location.hash.slice(1)).get("token");
  return value === "cancelled" ? "" : (value ?? "");
}

export function CancellationPage() {
  const token = useSyncExternalStore(subscribeToHash, readToken, () => null);
  return <CancellationDetails key={token} token={token}/>;
}

function CancellationDetails({token}: {token:string|null}) {
  const [details,setDetails]=useState<Lookup|null>(null);
  const [loading,setLoading]=useState(token !== "");
  const [busy,setBusy]=useState(false);
  const [confirming,setConfirming]=useState(false);
  const [cancelled,setCancelled]=useState(token === "cancelled");
  const [error,setError]=useState("");
  useEffect(()=>{
    if (!token || token === "cancelled") return;
    let active=true;
    void call("lookup",token).then(result=>{if(active){const found=result as Lookup;setDetails(found);if(found.appointment.canCancel)rememberAppointment(token);}}).catch(err=>{if(active)setError(err.message);}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[token]);
  async function cancel() {
    if (!token||busy) return;
    setBusy(true);setError("");
    try {await call("confirm",token);forgetAppointments([token]);setCancelled(true);setConfirming(false);window.history.replaceState({fendiCancelled:true},"","/cancel");}
    catch(err) {setError(err instanceof Error?err.message:"Please try again.");}
    finally {setBusy(false);}
  }
  const appointment=details?.appointment;
  const day=appointment&&new Date(appointment.date+"T12:00:00Z").toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric",timeZone:"UTC"});
  return <div className="bf-public bf">
    <header className="bf-public-head"><Link prefetch={false} href="/" aria-label={site.name+" home"}><BusinessBrand name={site.name} fallback={site.name}/></Link><Link prefetch={false} href="/" className="bf-back-home">Back to website</Link></header>
    <main className="bf-public-main"><section className="bf-success" aria-live="polite">
      {cancelled ? <><span className="bf-success-icon"><CircleCheck size={32}/></span><h1>Test booking cancelled</h1><p>The time is available again. You can book another appointment whenever you’re ready.</p><div className="bf-cancel-actions"><Link prefetch={false} href="/book" className="bf-secondary">Book a new appointment</Link></div></> : loading ? <p>Loading appointment…</p> : <>
        <h1>Manage appointment</h1>
        {error&&<p className="bf-error" role="alert">{error}</p>}
        {!token&&<p>Open the private cancellation link from your booking confirmation to view your appointment.</p>}
        {appointment&&<><p>{details?.preview?"Fendi preview · test appointment":"Review the details before cancelling."}</p>
          <div className="bf-success-card"><strong>{appointment.serviceName}</strong><span><CalendarDays size={17}/>{day}</span><span><Clock3 size={17}/>{time(appointment.start)} – {time(appointment.end)}</span><span><UserRound size={17}/>{appointment.staffName}</span><span>{details?.timezone.replaceAll("_"," ")}</span></div>
          {appointment.canCancel ? confirming ? <><p>Cancel this appointment and release the time slot?</p><div className="bf-cancel-actions"><button type="button" className="bf-secondary" disabled={busy} onClick={()=>setConfirming(false)}>Keep appointment</button><button type="button" className="bf-secondary bf-danger" disabled={busy} onClick={cancel}>{busy?"Cancelling…":"Yes, cancel appointment"}</button></div></> : <div className="bf-cancel-actions"><button type="button" className="bf-secondary bf-danger" onClick={()=>setConfirming(true)}>Cancel appointment</button></div> : <p>This appointment can no longer be cancelled online. Please contact the shop.</p>}
        </>}
      </>}
    </section></main>
  </div>;
}
