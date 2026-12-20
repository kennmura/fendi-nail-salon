"use client";

import { SiteImage } from "@/components/SiteImage";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { Image as ImageIcon, Upload } from "lucide-react";
import { isValidLogo } from "../lib/logo-image";
import { MAX_LOGO_BYTES, MAX_LOGO_PIXELS, MAX_LOGO_SIDE } from "../lib/logo-limits";
import { adminFetch } from "./AdminAccess";
import { BusinessBrand } from "./BusinessBrand";

type Props = {
  name: string;
  logoUrl?: string;
  onRefresh: () => void | Promise<void>;
  notify: (message: string) => void;
};
type LogoChoice =
  | { kind: "file"; file: File; mime: "image/png" | "image/jpeg"; preview: string }
  | { kind: "remove" };

const sideLimit = MAX_LOGO_SIDE.toLocaleString("en-US");
const limits = `PNG or JPEG, up to ${MAX_LOGO_BYTES / 1024} KiB. Maximum ${sideLimit} × ${sideLimit} pixels and ${MAX_LOGO_PIXELS / 1_000_000} megapixels.`;

function readPreview(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not preview this file."));
    reader.onerror = () => reject(new Error("Could not read this file. Choose it again."));
    reader.readAsDataURL(file);
  });
}

export default function LogoSettings({ name, logoUrl, onRefresh, notify }: Props) {
  const [choice, setChoice] = useState<LogoChoice | null>(null);
  const [activity, setActivity] = useState<"reading" | "saving" | null>(null);
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const mounted = useRef(false);
  const helpId = useId();
  const headingId = useId();
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; request.current?.abort(); };
  }, []);

  async function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || busy.current) return;
    busy.current = true;
    setActivity("reading"); setError(""); setChoice(null);
    try {
      if (!file.size || file.size > MAX_LOGO_BYTES) throw new Error(`Choose a nonempty image no larger than ${MAX_LOGO_BYTES / 1024} KiB.`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const mime = bytes[0] === 0x89 ? "image/png" : bytes[0] === 0xff ? "image/jpeg" : null;
      if (!mime || !isValidLogo(bytes, mime)) throw new Error("Choose a valid PNG or JPEG within the stated size and dimension limits.");
      // The site's image policy permits data images, so the preview stays on this device.
      const preview = await readPreview(file.slice(0, file.size, mime));
      const decoded = new Image();
      decoded.src = preview;
      try { await decoded.decode(); } catch { throw new Error("This image could not be opened. Choose another PNG or JPEG."); }
      if (mounted.current) setChoice({ kind: "file", file, mime, preview });
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "Could not read this file.");
    } finally {
      busy.current = false;
      if (mounted.current) setActivity(null);
    }
  }

  async function save() {
    if (!choice || busy.current) return;
    busy.current = true;
    setActivity("saving"); setError("");
    const controller = new AbortController();
    request.current = controller;
    try {
      const options: RequestInit = choice.kind === "file"
        ? { method: "PUT", headers: { "Content-Type": choice.mime }, body: choice.file }
        : { method: "DELETE" };
      const response = await adminFetch("/api/branding/logo", { ...options, signal: controller.signal });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(payload.error || "Could not save your logo. Try again.");
      }
      if (mounted.current) {
        await onRefresh();
        if (mounted.current) {
          notify(choice.kind === "file" ? "Business logo updated." : "Business logo removed.");
          setChoice(null);
        }
      }
    } catch (e) {
      if (mounted.current && !controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not save your logo. Try again.");
    } finally {
      busy.current = false;
      request.current = null;
      if (mounted.current) setActivity(null);
    }
  }

  function cancel() {
    setError(""); setChoice(null);
    picker.current?.focus();
  }

  return <section className="mg-card mg-settings-card mg-logo-card" aria-labelledby={headingId}>
    <div className="mg-card-top"><div className="mg-titlebar"><span className="mg-service-icon"><ImageIcon size={18} aria-hidden="true"/></span><h2 id={headingId} className="mg-card-heading">Business logo</h2></div></div>
    <div className="mg-card-body mg-form">
      <div className="mg-logo-preview" role="group" aria-label="Business logo preview">
        {choice?.kind === "file" ? <SiteImage loading="eager" src={choice.preview} alt="Selected business logo" /> :
          <BusinessBrand name={name} logoUrl={choice?.kind === "remove" ? undefined : logoUrl} />}
      </div>
      <p id={helpId} className="mg-logo-help">{limits}</p>
      <input type="file" hidden ref={fileInput} accept="image/png,image/jpeg,.png,.jpg,.jpeg" onChange={selectFile} aria-label="Choose a logo file" disabled={!!activity}/>
      <div className="mg-logo-actions">
        <button type="button" className="mg-btn" ref={picker} onClick={() => fileInput.current?.click()} disabled={!!activity} aria-describedby={helpId}>
          <Upload size={16} aria-hidden="true" />{choice?.kind === "file" ? "Choose another file" : logoUrl ? "Replace logo" : "Choose logo"}
        </button>
        {!choice && logoUrl && <button type="button" className="mg-btn" disabled={!!activity} onClick={() => { setError(""); setChoice({ kind: "remove" }); }}>Remove logo</button>}
      </div>
      <div className="mg-logo-status" role="status">
        {activity === "reading" ? "Checking image…" : activity === "saving" ? "Saving logo…" :
          choice?.kind === "file" ? `${choice.file.name} is ready to save.` :
          choice?.kind === "remove" ? "Remove the current logo and use your business name?" : ""}
      </div>
      {error && <div className="mg-errors" role="alert">{error}</div>}
    </div>
    {choice && <div className="mg-action-line mg-logo-actions">
      <button type="button" className="mg-btn" disabled={!!activity} onClick={cancel}>Cancel</button>
      <button type="button" className="mg-btn mg-btn-primary" disabled={!!activity} onClick={save}>{choice.kind === "remove" ? "Confirm removal" : "Save logo"}</button>
    </div>}
  </section>;
}
