"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Bootstrap, Slot } from "@/lib/booking-types";

function addDays(day:string,count:number):string {
  const date=new Date(day+"T12:00:00Z"); date.setUTCDate(date.getUTCDate()+count);
  return date.toISOString().slice(0,10);
}
function addMonths(month:string,count:number):string {
  const date=new Date(month+"-01T12:00:00Z"); date.setUTCMonth(date.getUTCMonth()+count);
  return date.toISOString().slice(0,7);
}
function timeLabel(minute:number):string {
  const hour=Math.floor(minute/60);
  return (hour%12||12)+":"+String(minute%60).padStart(2,"0")+(hour<12?" am":" pm");
}
const weekdays=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

export default function StaffAvailability({staffId,staffName}:{staffId:string;staffName:string}) {
  const [data,setData]=useState<Bootstrap|null>(null);
  const [serviceId,setServiceId]=useState("");
  const [day,setDay]=useState("");
  const [month,setMonth]=useState("");
  const [slots,setSlots]=useState<Slot[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    fetch("/api/bootstrap?public=1",{signal:controller.signal,cache:"no-store"}).then(async response=>{
      if(!response.ok) throw new Error("Availability could not be loaded.");
      return response.json() as Promise<Bootstrap>;
    }).then(result=>{
      if(controller.signal.aborted) return;
      setError(""); setLoading(true); setData(result); setDay(result.today); setMonth(result.today.slice(0,7));
      setServiceId(result.services.find(service=>service.active&&service.staffIds.includes(staffId))?.id??"");
    }).catch(()=>{if(!controller.signal.aborted){setError("Availability could not be loaded. Please try again.");setLoading(false);}});
    return ()=>controller.abort();
  },[staffId,retry]);
  const services=useMemo(()=>data?.services.filter(service=>service.active&&service.staffIds.includes(staffId))??[],[data,staffId]);
  useEffect(()=>{
    if(!data||!day||!serviceId) return;
    const controller=new AbortController();
    fetch("/api/slots?"+new URLSearchParams({date:day,serviceId,public:"1"}),{signal:controller.signal,cache:"no-store"}).then(async response=>{
      if(!response.ok) throw new Error("Times could not be loaded.");
      return response.json() as Promise<{slots:Slot[]}>;
    }).then(result=>{if(!controller.signal.aborted){setSlots(result.slots.filter(slot=>slot.staffId===staffId).sort((a,b)=>a.start-b.start));setLoading(false);}})
      .catch(()=>{if(!controller.signal.aborted){setSlots([]);setError("Times could not be loaded. Please choose the date again.");setLoading(false);}});
    return ()=>controller.abort();
  },[data,day,serviceId,staffId,retry]);
  if(data && !services.length) return <div className="bh-availability" role="status">No services are available for this artist.</div>;
  if(!data) return <div className="bh-availability" role="status">{error?<>{error} <button type="button" onClick={()=>setRetry(value=>value+1)}>Retry</button></>:"Loading calendar…"}</div>;
  const today=data.today, max=addDays(today,365);
  const first=new Date(month+"-01T12:00:00Z").getUTCDay();
  const days=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
  const prev=addMonths(month,-1), next=addMonths(month,1);
  const selectedLabel=new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"long",month:"long",day:"numeric"}).format(new Date(day+"T12:00:00Z"));
  return <div className="bh-availability">
    <label className="bh-availability-service">Service<select value={serviceId} onChange={event=>{setLoading(true);setError("");setServiceId(event.target.value);}}>{services.map(service=><option key={service.id} value={service.id}>{service.name} · {service.duration} min</option>)}</select></label>
    <div className="bh-availability-layout"><div className="bh-month" aria-label={staffName+" availability calendar"}>
      <div className="bh-month-head"><strong>{new Intl.DateTimeFormat("en-US",{timeZone:"UTC",month:"long",year:"numeric"}).format(new Date(month+"-01T12:00:00Z"))}</strong><div><button type="button" aria-label="Previous month" disabled={prev<today.slice(0,7)} onClick={()=>setMonth(prev)}><ChevronLeft size={18}/></button><button type="button" aria-label="Next month" disabled={next>max.slice(0,7)} onClick={()=>setMonth(next)}><ChevronRight size={18}/></button></div></div>
      <div className="bh-month-grid">{weekdays.map(label=><span key={label}>{label}</span>)}{Array.from({length:first},(_,index)=><i key={"blank-"+index}/>)}{Array.from({length:days},(_,index)=>{
        const date=month+"-"+String(index+1).padStart(2,"0");
        return <button type="button" key={date} disabled={date<today||date>max} aria-pressed={date===day} aria-label={new Intl.DateTimeFormat("en-US",{timeZone:"UTC",weekday:"long",month:"long",day:"numeric",year:"numeric"}).format(new Date(date+"T12:00:00Z"))} onClick={()=>{if (day !== date) {setLoading(true);setError("");setDay(date);}}}>{index+1}</button>;
      })}</div>
    </div><div className="bh-availability-times"><h3>{selectedLabel}</h3><p>Available times with {staffName} · {data.settings.timezone.replaceAll("_"," ")}</p>
      {error?<p role="alert">{error} <button type="button" onClick={()=>setRetry(value=>value+1)}>Retry</button></p>:loading?<p role="status">Checking open times…</p>:slots.length?<div className="bh-time-grid">{slots.map(slot=><a key={slot.start} href={"/book?"+new URLSearchParams({staff:staffId,service:serviceId,date:day,time:String(slot.start)})}>{timeLabel(slot.start)}</a>)}</div>:<p>No open times on this date. Choose another day.</p>}
    </div></div>
  </div>;
}
