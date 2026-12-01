export default function MethodologyFlow({ steps }) {
  return <ol className="report-methodology-flow" role="list">
    {steps.map(([label, description]) => <li key={label}>
      <h3>{label}</h3>
      <p>{description}</p>
    </li>)}
  </ol>;
}
