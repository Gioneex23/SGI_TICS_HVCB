import { BadRequestException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { parse } from './validation';

const imageLimit = 2 * 1024 * 1024;
const png = Buffer.from([137,80,78,71,13,10,26,10]);
export const TicketImageUpload = FileInterceptor('image', {
  limits: { files: 1, fileSize: imageLimit + 1, fields: 1, fieldSize: 32 * 1024 },
});

export interface UploadedTicketImage { buffer: Buffer }
export interface TicketImage { content: Buffer; mime_type: string }

export function ticketBody(body: unknown, multipart: boolean) {
  if (!multipart) return body;
  const { ticket } = parse(z.strictObject({ ticket: z.string() }), body);
  try {
    return JSON.parse(ticket) as unknown;
  } catch {
    throw new BadRequestException('Los datos del ticket deben tener formato JSON.');
  }
}

export function readTicketImage(file?: UploadedTicketImage): TicketImage | undefined {
  if (!file) return undefined;
  const { buffer: content } = file;
  if (content.length > imageLimit) throw new PayloadTooLargeException('La imagen debe pesar hasta 2 MB.');
  if (content.length > 8 && content.subarray(0,8).equals(png)) return { content, mime_type: 'image/png' };
  if (content.length > 3 && content[0] === 255 && content[1] === 216 && content[2] === 255) {
    return { content, mime_type: 'image/jpeg' };
  }
  if (content.length > 16 && content.toString('ascii',0,4) === 'RIFF' &&
      ['WEBPVP8 ','WEBPVP8L','WEBPVP8X'].includes(content.toString('ascii',8,16))) {
    return { content, mime_type: 'image/webp' };
  }
  throw new UnsupportedMediaTypeException('Adjunta una imagen JPG, PNG o WebP.');
}
