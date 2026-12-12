/** @fileoverview Portable project format. Never extract arbitrary archive paths to disk. */
import {strFromU8,strToU8,zipSync,unzipSync} from 'fflate';

const config='customBlockConfig/BlockConfigImport.xml';
const prefix='customBlockTextures/';
const validAtlas=/^customBlockTextures\/(64|128|256)\/custom(_NRM)?\.png$/;

/** User-supplied project metadata, never executable. */
export type Metadata={name:string;author:string;version:string;requires:string};
/** Versioned snapshot of saved custom definitions and available custom maps. */
export type Snapshot={xml:string;atlases:string[];revision:string};

/** Require a successful HTTP response before consuming an export or changing the workspace. */
export async function requestProject(path='/api/blocks/project',init?:RequestInit){
  const res=await fetch(path,init);
  if(!res.ok) throw Error();
  return res;
}

/** Include user atlases only, never the game's built-in sheets. */
export async function archive(meta:Metadata,data:Pick<Snapshot,'xml'|'atlases'>){
  const files:Record<string,Uint8Array>={[config]:strToU8(data.xml),'project.json':strToU8(JSON.stringify(meta))};
  for(const name of data.atlases){
    const res=await requestProject('/api/blocks/project/'+name);
    files[prefix+name]=new Uint8Array(await res.arrayBuffer());
  }
  return zipSync(files,{level:0});
}

/** Limit allocations and allow only known entries for an in-browser merge preview. */
export function unpack(bytes:Uint8Array){
  const images:Record<string,Uint8Array>={};
  if(bytes.length>128*1024*1024) throw Error();
  if(bytes[0]!==80) return {xml:strFromU8(bytes),images,meta:null};
  let total=0;
  const seen=new Set<string>();
  const files=unzipSync(bytes,{filter:entry=>{
    const {name,originalSize}=entry;
    total+=originalSize;
    if(total>128*1024*1024 || seen.has(name)) throw Error();
    seen.add(name);
    if(validAtlas.test(name)) return true;
    if(![config,'BlockConfigImport.xml','project.json'].includes(name)||originalSize>1024*1024) throw Error();
    return true;
  }});
  for(const [name,value] of Object.entries(files)) if(validAtlas.test(name)) images[name.slice(prefix.length)]=value;
  const xml=strFromU8(files[config]??files['BlockConfigImport.xml']);
  const meta:Metadata|null=files['project.json'] ? JSON.parse(strFromU8(files['project.json'])) : null;
  if(meta && [meta.name,meta.author,meta.version,meta.requires].some(v=>typeof v!=='string')) throw Error();
  return {xml,images,meta};
}
