import { BadRequestException, NotFoundException } from '@nestjs/common';
import { z } from 'zod';

export const text = (max: number) => z.string().trim().min(1).max(max);
export const code = (max: number) => text(max).transform(value => value.toUpperCase()).pipe(text(max));
export const id = z.number().int().positive().max(2147483647);
export const date = z.iso.date().refine(value => value >= '0001-01-01');
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const password = z.string().min(12).max(128);
export const cedula = z.string().trim().regex(/^[0-9]{10}$/, 'Escribe los 10 dígitos de la cédula.');
export const roles = z.enum(['admin', 'consultation']);
export type Role = z.infer<typeof roles>;
export const deleteConfirmation = z.strictObject({
  confirmation: z.literal('confirmar', { error: 'Escribe confirmar para eliminar el registro.' }),
});

export function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body, { error: issue => {
    if (issue.code === 'invalid_type') return 'Tipo de dato incorrecto o campo requerido';
    if (issue.code === 'too_small') return 'Valor vacío o menor que el mínimo';
    if (issue.code === 'too_big') return 'Valor mayor que el máximo permitido';
    return 'Valor inválido';
  } });
  if (!result.success) {
    throw new BadRequestException(result.error.issues.map(issue =>
      issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message));
  }
  return result.data;
}

export function found<T>(value: T | undefined, description: string): T {
  if (value === undefined) throw new NotFoundException(`${description} no existe.`);
  return value;
}

export function localDate() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts();
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
