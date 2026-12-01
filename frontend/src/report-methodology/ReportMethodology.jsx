import { useDisclosure } from '@mantine/hooks';
import { Modal } from '@mantine/core';
import { BookOpen } from 'lucide-react';
import ChannelMatrixMethodology from './ChannelMatrixMethodology';
import MethodologyFlow from './MethodologyFlow';
import YoYMethodology from './YoYMethodology.jsx';
import { reportMethodology } from './methodology';
import './report-methodology.css';

export default function ReportMethodology({ report }) {
  const [opened, { open, close }] = useDisclosure(false);
  const methodology = reportMethodology[report.id];
  if (!methodology) return null;

  const { endpoint, sources, filters, processing, calculations, notes } = methodology;
  const isMatrix = report.id === 'matrix';
  const isYoY = report.id === 'daily-yoy' || report.id === 'product-yoy';

  return <>
    <button className="tab-btn report-methodology-trigger" type="button" onClick={open}>
      <BookOpen size={15} aria-hidden="true" /> Data & formulas
    </button>
    <Modal opened={opened} onClose={close} title={report.title} size={isMatrix || isYoY ? 1040 : 'xl'} centered
      classNames={{ title: 'report-methodology-title' }}
      closeButtonProps={{ 'aria-label': 'Close report documentation' }}>
      <div className="report-methodology">
        {isMatrix && <ChannelMatrixMethodology endpoint={endpoint} />}
        {isYoY && <YoYMethodology id={report.id} endpoint={endpoint} />}
        {!isMatrix && !isYoY && <>
          <section aria-labelledby="report-data-flow">
            <h2 id="report-data-flow">Data flow</h2>
            <MethodologyFlow steps={[
              ['SQL Server', 'RanceLab FR8HODB'],
              ['Filter records', filters],
              ['Prepare and calculate', processing],
              ['Report output', 'Table, charts and Excel export.'],
            ]} />
          </section>
          <section aria-labelledby="report-data-sources">
            <h2 id="report-data-sources">Source tables</h2>
            <ul className="report-methodology-sources" role="list">
              {sources.map(table => <li key={table}><code>{table}</code></li>)}
            </ul>
            <p className="report-methodology-api">API <code>/api/reports/{endpoint}</code></p>
          </section>
          <section aria-labelledby="report-calculations">
            <h2 id="report-calculations">Fields and formulas</h2>
            <dl className="report-methodology-calculations">
              {calculations.map(([label, formula]) =>
                <div key={label}><dt>{label}</dt><dd>{formula}</dd></div>
              )}
            </dl>
          </section>
          {notes?.length > 0 && <section aria-labelledby="report-interpretation">
            <h2 id="report-interpretation">How to read the results</h2>
            <ul className="report-methodology-notes">
              {notes.map(note => <li key={note}>{note}</li>)}
            </ul>
          </section>}
        </>}
      </div>
    </Modal>
  </>;
}
