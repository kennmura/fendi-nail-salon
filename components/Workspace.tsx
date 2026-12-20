'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarCheck2, CalendarDays, Check, ChevronRight, ClipboardList, Clock3, LockKeyhole, ExternalLink, ImageIcon, Menu, Plus, Layers3, Settings2, UsersRound, X } from 'lucide-react';
import type { Bootstrap, Booking } from '../lib/booking-types';
import CalendarWorkspace from './CalendarWorkspace';
import { BusinessBrand, useBusinessTitle } from './BusinessBrand';
import { adminFetch, adminAccessLost, adminConnectionLost } from './AdminAccess';
import Appointments, { AppointmentDetails } from './Appointments';
import Management from './Management';
import WebsiteContent from './WebsiteContent';
import { AdminBookingDialog } from './BookFlow';

const navigation = [
  { key: 'calendar', label: 'Calendar', icon: CalendarDays },
  { key: 'appointments', label: 'Appointments', icon: ClipboardList },
  { key: 'team', label: 'Team', icon: UsersRound },
  { key: 'website', label: 'Website', icon: ImageIcon },
  { key: 'services', label: 'Services', icon: Layers3 },
  { key: 'availability', label: 'Availability', icon: Clock3 },
  { key: 'settings', label: 'Settings', icon: Settings2 },
] as const;
type Section = typeof navigation[number]['key'];
type Draft = {date: string; staffId?: string; start?: number};

function weekOf(date: string) {
  const sunday = new Date(`${date}T12:00:00Z`);
  sunday.setUTCDate(sunday.getUTCDate() - sunday.getUTCDay());
  const saturday = new Date(sunday);
  saturday.setUTCDate(sunday.getUTCDate() + 6);
  return [sunday, saturday].map(d => d.toISOString().slice(0, 10));
}

function activeSection():Section {
  return navigation.find(n => `#${n.key}` === window.location.hash)?.key || 'calendar';
}

function Summary({data, date, bookings}:{data:Bootstrap; date:string; bookings:Booking[]}) {
  const scheduled = bookings.filter(b => b.date === date && b.status !== 'cancelled');
  const total = scheduled.reduce((time,b) => time + b.end - b.start, 0);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const staffCount = data.staff.filter(member => member.active && (Object.hasOwn(member.overrides,date) ? member.overrides[date] : member.weekly[weekday])).length;
  const stats = [
    {label:'Appointments', value:String(scheduled.length), icon:CalendarCheck2, color:'mint'},
    {label:'Booked hours', value:`${Number((total/60).toFixed(2))}`, unit:'h', icon:Clock3, color:'sky'},
    {label:'Available staff', value:String(staffCount), icon:UsersRound, color:'violet'},
  ];
  return <div className="ws-stats">{stats.map(stat => <div className="ws-stat" key={stat.label}><div className={`ws-stat-icon ${stat.color}`}><stat.icon size={24} strokeWidth={1.8}/></div><div><div className="ws-stat-label">{stat.label}</div><div className="ws-stat-value">{stat.value}<span>{stat.unit}</span></div></div></div>)}</div>;
}

const emptyBookings:Booking[] = [];

