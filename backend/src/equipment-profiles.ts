import { z } from 'zod';
import { date, text } from './validation';

const identification = {
  brand: text(60),
  model: text(80),
  type: text(80),
};

const purchase = {
  serial: text(100),
  fixed_asset_code: text(60),
  funded_by: text(160),
  purchase_order: text(100),
  purchase_date: date,
  warranty_end: date,
  supplier: text(160),
};

const responsible = {
  first_names: text(120).optional(),
  last_names: text(120).optional(),
  ownership: text(160).optional(),
  location: text(160).optional(),
  department: text(160).optional(),
};

const equipmentCondition = z.enum(['Malo', 'Intermedio', 'Bueno', 'No tiene']);

const computerBase = {
  ...identification,
  disk_size: text(50),
  ram: text(50),
  ...purchase,

  // Responsable
  ...responsible,
  previous_department: text(160).optional(),

  // Procesador
  processor_type: text(100).optional(),
  other_processor: text(160).optional(),
  processor_speed: text(40).optional(),
  processor_unit: text(25).optional(),

  // Red y estado del equipo
  has_network_card: z.boolean().optional(),
  equipment_condition: equipmentCondition,

  // Sistema operativo
  operating_system: text(120).optional(),
  operating_system_version: text(120).optional(),

  // Ofimática
  office_suite: text(120).optional(),
  office_use: text(120).optional(),
  office_options: text(500).optional(),
};

const desktopHardware = {
  network_card_condition: equipmentCondition.optional(),
  monitor_brand: text(100).optional(),
  other_monitor_brand: text(100).optional(),
  monitor_type: text(80).optional(),
  monitor_size: text(50).optional(),
  monitor_condition: equipmentCondition.optional(),
  monitor_code: text(100).optional(),
  monitor_notes: text(1000).optional(),

  // Periféricos
  has_keyboard: z.boolean().optional(),
  keyboard_code: text(100).optional(),
  keyboard_condition: equipmentCondition.optional(),
  keyboard_notes: text(1000).optional(),
  has_mouse: z.boolean().optional(),
  mouse_code: text(100).optional(),
  mouse_condition: equipmentCondition.optional(),
  mouse_notes: text(1000).optional(),
};

export const computerProfile = z.discriminatedUnion('type', [
  z.strictObject({ ...computerBase, type: z.literal('Escritorio'), ...desktopHardware }),
  z.strictObject({
    ...computerBase, type: z.literal('Laptop'),
    screen_size: text(50).optional(),
    integrated_keyboard_condition: equipmentCondition.optional(),
    touchpad_condition: equipmentCondition.optional(),
    battery_condition: equipmentCondition.optional(),
    has_charger: z.boolean().optional(),
  }),
]);

export const printerProfile = z.strictObject({
  ...identification,
  ink_type: text(80),
  equipment_condition: equipmentCondition,
  ...purchase,
  ...responsible,
  notes: text(1000).optional(),
});

export const networkProfile = z.strictObject({
  ...identification,
  port_count: z.number().int().min(0).max(65535),
  equipment_condition: equipmentCondition,
  serial: purchase.serial,
  fixed_asset_code: purchase.fixed_asset_code,
  ownership: responsible.ownership,
  location: responsible.location,
  department: responsible.department,
  notes: text(1000).optional(),
});

export const surveillanceProfile = z.strictObject({
  camera_count: z.number().int().min(1).max(1000000),
  operating_condition: equipmentCondition,
  output_type: text(120),
  camera_brands: text(160),
  camera_models: text(200),
  camera_locations: text(4000).optional(),
  has_recording: z.boolean().optional(),
  recording_brand: text(160).optional(),
  recording_model: text(200).optional(),
}).refine(profile => profile.has_recording === true || !(profile.recording_brand || profile.recording_model), {
  message: 'Indica que el sistema tiene grabación para registrar su marca o modelo.',
  path: ['has_recording'],
});
