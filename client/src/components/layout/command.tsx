/** @fileoverview Share mounted command targets and availability with the ribbon. */
import {createContext, useContext, useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef, type ReactNode} from 'react';
import {createStore, useStore} from 'zustand';

type Command = 'new'|'save'|'recovery'|'undo'|'redo'|'duplicate'|'delete'|'favorite'|'only'|
  'atlas'|'all'|'generate'|'pick'|'import'|'restore'|'batch'|'previous'|'next'|'light';
type Target = {button: HTMLButtonElement; disabled: boolean; pressed: ComponentPropsWithoutRef<'button'>['aria-pressed']};
type Targets = Partial<Record<Command,Target>>;
const registry = () => createStore<Targets>(()=>({}));
const Commands = createContext<ReturnType<typeof registry> | null>(null);


/** Give each mounted editor an independent registry. */
export function CommandProvider({children}:{children:ReactNode}) {
  const [store] = useState(registry);
  return <Commands.Provider value={store}>{children}</Commands.Provider>;
}

/** Register the actual control so confirmation, file inputs and async guards stay in one place. */
export function Action({command,...props}:ComponentPropsWithoutRef<'button'> & {command:Command}) {
  const store = useContext(Commands);
  const ref = useRef<HTMLButtonElement>(null);
  const disabled = Boolean(props.disabled);
  const pressed = props['aria-pressed'];
  useLayoutEffect(()=>{
    if (!store) return;
    store.setState({[command]:{button:ref.current!, disabled, pressed}});
    return ()=>store.setState({[command]:undefined});
  },[store,command,disabled,pressed]);
  return <button ref={ref} {...props}/>;
}

/** Read the current commands without subscribing to unrelated draft edits. */
export function useCommands() {
  return useStore(useContext(Commands)!);
}
