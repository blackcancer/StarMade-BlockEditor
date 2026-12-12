import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Divider } from './Divider.js';

afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });
it('resizes with arrows or pointer, bounds and restores widths', () => {
  localStorage.setItem('be.width.blocks','broken');
  const {container} = render(<><Divider side="blocks"/><Divider side="properties"/></>);
  const [a,b] = screen.getAllByRole('separator');
  fireEvent.keyDown(a,{key:'Tab'});
  fireEvent.keyDown(a,{key:'ArrowRight'});
  fireEvent.keyDown(b,{key:'ArrowLeft'});
  expect(container.style.getPropertyValue('--blocks')).toBe('240px');
  expect(container.style.getPropertyValue('--properties')).toBe('370px');
  for(const el of [a,b]) {
    const capture = vi.fn();
    Object.assign(el,{setPointerCapture:capture,hasPointerCapture:()=>capture.mock.calls.length});
    fireEvent.pointerMove(el,{clientX:1});
    fireEvent.pointerDown(el);
    fireEvent.pointerMove(el,{clientX:500});
  }
  expect(localStorage.getItem('be.width.blocks')).toBe('420');
  expect(localStorage.getItem('be.width.properties')).toBe('350');
  fireEvent.doubleClick(a);
  expect(localStorage.getItem('be.width.blocks')).toBe('230');
});
it('keeps preferences in memory if storage is unavailable', () => {
  vi.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw Error()});
  vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw Error()});
  render(<Divider side="blocks"/>);
  const el=screen.getByRole('separator');
  fireEvent.keyDown(el,{key:'ArrowLeft'});
  expect(el.getAttribute('aria-valuenow')).toBe('220');
});
