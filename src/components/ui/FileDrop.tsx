"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";

/** File-upload drop zone (click or drag a file onto it). Works inside a <form> via `name`. */
export function FileDrop({
  id,
  name,
  accept,
  required,
  hint,
  label = "Drop a file here or click to choose",
  onFile,
  disabled,
}: {
  id?: string;
  name?: string;
  accept?: string;
  required?: boolean;
  hint?: string;
  label?: string;
  onFile?: (file: File | undefined) => void;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [file, setFile] = useState("");
  const pick = (f: File | undefined) => {
    setFile(f?.name ?? "");
    onFile?.(f);
  };
  return (
    <label
      htmlFor={id}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f && input.current) {
          const dt = new DataTransfer();
          dt.items.add(f);
          input.current.files = dt.files;
          pick(f);
        }
      }}
      className={`flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
        over ? "border-gold-strong bg-gold-soft" : "border-border-strong bg-surface-soft hover:border-gold-strong"
      } ${disabled ? "pointer-events-none opacity-50" : ""}`}
    >
      <Upload size={20} strokeWidth={1.8} className="text-gold-text" aria-hidden />
      <span className="text-[14px] font-semibold text-ink">{file || label}</span>
      {hint && <span className="meta">{hint}</span>}
      <input ref={input} id={id} type="file" name={name} accept={accept} required={required} disabled={disabled} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
    </label>
  );
}
