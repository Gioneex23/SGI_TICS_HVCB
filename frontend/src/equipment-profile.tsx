import { type KeyboardEvent, type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { api, Asset, useData } from './api';
import { useWorkspace } from './context';
import { dateOnly } from './format';
import { Await, Field, Form, input, Modal } from './ui';

type ProfileField = readonly [name: string, label: string, format: number | 'date' | 'boolean' | 'condition' | { min: number; max: number }];
type Profile = Record<string, string | number | boolean | undefined>;
type ProfileSection = { id?: string; title: string; fields: readonly ProfileField[] };
type ComputerType = 'Escritorio' | 'Laptop';
export type ProfileGroup = 'computers' | 'printers' | 'network' | 'surveillance';
const equipmentConditions = ['Malo', 'Intermedio', 'Bueno', 'No tiene'];

const identification: readonly ProfileField[] = [
  ["brand","Marca",60],
  ["model","Modelo",80],
];

const inventoryCodes: readonly ProfileField[] = [
  ["serial","Número de serie del equipo",100],
  ["fixed_asset_code","Código de Activos Fijos MSP",60],
];

const purchase: readonly ProfileField[] = [
  ...inventoryCodes,
  ["funded_by","Financiado por",160],
  ["purchase_order","Orden de compra",100],
  ["purchase_date","Fecha de compra","date"],
  ["warranty_end","Fecha final de garantía","date"],
  ["supplier","Proveedor",160],
];

function responsibleFields(equipment: 'computadora' | 'impresora'): readonly ProfileField[] {
  return [
    ["first_names","Nombres",120],
    ["last_names","Apellidos",120],
    ["ownership",`A dónde pertenece la ${equipment}`,160],
    ["location","Ubicación",160],
    ["department","Departamento",160],
  ];
}

const networkPresence: ProfileField = ["has_network_card","Tiene tarjeta de red","boolean"];
const computerNetwork: ProfileSection = {
  id: 'computer-network', title: 'Red', fields: [
    networkPresence,
    ["network_card_condition","Estado de la tarjeta de red","condition"],
  ],
};

const computerSections: readonly ProfileSection[] = [
  { title: "Responsable", fields: [
    ...responsibleFields('computadora'),
    ["previous_department","Valor anterior del departamento",160],
  ] },
  { title: "Procesador", fields: [
    ["processor_type","Tipo de procesador",100],
    ["other_processor","Otro procesador",160],
    ["processor_speed","Velocidad del procesador",40],
    ["processor_unit","Unidad",25],
  ] },
  { title: "Sistema operativo y ofimática", fields: [
    ["operating_system","Sistema operativo",120],
    ["operating_system_version","Versión del sistema operativo",120],
    ["office_suite","Paquete de ofimática",120],
    ["office_use","Uso de paquetes de oficina",120],
    ["office_options","Opciones de uso",500],
  ] },
];

const peripheralGroups: readonly ProfileSection[] = [
  { title: 'Teclado', fields: [
    ["has_keyboard","Tiene teclado","boolean"],
    ["keyboard_code","Código del teclado",100],
    ["keyboard_condition","Estado del teclado","condition"],
    ["keyboard_notes","Observaciones del teclado",1000],
  ] },
  { title: 'Mouse', fields: [
    ["has_mouse","Tiene mouse","boolean"],
    ["mouse_code","Código del mouse",100],
    ["mouse_condition","Estado del mouse","condition"],
    ["mouse_notes","Observaciones del mouse",1000],
  ] },
];

const peripherals: ProfileSection = {
  title: 'Periféricos', fields: peripheralGroups.flatMap(group => group.fields),
};

const desktopSections: readonly ProfileSection[] = [
  computerNetwork,
  { title: "Monitor", fields: [
    ["monitor_brand","Marca del monitor",100],
    ["other_monitor_brand","Otra marca del monitor",100],
    ["monitor_type","Tipo de monitor",80],
    ["monitor_size","Tamaño del monitor",50],
    ["monitor_condition","Estado del monitor","condition"],
    ["monitor_code","Código del monitor",100],
    ["monitor_notes","Observaciones del monitor",1000],
  ] },
  peripherals,
];

const laptopPower: ProfileSection = {
  title: 'Batería y cargador', fields: [
    ["battery_condition","Estado de la batería","condition"], ["has_charger","¿Incluye cargador?","boolean"],
  ],
};

const laptopSections: readonly ProfileSection[] = [
  { title: 'Pantalla, teclado y panel táctil', fields: [
    ["screen_size","Tamaño de la pantalla",50],
    ["integrated_keyboard_condition","Estado del teclado integrado","condition"],
    ["touchpad_condition","Estado del panel táctil","condition"],
  ] },
  laptopPower,
];

const computerHardware: Record<ComputerType | '', readonly ProfileSection[]> = {
  '': [{ ...computerNetwork, fields: [networkPresence] }],
  Escritorio: desktopSections,
  Laptop: laptopSections.map(section => section === laptopPower
    ? { id: computerNetwork.id, title: 'Red, batería y cargador', fields: [networkPresence, ...section.fields] }
    : section),
};

const recordingSection: ProfileSection = {
  title: 'Grabación',
  fields: [
    ["has_recording","¿Tiene sistema de grabación de video?","boolean"],
    ["recording_brand","Marca del sistema de grabación",160],
    ["recording_model","Modelo del sistema de grabación",200],
  ],
};

const equipmentProfiles: Record<ProfileGroup, {
  name: string; confirmation: string; endpoint: string; requiredFields: readonly ProfileField[]; optionalSections: readonly ProfileSection[];
}> = {
  computers: {
    name: 'computadora', confirmation: 'Computadora registrada.', endpoint: 'computer-profile',
    requiredFields: [
      ...identification, ["type","Tipo",80], ["disk_size","Tamaño del disco",50], ["ram","Memoria RAM",50],
      ["equipment_condition","Estado físico del equipo","condition"], ...purchase,
    ],
    optionalSections: [...computerSections, ...desktopSections, ...laptopSections],
  },
  printers: {
    name: 'impresora', confirmation: 'Impresora registrada.', endpoint: 'printer-profile',
    requiredFields: [
      ...identification, ["type","Tipo de impresora",80], ["ink_type","Tipo de tinta",80],
      ["equipment_condition","Estado del equipo","condition"], ...purchase,
    ],
    optionalSections: [
      { title: 'Responsable', fields: responsibleFields('impresora') },
      { title: 'Observaciones', fields: [["notes","Observaciones",1000]] },
    ],
  },
  network: {
    name: 'equipo de red', confirmation: 'Equipo de red registrado.', endpoint: 'network-profile',
    requiredFields: [
      ["type","Tipo de equipo de red",80], ...identification, ["port_count","Cantidad de puertos",{ min: 0, max: 65535 }],
      ["equipment_condition","Estado del equipo","condition"], ...inventoryCodes,
    ],
    optionalSections: [
      { title: 'Ubicación', fields: [
        ["ownership","A dónde pertenece el equipo",160], ["location","Ubicación",160], ["department","Departamento",160],
      ] },
      { title: 'Observaciones', fields: [["notes","Observaciones",1000]] },
    ],
  },
  surveillance: {
    name: 'sistema de videovigilancia', confirmation: 'Sistema de videovigilancia registrado.', endpoint: 'surveillance-profile',
    requiredFields: [
      ["camera_count","Número de cámaras",{ min: 1, max: 1000000 }],
      ["operating_condition","Estado operativo del sistema","condition"], ["output_type","Tipo de salida",120],
      ["camera_brands","Marca o marcas de las cámaras",160], ["camera_models","Modelo o modelos de las cámaras",200],
    ],
    optionalSections: [
      { title: 'Ubicación de cámaras', fields: [["camera_locations","Área de ubicación de cada cámara",4000]] },
      recordingSection,
    ],
  },
};

export const equipmentRegistrationTitle = (group: ProfileGroup) => `Registrar ${equipmentProfiles[group].name}`;

export function profileGroupFor(asset: Asset): ProfileGroup | undefined {
  if (asset.has_computer_profile) return 'computers';
  if (asset.has_printer_profile) return 'printers';
  if (asset.has_network_profile) return 'network';
  if (asset.has_surveillance_profile) return 'surveillance';
  return undefined;
}

function ProfileInputs({ fields, required = false, leading }: {
  fields: readonly ProfileField[]; required?: boolean; leading?: ReactNode;
}) {
  return <div className="field-grid">{leading}{fields.map(([name, label, format]) =>
    <Field key={name} label={label}>
      {format === 'boolean' ? <select name={name} defaultValue="">
        <option value="">Sin indicar</option><option value="yes">Sí</option><option value="no">No</option>
      </select> : format === 'condition' ? <select name={name} defaultValue="" required={required}>
        <option value="" disabled={required}>{required ? 'Selecciona el estado' : 'Sin indicar'}</option>
        {equipmentConditions.map(value => <option key={value}>{value}</option>)}
      </select> : typeof format === 'object' ?
        <input name={name} type="number" min={format.min} max={format.max} step={1} required={required} /> :
        typeof format === 'number' && format >= 500 ?
        <textarea name={name} maxLength={format} required={required} /> :
        <input name={name} type={format === 'date' ? 'date' : 'text'}
          maxLength={typeof format === 'number' ? format : undefined} required={required} />}
    </Field>)}</div>;
}

function RecordingInputs() {
  const [answer, setAnswer] = useState('');
  const [[name, label]] = recordingSection.fields;
  return <div className="profile-recording">
    <Field label={label}><select name={name} value={answer} onChange={event => setAnswer(event.target.value)}>
      <option value="">Sin indicar</option><option value="yes">Sí</option><option value="no">No</option>
    </select></Field>
    <fieldset className="profile-recording-fields" hidden={answer !== 'yes'} disabled={answer !== 'yes'}>
      <ProfileInputs fields={recordingSection.fields.slice(1)} />
    </fieldset>
  </div>;
}

function PeripheralInputs() {
  return <div className="field-grid">
    {peripheralGroups.map(item => <fieldset key={item.title} className="profile-peripheral">
      <legend>{item.title}</legend>
      <ProfileInputs fields={item.fields} />
    </fieldset>)}
  </div>;
}

export function EquipmentProfileRegistration({ group, close }: { group: ProfileGroup; close: () => void }) {
  const { selectedArea, saved } = useWorkspace();
  const { confirmation, requiredFields, optionalSections } = equipmentProfiles[group];
  const [computerType, setComputerType] = useState<ComputerType | ''>('');
  const [section, setSection] = useState(0);
  const panelId = useId();
  const tablist = useRef<HTMLDivElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  const isComputer = group === 'computers';
  const initialFields = isComputer ? requiredFields.filter(([name]) => name !== 'type') : requiredFields;
  const additionalSections = isComputer ? [...computerSections, ...computerHardware[computerType]] : optionalSections;
  const sections: readonly ProfileSection[] = [{ title: 'Información obligatoria', fields: initialFields }, ...additionalSections];
  const computerTypeField = <Field label="Tipo de computadora">
    <select name="type" required value={computerType} onChange={event => {
      const value = event.target.value;
      setComputerType(value === 'Escritorio' || value === 'Laptop' ? value : '');
    }}>
      <option value="" disabled>Selecciona el tipo</option>
      <option value="Escritorio">Escritorio</option>
      <option value="Laptop">Laptop</option>
    </select>
  </Field>;

  useLayoutEffect(() => {
    panels.current?.closest('.dialog-body')?.scrollTo({ top: 0 });
    tablist.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [section]);

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = sections.length - 1;
    const destinations: Partial<Record<string, number>> = {
      ArrowLeft: index === 0 ? last : index - 1,
      ArrowRight: index === last ? 0 : index + 1,
      Home: 0,
      End: last,
    };
    const next = destinations[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setSection(next);
    tablist.current?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus();
  }

  function showRequiredSection() {
    // Reveal the invalid input before the browser tries to focus it.
    if (section !== 0) flushSync(() => setSection(0));
  }

  return <Modal title={equipmentRegistrationTitle(group)} close={close} headerContent={
    <div className="profile-tabs" ref={tablist} role="tablist" aria-label="Secciones del registro">
      {sections.map((item, index) => <button key={item.id ?? item.title} type="button" role="tab"
        id={`${panelId}-tab-${index}`} aria-selected={section === index} aria-controls={`${panelId}-panel-${index}`}
        tabIndex={section === index ? 0 : -1} onClick={() => setSection(index)} onKeyDown={event => moveTab(event, index)}>
        {item.title}
      </button>)}
    </div>
  }>
    <Form close={close} done={() => { close(); saved(confirmation); }} submit={form => {
      const profile: Profile = isComputer ? { type: computerType } : {};
      for (const [name, , format] of sections.flatMap(item => item.fields)) {
        const value = input(form, name);
        if (value) profile[name] = format === 'boolean' ? value === 'yes' : typeof format === 'object' ? Number(value) : value;
      }
      return api('/assets/warehouse', { method: 'POST', body: { group, area_id: selectedArea?.id, profile } });
    }}>
      <div ref={panels} onInvalidCapture={showRequiredSection}>
        {sections.map((item, index) => <div key={item.id ?? item.title} className="profile-tab-panel" role="tabpanel"
          id={`${panelId}-panel-${index}`} aria-labelledby={`${panelId}-tab-${index}`} hidden={section !== index}>
          {item === recordingSection ? <RecordingInputs /> : item === peripherals ? <PeripheralInputs /> :
            <ProfileInputs fields={item.fields} required={index === 0} leading={index === 0 && isComputer ? computerTypeField : undefined} />}
        </div>)}
      </div>
    </Form>
  </Modal>;
}

function ProfileValues({ fields, profile }: { fields: readonly ProfileField[]; profile: Profile }) {
  return <dl className="computer-profile-values">{fields.map(([name, label, format]) => {
    const value = profile[name];
    if (value === undefined) return null;
    const display = typeof value === 'boolean' ? value ? 'Sí' : 'No' : format === 'date' ? dateOnly(String(value)) : value;
    return <div key={name}><dt>{label}</dt><dd>{display}</dd></div>;
  })}</dl>;
}

export function EquipmentProfile({ asset, group, close }: { asset: Asset; group: ProfileGroup; close: () => void }) {
  const { endpoint, requiredFields, optionalSections } = equipmentProfiles[group];
  const load = useData<Profile>(`/assets/${asset.id}/${endpoint}`);
  return <Modal title={`Ficha · ${asset.name}`} close={close}>
    <Await load={load}>{profile => <>
      <h3>Información inicial</h3>
      <ProfileValues fields={requiredFields} profile={profile} />
      {optionalSections.filter(section => section.fields.some(([name]) => profile[name] !== undefined)).map(section =>
        <section key={section.title}><h3>{section.title}</h3><ProfileValues fields={section.fields} profile={profile} /></section>)}
    </>}</Await>
  </Modal>;
}
