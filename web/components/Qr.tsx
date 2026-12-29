"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

/** A QR code as a crisp picture, at any size. */
export default function Qr({ text, alt, className, style }: { text: string; alt: string; className?: string; style?: React.CSSProperties }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let on = true;
    QRCode.toDataURL(text, { margin: 2, width: 720, color: { dark: "#14141b", light: "#ffffff" } }).then((u) => on && setSrc(u)).catch(() => undefined);
    return () => {
      on = false;
    };
  }, [text]);
   
  return src ? <img src={src} alt={alt} className={className} style={style} /> : null;
}
