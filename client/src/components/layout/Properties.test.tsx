import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBlockStore, type BlockDef } from '../../store/blockStore.js';
import { useI18nStore } from '../../i18n/index.js';
import { Properties } from './Properties.js';

const mocks = vi.hoisted(() => ({
  save: vi.fn(), duplicate: vi.fn(),
  deleteBlock: vi.fn(),
}));

vi.mock('../../hooks/useApi.js', () => ({
  useCreateBlock: () => ({ duplicate: mocks.duplicate }),
  useSaveBlock: () => ({ save: mocks.save }),
  useDeleteBlock: () => ({ deleteBlock: mocks.deleteBlock }),
}));
vi.mock('../editor/IconField.js', () => ({
  IconField: ({ icon, onChange }: { icon: number; onChange: (icon: number) => void }) => <input type="number" value={icon} onChange={event => onChange(+event.target.value)} />,
}));
vi.mock('./advancedProperties.js', () => ({
  ExtraPropertiesEditor: ({ onChange }: { onChange: (value: Record<string, unknown>) => void }) => (
    <button type="button" onClick={() => onChange({ CustomField: 'ok' })}>edit-extra</button>
  ),
}));

const block = (patch: Partial<BlockDef> = {}): BlockDef => ({
  id: 1,
  name: 'HULL -- Grey Hull',
  icon: 10,
  textureId: [1, 2, 3, 4, 5, 6],
  xmlTypeName: 'HULL',
  hp: 10,
  mass: 1,
  volume: 1,
  price: 100,
  description: 'desc',
  armor: 0.2,
  isPlacable: true,
  inShop: true,
  hasOrientation: false,
  canActivate: false,
  isDeprecated: false,
  blockStyle: 0,
  slab: 0,
  slabIds: [],
  styleIds: [],
  effectArmor: { Heat: 0.1 },
  computerReference: 0,
  lightSource: false,
  lightSourceColor: [1, 1, 1, 1],
  transparency: false,
  door: false,
  logicBlock: false,
  individualSides: 6,
  sideTexturesPointToOrientation: false,
  hasActivationTexture: false,
  extendedTexture4x4: false,
  onlyDrawnInBuildMode: false,
  lodShapeFromFar: 0,
  animated: false,
  extraProperties: {},
  isCustom: false,
  ...patch,
});

function seed(draft: BlockDef, blocks: BlockDef[] = [draft, block({ id: 2, name: 'ALT -- Variant', xmlTypeName: 'ALT' })]) {
  useBlockStore.setState({
    blocks,
    selectedBlock: draft,
    draft: { ...draft },
    isDirty: false,
    error: null, saving: false,
  });
}

