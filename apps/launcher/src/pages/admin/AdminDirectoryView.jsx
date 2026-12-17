import { motion } from 'framer-motion'
import { AlertTriangle, Ban, CheckCircle2, KeyRound, Pencil, RefreshCw, ShieldCheck, ShieldX, Trash2, PauseCircle, PlayCircle } from 'lucide-react'
import { getModuleIcon } from '../../data/icons'
import { C, EASE, SPRING, roleMap, formatDate } from '../AdminPanel.styles'
import { Card, CardHeader, StatusPill, RolePill, Avatar, IconBtn } from './AdminUi'

// Segunda vista: directorio de tarjetas + columna lateral de módulos en mosaico + línea de tiempo de actividad.
export default function AdminDirectoryView({
  users, vistos, modules, logs, loading, error, onRetry,
  isReadOnly, currentUserId, busyIds,
  onToggleActive, onToggleBlocked, onToggleModule, onPermissions, onEditUser, onResetPassword, onDeleteUser, onEditModule,
  activeMods, emailToName,
}) {
  return (
    <>
      {error && (
        <motion.div initial={{opacity:0,y:-6}} animate={{opacity:1,y:0}}
          style={{display:'flex',alignItems:'center',gap:10,padding:'11px 16px',borderRadius:12,background:'#fff1f2',border:'1px solid rgba(239,68,68,0.25)',color:'#b91c1c',fontSize:12.5}}>
          <AlertTriangle style={{width:15,height:15,flexShrink:0}}/>
          <span style={{flex:1}}>{error}</span>
          <button type="button" onClick={onRetry} style={{display:'inline-flex',alignItems:'center',gap:6,padding:'5px 11px',borderRadius:8,border:'1px solid rgba(239,68,68,0.3)',background:'#fff',color:'#b91c1c',fontWeight:600,fontSize:12,cursor:'pointer'}}>
            <RefreshCw style={{width:12,height:12}}/> Reintentar
          </button>
        </motion.div>
      )}

      <div className="admin-directory-grid">
        {/* Directorio de usuarios: tarjetas con barra lateral de color por rol */}
        <div style={{minWidth:0}}>
          {vistos.length === 0 ? (
            <Card>
              <div style={{padding:'40px 20px',textAlign:'center',color:C.text4,fontSize:13}}>
                {loading ? 'Cargando usuarios…' : 'Ningún usuario para mostrar'}
              </div>
            </Card>
          ) : (
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(260px,1fr))',gap:14}}>
              {vistos.map((u, i) => {
                const st = u.is_blocked ? 'blocked' : u.is_active ? 'active' : 'inactive'
                const r  = roleMap[u.role] || roleMap.operador
                const busy = busyIds.has(u.id)
                const isSelf = u.id === currentUserId
                return (
                  <motion.div key={u.id}
                    layout
                    initial={{opacity:0,y:18,scale:0.96}} animate={{opacity:1,y:0,scale:1}}
                    transition={{duration:0.36,delay:Math.min(i,8)*0.045,ease:EASE}}
                    whileHover={{y:-4}}
                  >
                    <Card style={{position:'relative',overflow:'hidden',opacity:busy?0.55:1,height:'100%',display:'flex',flexDirection:'column'}}>
                      {/* barra de color por rol */}
                      <span style={{position:'absolute',left:0,top:0,bottom:0,width:4,background:r.fg}}/>
                      <div style={{padding:'16px 16px 12px 20px',display:'flex',alignItems:'center',gap:12}}>
                        <motion.div whileHover={{rotate:-6,scale:1.08}} transition={SPRING}>
                          <Avatar user={u} size={42} radius={12}/>
                        </motion.div>
                        <div style={{flex:1,minWidth:0}}>
                          <div style={{fontSize:13.5,fontWeight:700,color:C.text1,fontFamily:'"Sora",system-ui',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                            {u.full_name || '—'}{isSelf && <span style={{fontWeight:500,color:C.brand,fontSize:10.5}}> (vos)</span>}
                          </div>
                          <div style={{fontSize:11,color:C.text3,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{u.username || u.email || '—'}</div>
                        </div>
                      </div>
                      <div style={{padding:'0 16px 12px 20px',display:'flex',gap:6,flexWrap:'wrap'}}>
                        <RolePill role={u.role}/>
                        <StatusPill status={st}/>
                      </div>
                      <div style={{marginTop:'auto',padding:'9px 16px 9px 20px',borderTop:`1px solid ${C.border}`,background:'rgba(11,95,141,0.02)',display:'flex',alignItems:'center',justifyContent:'space-between',gap:6}}>
                        <span style={{fontSize:10.5,color:C.text4,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>
                          {formatDate(u.last_login)}
                        </span>
                        {!isReadOnly && (
                          <div style={{display:'flex',alignItems:'center',gap:0,flexShrink:0}}>
                            <IconBtn title="Módulos y permisos" onClick={()=>onPermissions(u)} icon={ShieldCheck} disabled={busy}/>
                            <IconBtn title="Editar usuario" onClick={()=>onEditUser(u)} icon={Pencil} disabled={busy}/>
                            <IconBtn title="Cambiar contraseña" onClick={()=>onResetPassword(u)} icon={KeyRound} disabled={busy}/>
                            <IconBtn title={isSelf ? 'No podés desactivar tu propia cuenta' : (u.is_active?'Desactivar':'Activar')}
                              onClick={()=>onToggleActive(u)} icon={u.is_active?ShieldX:CheckCircle2} variant={u.is_active?'ghost':'success'}
                              disabled={busy || isSelf}/>
                            <IconBtn title={isSelf ? 'No podés bloquear tu propia cuenta' : (u.is_blocked?'Desbloquear':'Bloquear')}
                              onClick={()=>onToggleBlocked(u)} icon={u.is_blocked?CheckCircle2:Ban} variant={u.is_blocked?'success':'danger'}
                              disabled={busy || isSelf}/>
                            {u.role !== 'admin' && (
                              <IconBtn title="Eliminar usuario" onClick={()=>onDeleteUser(u)} icon={Trash2} variant="danger" disabled={busy}/>
                            )}
                          </div>
                        )}
                      </div>
                    </Card>
                  </motion.div>
                )
              })}
            </div>
          )}
        </div>

        {/* Columna lateral: módulos + actividad */}
        <div style={{display:'flex',flexDirection:'column',gap:18,minWidth:0}}>
          <motion.div initial={{opacity:0,x:14}} animate={{opacity:1,x:0}} transition={{duration:0.4,delay:0.15,ease:EASE}}>
            <Card>
              <CardHeader title="Módulos" sub="Activá o desactivá la visibilidad en el launcher" right={
                <span style={{fontSize:11,color:C.text4,background:C.surfaceHov,padding:'3px 9px',borderRadius:99,border:`1px solid ${C.border}`}}>
                  {activeMods}/{modules.length}
                </span>}
              />
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(150px,1fr))',gap:10,padding:14}}>
                {modules.map((m, i) => {
                  const Icon = getModuleIcon(m.key)
                  const busy = busyIds.has(m.id)
                  return (
                    <motion.div key={m.id}
                      initial={{opacity:0,scale:0.92}} animate={{opacity:1,scale:1}}
                      transition={{duration:0.28,delay:0.2+i*0.03,ease:EASE}}
                      whileHover={{y:-2}}
                      style={{
                        border:`1px solid ${m.is_active?'rgba(11,95,141,0.2)':C.border}`,
                        borderRadius:12, padding:12, background:m.is_active?'rgba(11,95,141,0.04)':'#fafafa',
                        display:'flex', flexDirection:'column', gap:8, opacity:busy?0.55:(m.is_active?1:0.78),
                        transition:'border-color .18s, background .18s, opacity .18s',
                      }}>
                      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:6}}>
                        <div style={{width:30,height:30,borderRadius:9,background:m.is_active?C.brandLight:'#f1f5f9',border:`1px solid ${m.is_active?'rgba(11,95,141,0.15)':C.border}`,display:'grid',placeItems:'center'}}>
                          <Icon style={{width:15,height:15,color:m.is_active?C.brand:C.text4}}/>
                        </div>
                        {!isReadOnly && (
                          <div style={{display:'flex',gap:0}}>
                            <IconBtn title="Editar módulo" onClick={()=>onEditModule(m)} icon={Pencil} disabled={busy}/>
                            <IconBtn title={m.is_active?'Desactivar':'Activar'} onClick={()=>onToggleModule(m)}
                              icon={m.is_active?PauseCircle:PlayCircle} variant={m.is_active?'danger':'success'} disabled={busy}/>
                          </div>
                        )}
                      </div>
                      <div style={{minWidth:0}}>
                        <div style={{fontSize:12,fontWeight:600,color:m.is_active?C.text1:C.text4,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{m.name}</div>
                        <div style={{fontSize:10,color:C.text4,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{m.is_active?'Activo':'Desactivado'}</div>
                      </div>
                    </motion.div>
                  )
                })}
              </div>
            </Card>
          </motion.div>

          <motion.div initial={{opacity:0,x:14}} animate={{opacity:1,x:0}} transition={{duration:0.4,delay:0.22,ease:EASE}}>
            <Card>
              <CardHeader title="Actividad reciente"/>
              <div style={{padding:'14px 18px',maxHeight:420,overflowY:'auto'}}>
                {logs.length === 0 && <div style={{padding:'16px 0',textAlign:'center',color:C.text4,fontSize:13}}>{loading?'Cargando actividad…':'Sin actividad'}</div>}
                <div style={{position:'relative',paddingLeft:18}}>
                  {/* línea vertical de la línea de tiempo */}
                  {logs.length > 1 && <span style={{position:'absolute',left:5,top:6,bottom:6,width:2,background:C.border,borderRadius:2}}/>}
                  {logs.map((l, i) => (
                    <motion.div key={l.id ?? i}
                      initial={{opacity:0,x:-10}} animate={{opacity:1,x:0}}
                      transition={{duration:0.3,delay:0.28+i*0.04,ease:EASE}}
                      style={{position:'relative',paddingBottom:i<logs.length-1?14:0}}
                    >
                      <span style={{position:'absolute',left:-18,top:4,width:12,height:12,borderRadius:'50%',background:'#fff',border:`2px solid ${C.brand}`}}/>
                      <div style={{fontSize:12,fontWeight:600,color:C.text1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                        {emailToName[l.email] || l.email || '—'}
                      </div>
                      <div style={{fontSize:11,color:C.text2,marginTop:1}}>{String(l.action || '').replace(/_/g,' ')}</div>
                      <div style={{fontSize:10.5,color:C.text4,marginTop:1}}>
                        {l.module_name ? `${l.module_name} · ` : ''}{formatDate(l.created_at, false)}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            </Card>
          </motion.div>
        </div>
      </div>
    </>
  )
}
