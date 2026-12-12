import {it,expect,vi} from 'vitest';
import {zipSync,strToU8} from 'fflate';
import {unpack,archive,requestProject} from './projectArchive.js';
const meta={name:'A',author:'Me',version:'1',requires:'B'};
it('round trips metadata, XML and allowed custom atlases only',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('png')));
  const bytes=await archive(meta,{xml:'<Config/>',atlases:['64/custom.png']});
  const data=unpack(bytes);
  expect(data.meta).toEqual(meta);
  expect(data.xml).toBe('<Config/>');
  expect(Object.keys(data.images)).toEqual(['64/custom.png']);
  expect(unpack(strToU8('<Config/>')).xml).toBe('<Config/>');
  expect(()=>unpack(zipSync({'../data':strToU8('bad')}))).toThrow();
  expect(()=>unpack(zipSync({'BlockConfigImport.xml':strToU8('abc'),'project.json':strToU8('{}')}))).toThrow();
  expect(()=>unpack(zipSync({'BlockConfigImport.xml':new Uint8Array(1024*1024+1)}))).toThrow();
  vi.mocked(fetch).mockResolvedValue(new Response(null,{status:409}));
  await expect(requestProject()).rejects.toThrow();
  vi.unstubAllGlobals();
});
it('limits input size and accepts standalone XML packages',()=>{
  expect(()=>unpack({length:129*1024*1024} as Uint8Array)).toThrow();
  expect(unpack(zipSync({'BlockConfigImport.xml':strToU8('A')})).xml).toBe('A');
});
it('rejects oversized declared output before inflation',()=>{
  const bytes=zipSync({'BlockConfigImport.xml':strToU8('A')});
  const view=new DataView(bytes.buffer);
  const offset=view.getUint32(bytes.length-6,true);
  view.setUint32(offset+24,129*1024*1024,true);
  expect(()=>unpack(bytes)).toThrow();
});
