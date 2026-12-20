"use client";

import { SiteImage } from "@/components/SiteImage";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { adminFetch } from "./AdminAccess";
import { preparePhoto } from "@/lib/client-photo";
import { WORK_GALLERY_PATH, type WorkPhoto } from "@/lib/work-gallery";

export default function GalleryManager({scope, name, notify}: {scope:string; name:string; notify:(message:string)=>void}) {
  const input = useRef<HTMLInputElement>(null);
  const [photos,setPhotos] = useState<WorkPhoto[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [status,setStatus] = useState("");
  async function fetchPhotos(scope:string, signal?:AbortSignal) {
    const response = await adminFetch(`${WORK_GALLERY_PATH}?scope=${encodeURIComponent(scope)}`, {signal});
    if (!response.ok) throw new Error("Could not load this gallery.");
    const result = await response.json() as {photos:WorkPhoto[]};
    return result.photos;
  }
  useEffect(() => {
    const controller = new AbortController();
    void fetchPhotos(scope,controller.signal).then(photos => {
      if (!controller.signal.aborted) setPhotos(photos);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Could not load this gallery.");
    });
    return () => controller.abort();
  }, [scope]);
  async function upload(event:ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0]; event.target.value="";
    if(!file) return;
    setBusy(true); setError(""); setStatus("Preparing photo…");
    try {
      const body=await preparePhoto(file);
      setStatus("Adding photo…");
      const response=await adminFetch(`${WORK_GALLERY_PATH}/${scope}`,{method:"POST",headers:{"Content-Type":"image/jpeg"},body});
      if(!response.ok) {
        const result=await response.json().catch(()=>({})) as {error?:string};
        throw new Error(result.error || "Could not add this photo.");
      }
      setPhotos(await fetchPhotos(scope)); setStatus("Photo added."); notify(`${name} gallery photo added.`);
    } catch(cause) { setStatus(""); setError(cause instanceof Error ? cause.message : "Could not add this photo."); }
    finally { setBusy(false); }
  }
  async function remove(id:string) {
    setBusy(true); setError(""); setStatus("Removing photo…");
    try {
      const response=await adminFetch(`${WORK_GALLERY_PATH}/${scope}/${id}`,{method:"DELETE"});
      if(!response.ok) throw new Error("Could not remove this photo.");
      setPhotos(current=>current.filter(photo=>photo.id!==id)); setStatus("Photo removed."); notify(`${name} gallery photo removed.`);
    } catch(cause) { setStatus(""); setError(cause instanceof Error ? cause.message : "Could not remove this photo."); }
    finally { setBusy(false); }
  }
  return <section className="mg-card bh-gallery-manager" aria-label={`${name} gallery photos`}>
    <div className="bh-gallery-manager-head"><div><h3>{scope==="general"?"Main gallery photos":name+"’s finished work"}</h3><p>{photos.length} added {photos.length===1?"photo":"photos"} · up to 50</p></div><button type="button" className="mg-btn mg-btn-primary" disabled={busy} onClick={()=>input.current?.click()}><ImagePlus size={16}/>{busy?"Saving…":"Add photo"}</button></div>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label={`Add photo to ${name} gallery`} onChange={upload} disabled={busy}/>
    {photos.length ? <div className="bh-gallery-manager-grid">{photos.map(photo=><div key={photo.id} className="bh-gallery-manager-item"><SiteImage src={photo.url} alt={`${name} finished work`}/><button type="button" aria-label={`Remove ${name} gallery photo`} title="Remove photo" disabled={busy} onClick={()=>remove(photo.id)}><Trash2 size={16}/></button></div>)}</div> : <p className="bh-gallery-manager-empty">No extra photos yet. Add finished work to show it on the website.</p>}
    {error && <p className="bh-editor-error" role="alert">{error}</p>}{status && <p className="bh-editor-status" role="status">{status}</p>}
  </section>;
}
