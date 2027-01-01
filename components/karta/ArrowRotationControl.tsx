'use client'
// Flyttad ur components/planering/PlannerKarna.tsx (uppdelningen, steg 2A) — ordagrant, ingen ändring av innehållet.
import { useRef } from 'react'

// Rotations-kontroll för pilar — LIGGER I KORTET, rör aldrig kartan (löser drag-vs-pan-krocken).
// Ratt (dra runt cirkeln → pilen pekar dit fingret är, snäpp 15°) + ⟲/⟳-knappar för finjustering.
// Skriver till 'angle' via onAngle (fältet både rendering och arrows-source läser: angle ?? rotation).
// commit=false under drag (live), commit=true vid släpp/knapp (spara till DB).
export function ArrowRotationControl({ angle, color, onAngle }: { angle: number; color: string; onAngle: (a: number, commit: boolean) => void }) {
  const ref = useRef<any>(null);
  const dragging = useRef(false);
  const snap = (a: number) => (((Math.round(a / 15) * 15) % 360) + 360) % 360;
  const fromPointer = (clientX: number, clientY: number) => {
    const el = ref.current; if (!el) return angle;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const a = Math.atan2(clientX - cx, -(clientY - cy)) * 180 / Math.PI;
    return snap(a);
  };
  const down = (e: any) => { dragging.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch {} onAngle(fromPointer(e.clientX, e.clientY), false); };
  const move = (e: any) => { if (!dragging.current) return; onAngle(fromPointer(e.clientX, e.clientY), false); };
  const up = (e: any) => { if (!dragging.current) return; dragging.current = false; onAngle(fromPointer(e.clientX, e.clientY), true); };
  const A = ((angle % 360) + 360) % 360;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
      <svg ref={ref} width={148} height={148} viewBox="0 0 100 100"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={{ touchAction: 'none', cursor: 'grab' }}>
        <circle cx={50} cy={50} r={44} fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.15)" strokeWidth={1.5} />
        {[0, 45, 90, 135, 180, 225, 270, 315].map(t => {
          const rad = t * Math.PI / 180;
          return <line key={t} x1={50 + Math.sin(rad) * 44} y1={50 - Math.cos(rad) * 44} x2={50 + Math.sin(rad) * 38} y2={50 - Math.cos(rad) * 38} stroke="rgba(255,255,255,0.25)" strokeWidth={t % 90 === 0 ? 2 : 1} />;
        })}
        <g transform={`rotate(${A} 50 50)`}>
          <line x1={50} y1={50} x2={50} y2={18} stroke={color} strokeWidth={4} strokeLinecap="round" />
          <polygon points="50,9 43,25 57,25" fill={color} />
          <circle cx={50} cy={50} r={4.5} fill={color} />
        </g>
      </svg>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
        <button type="button" aria-label="Vrid vänster 15 grader" onClick={() => onAngle(snap(A - 15), true)}
          style={{ width: 46, height: 46, borderRadius: 23, border: 'none', background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: 22, cursor: 'pointer', lineHeight: 1 }}>⟲</button>
        <span style={{ fontSize: 17, fontWeight: 700, color: '#fff', minWidth: 56, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{Math.round(A)}°</span>
        <button type="button" aria-label="Vrid höger 15 grader" onClick={() => onAngle(snap(A + 15), true)}
          style={{ width: 46, height: 46, borderRadius: 23, border: 'none', background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: 22, cursor: 'pointer', lineHeight: 1 }}>⟳</button>
      </div>
    </div>
  );
}
