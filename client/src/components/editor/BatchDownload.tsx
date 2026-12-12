/** @fileoverview Cancellable ZIP download of saved custom block icons. */
import { Action } from '../layout/command.js';
import {useEffect, useState} from 'react';
import {useBlockStore} from '../../store/blockStore.js';
import {useConfigStore} from '../../store/configStore.js';
import {useT} from '../../i18n/index.js';
import {iconBatch} from '../../3d/iconBatch.js';

/** Download a browser-local file and release its object URL after dispatch. */
export function download(data:Blob,name:string) {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(data);
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

/** Keep the interactive preview separate from the batch renderer. */
export function BatchDownload(){
  const t=useT();
  const custom=useBlockStore(s=>s.blocks).filter(b=>b.isCustom);
  const directory=useConfigStore(s=>s.starmadeDir);
  const [job,setJob]=useState<AbortController>();
  const [done,setDone]=useState(0);
  const [error,setError]=useState(false);
  useEffect(()=>()=>job?.abort(),[job,directory]);
  async function start(){
    if(job){ job.abort(); return; }
    const controller=new AbortController();
    setJob(controller);setDone(0);setError(false);
    try {
      const zip=await iconBatch(custom,controller.signal,setDone);
      download(new Blob([new Uint8Array(zip)],{type:'application/zip'}),'icons.zip');
    } catch {setError(!controller.signal.aborted);}
    finally {setJob(undefined);}
  }
  return <>
    <Action command="batch" className="btn-secondary" disabled={!custom.length} onClick={()=>void start()}>
      {job ? t.properties.cancelGeneratedIcon+' '+done+'/'+custom.length : t.graphics.batch}
    </Action>
    {error && <span role="alert">{t.graphics.failed}</span>}
  </>;
}
