import { useState } from 'react'
import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import { C, EASE, SPRING, statusMap, roleMap, normText } from '../AdminPanel.styles'

// ─── pills ────────────────────────────────────────────────────────────────────
export function StatusPill({ status }) {
  const s = statusMap[status] || statusMap.inactive
  return (
    <span style={{display:'inline-flex',alignItems:'center',gap:5,padding:'3px 9px',borderRadius:99,fontSize:11,fontWeight:600,background:s.bg,color:s.fg,border:`1px solid ${s.border}`,whiteSpace:'nowrap'}}>
      <span style={{width:5,height:5,borderRadius:'50%',background:s.dot,flexShrink:0}}/>
      {s.label}
    </span>
  )
}

export function RolePill({ role }) {
  const r = roleMap[role] || roleMap.operador
  return (
    <span style={{display:'inline-block',padding:'2px 9px',borderRadius:99,fontSize:11,fontWeight:600,background:r.bg,color:r.fg,border:`1px solid ${r.border}`,whiteSpace:'nowrap'}}>
      {r.label}
    </span>
  )
}

export function ActionPill({ action }) {
  return (
    <span style={{display:'inline-block',padding:'2px 9px',borderRadius:99,fontSize:11,fontWeight:500,background:C.brandLight,color:C.brand,border:'1px solid rgba(11,95,141,0.15)',whiteSpace:'nowrap'}}>
      {action}
    </span>
  )
}

// ─── base ─────────────────────────────────────────────────────────────────────
export function Card({ children, style, className }) {
  return (
    <div className={className} style={{
      background: C.surface,
      border: `1px solid ${C.border}`,
      borderRadius: 16,
      boxShadow: '0 12px 32px 0 rgba(11, 95, 141, 0.04), 0 2px 8px rgba(0, 0, 0, 0.02), inset 0 1px 0 rgba(255,255,255,0.9)',
      backdropFilter: 'blur(8px)',
      WebkitBackdropFilter: 'blur(8px)',
      overflow: 'hidden',
      ...style,
    }}>
      {children}
    </div>
  )
}

export function CardHeader({ title, right, sub }) {
  return (
    <div style={{
      display:'flex', alignItems:'center', justifyContent:'space-between', gap:10,
      padding:'15px 20px 13px',
      borderBottom:`1px solid ${C.border}`,
      background: 'rgba(11, 95, 141, 0.03)',
    }}>
      <div style={{minWidth:0}}>
        <span style={{fontFamily:'"Sora",system-ui,sans-serif',fontWeight:700,fontSize:13,color:C.text1,letterSpacing:'-0.02em'}}>{title}</span>
        {sub && <p style={{fontSize:11,color:C.text4,margin:'2px 0 0'}}>{sub}</p>}
      </div>
      {right && <div>{right}</div>}
    </div>
  )
}

export function Th({ children, right }) {
  return (
    <th style={{padding:'10px 8px',textAlign:right?'right':'left',fontWeight:600,color:C.text4,fontSize:10.5,fontFamily:'"JetBrains Mono", monospace',letterSpacing:'0.08em',textTransform:'uppercase',whiteSpace:'nowrap'}}>
      {children}
    </th>
  )
}

export function IconBtn({ title, onClick, icon: Icon, variant = 'default', disabled = false }) {
  const [hov, setHov] = useState(false)
  const styles = {
    default: { bg:'rgba(59, 130, 246, 0.18)', color:C.brand,  border:'rgba(59, 130, 246, 0.3)',  borderRest:'rgba(59, 130, 246, 0.18)' },
    danger:  { bg:'rgba(239, 68, 68, 0.18)',  color:C.red,    border:'rgba(239, 68, 68, 0.3)',   borderRest:'rgba(239, 68, 68, 0.18)'  },
    success: { bg:'rgba(16, 185, 129, 0.18)', color:C.green,  border:'rgba(16, 185, 129, 0.3)',  borderRest:'rgba(16, 185, 129, 0.18)' },
    ghost:   { bg:C.surfaceHov,               color:C.text3,  border:C.borderHov,                borderRest:C.border                   },
  }
  const s = styles[variant] || styles.default
  return (
    <motion.button type="button" data-tip={title} aria-label={title} onClick={onClick} disabled={disabled}
      onMouseEnter={()=>setHov(true)} onMouseLeave={()=>setHov(false)}
      whileHover={disabled?{}:{scale:1.1}} whileTap={disabled?{}:{scale:0.9}} transition={SPRING}
      style={{
        display:'grid',placeItems:'center',width:36,height:36,borderRadius:10,
        background: hov && !disabled ? s.bg : 'transparent',
        border: `1px solid ${hov && !disabled ? s.border : s.borderRest}`,
        color: disabled ? 'rgba(148,163,184,0.5)' : hov ? s.color : C.text4,
        cursor: disabled ? 'not-allowed' : 'pointer',
        transition:'all 150ms ease', flexShrink: 0, opacity: disabled ? 0.5 : 1,
      }}
    >
      <Icon style={{width:16,height:16}}/>
    </motion.button>
  )
}

