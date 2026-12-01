export default function DocumentationTable({ caption, headers, rows }) {
  return <div className="report-methodology-table-wrap">
    <table className="report-methodology-table">
      <caption>{caption}</caption>
      <thead><tr>{headers.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{rows.map(([label, ...cells]) => <tr key={label}>
        <th scope="row">{label}</th>
        {cells.map((cell, index) => <td key={headers[index + 1]}>{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}
