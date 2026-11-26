import { Spinner } from './Spinner.jsx';

export function FullPageSpinner({ label = 'กำลังโหลด…' }) {
  return (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        height: '100%',
        color: 'var(--color-accent)',
      }}
    >
      <Spinner size={28} label={label} />
    </div>
  );
}
