"use client";

import { SiteImage } from "@/components/SiteImage";
import { useRef, useState, type ChangeEvent } from "react";
import { ExternalLink, ImagePlus, RotateCcw, UsersRound } from "lucide-react";
import type { Bootstrap } from "@/lib/booking-types";
import { photoPlaces, staffSlug } from "@/lib/site-data";
import { sitePhotoUrl } from "@/lib/site-photo";
import { preparePhoto } from "@/lib/client-photo";
import { adminFetch } from "./AdminAccess";
import GalleryManager from "./GalleryManager";
import "./management.css";
import "./website-content.css";

function PhotoCard({slot, title, hint, notify}: {slot: string; title: string; hint: string; notify: (message: string) => void}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true); setError(""); setStatus("Preparing photo…");
    try {
      const body = await preparePhoto(file);
      setStatus("Saving photo…");
      const response = await adminFetch(sitePhotoUrl(slot), { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as {error?: string};
        throw new Error(result.error || "The photo could not be saved.");
      }
      setRevision(Date.now()); setStatus("Photo updated."); notify(`${title} photo updated.`);
    } catch (cause) { setStatus(""); setError(cause instanceof Error ? cause.message : "The photo could not be saved."); }
    finally { setBusy(false); }
  }
  async function restore() {
    setBusy(true); setError(""); setStatus("Restoring preview photo…");
    try {
      const response = await adminFetch(sitePhotoUrl(slot), { method: "DELETE" });
      if (!response.ok) throw new Error("The preview photo could not be restored.");
      setRevision(Date.now()); setStatus("Preview photo restored."); notify(`${title} preview photo restored.`);
    } catch (cause) { setStatus(""); setError(cause instanceof Error ? cause.message : "The photo could not be restored."); }
    finally { setBusy(false); }
  }
  return <article className="mg-card bh-editor-photo-card">
    <SiteImage src={`${sitePhotoUrl(slot)}?v=${revision}`} alt={`${title} website preview`} />
    <div className="bh-editor-photo-copy"><h3>{title}</h3><p>{hint}</p>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label={`Choose ${title} photo`} onChange={choose} disabled={busy}/>
      <div className="bh-editor-actions"><button type="button" className="mg-btn mg-btn-primary" disabled={busy} onClick={() => input.current?.click()}><ImagePlus size={16}/>{busy ? "Saving…" : "Change photo"}</button><button type="button" className="mg-btn" disabled={busy} onClick={restore}><RotateCcw size={15}/>Use preview photo</button></div>
      {error && <p className="bh-editor-error" role="alert">{error}</p>}{status && <p className="bh-editor-status" role="status">{status}</p>}
    </div>
  </article>;
}

export default function WebsiteContent({data, notify}: {data: Bootstrap; notify: (message: string) => void}) {
  const bookable = new Set(data.services.filter(service => service.active).flatMap(service => service.staffIds));
  return <div className="mg-root bh-editor">
    <header className="mg-head"><div><h1>Website</h1><p>Manage the public team directory and photos.</p></div><a className="mg-btn" href="/team" target="_blank" rel="noopener noreferrer"><ExternalLink size={16}/>View directory</a></header>
    <section className="bh-editor-instructions mg-card"><div className="bh-editor-instructions-icon"><UsersRound size={23}/></div><div><h2>Team directory</h2><p>Add an artist under <a href="#team">Team</a>, then assign them an active service under <a href="#services">Services</a>. Their directory card and profile appear automatically when they can be booked.</p><div className="bh-editor-actions"><a className="mg-btn mg-btn-primary" href="#team">Add team member</a><a className="mg-btn" href="#services">Assign services</a></div></div></section>
    <div className="bh-editor-section-heading"><h2>Directory photos</h2><p>Photos appear on the homepage, in the directory and on each profile. The homepage preview uses sample shifts until the salon confirms the team and schedules.</p></div>
    <div className="bh-editor-photo-grid">{data.staff.map(member => {
      const listed = member.active && bookable.has(member.id);
      return <div key={member.id}><PhotoCard slot={`team-${member.id}`} title={member.name} hint={listed ? "Shown on the team directory and profile." : "Assign an active service and accept bookings to list this person."} notify={notify}/><div className="bh-editor-listing">{listed ? <><span>Visible on website</span><a href={`/team/${staffSlug(member)}`} target="_blank" rel="noopener noreferrer">View profile ↗</a></> : <span>Not listed yet</span>}</div><GalleryManager scope={member.id} name={member.name} notify={notify}/></div>;
    })}</div>
    <div className="bh-editor-section-heading"><h2>Website photos</h2><p>Pick a JPG, PNG, or WebP file. Large photos are resized automatically before saving.</p></div>
    <div className="bh-editor-photo-grid">{photoPlaces.map(({slot, title}) => <PhotoCard key={slot} slot={slot} title={title} hint={slot.startsWith("gallery-") ? "Shown in the gallery." : "Shown on the homepage."} notify={notify}/>)}</div>
    <div className="bh-editor-section-heading"><h2>Gallery additions</h2><p>Add up to 50 finished-work photos to the main gallery.</p></div>
    <GalleryManager scope="general" name="Main" notify={notify}/>
  </div>;
}
