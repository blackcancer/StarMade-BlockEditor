import {cleanup, fireEvent, render, screen, within} from '@testing-library/react';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {Ribbon} from './Ribbon.js';
import {Action,CommandProvider} from './command.js';
import {useBlockStore} from '../../store/blockStore.js';

const panel=vi.fn();
const workshop=vi.fn();
vi.mock('./Workshop.js',()=>({Session:({initial,close}:{initial:string;close:()=>void})=>{
  workshop(initial);
  return <div><button onClick={close}>Dismiss</button><input id="project-import"/><input id="project-name"/></div>;
}}));
vi.mock('../editor/AtlasPicker.js',()=>({AtlasPicker:({onClose}:{onClose:()=>void})=><button onClick={onClose}>Close atlas</button>}));
const preview=vi.fn();
const click=(text:string)=>fireEvent.click(screen.getByText(text));
function setup(compact=false){
  return render(<CommandProvider>
    <Ribbon compact={compact} panel={panel} reload={vi.fn()} preview={preview} wide={false}/>
    <Action command="save" onClick={save}>Existing save</Action>
    <Action command="pick">Existing picker</Action>
    <Action command="all">All</Action>
    <Action command="favorite" aria-pressed={true} onClick={favorite}>Existing favorite</Action>
    <input id="catalog-search"/><input id="catalog-filters"/><button id="texture-faces"/><button id="panel-properties"/>
  </CommandProvider>);
}
const save=vi.fn(),favorite=vi.fn();
beforeEach(()=>{
  vi.clearAllMocks();localStorage.clear();
  Object.assign(HTMLDialogElement.prototype,{showModal(this:HTMLDialogElement){this.open=true},close(this:HTMLDialogElement){this.open=false}});
  useBlockStore.getState().selectBlock(null);
});
afterEach(()=>{cleanup();vi.restoreAllMocks()});
it('navigates eight tabs, remembers folding and mirrors action state',()=>{
  setup();
  const bar=screen.getByRole('navigation',{name:'Command ribbon'});
  const tabs=within(bar).getAllByRole('radio');
  expect(tabs).toHaveLength(8);
  click('Icons'); fireEvent.click(bar.querySelector('[data-tool=pick]')!); click('File');
  click('Save');
  expect(save).toHaveBeenCalledOnce();
  click('Edit');
  expect((screen.getByText('Duplicate').closest('button')!).disabled).toBe(true);
  click('Batch edit');expect(workshop).toHaveBeenCalledWith('bulk');click('Dismiss');
  click('Blocks');
  click('Favorite');expect(favorite).toHaveBeenCalledOnce();
  expect(screen.getByText('Favorite').closest('button')!.getAttribute('aria-pressed')).toBe('true');
  click('Search');expect(document.activeElement?.id).toBe('catalog-search');
  click('Properties');expect(document.activeElement?.id).toBe('panel-properties');
  fireEvent.click(screen.getByTitle('Collapse ribbon'));
  expect(screen.queryByText('Search')).toBeNull();
  cleanup();setup();
  expect(screen.queryByText('Save')).toBeNull();
  click('File');
  expect(screen.getByText('Save')).toBeTruthy();
  fireEvent.click(screen.getByTitle('Collapse ribbon'));
  fireEvent.click(screen.getByTitle('Expand ribbon'));
  expect(screen.getByText('Save')).toBeTruthy();
});
it('routes compact commands and opens help with F1 without interfering with a dialog',()=>{
  setup(true);
  click('Blocks');click('Favorite');
  expect(panel).toHaveBeenCalledWith('blocks');
  click('View');click('Preview');
  expect(preview).toHaveBeenCalledOnce();
  click('Icons');click('Textures');click('Tools');click('Help');
  click('Keyboard shortcuts');expect(screen.getByRole('dialog')).toBeTruthy();
  fireEvent.keyDown(window,{key:'F1'});
  click('Close');
  fireEvent.keyDown(window,{key:'x'});
  fireEvent.keyDown(window,{key:'F1'});
  fireEvent(screen.getByRole('dialog'),new Event('cancel'));
  expect(screen.queryByRole('dialog')).toBeNull();
});
it('opens each workspace destination and returns focus to the requested panel',()=>{
  setup();
  for(const name of ['Open project','Import','Export']){
    click(name);
    expect(workshop).toHaveBeenCalledWith('project');
    if(name!=='Open project') expect(document.activeElement?.id).toBe(name==='Import'?'project-import':'project-name');
    click('Dismiss');
  }
  click('Blocks');click('Filters');expect(document.activeElement?.id).toBe('catalog-filters');
  click('Compare');expect(workshop).toHaveBeenCalledWith('compare');click('Dismiss');
  click('Textures');click('Texture faces');expect(document.activeElement?.id).toBe('texture-faces');
  for(const name of ['Import','Slots']) {click(name);click('Close atlas')}
  click('View');
  const reset=vi.fn();
  window.addEventListener('be-reset-camera',reset);
  click('Reset camera');expect(reset).toHaveBeenCalledOnce();
  window.removeEventListener('be-reset-camera',reset);
  click('Tools');
  for(const name of ['Diagnostics','References','Projects','Migration']) {click(name);click('Dismiss')}
  click('Help');click('User guide');click('Close');click('About');click('Close');
});

it('pins a command across tabs and folds on double click',()=>{
  setup();
  fireEvent.click(screen.getByLabelText('Quick access · Save'));
  click('Edit');
  fireEvent.click(screen.getByTitle('Quick access · Save'));
  expect(save).toHaveBeenCalledOnce();
  fireEvent.doubleClick(screen.getAllByRole('radio')[1]);
  expect(screen.queryByText('Duplicate')).toBeNull();
  click('File');
  fireEvent.click(screen.getAllByLabelText('Quick access · Save')[0]);
  expect(screen.queryByTitle('Quick access · Save')).toBeNull();
});

it('folds temporarily on a short phone screen and restores portrait without a preference change',()=>{
  const rotate=(height:number)=>{
    Object.defineProperty(window,'innerHeight',{value:height,configurable:true});
    fireEvent(window,new Event('resize'));
  };
  rotate(390);setup(true);
  expect(screen.queryByText('Save')).toBeNull();
  click('File');
  expect(screen.getByText('Save')).toBeTruthy();
  fireEvent.click(screen.getByTitle('Collapse ribbon'));
  fireEvent.click(screen.getByTitle('Expand ribbon'));
  rotate(844);
  expect(screen.getByText('Save')).toBeTruthy();
  expect(localStorage.getItem('be.ribbon.folded')).toBeNull();
});
