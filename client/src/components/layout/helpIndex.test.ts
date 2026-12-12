import {describe,expect,it} from 'vitest';
import {existsSync, readFileSync} from 'node:fs';
import {LOCALES} from '../../i18n/index.js';
import {helpIndex} from './helpIndex.js';
import {EXTRA_PROPERTY_GROUPS} from './propertyOptions.js';

describe.each(Object.entries(LOCALES))('%s manual',(locale,{translations:t})=>{
  const topics=helpIndex(t,[],['ExtensionKey','Physical']);
  it('ships each annotated PNG and preserves the localized game examples',()=>{
    const guides=topics.filter(row=>row.category==='workflows');
    expect(guides).toHaveLength(26);
    const images=new Set([...guides.map(row=>row.icon),'mobile']);
    expect(images.size).toBe(27);
    for(const name of images){
      const file='public/help/'+locale+'/'+name+'.png';
      expect(existsSync(file),file).toBe(true);
      const bytes=readFileSync(file);
      expect(bytes.toString('hex',0,8)).toBe('89504e470d0a1a0a');
      expect(bytes.readUInt32BE(16)).toBeGreaterThan(60);
      expect(bytes.readUInt32BE(20)).toBeGreaterThan(40);
    }
    const text=guides.flatMap(row=>row.steps).join(' ');
    for(const name of ['GLASS_WEDGE','ACTIVATION_MODULE','WHITE_LIGHT','DISPLAY_MODULE','ChamberParent','Consistence']) expect(text).toContain(name);
  });
  it('keeps grouped XML keys, draft extensions and diagnostics discoverable',()=>{
    const fields=topics.filter(row=>row.category==='fields').map(row=>row.title);
    for(const name of [...EXTRA_PROPERTY_GROUPS.flatMap(g=>g.keys),'ExtensionKey']) expect(fields.filter(k=>k===name)).toHaveLength(1);
    const issues=topics.filter(row=>row.category==='errors').flatMap(row=>row.steps);
    for(const message of [...Object.values(t.errors),...Object.values(t.warnings)]){
      expect(issues).toContain(typeof message==='string'?message:message('…'));
    }
  });
});
