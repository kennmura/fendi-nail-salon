"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Clock3, UserRound } from "lucide-react";
import { forgetAppointments, readRememberedAppointments, REMEMBERED_APPOINTMENTS_EVENT, REMEMBERED_APPOINTMENTS_KEY } from "@/lib/remembered-appointments";
import "./remembered-appointments.css";

type Appointment = {date:string;start:number;end:number;serviceName:string;staffName:string;canCancel:boolean};
type Saved = {token:string;appointment:Appointment;timezone:string};

function time(minutes:number) { return (Math.floor(minutes/60)%12||12)+":"+String(minutes%60).padStart(2,"0")+(minutes>=720?" PM":" AM"); }
function day(value:string) { return new Date(value+"T12:00:00Z").toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}); }

export default function RememberedAppointments({place}:{place:"home"|"booking"}) {
  const [items,setItems]=useState<Saved[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    let controller:AbortController|undefined;
    async function refresh() {
      controller?.abort();
      const tokens=readRememberedAppointments();
      if (!tokens.length) {setItems([]);setLoading(false);setError(false);return;}
      const current=new AbortController();controller=current;
      setLoading(true);setError(false);
      const results=await Promise.all(tokens.map(async token=>{
        try {
          const response=await fetch("/api/cancellations/lookup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),cache:"no-store",signal:current.signal});
          if (response.status===404) return {token,remove:true};
          if (!response.ok) return {token,error:true};
          const body=await response.json() as {appointment?:Appointment;timezone?:string};
          if (!body.appointment?.canCancel) return {token,remove:true};
          return {token,appointment:body.appointment,timezone:body.timezone??""};
        } catch { return {token,error:true}; }
      }));
      if (!active||current.signal.aborted) return;
      const stillSaved=new Set(readRememberedAppointments());
      const found=results.filter((result):result is Saved=>"appointment" in result && !!result.appointment && stillSaved.has(result.token));
      found.sort((a,b)=>a.appointment.date.localeCompare(b.appointment.date)||a.appointment.start-b.appointment.start);
      setItems(found);setLoading(false);setError(results.some(result=>"error" in result));
      const stale=results.filter(result=>"remove" in result && stillSaved.has(result.token)).map(result=>result.token);
      if (stale.length) forgetAppointments(stale);
    }
    const visible=()=>{if(document.visibilityState==="visible")void refresh();};
    const changed=(event:StorageEvent)=>{if(event.key===REMEMBERED_APPOINTMENTS_KEY||event.key===null)void refresh();};
    const update=()=>void refresh();
    void refresh();
    document.addEventListener("visibilitychange",visible);
    window.addEventListener("focus",update);
    window.addEventListener("storage",changed);
    window.addEventListener(REMEMBERED_APPOINTMENTS_EVENT,update);
    return ()=>{active=false;controller?.abort();document.removeEventListener("visibilitychange",visible);window.removeEventListener("focus",update);window.removeEventListener("storage",changed);window.removeEventListener(REMEMBERED_APPOINTMENTS_EVENT,update);};
  },[attempt]);
  if (!items.length&&!loading&&!error) return null;
  return <section className={"ra ra-"+place+(place==="home"?" bh-container":"")} aria-label="Your upcoming test bookings">
    <div className="ra-heading"><div><span>Saved on this browser</span><h2>Your upcoming test bookings</h2></div><a href="/book">Book another</a></div>
    {loading&&!items.length&&<p className="ra-status" role="status">Checking saved test bookings…</p>}
    {items.length>0&&<div className="ra-list">{items.map(({token,appointment,timezone})=><article className="ra-item" key={token}>
      <strong>{appointment.serviceName}</strong>
      <div className="ra-details"><span><CalendarDays size={16}/>{day(appointment.date)}</span><span><Clock3 size={16}/>{time(appointment.start)} – {time(appointment.end)}</span><span><UserRound size={16}/>{appointment.staffName}</span>{timezone&&<span>{timezone.replaceAll("_"," ")}</span>}</div>
      <div className="ra-actions"><a href={"/cancel#token="+token}>Manage or cancel</a></div>
    </article>)}</div>}
    {error&&<p className="ra-status" role="alert">Some saved appointments could not be checked. <button type="button" onClick={()=>setAttempt(value=>value+1)}>Try again</button></p>}
    <p className="ra-privacy">These test bookings appear only in this browser. Anyone using it can see and cancel them. Clearing this browser’s site data removes the saved list without cancelling the bookings.</p>
  </section>;
}