// ─── modals ───────────────────────────────────────────────────────────────────
// El fondo NO lleva aria-hidden: envuelve al diálogo y lo ocultaría a lectores de pantalla.
export function Overlay({ children, onClose }) {
  return (
    <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
      transition={{duration:0.2,ease:EASE}}
      style={{position:'fixed',inset:0,zIndex:50,display:'grid',placeItems:'center',background:'rgba(15, 23, 42, 0.38)',backdropFilter:'blur(12px)',WebkitBackdropFilter:'blur(12px)',padding:16,overflowY:'auto'}}
      onClick={onClose}
    >
      <motion.div
        role="dialog" aria-modal="true"
        initial={{scale:0.93,y:24,opacity:0}} animate={{scale:1,y:0,opacity:1}} exit={{scale:0.93,opacity:0}}
        transition={{type:'spring',stiffness:350,damping:28,mass:0.55}}
        onClick={e=>e.stopPropagation()}
        onKeyDown={e=>{ if (e.key === 'Escape') onClose?.() }}
      >{children}</motion.div>
    </motion.div>
  )
}

export function ModalCard({ children, width=440 }) {
  return (
    <div style={{background:'linear-gradient(145deg, rgba(255, 255, 255, 0.98), rgba(248, 250, 252, 0.98))',border:`1px solid ${C.border}`,borderRadius:24,padding:32,width:'100%',maxWidth:width,boxShadow:'0 25px 80px rgba(11, 95, 141, 0.08), inset 0 1px 0 rgba(255,255,255,1)',backdropFilter:'blur(24px)',fontFamily:'"Inter",system-ui,sans-serif'}}>
      {children}
    </div>
  )
}

export function ModalHead({ title, sub, onClose }) {
  return (
    <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginBottom:24,gap:12}}>
      <div>
        <h2 style={{fontFamily:'"Sora",system-ui,sans-serif',fontWeight:700,fontSize:18,color:C.text1,margin:0}}>{title}</h2>
        {sub && <p style={{fontSize:13,color:C.text3,margin:'4px 0 0'}}>{sub}</p>}
      </div>
      <motion.button type="button" onClick={onClose} aria-label="Cerrar"
        whileHover={{scale:1.1,rotate:90}} whileTap={{scale:0.9}} transition={SPRING}
        style={{background:C.surfaceHov,border:`1px solid ${C.border}`,cursor:'pointer',color:C.text4,padding:6,borderRadius:8,flexShrink:0,display:'grid',placeItems:'center'}}
      >
        <X style={{width:16,height:16}}/>
      </motion.button>
    </div>
  )
}

export function Field({ label, hint, children }) {
  return (
    <div>
      <label style={{fontSize:10,fontWeight:700,color:C.text3,display:'block',marginBottom:6,textTransform:'uppercase',letterSpacing:'0.05em'}}>{label}</label>
      {children}
      {hint && <p style={{fontSize:11,color:C.text4,margin:'5px 0 0'}}>{hint}</p>}
    </div>
  )
}

export function Input({ type='text', value, onChange, onBlur, placeholder, mono, invalid }) {
  const [focused, setFocused] = useState(false)
  return (
    <input type={type} value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)}
      onFocus={()=>setFocused(true)} onBlur={e=>{setFocused(false);onBlur?.(e.target.value)}}
      style={{width:'100%',borderRadius:10,background:'#ffffff',border:`1px solid ${invalid?'rgba(239,68,68,0.55)':(focused?C.borderFocus:C.border)}`,padding:'10px 12px',fontSize:13,color:C.text1,outline:'none',fontFamily:mono?'"JetBrains Mono","Fira Code",monospace':'"Inter",system-ui,sans-serif',boxSizing:'border-box',transition:'border-color 200ms ease, box-shadow 200ms ease',boxShadow:focused?'0 0 0 3px rgba(11, 95, 141, 0.15)':'none'}}
    />
  )
}

