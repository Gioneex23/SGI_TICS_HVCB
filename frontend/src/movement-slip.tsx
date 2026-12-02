import { createPortal } from 'react-dom';
import { type Loan, type Movement, useData } from './api';
import { dateOnly, dateTime } from './format';
import { Await, Brand, Message, Modal } from './ui';

export type SlipReference = { kind: 'supply'; id: string } | { kind: 'loan-out' | 'loan-return'; id: number };
type SlipData = {
  title: string;
  reference: string;
  fields: [string, string][];
  notes: string | null;
  signatures: [string, string];
};

function supplySlip(record: Movement): SlipData {
  return {
    title: record.delta < 0 ? 'Oficio de salida de suministro' : 'Oficio de entrada de suministro',
    reference: `Movimiento #${record.id}`,
    fields: [
      ['Fecha y hora', dateTime(record.created_at)], ['Suministro', record.supply_name], ['Código', record.sku],
      ['Cantidad', `${Math.abs(record.delta)} ${record.unit}`], ['Bodega', record.warehouse_name],
      ['Área de la bodega', record.area_name], ['Registrado por', record.actor_name],
    ],
    notes: record.reason,
    signatures: ['Responsable de la entrega', 'Responsable de la recepción'],
  };
}

function loanSlip(record: Loan, returning: boolean): SlipData {
  return {
    title: returning ? 'Oficio de devolución de equipo' : 'Oficio de salida de equipo',
    reference: `Préstamo #${record.id}`,
    fields: [
      ['Fecha y hora', dateTime(returning ? record.returned_at : record.checked_out_at)],
      ['Equipo', record.asset_name], ['Código TIC', record.asset_tag],
      [returning ? 'Área de procedencia' : 'Área receptora', record.area_name],
      ['Responsable del área', record.borrower],
      ...(returning ? [] : [
        ['Entrega TIC', record.issued_by_name ?? '—'], ['Devolución prevista', dateOnly(record.due_on)],
      ] as [string, string][]),
    ],
    notes: returning ? record.return_note : record.note,
    signatures: returning ? ['Responsable que devuelve', 'Responsable que recibe en TIC'] :
      ['Responsable de la entrega en TIC', 'Responsable del área receptora'],
  };
}

function SlipDocument({ data }: { data: SlipData }) {
  return <article className="slip-document">
    <header className="slip-heading">
      <Brand full />
      <strong>Hospital Provincial Dr. Verdi Cevallos Balda</strong>
      <p>Gestión de inventario TIC</p>
    </header>
    <h3>{data.title}</h3>
    <p className="slip-reference">{data.reference}</p>
    <dl className="slip-fields">{data.fields.map(([label, value]) => <div key={label}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>)}</dl>
    {data.notes && <section className="slip-notes"><strong>Motivo, destino u observaciones</strong><p>{data.notes}</p></section>}
    <div className="slip-signatures">{data.signatures.map(label => <div key={label}>
      <strong>{label}</strong><p>Firma, nombre y cargo</p>
    </div>)}</div>
  </article>;
}

export function MovementSlip({ reference, close }: { reference: SlipReference; close: () => void }) {
  const path = reference.kind === 'supply' ? `/stock/movements/${reference.id}` : `/loans/${reference.id}`;
  const load = useData<Movement | Loan>(path);
  return <Modal title="Oficio del movimiento" close={close}>
    <Await load={load}>{record => {
      const returning = reference.kind === 'loan-return';
      if (!('delta' in record) && returning && !record.returned_at) {
        return <Message>El préstamo todavía no tiene una devolución registrada.</Message>;
      }
      const data = 'delta' in record ? supplySlip(record) : loanSlip(record, returning);
      return <>
        <SlipDocument data={data} />
        <div className="form-actions slip-actions">
          <button className="button" type="button" onClick={close}>Cerrar</button>
          <button className="button primary" type="button" onClick={() => window.print()}>Imprimir oficio</button>
        </div>
        {createPortal(<div className="slip-print"><SlipDocument data={data} /></div>, document.body)}
      </>;
    }}</Await>
  </Modal>;
}
