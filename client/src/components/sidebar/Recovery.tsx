/** @fileoverview Installation-local recovery and explicit, field-level draft reconciliation. */
import { Action } from '../layout/command.js';
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.js';
import { useBlockStore, type BlockDef } from '../../store/blockStore.js';

type Backup = {id:string; mtimeMs:number; size:number};
type Draft = { original: BlockDef; name:string; patch:Partial<BlockDef> };
type Shelf = Record<number, Draft>;

function changes(before: BlockDef, after: BlockDef) {
  return (Object.keys(before) as (keyof BlockDef)[]).filter(key =>
    !['id','revision','isCustom','xmlTypeName'].includes(key) &&
    JSON.stringify(before[key]) !== JSON.stringify(after[key]));
}

async function read(path: string, init?:RequestInit) {
  const result = await fetch('/api/blocks/' + path, init);
  if (!result.ok) throw Error();
  return result.json();
}

/** Remount per installation. Drafts never authorize a file write on their own. */
export function Recovery({directory, reload}: {directory:string; reload:()=>void}) {
  const t = useT().recovery;
  const key = 'be.drafts.' + directory;
  const latest = useRef<Shelf>({});
  const [shelf,setShelf] = useState<Shelf>({});
  const [error,setError] = useState(false);
  const [open,setOpen] = useState(false);
  const [backups,setBackups] = useState<Backup[]>();
  const [base,setBase] = useState<BlockDef|null>();
  const [busy,setBusy] = useState(false);
  const {blocks,draft,selectedBlock,selectBlock,updateDraft,isDirty,saving,catalogRevision} = useBlockStore();
  const fail = () => setError(true);
  function store(next:Shelf) {
    latest.current = next;
    setShelf(next);
    try { localStorage.setItem(key,JSON.stringify(next)); } catch { fail(); }
  }
  useEffect(()=>{

    try {
      const entries: Shelf = JSON.parse(localStorage.getItem(key) ?? '{}');
      for (const [id,entry] of Object.entries(entries)) {
        if (entry.original.id !== Number(id) || typeof entry.name !== 'string') throw Error();
        const allowed = new Set(changes(entry.original,{...entry.original,...entry.patch}));
        if (Object.keys(entry.patch).some(field=>!allowed.has(field as keyof BlockDef))) throw Error();
      }
      latest.current = entries;
      setShelf(entries);
    } catch { fail(); }
    return useBlockStore.subscribe((state,prev)=>{
      const {draft,selectedBlock} = state;
      if (!draft || draft === prev.draft || !selectedBlock) return;
      const entries = {...latest.current};
      if (state.isDirty) {
        const original = entries[draft.id] && entries[draft.id].original.revision === draft.revision
          ? entries[draft.id].original : selectedBlock;
        const patch = Object.fromEntries(changes(original,draft).map(k=>[k,draft[k]]));
        entries[draft.id] = { original, name:draft.name,patch };
      } else if (prev.isDirty && prev.draft?.id === draft.id) {
        delete entries[draft.id];
      } else return;
      store(entries);
    });
  },[key]);
  useEffect(()=>{setBase(undefined)},[selectedBlock]);
  function reconcile() {
    const item = shelf[draft!.id];
    selectBlock(selectedBlock);
    updateDraft(item.patch);
    setBase(selectedBlock);
  }
  const run = async (task:()=>Promise<void>)=>{
    setBusy(true);setError(false);
    try { await task(); } catch { fail(); } finally { setBusy(false); }
  };
  const ids = Object.keys(shelf).map(Number);
  const diff = base && draft && base.id === draft.id ? changes(base,draft) : [];
  return <>
    <Action command="recovery" className="btn-secondary recovery-toggle" aria-expanded={open} onClick={()=>setOpen(!open)}>
      {t.title}{ids.length > 0 && <span> ({ids.length})</span>}
    </Action>
    {error && <div role="alert">{t.error}</div>}
    {open && <section className="recovery">
      <strong>{t.drafts}</strong>
      {!ids.length && base === undefined && <p>{t.none}</p>}
      {ids.map(id=>{
        const target = blocks.find(b=>b.id===id);
        return <div key={id}>
          <button disabled={!target || saving || draft?.id===id && isDirty} onClick={()=>{
            selectBlock(target!);
            updateDraft(shelf[id].patch);
            setOpen(false);
          }}>{id} · {shelf[id].name}</button>
          <button disabled={draft?.id===id && isDirty} onClick={()=>{
            const next = {...shelf}; delete next[id]; store(next);
          }}>{t.remove}</button>
        </div>;
      })}
      {draft && selectedBlock && draft.revision !== selectedBlock.revision && shelf[draft.id] &&
        <button onClick={reconcile}>{t.restore} · {t.local}</button>}
      <button disabled={!selectedBlock} onClick={()=>setBase(selectedBlock)}>{t.changes}</button>
      <button disabled={busy || !draft} onClick={()=>void run(async()=>{
        setBase(await read(draft!.id+'/vanilla'));
      })}>{t.compare}</button>
      {base !== undefined && !diff.length && <p>{t.none}</p>}
      {diff.map(k=><div key={k}><b>{k}</b>
        <div>{t.local} · {JSON.stringify(draft![k])}</div>
        <div>{t.current} · {JSON.stringify(base![k])}</div>
        <button onClick={()=>updateDraft({[k]:base![k]})}>{t.apply}</button>
      </div>)}
      <button disabled={busy} onClick={()=>void run(async()=>setBackups(await read('backups')))}>{t.backups}</button>
      {backups?.length === 0 && <p>{t.none}</p>}
      {backups?.map(item=><div key={item.id}>
        {new Date(item.mtimeMs).toLocaleString()} · {item.size} B
        <button disabled={busy || saving || isDirty} onClick={()=>{
          if (window.confirm(t.confirm)) void run(async()=>{
            await read('backups/'+item.id,{method:'POST',headers:{'If-Match':catalogRevision!}});
            setBackups(undefined);
            reload();
          });
        }}>{t.restore}</button>
      </div>)}
    </section>}
  </>;
}
