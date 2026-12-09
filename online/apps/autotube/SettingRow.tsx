
type RowProps = {
  help?: string;
  label: string;
  note?: string;
  value?: string;
};

const Row: FC<RowProps> = ({ children, help, label, note, value }) => (
  <div className="setting">
    <div className="words">
      <span className="label">{label}</span>
      {value && <p className="value">{value}</p>}
      {help && <p className="help">{help}</p>}
      {note && <p className="help note-line">{note}</p>}
    </div>
    <div className="controls">{children}</div>
  </div>
);

export default Row;
