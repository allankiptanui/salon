'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { Menu, X, ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Logo } from '@/components/ui/logo';
import { Dialog } from '@/components/ui/dialog';
import { NavGlyph } from './icons';
import { isActive, type NavItem, type NavSection } from '@/lib/nav';

const SECTION_ORDER: NavSection[] = ['Overview','Appointments','Daily operations','Customer experience','Finance','People','My work','Performance','Insights','Your salon','Business setup','Account'];
function Links({role,items,unread,onNavigate,compact=false}:{role:string;items:NavItem[];unread:number;onNavigate?:()=>void;compact?:boolean}){
 const pathname=usePathname();
 const grouped=SECTION_ORDER.map(section=>({section,items:items.filter(item=>(item.section??'Account')===section)})).filter(group=>group.items.length>0);
 const activeSection=items.find(item=>isActive(pathname,role,item))?.section;
 const [expanded,setExpanded]=useState<NavSection[]>(()=>activeSection?[activeSection]:['Overview']);
 useEffect(()=>{setExpanded(activeSection?[activeSection]:[])},[activeSection]);
 return <nav aria-label="Main" className={'flex flex-col '+(compact?'gap-0.5 px-2':'gap-1 px-3')}>
  {grouped.map(({section,items:entries})=>{const open=expanded.includes(section);return <section key={section} className="mb-0.5">
   <button type="button" onClick={()=>setExpanded(current=>current.includes(section)?current.filter(v=>v!==section):[...current,section])} aria-expanded={open} className={'flex min-h-9 w-full items-center justify-between rounded-lg text-left text-[10px] font-semibold uppercase tracking-[0.14em] text-muted/80 hover:bg-champagne/50 '+(compact?'px-2':'px-3')}><span>{section}</span><ChevronDown size={13} className={'transition-transform '+(open?'rotate-180':'')}/></button>
   {open&&<div className="mt-0.5 flex flex-col gap-0.5">{entries.map(item=>{const active=isActive(pathname,role,item);const count=item.path==='/notifications'?unread:(item.badgeCount??0);return <Link key={item.path} href={'/app/'+role+item.path} onClick={onNavigate} aria-current={active?'page':undefined} className={'group relative flex min-h-10 items-center gap-2.5 rounded-xl text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-brand '+(compact?'px-2.5':'px-3')+' '+(active?'bg-champagne font-semibold text-fg':'text-muted hover:bg-champagne/60 hover:text-fg')}>
    {active&&<span aria-hidden className="absolute left-0 top-2 h-6 w-0.5 rounded-full bg-brand"/>}<NavGlyph name={item.icon} size={17}/><span className="min-w-0 truncate">{item.label}</span>{count>0&&<span className="ml-auto rounded-full bg-brand px-1.5 text-[10px] font-semibold text-brand-fg">{count>99?'99+':count}<span className="sr-only"> outstanding</span></span>}
   </Link>})}</div>}
  </section>})}
 </nav>;
}
export function Sidebar({role,items,unread,name}:{role:string;items:NavItem[];unread:number;name:string}){
 const [collapsed,setCollapsed]=useState(false);
 return <aside className={'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-card/75 transition-[width] duration-200 lg:flex '+(collapsed?'w-[4.5rem]':'w-[15.5rem] xl:w-[16.5rem]')}>
  <div className={'flex h-16 shrink-0 items-center border-b border-line '+(collapsed?'justify-center px-2':'justify-between px-4')}>
   {collapsed?<Link href={'/app/'+role} aria-label="Lilland Salon home"><Logo compact/></Link>:<Link href={'/app/'+role} aria-label="Lilland Salon home"><Logo/></Link>}
   <button type="button" onClick={()=>setCollapsed(v=>!v)} aria-label={collapsed?'Expand navigation':'Collapse navigation'} title={collapsed?'Expand navigation':'Collapse navigation'} className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-champagne hover:text-fg">{collapsed?<PanelLeftOpen size={17}/>:<PanelLeftClose size={17}/>}</button>
  </div>
  <div className="min-h-0 flex-1 overflow-y-auto py-2"><Links role={role} items={items} unread={unread} compact={collapsed}/></div>
  {!collapsed&&<div className="shrink-0 border-t border-line px-4 py-3"><p className="truncate text-xs font-medium">{name}</p><p className="mt-0.5 text-[10px] capitalize text-muted">{role} workspace</p></div>}
 </aside>;
}
export function MobileMenu({role,items,unread,name}:{role:string;items:NavItem[];unread:number;name:string}){
 const [open,setOpen]=useState(false);const pathname=usePathname();const id=useId();useEffect(()=>setOpen(false),[pathname]);
 return <div className="lg:hidden"><button type="button" onClick={()=>setOpen(true)} aria-label="Open menu" aria-haspopup="dialog" className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card"><Menu size={20}/></button>
  <Dialog open={open} onClose={()=>setOpen(false)} labelledBy={id} variant="drawer">
   <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-5"><span id={id} className="sr-only">Menu</span><Logo/><button type="button" onClick={()=>setOpen(false)} aria-label="Close menu" className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-champagne"><X size={20}/></button></div>
   <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-3"><Links role={role} items={items} unread={unread} onNavigate={()=>setOpen(false)}/></div>
   <div className="shrink-0 border-t border-line px-6 py-4"><p className="truncate text-xs font-medium">{name}</p><p className="mt-0.5 text-[10px] capitalize text-muted">{role} workspace</p></div>
  </Dialog>
 </div>;
}