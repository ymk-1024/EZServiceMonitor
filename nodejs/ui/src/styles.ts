import styled from '@emotion/styled';

export const color = { ink: '#243332', muted: '#7a8582', line: '#e7ebe7', orange: '#cf6b35', green: '#3b8664', red: '#c95551' };
export const Button = styled.button<{ primary?: boolean; danger?: boolean; compact?: boolean }>`
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  min-height: ${p => p.compact ? '33px' : '40px'}; padding: ${p => p.compact ? '6px 10px' : '9px 15px'};
  border: 1px solid ${p => p.primary ? '#cf6b35' : p.danger ? '#efcecb' : '#dfe5df'};
  background: ${p => p.primary ? '#cf6b35' : 'white'}; color: ${p => p.primary ? 'white' : p.danger ? color.red : color.ink};
  border-radius: 7px; font-weight: 600; font-size: 12px; white-space: nowrap; cursor: pointer;
  transition: background .15s, border-color .15s; svg { width: 15px; height: 15px; }
  &:hover:not(:disabled) { background: ${p => p.primary ? '#b95b2b' : '#f3f5f1'}; }
  &:disabled { opacity: .5; cursor: not-allowed; }
`;
export const IconButton = styled(Button)`padding: 8px; min-width: 34px;`;
export const Badge = styled.span<{ tone?: 'up' | 'warning' | 'down' | 'unknown' | 'paused' }>`
  display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600;
  border-radius: 5px; padding: 4px 7px; white-space: nowrap;
  color: ${p => p.tone === 'up' ? '#377e5d' : p.tone === 'down' ? '#ba4e48' : p.tone === 'warning' ? '#946614' : '#7a827c'};
  background: ${p => p.tone === 'up' ? '#edf6ef' : p.tone === 'down' ? '#fcf0ee' : p.tone === 'warning' ? '#fff5db' : '#f0f2ee'};
  &::before { content: ''; width: 5px; height: 5px; border-radius: 50%; background: currentColor; }
`;
export const Muted = styled.span`color: ${color.muted}; font-size: 12px;`;
export const Panel = styled.section`background: white; border: 1px solid ${color.line}; border-radius: 10px; min-width: 0;`;
export const PanelHead = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 20px 22px; border-bottom: 1px solid ${color.line};
  h2 { font-size: 14px; margin: 0; font-weight: 650; } p { margin: 5px 0 0; color: ${color.muted}; font-size: 11px; }
`;
export const Input = styled.input`
  width: 100%; border: 1px solid #dce2dc; background: white; padding: 10px 12px; border-radius: 6px;
  color: ${color.ink}; font-size: 13px; min-height: 40px; outline: none;
  &:focus { border-color: #bf815a; box-shadow: 0 0 0 3px #f9eee5; }
  &::placeholder { color: #a0aaa5; }
`;
export const Select = styled.select`
  border: 1px solid #dce2dc; background: white; color: ${color.ink}; border-radius: 6px; min-height: 38px;
  padding: 8px 10px; font-size: 12px; outline: none; max-width: 100%;
`;
export const Field = styled.label`
  display: flex; flex-direction: column; gap: 7px; font-size: 12px; font-weight: 600; min-width: 0;
  small { font-size: 11px; font-weight: 400; color: ${color.muted}; line-height: 1.7; }
`;
export const Grid = styled.div`display: grid; grid-template-columns: 1fr 1fr; gap: 16px; @media(max-width: 480px) { grid-template-columns: 1fr; }`;
export const TextArea = styled.textarea`
  width: 100%; min-height: 88px; resize: vertical; border: 1px solid #dce2dc; border-radius: 6px;
  padding: 10px 12px; font: 12px/1.7 'Cascadia Code', Consolas, monospace; color: ${color.ink};
`;
export const Notice = styled.div<{ bad?: boolean }>`
  display: flex; align-items: flex-start; gap: 9px; padding: 13px 16px; border-radius: 7px;
  background: ${p => p.bad ? '#fff1ef' : '#f1f5ee'}; color: ${p => p.bad ? '#ad4b43' : '#52714e'};
  font-size: 12px; line-height: 1.8; overflow-wrap: anywhere;
  svg { flex: 0 0 16px; width: 16px; height: 16px; margin-top: 3px; }
`;
export const Empty = styled.div`
  min-height: 260px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 12px; padding: 36px 24px; text-align: center; color: ${color.muted};
  > svg { width: 32px; height: 32px; color: #a4b5a4; margin-bottom: 4px; }
  h3 { font-size: 14px; color: ${color.ink}; margin: 0; font-weight: 600; } p { font-size: 12px; line-height: 1.9; margin: 0; }
`;
export const TableWrap = styled.div`overflow-x: auto;`;
export const Table = styled.table`
  width: 100%; border-collapse: collapse; text-align: left; font-size: 12px;
  th { color: ${color.muted}; font-size: 10px; font-weight: 500; background: #fafbf8; padding: 12px 20px; white-space: nowrap; }
  td { padding: 16px 20px; border-top: 1px solid #eff1ed; vertical-align: middle; }
  td small { display: block; color: ${color.muted}; font-size: 10px; margin-top: 6px; }
`;
export const Mono = styled.span`font-family: 'Cascadia Code', Consolas, monospace; font-size: 11px;`;