export default function Workspace({ expiresAt }: { expiresAt?: number } = {}) {
  const [section,setSection] = useState<Section>('calendar');
  const [mobileNav,setMobileNav] = useState(false);
  const [data,setData] = useState<Bootstrap | null>(null);
  const [date,setDate] = useState('');
  const [week,setWeek] = useState<{start:string;bookings:Booking[]}>();
  const [version,setVersion] = useState(0);
  const [draft,setDraft] = useState<Draft | null>(null);
  const [detail,setDetail] = useState<Booking | null>(null);
  const [toast,setToast] = useState('');
  const [mask,setMask] = useState<"checking" | "locking" | "offline" | "lock-error" | null>(null);
  const blocked = useRef(false);
  const authChannel = useRef<BroadcastChannel | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mobileMenuButton = useRef<HTMLButtonElement>(null);
  const today = data?.today || '';
  const currentDate = date || today;
  const [from,to] = currentDate ? weekOf(currentDate) : ['',''];
  const bookings = week?.start === from ? week.bookings : emptyBookings;
  const info = navigation.find(s => s.key === section)!;
  const reload = useCallback(() => setVersion(v => v+1), []);
  const notify = useCallback((message:string) => {
    clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = setTimeout(() => setToast(''),4000);
  },[]);

  const protect = useCallback((reason: "checking" | "locking" | "offline" | "lock-error") => {
    blocked.current = true;
    setMask(reason);
    setData(null); setWeek(undefined); setDraft(null); setDetail(null);
    setToast(''); setDate(''); setMobileNav(false);
  }, []);
  const recheck = useCallback(() => {
    protect("checking");
    window.location.replace("/admin");
  }, [protect]);

  async function lockWorkspace() {
    protect("locking");
    try {
      const response = await fetch("/api/admin/logout", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: "{}",
      });
      if (!response.ok && response.status !== 401 && response.status !== 403) throw new Error();
      authChannel.current?.postMessage("locked");
      recheck();
    } catch { protect("lock-error"); }
  }

  useEffect(() => {
    const disconnected = () => { if (!blocked.current) protect("offline"); };
    window.addEventListener(adminAccessLost, recheck);
    window.addEventListener(adminConnectionLost, disconnected);
    function restored(event: PageTransitionEvent) { if (event.persisted) recheck(); }
    window.addEventListener("pageshow", restored);
    if ("BroadcastChannel" in window) {
      authChannel.current = new BroadcastChannel("forma-admin-session");
      authChannel.current.onmessage = e => { if (e.data === "locked") recheck(); };
    }
    const expiry = expiresAt ? window.setTimeout(recheck, Math.max(0, expiresAt - Date.now())) : undefined;
    return () => {
      clearTimeout(expiry);
      window.removeEventListener(adminAccessLost, recheck);
      window.removeEventListener(adminConnectionLost, disconnected);
      window.removeEventListener("pageshow", restored);
      authChannel.current?.close(); authChannel.current = null;
    };
  }, [expiresAt, recheck, protect]);
  useEffect(() => {
    const update = () => { setSection(activeSection()); setMobileNav(false); };
    update();
    window.addEventListener('hashchange',update);
    return () => {window.removeEventListener('hashchange',update); clearTimeout(toastTimer.current);};
  },[]);
  useEffect(() => {
    if(!mobileNav) return;
    const close = (e:KeyboardEvent) => {if(e.key==='Escape') {setMobileNav(false); mobileMenuButton.current?.focus();}};
    window.addEventListener('keydown',close);
    return () => window.removeEventListener('keydown',close);
  },[mobileNav]);
  useEffect(() => {
    const controller = new AbortController();
    adminFetch('/api/bootstrap',{signal:controller.signal}).then(async r => {
      if(!r.ok) throw new Error('Your workspace could not be loaded.');
      const next: Bootstrap = await r.json();
      if (controller.signal.aborted || blocked.current) return;
      if (!next.isAdmin) { recheck(); return; }
      setData(next);
    }).catch(() => {if(!controller.signal.aborted && !blocked.current) protect('offline');});
    return () => controller.abort();
  },[version,protect,recheck]);
  useEffect(() => {
    if(!data?.isAdmin || !from) return;
    const controller = new AbortController();
    async function load() {
      try {
        const r = await adminFetch(`/api/bookings?from=${from}&to=${to}`,{signal:controller.signal});
        if(!r.ok) throw new Error('Your appointments could not be loaded.');
        const payload = await r.json() as {bookings:Booking[]};
        if(!controller.signal.aborted && !blocked.current) setWeek({start:from,bookings:payload.bookings});
      } catch {if(!controller.signal.aborted && !blocked.current) protect('offline');}
    }
    void load();
    const refreshVisible = () => {if(document.visibilityState==='visible' && !blocked.current) void load();};
    const timer=setInterval(refreshVisible,60000);
    document.addEventListener('visibilitychange', refreshVisible);
    window.addEventListener('focus', refreshVisible);
    return () => {controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange',refreshVisible); window.removeEventListener('focus',refreshVisible);};
  },[data?.isAdmin,from,to,version,protect]);
  const name=data?.identity?.name || data?.settings.name || 'Workspace';
  const initials=name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0].toUpperCase()).join('');
  const company = data?.settings.name;
  const logoUrl = data?.settings.logoUrl;
  useBusinessTitle(mask ? 'Admin workspace' : info.label, company);

  if (mask) return <main className="aa-page"><section className="aa-card aa-lock-message">
    <div className="aa-icon"><LockKeyhole size={26}/></div>
    {mask === "offline" ? <><h1>Connection interrupted</h1><p>Your workspace is hidden. Reconnect to check your access and reload the calendar.</p><button className="aa-action" onClick={recheck}>Reconnect</button></> :
      mask === "lock-error" ? <><h1>Couldn’t finish locking</h1><p>The workspace is hidden on this tab. Reconnect and try again to end the session.</p><button className="aa-action" onClick={lockWorkspace}>Retry lock</button></> :
      <p role="status">{mask === "locking" ? "Locking workspace…" : "Checking workspace access…"}</p>}
  </section></main>;
  return <div className="ws-shell">
    {mobileNav && <button className="ws-backdrop" aria-label="Close navigation" onClick={()=>setMobileNav(false)}/>}
    <aside className={`ws-sidebar${mobileNav?' is-open':''}`} aria-label="Main navigation">
      <a className="ws-home" href="#calendar" onClick={()=>setMobileNav(false)} aria-label={company ? `${company} calendar` : "Workspace calendar"}><BusinessBrand name={company} logoUrl={logoUrl} fallback="Workspace" className="ws-business-brand"/></a>
      <nav>{navigation.map(item=><a key={item.key} href={`#${item.key}`} className={`ws-nav-item${section===item.key?' selected':''}`} aria-current={section===item.key?'page':undefined} onClick={()=>setMobileNav(false)}><item.icon size={19} strokeWidth={1.75}/><span>{item.label}</span></a>)}</nav>
      <div className="ws-user"><span className="ws-avatar">{initials}</span><div><strong>{name}</strong><small>Workspace admin</small></div></div>
      <button className="ws-lock-control" onClick={lockWorkspace}><LockKeyhole size={16} aria-hidden="true"/>Lock workspace</button>
    </aside>
    <div className="ws-right"><header className="ws-topbar"><div className="ws-breadcrumb"><button ref={mobileMenuButton} className="ws-menu-button" aria-label="Open navigation" aria-expanded={mobileNav} onClick={()=>setMobileNav(true)}><Menu size={21}/></button><span className="ws-desktop-crumb">Workspace</span><BusinessBrand name={company} logoUrl={logoUrl} fallback="Workspace" className="ws-mobile-brand"/><ChevronRight size={15}/><strong>{info.label}</strong></div><a className="ws-book-link" href="/book" target="_blank" rel="noreferrer"><ExternalLink size={15}/> Booking page</a></header>
      <main className="ws-main"><div className="ws-content">
        {section==='calendar'||section==='appointments' ? <>
          <div className="ws-page-head"><div><h1>{info.label}</h1><p>{section==='calendar'?'Manage your team’s schedule and appointments.':'Find bookings and manage appointment details.'}</p></div><button className="ws-primary" disabled={!data || !currentDate} onClick={()=>setDraft({date:currentDate})}><Plus size={19}/>New appointment</button></div>
          {data && currentDate ? <>{section==='calendar' ? <><Summary data={data} date={currentDate} bookings={bookings}/><CalendarWorkspace data={{...data,bookings}} date={currentDate} setDate={setDate} onCreate={setDraft} onOpen={setDetail}/></> : <Appointments data={{...data,bookings}} date={currentDate} setDate={setDate} onOpen={setDetail}/>}</> : <p className="ws-loading" role="status">Loading your schedule…</p>}
        </> : data ? section === 'website' ? <WebsiteContent data={data} notify={notify}/> : <Management key={section} section={section} data={data} onRefresh={reload} notify={notify}/> : <p className="ws-loading">Loading workspace…</p>}
      </div></main>
    </div>
    {data && draft && <AdminBookingDialog {...draft} data={data} onClose={()=>setDraft(null)} onSaved={booking=>{setDate(booking.date);setDraft(null);reload();notify('Test booking saved');}}/>}
    {data && detail && <AppointmentDetails data={data} booking={detail} onClose={()=>setDetail(null)} onSaved={()=>{setDetail(null);reload();notify('Appointment updated');}}/>}
    {toast && <div role="status" className="ws-toast"><Check size={16}/>{toast}<button onClick={()=>setToast('')} aria-label="Dismiss notification"><X size={15}/></button></div>}
  </div>;
}