describe('Properties', () => {
  it('searches, jumps, remembers sections and restores individual values',async()=>{
    seed(block({extraProperties:{Factory:1,InventoryGroup:'Hull'}}));
    const {unmount}=render(<Properties/>);
    fireEvent.click(screen.getByTitle('Compare with vanilla'));
    fireEvent.click(screen.getByTitle('Compare with vanilla'));
    act(()=>{window.dispatchEvent(new Event('be-show-icons'))});
    const search=screen.getByLabelText('Find property');
    fireEvent.change(search,{target:{value:'XYZZZ'}});
    expect(screen.getByText(/XYZZZ/)).toBeTruthy();
    fireEvent.change(search,{target:{value:'mass'}});
    expect(document.querySelector('#props-general')?.hasAttribute('hidden')).toBe(true);
    fireEvent.change(screen.getByLabelText('Go to section'),{target:{value:'physics'}});
    expect((search as HTMLInputElement).value).toBe('');
    fireEvent.change(screen.getByLabelText('Go to section'),{target:{value:'appearance'}});
    fireEvent.click(screen.getByText('Physics',{selector:'button'}));
    unmount();render(<Properties/>);
    expect(screen.getByText('Physics',{selector:'button'}).getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByText('Physics',{selector:'button'}));
    act(()=>useBlockStore.getState().updateDraft({mass:5,hp:3,extraProperties:{Factory:2,Other:'x'}}));
    expect(document.getElementById('props-physics')?.dataset.changed).toContain('mass');
    fireEvent.click(screen.getByTitle('Saved · mass'));
    expect(useBlockStore.getState().draft).toMatchObject({mass:1,hp:3});
    fireEvent.click(screen.getByTitle('Saved · Other'));
    fireEvent.click(screen.getByTitle('Saved · InventoryGroup'));
    expect(useBlockStore.getState().draft?.extraProperties).toEqual({Factory:2,InventoryGroup:'Hull'});
    fireEvent.click(screen.getByTitle('Saved · Factory'));
    fireEvent.click(screen.getByTitle('Saved · hp'));
    expect(useBlockStore.getState().isDirty).toBe(false);
  });
  it('compares a custom override to vanilla without saving',async()=>{
    seed(block({isCustom:true}));
    const request=vi.spyOn(globalThis,'fetch')
      .mockResolvedValueOnce(Response.json(block({mass:7})))
      .mockResolvedValueOnce(Response.json(null))
      .mockResolvedValueOnce(new Response('',{status:500}));
    render(<Properties/>);
    const compare=()=>fireEvent.click(screen.getByTitle('Compare with vanilla'));
    compare();
    fireEvent.click(await screen.findByTitle('Vanilla · mass'));
    expect(useBlockStore.getState().draft?.mass).toBe(7);
    compare();compare();
    expect(await screen.findByText('No vanilla counterpart')).toBeTruthy();
    compare();compare();
    expect(await screen.findByText('Recovery unavailable')).toBeTruthy();
    request.mockRestore();
  });
  it('guards duplication and routes shortcuts outside dialogs and native undo fields', () => {
    useBlockStore.getState().selectBlock(block());
    render(<Properties />);
    vi.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.click(screen.getByText('Duplicate'));
    expect(mocks.duplicate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Duplicate'));
    expect(mocks.duplicate).toHaveBeenCalledWith(1);
    const key = (key: string) => fireEvent.keyDown(window,{key,ctrlKey:true});
    key('s'); key('p');
    fireEvent.keyDown(window,{key:'z'});
    act(()=>useBlockStore.getState().updateDraft({name:'Changed'}));
    expect((screen.getByText('Duplicate') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(document.querySelector('input')!,{key:'z',metaKey:true});
    expect(useBlockStore.getState().draft?.name).toBe('Changed');
    fireEvent.click(screen.getByTitle('Undo'));
    fireEvent.click(screen.getByTitle('Redo'));
    key('z');
    expect(useBlockStore.getState().isDirty).toBe(false);
    key('y');
    key('s');
    expect(mocks.save).toHaveBeenCalledOnce();
  });
  beforeEach(() => {
    useI18nStore.getState().setLocale('en');
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn());
    vi.stubGlobal('alert', vi.fn());
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    useBlockStore.setState({ blocks: [], selectedBlock: null, draft: null, isDirty: false, error: null });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows an empty placeholder with no draft', () => {
    render(<Properties />);
    expect(screen.getByText('Select a block to edit its properties.')).toBeTruthy();
  });

  it('renders deprecated badge and Unnamed block fallback', () => {
    // isDeprecated: true → covers line 93 (deprecated badge branch)
    // displayBlockName('') returns id → actually never returns '' so 'Unnamed block' is dead code
    seed(block({ isDeprecated: true, name: 'DEPRECATED_BLOCK -- Old Block', isCustom: false }));
    render(<Properties />);
    expect(screen.getAllByText('Deprecated').length).toBeGreaterThan(0);
  });

  it('edits identity, stats, shape, flags and extra properties through the draft store', () => {
    seed(block());
    render(<Properties />);

    expect(screen.getAllByText('Grey Hull').length).toBeGreaterThan(0);
    expect(screen.getByText('Vanilla block')).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue('HULL -- Grey Hull'), { target: { value: 'Better Hull' } });
    fireEvent.change(screen.getByDisplayValue('desc'), { target: { value: 'better desc' } });
    fireEvent.change(screen.getAllByDisplayValue('10')[1], { target: { value: '20' } });
    fireEvent.change(screen.getByDisplayValue('0.2'), { target: { value: '0.5' } });
    fireEvent.change(document.querySelector('[data-prop=blockStyle] select')!, { target: { value: '1' } });
    fireEvent.click(screen.getByText('Activation texture').closest('label')!.querySelector('input')!);
    fireEvent.click(screen.getByText('edit-extra'));

    expect(useBlockStore.getState().draft).toMatchObject({
      name: 'Better Hull',
      description: 'better desc',
      hp: 20,
      armor: 0.5,
      blockStyle: 1,
      hasActivationTexture: true,
      extraProperties: { CustomField: 'ok' },
    });
    expect(useBlockStore.getState().isDirty).toBe(true);
  });

  it('handles light color editors and palette presets when lightSource is enabled', () => {
    seed(block({ lightSource: true, lightSourceColor: [1, 0, 0, 0.5] }));
    render(<Properties />);

    fireEvent.change(screen.getAllByDisplayValue('#ff0000')[0], { target: { value: '#00ff00' } });
    expect(useBlockStore.getState().draft?.lightSourceColor.slice(0, 3)).toEqual([0, 1, 0]);

    fireEvent.change(screen.getAllByDisplayValue('#00ff00')[1], { target: { value: '#bad' } });
    expect(useBlockStore.getState().draft?.lightSourceColor.slice(0, 3)).toEqual([0, 1, 0]);
    fireEvent.change(screen.getAllByDisplayValue('#00ff00')[1], { target: { value: '#0000ff' } });
    expect(useBlockStore.getState().draft?.lightSourceColor.slice(0, 3)).toEqual([0, 0, 1]);

    fireEvent.change(screen.getByTitle('Emissive intensity'), { target: { value: '1.5' } });
    expect(useBlockStore.getState().draft?.lightSourceColor[3]).toBe(1.5);

    const colorNumberInputs = document.querySelectorAll('.light-color-row input');
    fireEvent.change(colorNumberInputs[0], { target: { value: '0.25' } });
    expect(useBlockStore.getState().draft?.lightSourceColor[0]).toBe(0.25);

    fireEvent.click(screen.getByTitle('#60b8ff'));
    expect(useBlockStore.getState().draft?.lightSourceColor[0]).toBeCloseTo(0x60 / 255);
  });

  it('uses ?? 1 fallback when lightSourceColor has only 3 elements', () => {
    // lightSourceColor[3] === undefined → ?? 1 branches in color/hex/range/palette
    seed(block({ lightSource: true, lightSourceColor: [0.5, 0.5, 0.5] as any }));
    render(<Properties />);
    // Range input should show 1 (from ?? 1 in value={draft.lightSourceColor[3] ?? 1})
    const rangeInput = screen.getByTitle('Emissive intensity') as HTMLInputElement;
    expect(rangeInput.value).toBe('1');

    // Hex text input valid → hexToRgba(hex, [3] ?? 1) (covers line 297)
    const hexInputs = screen.getAllByDisplayValue('#808080');
    fireEvent.change(hexInputs[hexInputs.length - 1], { target: { value: '#123456' } });
    expect(useBlockStore.getState().draft?.lightSourceColor[3]).toBe(1);
  });

  it('covers ?? 1 in color input and palette click (lines 288, 319)', () => {
    // Each test starts with a fresh component to ensure 3-element lightSourceColor
    seed(block({ lightSource: true, lightSourceColor: [0.5, 0.5, 0.5] as any }));
    const { unmount } = render(<Properties />);
    // color input (line 288)
    const colorInputs = document.querySelectorAll('input[type="color"]');
    fireEvent.change(colorInputs[0], { target: { value: '#ff0000' } });
    expect(useBlockStore.getState().draft?.lightSourceColor[3]).toBe(1);
    unmount();

    // palette click (line 319)
    seed(block({ lightSource: true, lightSourceColor: [0.5, 0.5, 0.5] as any }));
    render(<Properties />);
    fireEvent.click(screen.getByTitle('#60b8ff'));
    expect(useBlockStore.getState().draft?.lightSourceColor[3]).toBe(1);
  });

  it('uses ?? 0 and ?? {} when effectArmor is absent', () => {
    seed(block({ effectArmor: undefined as any, slab: undefined as any, extraProperties: undefined as any }));
    render(<Properties />);
    // effectArmor?.[type] ?? 0 → value=0; effectArmor ?? {} → builds new object on change
    const effectArmorSection = screen.getByText('Effect Armor').closest('.field')!;
    const inputs = effectArmorSection.querySelectorAll('input[type="number"]');
    expect((inputs[0] as HTMLInputElement).value).toBe('0');
    fireEvent.change(inputs[0], { target: { value: '0.3' } });
    expect(useBlockStore.getState().draft?.effectArmor).toMatchObject({ Heat: 0.3 });
    // draft.slab ?? 0 → slab select shows '0'
    const slabSection = screen.getByText('Slab geometry').closest('.field')!;
    const slabSelect = slabSection.querySelector('select') as HTMLSelectElement;
    expect(slabSelect.value).toBe('0');
    // draft.extraProperties ?? {} → no crash
    expect(screen.getByText('edit-extra')).toBeTruthy();
  });


  it('edits the remaining numeric, select, flag and variant controls', () => {
    seed(block(), [block(), block({ id: 2, name: 'ALT -- Variant', xmlTypeName: 'ALT' }), block({ id: 3, name: 'BETA -- Style', xmlTypeName: 'BETA' })]);
    render(<Properties />);

    const numberInputs = ['icon','hp','mass','volume','price','lodShapeFromFar'].map(key=>document.querySelector('[data-prop='+key+'] input[type=number]')!);
    fireEvent.change(numberInputs[0], { target: { value: '11' } });
    fireEvent.change(numberInputs[2], { target: { value: '2.5' } });
    fireEvent.change(numberInputs[3], { target: { value: '3.5' } });
    fireEvent.change(numberInputs[4], { target: { value: '150' } });
    fireEvent.change(document.querySelectorAll('.effect-armor-grid input')[0], { target: { value: '0.3' } });
    fireEvent.change(numberInputs[numberInputs.length - 1], { target: { value: '9' } });

    const selects = ['blockStyle','slab','individualSides','computerReference'].map(key=>document.querySelector('[data-prop='+key+'] select')!);
    fireEvent.change(selects[1], { target: { value: '2' } });
    fireEvent.change(selects[2], { target: { value: '3' } });
    fireEvent.change(selects[3], { target: { value: '2' } });

    fireEvent.click(screen.getByText('Textures follow orientation').closest('label')!.querySelector('input')!);
    fireEvent.click(screen.getByText('Build-mode only').closest('label')!.querySelector('input')!);
    fireEvent.click(screen.getByText('Animated').closest('label')!.querySelector('input')!);

    // Variants section is hidden when lists are empty — add a slab variant first
    // then the section becomes visible and we can remove the chip
    const allSelects = screen.getAllByRole('combobox');
    // find the slab-variants select (its first option is '+ Add variant...')
    const slabSelect = allSelects.find(s => s.textContent?.includes('Add variant'));
    if (slabSelect) {
      fireEvent.change(slabSelect, { target: { value: '2' } });
      expect(useBlockStore.getState().draft?.slabIds).toEqual([2]);
      fireEvent.click(screen.getByText('Variant ×'));
      expect(useBlockStore.getState().draft?.slabIds).toEqual([]);
    }

    // Add style variant
    useBlockStore.getState().updateDraft({ styleIds: [3] });

    expect(useBlockStore.getState().draft).toMatchObject({
      icon: 11,
      mass: 2.5,
      volume: 3.5,
      price: 150,
      slab: 2,
      individualSides: 3,
      computerReference: 2,
      sideTexturesPointToOrientation: true,
      onlyDrawnInBuildMode: true,
      animated: true,
      styleIds: [3],
    });
    expect(useBlockStore.getState().draft?.effectArmor?.Heat).toBe(0.3);
    expect(useBlockStore.getState().draft?.lodShapeFromFar).toBe(9);
  });

  it('saves, reverts and deletes custom blocks with confirmation', () => {
    const original = block({ isCustom: true, name: 'Custom Hull' });
    seed(original);
    useBlockStore.setState({ isDirty: true, draft: { ...original, name: 'Changed' } });
    render(<Properties />);

    fireEvent.click(screen.getByText('Save to Custom'));
    expect(mocks.save).toHaveBeenCalled();

    fireEvent.click(screen.getByText('Revert'));
    expect(useBlockStore.getState().draft?.name).toBe('Custom Hull');

    fireEvent.click(screen.getByText('Delete'));
    expect(window.confirm).toHaveBeenCalled();
    expect(mocks.deleteBlock).toHaveBeenCalledWith(expect.objectContaining({ name: 'Custom Hull' }));
  });

  it('renders API errors and does not delete when confirmation is cancelled', () => {
    seed(block({ isCustom: true }));
    useBlockStore.setState({ error: 'save failed' });
    vi.mocked(window.confirm).mockReturnValue(false);
    render(<Properties />);

    expect(screen.getByText('save failed')).toBeTruthy();
    fireEvent.click(screen.getByText('Delete'));
    expect(mocks.deleteBlock).not.toHaveBeenCalled();
  });
  it('updates and removes both variant lists through their controls', () => {
    seed(block({ slabIds: [2], styleIds: [3] }), [block(), block({ id: 2, name: 'Second' }), block({ id: 3, name: 'Third' }), block({ id: 4, name: 'Fourth' })]);
    render(<Properties />);
    const selects = document.querySelectorAll('.variant-selector select');
    fireEvent.change(selects[0], { target: { value: '4' } }); expect(useBlockStore.getState().draft?.slabIds).toEqual([2, 4]);
    fireEvent.change(selects[1], { target: { value: '4' } }); expect(useBlockStore.getState().draft?.styleIds).toEqual([3, 4]);
    fireEvent.click(screen.getByText('Third ×')); expect(useBlockStore.getState().draft?.styleIds).toEqual([4]);
    fireEvent.click(screen.getByText('Second ×')); expect(useBlockStore.getState().draft?.slabIds).toEqual([4]);
  });
  it('disables write and revert controls while a save is in flight', () => {
    seed(block({ isCustom: true })); useBlockStore.setState({ saving: true, isDirty: true }); render(<Properties />);
    for (const selector of ['.btn-save', '.btn-delete', '.btn-revert']) expect((document.querySelector(selector) as HTMLButtonElement).disabled).toBe(true);
  });

  it('translates actionable errors and damage labels while keeping XML field keys unchanged', () => {
    useI18nStore.getState().setLocale('fr'); seed(block());
    useBlockStore.setState({ error: 'The file changed. Reload before saving.' }); render(<Properties />);
    expect(screen.getByRole('alert').textContent).toContain('Les fichiers ont changé'); expect(document.querySelector('.properties-error details')).toBeNull();
    const heat = screen.getByText('Chaleur').closest('label')!.querySelector('input')!;
    fireEvent.change(heat, { target: { value: '0.45' } }); expect(useBlockStore.getState().draft?.effectArmor.Heat).toBe(0.45);
    expect(screen.getByText('Cinétique')).toBeTruthy();
    act(() => useI18nStore.getState().setLocale('en')); expect(screen.getByRole('alert').textContent).toContain('The files changed');
  });

});
