import {cleanup,render,fireEvent,screen,waitFor} from '@testing-library/react';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {useBlockStore,type BlockDef} from '../../store/blockStore.js';
import {Workshop, csv} from './Workshop.js';
import {download} from '../editor/BatchDownload.js';
vi.mock('../editor/BatchDownload.js',()=>({download:vi.fn()}));
const first={id:1,name:'=Danger,"',xmlTypeName:'AAA',hp:30,textureId:[1024],mass:1,slabIds:[3],styleIds:[2],computerReference:0} as BlockDef;
const second={...first,id:2,hp:20,name:'Two',textureId:[3],slabIds:[]};
const reload=vi.fn();
const click=(text:string)=>fireEvent.click(screen.getByText(text));
beforeEach(()=>{
  vi.clearAllMocks();
  Object.assign(HTMLDialogElement.prototype,{showModal(this:HTMLDialogElement){this.open=true},close(this:HTMLDialogElement){this.open=false}});
  useBlockStore.setState({blocks:[first,second],isDirty:false,saving:false,catalogRevision:'"v"'});
  vi.stubGlobal('fetch',vi.fn());
  vi.spyOn(window,'confirm').mockReturnValue(true);
  render(<Workshop reload={reload}/>);
  click('Workshop');
  expect(screen.getByRole('dialog').parentElement).toBe(document.body);
});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()});
it('reports broken links, compares rows and quotes CSV cells',()=>{
  expect(screen.getByText(/Missing reference/)).toBeTruthy();
  expect(screen.getByText(/Invalid texture/)).toBeTruthy();
  click('Select visible');
  click('Compare');
  expect(screen.getByText('30')).toBeTruthy();
  expect(csv([first,second])).toContain(`"'=Danger,"""`);
  click('Export CSV');
  expect(download).toHaveBeenCalledOnce();
  click('Diagnostics');
  click('Close');
  expect(screen.queryByRole('dialog')).toBeNull();
});
it('previews absolute or percentage edits and guards the exact revision',async()=>{
  fireEvent.change(screen.getByPlaceholderText('Filter blocks'),{target:{value:'two'}});
  const box=screen.getByRole('checkbox');
  fireEvent.click(box);fireEvent.click(box);fireEvent.click(box);
  click('Batch edit');
  const input=screen.getByRole('spinbutton');
  fireEvent.change(input,{target:{value:'10'}});
  expect(screen.getByText(/20 → 10/)).toBeTruthy();
  fireEvent.change(screen.getAllByRole('combobox')[0],{target:{value:'mass'}});
  fireEvent.change(screen.getAllByRole('combobox')[1],{target:{value:'%'}});
  expect(screen.getByText(/1 → 1.1/)).toBeTruthy();
  vi.mocked(window.confirm).mockReturnValueOnce(false);
  click('Apply'); expect(fetch).not.toHaveBeenCalled();
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null,{status:409})).mockResolvedValueOnce(new Response());
  click('Apply'); await screen.findByRole('alert');
  click('Apply'); await waitFor(()=>expect(reload).toHaveBeenCalledOnce());
  expect(fetch).toHaveBeenCalledWith('/api/blocks/batch',expect.objectContaining({body:'[{"id":2,"mass":1.1}]'}));
});
it('opens project tools and switches via the configuration endpoint',async()=>{
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({starmadeDir:'/new'})));
  click('Projects');
  fireEvent.change(screen.getByLabelText('Installation'),{target:{value:'/new'}});
  click('Installation →');
  await waitFor(()=>expect(fetch).toHaveBeenCalledWith('/api/config',expect.objectContaining({body:'{"starmadeDir":"/new"}'})));
});
it('handles native dialog cancellation',()=>{
  click('Export CSV');
  expect(download).toHaveBeenCalledOnce();
  fireEvent(screen.getByRole('dialog'),new Event('cancel'));
  expect(screen.queryByRole('dialog')).toBeNull();
});
it('opens reference diagnostics with referring blocks selected',async()=>{
  cleanup();
  useBlockStore.setState({blocks:[first,{...second,styleIds:[]},{...second,id:3,styleIds:[],computerReference:1}]});
  const {Session}=await import('./Workshop.js');
  render(<Session reload={reload} close={vi.fn()} initial="references"/>);
  expect(screen.getAllByRole('checkbox').map(el=>(el as HTMLInputElement).checked)).toEqual([true,false,true]);
});
it('looks up missing IDs on demand and refuses results from another revision',async()=>{
  expect(fetch).not.toHaveBeenCalled();
  vi.mocked(fetch).mockResolvedValueOnce(new Response('{}',{status:500}))
    .mockResolvedValueOnce(new Response('{"3":"Wrong"}',{headers:{etag:'"old"'}}))
    .mockResolvedValueOnce(new Response('{"3":"Old slab"}',{headers:{etag:'"v"'}}));
  for(let i=0;i<2;i++){
    click('Identify retired blocks');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText(/Wrong/)).toBeNull();
  }
  click('Identify retired blocks');
  expect(await screen.findByText(/3 \(Retired · Old slab\)/)).toBeTruthy();
  expect(fetch).toHaveBeenLastCalledWith('/api/blocks/retired');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(useBlockStore.getState().blocks).toEqual([first,second]);
});
