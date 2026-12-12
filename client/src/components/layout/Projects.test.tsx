import {cleanup,render,fireEvent,screen,waitFor} from '@testing-library/react';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {useBlockStore} from '../../store/blockStore.js';
import {Projects} from './Projects.js';
import {download} from '../editor/BatchDownload.js';
import {archive} from './projectArchive.js';
vi.mock('../editor/BatchDownload.js',()=>({download:vi.fn()}));
const data={xml:'<Config/>',revision:'"1"',atlases:[]};
const response=(value:unknown)=>new Response(JSON.stringify(value));
const reload=vi.fn();
const switchTo=vi.fn();
const click=(text:string)=>fireEvent.click(screen.getByText(text));
const input=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}});
beforeEach(()=>{
  vi.clearAllMocks();vi.stubGlobal('fetch',vi.fn());
  vi.spyOn(window,'confirm').mockReturnValue(true);
  useBlockStore.setState({isDirty:false,saving:false,catalogRevision:'"1"'});
  render(<Projects reload={reload} switchTo={switchTo}/>);
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();localStorage.clear()});
it('stores named snapshots, reports dependencies and requires preview before a merge', async()=>{
  vi.mocked(fetch).mockResolvedValueOnce(response(data)).mockResolvedValueOnce(response(data))
    .mockResolvedValueOnce(response({rows:[{id:1,target:null,name:'A',conflict:true},{id:4,target:4,name:'B',conflict:false}]}))
    .mockResolvedValueOnce(response({}));
  input('Name','Test');input('Author','User');input('Version','1');input('Dependencies','Other');
  click('Save project'); await screen.findByText('Test · 1');
  click('Export ZIP'); await waitFor(()=>expect(download).toHaveBeenCalledOnce());
  click('XML ↓'); await waitFor(()=>expect(download).toHaveBeenCalledTimes(2));
  click('Test · 1');
  expect(screen.getByText(/Other/,{selector:'.project-warning'}).querySelector('img')?.src).toContain('warning.svg');
  input('Migration','copy');click('Preview merge');
  await screen.findByText(/1 → —/);
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  click('Apply');click('Apply');
  await waitFor(()=>expect(reload).toHaveBeenCalledOnce());
  expect(fetch).toHaveBeenLastCalledWith('/api/blocks/project',expect.objectContaining({body:JSON.stringify({xml:data.xml,mode:'copy',apply:true})}));
});
it('previews imported files, restores images explicitly, catches failures and switches installation',async()=>{
  input('Installation','/other');click('Installation →');
  expect(switchTo).toHaveBeenCalledWith('/other');
  const upload=(file:object|undefined)=>fireEvent.change(screen.getByLabelText('Import ZIP or XML'),{target:{files:[file]}});
  upload(undefined);
  upload({size:129*1024*1024});await screen.findByRole('alert');
  upload({arrayBuffer:()=>Promise.reject(Error())});await screen.findByRole('alert');
  upload({arrayBuffer:async()=>new TextEncoder().encode('<Config/>').buffer});
  await screen.findByText('Preview merge');
  vi.mocked(fetch).mockResolvedValueOnce(new Response('png')).mockResolvedValueOnce(new Response('img'));
  const zip=await archive({name:'Z',author:'A',version:'1',requires:''},{...data,atlases:['64/custom_NRM.png','128/custom.png']});
  upload({arrayBuffer:async()=>zip.buffer});
  await screen.findByText('64/custom_NRM.png');
  vi.mocked(fetch).mockResolvedValueOnce(new Response()).mockResolvedValueOnce(new Response());
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  click('64/custom_NRM.png');click('64/custom_NRM.png');
  await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(3));
  click('128/custom.png');await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(4));
  expect(fetch).toHaveBeenCalledWith('/api/textures/custom-atlas?size=128&map=diffuse',expect.anything());
});
it('reopens the library, handles corrupted storage and rejects stale exports',async()=>{
  cleanup();
  localStorage.setItem('be.projects.',JSON.stringify([{}, {xml:'A',meta:{name:'Example',version:'2'}}]));
  render(<Projects reload={reload} switchTo={switchTo}/>);
  expect(screen.getByText('Example · 2')).toBeTruthy();
  cleanup();localStorage.setItem('be.projects.','broken');
  render(<Projects reload={reload} switchTo={switchTo}/>);
  vi.mocked(fetch).mockResolvedValueOnce(response({...data,revision:'old'}));
  input('Name','Test');click('Export ZIP');await screen.findByRole('alert');
  expect(download).not.toHaveBeenCalled();
});
