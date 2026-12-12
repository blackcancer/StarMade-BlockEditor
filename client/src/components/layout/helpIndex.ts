/** @fileoverview Build localized help from the same fields, options and commands as the editor. */
import type { Translations } from '../../i18n/en.js';
import {
  BLOCK_STYLES, EXTRA_PROPERTY_GROUPS, getBlockStyleName, getFactoryOptions, getIndSidesOptions,
  getLodAnimationOptions, getResourceInjectionOptions, getResourceTypeOptions, getSlabOptions,
  localiseGroupTitle, tooltipForExtraPropertyL10n
} from './propertyOptions.js';

/** Runtime command metadata, including repeated commands on different tabs. */
export type CommandInfo={id:string; tab:number; label:string; hint:string};

/** Category identifiers are independent of the selected language. */
export type Topic={icon:string; title:string; tab:number; steps:string[]; category:'workflows'|'commands'|'fields'|'errors'};

function options(items:{label:string;value:number}[]){
  return items.map(({label,value})=>value+' · '+label).join(' / ');
}

function messages(group:Translations['errors']|Translations['warnings']){
  return Object.values(group).map(value=>typeof value==='function'?value('…'):value);
}

/** Include known XML fields and extensions encountered in the current draft. */
export function helpIndex(t:Translations,commands:CommandInfo[],extensions:string[]):Topic[]{
  const h=t.manual, r=t.ribbon, a=t.atlasPicker, w=t.workbench, p=t.properties, f=t.field;
  const workflows:Topic[]=[];
  function card(icon:string,title:string,tab:number,...steps:string[]){
    workflows.push({category:'workflows',icon,title,tab,steps});
  }
  card('manual',h.start,0,h.setup,r.guide,r.navigation);
  card('search',t.mobile.blocks,2,h.blocks,t.tools.syntax+' · style:3 mass>0.5 texture:6',h.filters);
  card('properties',t.mobile.properties,1,h.edit,h.copy,h.glass);
  card('faces',r.textures,3,t.graphics.hint,h.textures,h.face,h.rotation);
  card('generate',r.icons,4,h.icons,h.restore,h.png);
  card('camera',t.mobile.preview,5,h.camera,h.mobile,h.display);
  card('diagnostics',w.title,6,h.check,h.bulk,h.csv);
  card('project',t.project.title,0,h.project,t.project.warning,h.zip);
  card('recovery',t.recovery.title,0,h.draft,h.backups,h.conflict);
  card('tune',t.app.settings,7,h.install,h.settings,h.layout);
  card('pin',r.quick,7,h.pin,h.resize);
  card('keys',r.keys,7,r.save+' · Ctrl / ⌘ + S',t.tools.undo+' · Ctrl / ⌘ + Z',t.tools.redo+' · Ctrl / ⌘ + Y · Ctrl / ⌘ + Shift + Z',r.manual+' · F1',h.undo);
  card('grid',r.grid,2,h.catalogue,h.favorite);
  card('new',r.new,0,h.create,h.vanilla,p.overrideVanillaTooltip);
  card('save',p.save,0,h.history,h.compare,h.delete);
  card('atlas',a.titleManager,3,h.pages,h.maps,h.slot);
  card('pick',t.iconPicker.title,4,t.iconPicker.hint,h.pick,h.batch);
  card('layout',r.view,5,h.view,h.lod);
  card('light',t.viewer.lightPreview,5,h.light,h.signal,t.faceSelector.hintActivation);
  card('compare',w.compare,2,h.mass,h.shop,h.variants);
  card('bulk',w.bulk,1,h.numbers,h.selection);
  card('migration',t.project.migration,6,h.snapshot,h.merge,h.ids);
  card('references',r.links,6,h.links,h.chambers);
  card('group',r.craft,2,h.recipe,h.factory,t.advanced.recipeDesc);
  card('advanced',r.advanced,2,h.xml,h.validation);
  card('warning',t.errors.technicalDetails,5,h.fix,h.files,h.service);

  const tips:Record<string,string>={
    new:h.create,open:h.snapshot,save:h.history,'0-import':h.merge,export:h.zip,recovery:h.conflict,reload:h.draft,
    undo:h.undo,redo:h.undo,duplicate:h.copy,delete:h.delete,bulk:h.numbers,search:h.filters,filters:h.blocks,
    favorite:h.favorite,only:h.favorite,compare:h.csv,properties:h.edit,atlas:h.pages,'3-import':h.maps,
    slots:h.slot,faces:h.face,all:h.textures,pick:h.pick,generate:h.icons,'4-import':h.restore,restore:h.restore,
    batch:h.batch,camera:h.camera,previous:h.rotation,next:h.rotation,light:h.light,layout:h.view,
    diagnostics:h.check,references:h.links,project:h.snapshot,migration:h.ids,manual:r.guide,keys:h.undo,about:t.app.subtitle,
  };
  const index:Topic[]=commands.map(({id,tab,label,hint})=>{
    const icon=id.split('-')[1];
    const explanation=tips[id]??tips[icon];
    return {category:'commands',icon,title:label,tab,steps:[...new Set([hint,explanation])]};
  });
  const fields:Topic[]=[];
  function field(title:string,...steps:string[]){
    fields.push({category:'fields',icon:'properties',title,tab:2,steps});
  }
  const aliases:Record<string,string>={computerRef:'computerReference',lightColor:'lightSourceColor'};
  for(const [key,value] of Object.entries({...f,...t.flag})){
    if(typeof value==='string') continue;
    field(value.label,aliases[key]??key,value.tooltip);
  }
  field('id · xmlTypeName · isCustom',h.vanilla,h.ids);
  field('textureId',h.pages,Object.values(t.face).join(' · '));
  field('extraProperties',h.xml);
  field(f.blockStyle.label+' · XML',BLOCK_STYLES.map(n=>n+' · '+getBlockStyleName(n,t)).join(' / '),options(getSlabOptions(t)),options(getIndSidesOptions(t)));
  field(t.advanced.resourceCategory,options(getResourceTypeOptions(t)),options(getFactoryOptions(t)),options(getResourceInjectionOptions(t)));
  field(t.advanced.activationLodBehavior,options(getLodAnimationOptions(t)),h.lod);
  const known=new Set<string>();
  for(const group of EXTRA_PROPERTY_GROUPS){
    const title=localiseGroupTitle(group.title,t);
    for(const key of group.keys){
      known.add(key);
      field(key,title,tooltipForExtraPropertyL10n(key,t));
    }
  }
  for(const key of extensions){
    if(!known.has(key)) field(key,t.groupTitle.other,tooltipForExtraPropertyL10n(key,t),h.xml);
  }
  return [...workflows,...index,...fields,
    {category:'errors',icon:'warning',title:t.errors.technicalDetails,tab:6,steps:[h.service,h.files,...messages(t.errors)]},
    {category:'errors',icon:'warning',title:t.mobile.preview,tab:5,steps:[h.fix,...messages(t.warnings)]},
  ];
}