export function PrimaryBtn({ onClick, disabled, children, icon: Icon }) {
  return (
    <motion.button type="button" onClick={onClick} disabled={disabled}
      whileHover={disabled?{}:{scale:1.03,y:-2}} whileTap={disabled?{}:{scale:0.96}} transition={SPRING}
      style={{display:'inline-flex',alignItems:'center',gap:8,padding:'11px 24px',borderRadius:12,background:disabled?'rgba(59,130,246,0.2)':`linear-gradient(135deg,${C.brand},${C.brandDark})`,border:'none',color:'#fff',fontSize:13.5,fontWeight:600,fontFamily:'"JetBrains Mono",monospace',cursor:disabled?'not-allowed':'pointer',boxShadow:disabled?'none':`0 4px 16px rgba(59,130,246,0.25)`,letterSpacing:'-0.01em'}}
    >
      {Icon && <Icon style={{width:14,height:14}}/>}{children}
    </motion.button>
  )
}

export function GhostBtn({ onClick, children, disabled }) {
  return (
    <motion.button type="button" onClick={onClick} disabled={disabled}
      whileHover={disabled?{}:{scale:1.02}} whileTap={disabled?{}:{scale:0.97}} transition={SPRING}
      style={{padding:'11px 22px',borderRadius:12,background:'transparent',border:`1px solid ${C.border}`,color:C.text2,fontSize:13.5,cursor:disabled?'not-allowed':'pointer',fontFamily:'"Inter",system-ui,sans-serif',transition:'all 150ms ease',opacity:disabled?0.5:1}}
      onMouseEnter={e=>{e.currentTarget.style.background=C.surfaceHov;e.currentTarget.style.borderColor=C.borderHov}}
      onMouseLeave={e=>{e.currentTarget.style.background='transparent';e.currentTarget.style.borderColor=C.border}}
    >{children}</motion.button>
  )
}

export function ErrorNote({ children }) {
  if (!children) return null
  return (
    <p role="alert" style={{color:C.red,fontSize:12,margin:0,padding:'8px 12px',background:'#fff1f2',borderRadius:8,border:'1px solid rgba(239,68,68,0.2)'}}>
      {children}
    </p>
  )
}

// ─── búsqueda con resaltado ───────────────────────────────────────────────────
export function Hl({ text, terms }) {
  const s = String(text ?? '')
  if (!terms || !terms.length) return <>{s}</>
  const n = normText(s)
  if (n.length !== s.length) return <>{s}</> // tildes expanden índice: sin resaltado antes que desalineado
  const marks = new Array(s.length).fill(false)
  terms.forEach(t => {
    if (!t) return
    let i = n.indexOf(t)
    while (i >= 0) { for (let k = i; k < i + t.length && k < marks.length; k++) marks[k] = true; i = n.indexOf(t, i + 1) }
  })
  const parts = []
  let i = 0
  while (i < s.length) {
    const m = marks[i]
    let j = i
    while (j < s.length && marks[j] === m) j++
    const chunk = s.slice(i, j)
    parts.push(m
      ? <mark key={i} style={{background:'#fde68a',color:'inherit',borderRadius:2,padding:'0 1px'}}>{chunk}</mark>
      : <span key={i}>{chunk}</span>)
    i = j
  }
  return <>{parts}</>
}

/** Avatar con iniciales en degradado. */
export function Avatar({ user, size = 32, radius = 10 }) {
  const name = user.full_name || user.username || user.email || 'U'
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || 'U'
  const blocked = user.is_blocked
  return (
    <div style={{
      width:size, height:size, borderRadius:radius, flexShrink:0,
      display:'grid', placeItems:'center',
      background: blocked ? 'linear-gradient(135deg,#f87171,#dc2626)' : `linear-gradient(135deg,${C.brand},${C.brandDark})`,
      color:'#fff', fontFamily:'"Sora",system-ui', fontWeight:800,
      fontSize: Math.round(size * 0.38), boxShadow:'0 2px 6px rgba(11,95,141,0.28)',
    }}>{initials}</div>
  )
}
