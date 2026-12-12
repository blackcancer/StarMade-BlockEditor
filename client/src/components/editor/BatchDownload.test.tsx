import {cleanup,render,fireEvent,screen,act} from '@testing-library/react';
import {it,expect,vi} from 'vitest';
import {useBlockStore} from '../../store/blockStore.js';
import {iconBatch} from '../../3d/iconBatch.js';
import {BatchDownload} from './BatchDownload.js';
vi.mock('../../3d/iconBatch.js',()=>({iconBatch:vi.fn()}));
it('downloads a ZIP, revokes URLs, handles failures and cancels work',async()=>{
  vi.useFakeTimers();
  const click=vi.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  const revoke=vi.fn();
  vi.stubGlobal('URL',{createObjectURL:()=> 'blob:png',revokeObjectURL:revoke});
  useBlockStore.setState({blocks:[{isCustom:true}] as never});
  vi.mocked(iconBatch).mockResolvedValueOnce(new Uint8Array()).mockRejectedValueOnce(Error())
    .mockImplementationOnce((_,signal)=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error()))));
  render(<BatchDownload/>);
  const press=async()=>act(async()=>{fireEvent.click(screen.getByRole('button'))});
  await press(); vi.runAllTimers();
  expect(click).toHaveBeenCalledOnce();expect(revoke).toHaveBeenCalled();
  await press();expect(screen.getByRole('alert')).toBeTruthy();
  await press();expect(screen.getByText('Cancel 0/1')).toBeTruthy();await press();
  expect(screen.queryByRole('alert')).toBeNull();
  cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();
});
